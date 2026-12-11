// The planet's statistics as data: a plain ES module with no dependencies, so the
// hooks module (which collects), the planet server (which checks the token and
// serves the result) and `node --test` can all load it.
//
// What goes in is what the hooks API gives (`$.agent.list()`, `$.session.usage()`);
// what comes out is the JSON of GET /stats.json. Costs are Claude Code's /cost
// estimates, not the bill. Times are milliseconds since the epoch.

import { MAX_BOARD_BYTES, labelsIn, leadingLabel, parse } from './board-model.js'

export { MAX_BOARD_BYTES }

/**
 * @typedef {{ input: number, output: number, cacheRead: number, cacheWrite: number, total: number }} Tokens
 * @typedef {{ id: string, type: string, role: string, description: string, model: string | null, effort: string | number | null, status: string, startTime: number, endTime: number | null, tokens: Tokens, costUsd: number | null, taskId: number | null, lastSeen: number }} Run
 * @typedef {{ id: number, label: string, title: string, status?: string }} BoardTask
 * @typedef {{ sessionId: string, at: number, costUsd: number | null, tokens: Tokens, runs: number }} SessionRecord
 */

const FINISHED = new Set(['completed', 'failed', 'killed'])
const PREFIX = 'bdh-stack:'
export const MAX_RUNS = 200

/** @returns {Tokens} */
export const emptyTokens = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 })

// Sums never overflow to Infinity (which JSON would turn into null): a count
// stops at CAP_TOKENS and a dollar amount at CAP_USD, far above anything real.
export const CAP_TOKENS = 1e15
export const CAP_USD = 1e12
const num = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, CAP_TOKENS) : 0)
const cap = (/** @type {number} */ v) => Math.min(num(v), CAP_TOKENS)
/** A dollar amount: a finite number, capped; null for anything else. */
const usd = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(v, CAP_USD) : null)
/** Free text from outside: control characters out, at most n characters. */
const clip = (/** @type {unknown} */ v, /** @type {number} */ n) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .trim()
    .slice(0, n)
export const MAX_DESCRIPTION = 120

/** @param {Tokens | null | undefined} a @param {Tokens | null | undefined} b @returns {Tokens} */
export function addTokens(a, b) {
  const x = a ?? emptyTokens()
  const y = b ?? emptyTokens()
  return {
    input: cap(x.input + y.input),
    output: cap(x.output + y.output),
    cacheRead: cap(x.cacheRead + y.cacheRead),
    cacheWrite: cap(x.cacheWrite + y.cacheWrite),
    total: cap(x.total + y.total),
  }
}

/**
 * Sums API usage entries (`TurnUsage`: input, output, cache read, cache write).
 * `total` counts all four. With no entries, `fallbackTotal` (an agent's
 * `tokenCount`) stands as the total alone.
 * @param {ReadonlyArray<Record<string, unknown>> | null | undefined} usage
 * @param {number} [fallbackTotal]
 * @returns {Tokens}
 */
export function tokensOfUsage(usage, fallbackTotal = 0) {
  const t = emptyTokens()
  let entries = 0
  for (const u of usage ?? []) {
    if (!u || typeof u !== 'object') continue // a null entry counts for nothing
    entries++
    t.input = cap(t.input + num(u.input_tokens))
    t.output = cap(t.output + num(u.output_tokens))
    t.cacheRead = cap(t.cacheRead + num(u.cache_read_input_tokens))
    t.cacheWrite = cap(t.cacheWrite + num(u.cache_creation_input_tokens))
  }
  t.total = cap(t.input + t.output + t.cacheRead + t.cacheWrite)
  if (entries === 0) t.total = num(fallbackTotal)
  return t
}

/** "bdh-stack:backend" is "backend"; other agent types are kept as they are. */
export const roleOf = (/** @type {string} */ type) => {
  const t = String(type || 'unknown')
  return t.startsWith(PREFIX) && t.length > PREFIX.length ? t.slice(PREFIX.length) : t
}

/**
 * The board's tasks (.bdh-stack/tasks.md as text) in the shape matching needs.
 * @param {string} text
 * @returns {BoardTask[]}
 */
export function tasksOf(text) {
  try {
    return parse(text).tasks.map(t => ({ id: t.id, label: t.label, title: t.title, status: t.status }))
  } catch {
    return []
  }
}

// ---------- Linking a run to a board task, conservatively ----------

const words = (/** @type {string} */ s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
// A title without its leading label ("S4-20 Frontend scaffold" is "frontend scaffold").
const phraseOf = (/** @type {string} */ title) => words(title.slice(leadingLabel(title).length))

/** One task of the candidates: the only one, else the only one still open, else none. */
/** @param {BoardTask[]} c @returns {BoardTask | null} */
function pick(c) {
  if (c.length === 1) return c[0] ?? null
  const open = c.filter(t => t.status !== 'done')
  return open.length === 1 ? (open[0] ?? null) : null
}

/**
 * The board task an agent's description clearly names, else null. Never guesses:
 * a board label ("T3", "S4-20", "BE-3", "#12", any case, at word bounds, at the
 * start or inside) counts when the description names exactly one, and it picks one
 * task (the only one with the label, else the only one still open: labels repeat
 * from sprint to sprint). A description naming a sprint ("Plan Sprint 4: ...") or
 * a label no task has links to nothing by label; then a task title's phrase counts
 * when the description holds it whole (two words and 10 characters at least), or
 * the description of three words and 12 characters is a part of the title.
 * @param {string} description
 * @param {BoardTask[]} tasks
 * @returns {BoardTask | null}
 */
export function matchTask(description, tasks) {
  const d = String(description || '')
  if (!d.trim() || !tasks?.length) return null
  const onBoard = new Set(tasks.map(t => String(t.label || '').toLowerCase()).filter(Boolean))
  const named = labelsIn(d).filter(l => onBoard.has(l))
  if (named.length > 1) return null
  if (named.length === 1) return pick(tasks.filter(t => String(t.label || '').toLowerCase() === named[0]))
  const dn = ` ${words(d)} `
  const dWords = dn.trim().split(' ').length
  const hits = tasks.filter(t => {
    const pn = phraseOf(t.title)
    if (!pn) return false
    if (pn.split(' ').length >= 2 && pn.length >= 10 && dn.includes(` ${pn} `)) return true
    return dWords >= 3 && dn.trim().length >= 12 && ` ${pn} `.includes(dn)
  })
  return pick(hits)
}

// ---------- Runs: one record a subagent, kept by id ----------

/**
 * The record of one agent as `$.agent.list()` shows it now, over the one kept
 * before. A reading never goes down (a restarted counter keeps the larger one),
 * a model, effort or task once known is kept, and `endTime` is the first moment
 * the agent was seen finished.
 * @param {any} info an AgentInfo
 * @param {number} now
 * @param {Run | undefined} prev
 * @param {BoardTask[]} tasks
 * @returns {Run}
 */
export function agentRun(info, now, prev, tasks) {
  const tokens0 = tokensOfUsage(info.usage, info.tokenCount)
  const tokens = prev && prev.tokens.total > tokens0.total ? prev.tokens : tokens0
  const cost0 = usd(info.cost?.usd)
  const costUsd = prev?.costUsd != null && (cost0 === null || prev.costUsd > cost0) ? prev.costUsd : cost0
  const finished = FINISHED.has(String(info.taskStatus)) || FINISHED.has(String(info.status))
  const usage = Array.isArray(info.usage) ? info.usage : []
  const lastUsageModel = usage.length ? usage[usage.length - 1]?.model : undefined
  // The full text names the task; what is kept (and shown) is short and plain.
  const full = clip(info.description, 4000)
  const description = full.slice(0, MAX_DESCRIPTION)
  const type = clip(info.type ?? 'unknown', MAX_DESCRIPTION) || 'unknown'
  return {
    id: String(info.id),
    type,
    role: roleOf(type),
    description,
    model: info.lastRequest?.model ?? lastUsageModel ?? info.model ?? prev?.model ?? null,
    effort: info.lastRequest?.effort ?? info.effort ?? prev?.effort ?? null,
    status: String(info.status ?? prev?.status ?? 'unknown'),
    startTime: typeof info.startTime === 'number' ? info.startTime : (prev?.startTime ?? now),
    endTime: prev?.endTime ?? (finished ? now : null),
    tokens,
    costUsd,
    taskId: prev?.taskId ?? matchTask(full, tasks)?.id ?? null,
    lastSeen: now,
  }
}

/**
 * The runs after one look at `$.agent.list()`: every listed agent updated, and
 * every one that dropped off the list kept as last read and ended at the last
 * time it was seen. The newest MAX_RUNS stay.
 * @param {Record<string, Run>} runs
 * @param {any[]} list
 * @param {number} now
 * @param {BoardTask[]} tasks
 * @returns {Record<string, Run>}
 */
export function updateRuns(runs, list, now, tasks) {
  // Keys come from outside ("__proto__", "constructor"): a null-prototype object
  // for building, own-property checks for reading.
  /** @type {Record<string, Run>} */
  const next = Object.create(null)
  const seen = new Set()
  for (const info of list ?? []) {
    if (!info || info.id == null) continue
    const id = String(info.id)
    seen.add(id)
    next[id] = agentRun(info, now, Object.hasOwn(runs, id) ? runs[id] : undefined, tasks)
  }
  for (const [id, run] of Object.entries(runs)) {
    if (seen.has(id)) continue
    const over = FINISHED.has(run.status) ? run.status : 'completed'
    next[id] = { ...run, status: over, endTime: run.endTime ?? run.lastSeen }
  }
  const all = Object.values(next).sort((a, b) => b.startTime - a.startTime)
  return Object.fromEntries(all.slice(0, MAX_RUNS).map(r => [r.id, r]))
}

// ---------- Totals ----------

/** How long a run has taken: to its end, else to now; never negative. @param {Run} r @param {number} now */
export const durationOf = (r, now) => {
  const end = r.endTime ?? now
  const d = typeof end === 'number' && typeof r.startTime === 'number' ? end - r.startTime : 0
  return Number.isFinite(d) && d > 0 ? Math.min(d, CAP_TOKENS) : 0
}

/** The newest MAX_RUNS runs of a stored record, as they are. @param {Record<string, Run>} runs */
export function keepNewest(runs) {
  const all = Object.values(runs && typeof runs === 'object' ? runs : {}).filter(r => r && typeof r === 'object' && r.id != null)
  all.sort((a, b) => (Number(b.startTime) || 0) - (Number(a.startTime) || 0))
  return Object.fromEntries(all.slice(0, MAX_RUNS).map(r => [String(r.id), r]))
}

/** @param {Array<number | null | undefined>} values @returns {number | null} null when none is known */
const sumCost = values => {
  const known = values.filter(v => typeof v === 'number' && Number.isFinite(v))
  return known.length ? Math.min(known.reduce((a, b) => a + b, 0), CAP_USD) : null
}

/**
 * Runs grouped by role and by board task: how many, their tokens, cost and time
 * (`durationMs`, the sum of the runs' durations) and when the last run was going
 * (`lastRunAt`: the end of the latest run, or `now` while one still runs).
 * `now` defaults to each run's own last sighting, so the result does not depend on the clock.
 * @param {Run[]} runs
 * @param {BoardTask[]} tasks
 * @param {number} [now]
 */
export function aggregate(runs, tasks, now) {
  // Role names come from agent types: built without a prototype, handed out as plain objects.
  /** @type {Record<string, { runs: number, tokens: Tokens, costUsd: number | null, durationMs: number, lastRunAt: number | null }>} */
  const byRole = Object.create(null)
  /** @type {Record<string, { runs: number, tokens: Tokens, costUsd: number | null, durationMs: number, lastRunAt: number | null, label: string, title: string }>} */
  const byTask = Object.create(null)
  const add = (/** @type {any} */ group, /** @type {string} */ key, /** @type {Run} */ r, /** @type {any} */ extra) => {
    const at = now ?? r.lastSeen
    const g = (group[key] ??= { runs: 0, tokens: emptyTokens(), costUsd: null, durationMs: 0, lastRunAt: null, ...extra })
    g.runs += 1
    g.tokens = addTokens(g.tokens, r.tokens)
    g.costUsd = sumCost([g.costUsd, r.costUsd])
    g.durationMs = Math.min(g.durationMs + durationOf(r, at), CAP_TOKENS)
    const last = r.endTime ?? at
    if (typeof last === 'number' && Number.isFinite(last)) g.lastRunAt = g.lastRunAt === null ? last : Math.max(g.lastRunAt, last)
  }
  for (const r of runs) {
    add(byRole, r.role, r, {})
    if (r.taskId == null) continue
    const t = tasks.find(x => x.id === r.taskId)
    add(byTask, String(r.taskId), r, { label: t?.label ?? '', title: t?.title ?? '' })
  }
  return { byRole: Object.fromEntries(Object.entries(byRole)), byTask: Object.fromEntries(Object.entries(byTask)) }
}

/**
 * The project's all-time totals: one record a session, the current one included
 * (it is overwritten, never added twice).
 * @param {SessionRecord[]} records
 */
export function allTimeOf(records) {
  return {
    sessions: records.length,
    costUsd: sumCost(records.map(r => r.costUsd)),
    tokens: records.reduce((t, r) => addTokens(t, r.tokens), emptyTokens()),
    runs: cap(records.reduce((n, r) => n + num(r.runs), 0)),
  }
}

/**
 * The session's record over the one stored before for the same session id: a
 * restarted counter (a resume) never takes the totals back.
 * @param {SessionRecord | null | undefined} prev
 * @param {SessionRecord} now
 * @returns {SessionRecord}
 */
export function mergeSessionRecord(prev, now) {
  if (!prev || prev.sessionId !== now.sessionId) return now
  return {
    sessionId: now.sessionId,
    at: now.at,
    costUsd: prev.costUsd == null && now.costUsd == null ? null : Math.max(usd(prev.costUsd) ?? 0, usd(now.costUsd) ?? 0),
    tokens: prev.tokens.total > now.tokens.total ? prev.tokens : now.tokens,
    runs: Math.max(num(prev.runs), num(now.runs)),
  }
}

// ---------- The JSON of /stats.json ----------

/**
 * @param {any} usage a SessionUsage, or null
 * @returns {{ context: { usedTokens: number | null, windowSize: number, percent: number | null } | null, rateLimits: Array<{ name: string, usedPercent: number | null, resetsAt: string | null }> }}
 */
function usageParts(usage) {
  const c = usage?.context
  const window = typeof c?.window === 'number' && Number.isFinite(c.window) && c.window > 0 ? Math.min(c.window, CAP_TOKENS) : 0
  const used = typeof c?.tokens === 'number' && Number.isFinite(c.tokens) ? Math.min(c.tokens, CAP_TOKENS) : null
  const percent =
    typeof c?.percent === 'number' && Number.isFinite(c.percent) ? c.percent : used != null && window ? Math.round((used / window) * 100) : null
  return {
    context: window ? { usedTokens: used, windowSize: window, percent } : null,
    rateLimits: (Array.isArray(usage?.rateLimits) ? usage.rateLimits : [])
      .filter((/** @type {any} */ r) => r && typeof r === 'object') // a null entry is skipped
      .map((/** @type {any} */ r) => ({
        name: typeof r.kind === 'string' && r.kind.trim() ? clip(r.kind, 60) : 'limit',
        usedPercent: typeof r.percentUsed === 'number' && Number.isFinite(r.percentUsed) ? r.percentUsed : null,
        resetsAt: typeof r.resetsAt === 'string' ? clip(r.resetsAt, 60) : null,
      })),
  }
}

/**
 * Everything /stats.json says.
 * @param {{
 *   now: number, project: string, usage: any, model: string | null, effort: string | number | null,
 *   main: Tokens | null, runs: Record<string, Run>, tasks: BoardTask[], records: SessionRecord[],
 * }} input `records` holds the stored sessions of this project, the current one in it.
 */
export function buildStats(input) {
  const { now, project, usage, model, effort, main, runs, tasks, records } = input
  const list = Object.values(runs).sort((a, b) => a.startTime - b.startTime)
  const { byRole, byTask } = aggregate(list, tasks, now)
  const agentTokens = list.reduce((t, r) => addTokens(t, r.tokens), emptyTokens())
  const costUsd = usd(usage?.cost?.usd)
  return {
    available: true,
    updatedAt: now,
    project,
    session: {
      model,
      effort,
      startedAt: typeof usage?.startedAt === 'number' ? usage.startedAt : null,
      costUsd,
      hasUnknownPrice: usage?.cost?.hasUnknownPrice === true,
      ...usageParts(usage),
      tokens: main,
    },
    totals: { tokens: addTokens(main, agentTokens), costUsd },
    agents: list.map(r => {
      const { lastSeen, ...rest } = r
      return { ...rest, durationMs: durationOf(r, now) }
    }),
    byRole,
    byTask,
    allTime: allTimeOf(records),
  }
}

// ---------- The planet server's side ----------

/**
 * Whether a request's token is the run's. Constant time, and nothing passes while
 * the run has no token (or a short one).
 * @param {unknown} provided
 * @param {unknown} expected
 */
export function checkToken(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false
  if (expected.length < 16 || provided.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}

export const MAX_BODY = 1024 * 1024

/**
 * A posted body as stats, or null when it is not a JSON object that says it is
 * available.
 * @param {string} text
 */
export function parsePosted(text) {
  try {
    const v = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) && v.available === true ? v : null
  } catch {
    return null
  }
}
