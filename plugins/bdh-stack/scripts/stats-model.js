// The planet's statistics as data: a plain ES module with no dependencies, so the
// hooks module (which collects), the planet server (which checks the token and
// serves the result) and `node --test` can all load it.
//
// What goes in is what the hooks API gives (`$.agent.list()`, `$.session.usage()`);
// what comes out is the JSON of GET /stats.json. Costs are Claude Code's /cost
// estimates, not the bill. Times are milliseconds since the epoch.

import { MAX_BOARD_BYTES, diffBoard, labelsIn, labelsNamed, leadingLabel, parse, setTaskStatus } from './board-model.js'

export { MAX_BOARD_BYTES, diffBoard }

/**
 * @typedef {{ input: number, output: number, cacheRead: number, cacheWrite: number, total: number }} Tokens
 * @typedef {{ id: string, type: string, role: string, description: string, model: string | null, effort: string | number | null, status: string, startTime: number, endTime: number | null, tokens: Tokens, costUsd: number | null, taskId: number | null, lastSeen: number, source?: 'live' | 'history', costEstimated?: true, costUnpriced?: true, full?: string }} Run
 * @typedef {{ id: number, label: string, title: string, status?: string, group?: string }} BoardTask
 * @typedef {{ sessionId: string, at: number, costUsd: number | null, tokens: Tokens, runs: number, mainTokens?: Tokens }} SessionRecord
 */

const FINISHED = new Set(['completed', 'failed', 'killed'])
const PREFIX = 'bdh-stack:'
export const MAX_RUNS = 200
// Runs kept per project when past runs are read from Claude Code's history.
export const MAX_HISTORY_RUNS = 2000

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
    return parse(text).tasks.map(t => ({ id: t.id, label: t.label, title: t.title, status: t.status, group: t.group }))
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
    source: 'live',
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

/** The newest `max` (MAX_RUNS) runs of a stored record, as they are. @param {Record<string, Run>} runs @param {number} [max] */
export function keepNewest(runs, max = MAX_RUNS) {
  const all = Object.values(runs && typeof runs === 'object' ? runs : {}).filter(r => r && typeof r === 'object' && r.id != null)
  all.sort((a, b) => (Number(b.startTime) || 0) - (Number(a.startTime) || 0))
  return Object.fromEntries(all.slice(0, max).map(r => [String(r.id), r]))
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
  /** @type {Record<string, any>} */
  const byRole = Object.create(null)
  /** @type {Record<string, any>} */
  const byTask = Object.create(null)
  for (const r of runs) {
    addRun((byRole[r.role] ??= bucket()), r, now ?? r.lastSeen)
    if (r.taskId == null) continue
    const t = tasks.find(x => x.id === r.taskId)
    addRun((byTask[String(r.taskId)] ??= { ...bucket(), label: t?.label ?? '', title: t?.title ?? '' }), r, now ?? r.lastSeen)
  }
  return { byRole: Object.fromEntries(Object.entries(byRole)), byTask: Object.fromEntries(Object.entries(byTask)) }
}

/** An empty total of runs. */
const bucket = () => ({ runs: 0, tokens: emptyTokens(), costUsd: /** @type {number | null} */ (null), durationMs: 0, lastRunAt: /** @type {number | null} */ (null) })

/** One run added to a total. @param {ReturnType<typeof bucket>} g @param {Run} r @param {number} at */
function addRun(g, r, at) {
  g.runs += 1
  g.tokens = addTokens(g.tokens, r.tokens)
  g.costUsd = sumCost([g.costUsd, r.costUsd])
  g.durationMs = Math.min(g.durationMs + durationOf(r, at), CAP_TOKENS)
  const last = r.endTime ?? at
  if (typeof last === 'number' && Number.isFinite(last)) g.lastRunAt = g.lastRunAt === null ? last : Math.max(g.lastRunAt, last)
}

/** A total without its `lastRunAt`. @param {ReturnType<typeof bucket>} g */
const plain = ({ runs, tokens, costUsd, durationMs }) => ({ runs, tokens, costUsd, durationMs })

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
 * What the main conversation used over all stored sessions: the sum of the
 * records that noted it, or null when none did (records from older versions do not).
 * @param {SessionRecord[]} records
 * @returns {{ sessions: number, tokens: Tokens, costUsd: null } | null}
 */
export function allTimeMainOf(records) {
  const known = records.filter(r => r?.mainTokens && typeof r.mainTokens === 'object')
  if (!known.length) return null
  return { sessions: known.length, tokens: known.reduce((t, r) => addTokens(t, r.mainTokens), emptyTokens()), costUsd: null }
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
    ...(prev.mainTokens || now.mainTokens ? { mainTokens: (prev.mainTokens?.total ?? 0) > (now.mainTokens?.total ?? 0) ? prev.mainTokens : now.mainTokens } : {}),
  }
}

// ---------- List prices, for pricing past runs ----------
// A past run has no /cost figure, so it is priced from its tokens at the API's
// list prices. This is an estimate, not the bill (no discount, batch or fast
// mode), and this is the ONLY place prices live.
// USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing
// (Model pricing, base tokens), checked 2026-12-11. Keyed by the model id without
// its date suffix. A model not listed has no price here: its runs get no cost and
// `costUnpriced`, never a guess. The page lists older models too (Opus 4.x and 5,
// Sonnet 4.x and 5, Haiku 4.5, Fable, Mythos): add them here when a project needs them.
// `long` is Haiku 5.5's price for a request whose prompt (input + cache reads +
// cache writes) is over `over` tokens; each request is priced on its own.
export const PRICES_CHECKED = '2026-12-11'
export const PRICES_SOURCE = 'https://platform.claude.com/docs/en/about-claude/pricing'
/** @typedef {{ input: number, output: number, write5m: number, write1h: number, read: number }} Rates */
/** @type {Record<string, Rates & { long?: Rates & { over: number } }>} */
export const PRICES = {
  'claude-opus-5-5': { input: 4, output: 20, write5m: 5, write1h: 8, read: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, write5m: 2.5, write1h: 4, read: 0.1 },
  'claude-haiku-5-5': {
    input: 0.1, output: 0.5, write5m: 0.125, write1h: 0.2, read: 0.01,
    long: { over: 100000, input: 0.5, output: 2.5, write5m: 0.625, write1h: 1, read: 0.05 },
  },
}

/** The price entry of a model id (a date suffix, "-latest" and "[1m]" ignored), or null. @param {unknown} model */
export function priceOf(model) {
  if (typeof model !== 'string') return null
  const id = model.toLowerCase().replace(/\[[^\]]*\]$/, '').replace(/-(latest|\d{8})$/, '')
  return Object.hasOwn(PRICES, id) ? (PRICES[id] ?? null) : null
}

/**
 * The list price of one request in USD, or null when its model has no price.
 * Cache writes split between 5 minutes and 1 hour are priced each at its own
 * rate (`write1h` of `cacheWrite`); without the split all are 5-minute writes.
 * @param {unknown} model
 * @param {{ input?: number, output?: number, cacheRead?: number, cacheWrite?: number, write1h?: number }} t
 * @returns {number | null}
 */
export function priceRequest(model, t) {
  const p = priceOf(model)
  if (!p) return null
  const input = num(t.input)
  const output = num(t.output)
  const read = num(t.cacheRead)
  const write = num(t.cacheWrite)
  const w1h = Math.min(num(t.write1h), write)
  const r = p.long && input + read + write > p.long.over ? p.long : p
  return Math.round(((input * r.input + output * r.output + read * r.read + (write - w1h) * r.write5m + w1h * r.write1h) / 1e6) * 1e9) / 1e9
}

/**
 * The list price of a whole scan, request by request (each at its own model and
 * its own prompt-size tier). `unpriced` is true when a request that used tokens
 * had no price: then the cost is null, never a part of it.
 * @param {ReturnType<typeof newScan>} scan
 * @returns {{ costUsd: number | null, unpriced: boolean }}
 */
export function priceScan(scan) {
  let sum = 0
  let any = false
  for (const [key, u] of scan.usage) {
    if (!USAGE_FIELDS.some(f => (u[f] ?? 0) > 0)) continue
    const c = priceRequest(scan.models.get(key) ?? scan.model, {
      input: u.input_tokens,
      output: u.output_tokens,
      cacheRead: u.cache_read_input_tokens,
      cacheWrite: u.cache_creation_input_tokens,
      write1h: u.cache_write_1h,
    })
    if (c === null) return { costUsd: null, unpriced: true }
    sum += c
    any = true
  }
  return { costUsd: any ? usd(Math.round(sum * 1e9) / 1e9) : null, unpriced: false }
}

/**
 * The list price of tokens known only as totals: one request of the given model,
 * all cache writes at the 5-minute price. A model priced by prompt size cannot be
 * priced from totals, so it stays unpriced.
 * @param {string | null} model
 * @param {Tokens} tokens
 * @returns {{ costUsd: number | null, unpriced: boolean }}
 */
export function priceTotals(model, tokens) {
  if (!(tokens.total > 0)) return { costUsd: null, unpriced: false }
  const p = priceOf(model)
  if (!p || p.long) return { costUsd: null, unpriced: true }
  return { costUsd: usd(priceRequest(model, tokens)), unpriced: false }
}

// ---------- Past runs, from Claude Code's own history ----------
// Claude Code keeps every subagent's transcript on disk
// (~/.claude/projects/<project>/<session>/subagents/agent-<id>.jsonl, and a
// .meta.json beside it). They are read, never written. These functions turn a
// transcript's lines into a run; scripts/history.js does the file work.

/** A fresh reading of one transcript. */
export const newScan = () => ({
  first: /** @type {number | null} */ (null),
  last: /** @type {number | null} */ (null),
  model: /** @type {string | null} */ (null),
  /** @type {Map<string, Record<string, number>>} */
  usage: new Map(),
  /** The model of each message, by the same key as `usage`. @type {Map<string, string>} */
  models: new Map(),
})

const STAMP = /"timestamp":"([^"\\]{10,40})"/
const USAGE_FIELDS = ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']

/**
 * Takes one line of a transcript into a scan: its time, and for an assistant
 * message its model and usage. The same message appears in several lines (one for
 * each block of its content), so usage is kept once by message id (else request id),
 * the largest reading of each count.
 * @param {ReturnType<typeof newScan>} scan
 * @param {string} line
 */
export function scanLine(scan, line) {
  if (!line) return
  const at = STAMP.exec(line)?.[1]
  if (at) {
    const t = Date.parse(at)
    if (Number.isFinite(t)) {
      scan.first = scan.first === null ? t : Math.min(scan.first, t)
      scan.last = scan.last === null ? t : Math.max(scan.last, t)
    }
  }
  if (!line.includes('"usage"') || !line.includes('"assistant"')) return
  let o
  try {
    o = JSON.parse(line)
  } catch {
    return
  }
  const m = o?.type === 'assistant' ? o.message : null
  if (!m || typeof m !== 'object' || !m.usage || typeof m.usage !== 'object') return
  if (typeof m.model === 'string' && m.model && !m.model.startsWith('<')) scan.model = m.model.slice(0, 80)
  const key = String(m.id ?? o.requestId ?? o.uuid ?? scan.usage.size)
  const seen = scan.usage.get(key) ?? {}
  for (const f of USAGE_FIELDS) seen[f] = Math.max(seen[f] ?? 0, num(m.usage[f]))
  // How much of the cache writes were 1-hour ones (the rest are 5-minute), when the message says.
  seen.cache_write_1h = Math.max(seen.cache_write_1h ?? 0, num(m.usage.cache_creation?.ephemeral_1h_input_tokens))
  scan.usage.set(key, seen)
  if (typeof m.model === 'string' && m.model && !m.model.startsWith('<')) scan.models.set(key, m.model.slice(0, 80))
}

/**
 * The run of one past agent: its meta file (parsed) and what its transcript showed.
 * Its cost is the list-price estimate of its tokens (`costEstimated: true`): request
 * by request when the scan holds them, else from the totals and the scan's model (or
 * `scan.cost`, a `priceScan` result, when the reader worked it out). A model with
 * no price gives null and `costUnpriced: true`.
 * @param {string} id the agent's id, "a0434c2b7ed737e67"
 * @param {any} meta the .meta.json
 * @param {ReturnType<typeof newScan> | { first: number | null, last: number | null, model: string | null, tokens: Tokens, cost?: { costUsd: number | null, unpriced: boolean } }} scan
 * @param {BoardTask[]} tasks
 * @param {number} fallbackTime the time to use when the transcript has none (the file's own)
 * @returns {Run}
 */
export function historyRun(id, meta, scan, tasks, fallbackTime) {
  const m = meta && typeof meta === 'object' ? meta : {}
  const tokens = 'tokens' in scan ? scan.tokens : tokensOfUsage([...scan.usage.values()])
  const full = clip(m.description, 4000)
  const type = clip(m.agentType ?? 'unknown', MAX_DESCRIPTION) || 'unknown'
  const start = scan.first ?? fallbackTime
  const end = scan.last ?? start
  const effort = typeof m.effort === 'string' || typeof m.effort === 'number' ? m.effort : null
  const modelId = scan.model ?? (typeof m.model === 'string' && m.model ? m.model.slice(0, 80) : null)
  const price = 'tokens' in scan ? (scan.cost ?? priceTotals(modelId, tokens)) : priceScan(scan)
  return {
    id: String(id),
    type,
    role: roleOf(type),
    description: full.slice(0, MAX_DESCRIPTION),
    model: modelId,
    effort,
    status: m.stoppedByUser === true ? 'killed' : m.finished === true ? 'completed' : 'unfinished',
    startTime: start,
    endTime: end,
    tokens,
    costUsd: price.costUsd,
    ...(price.costUsd !== null ? { costEstimated: true } : price.unpriced ? { costUnpriced: true } : {}),
    taskId: matchTask(full, tasks)?.id ?? null,
    lastSeen: end,
    source: 'history',
    // The text the task was matched from stays with the run until it is re-matched.
    ...(full.length > MAX_DESCRIPTION ? { full } : {}),
  }
}

/**
 * The live runs over the history's, by agent id. A run both know keeps the live
 * reading (a field it lacks is filled from the history); the rest come as they are.
 * Merging the same history again changes nothing. The newest MAX_HISTORY_RUNS stay.
 * @param {Record<string, Run>} live
 * @param {Record<string, Run> | Run[]} history
 * @returns {Record<string, Run>}
 */
export function mergeRuns(live, history) {
  /** @type {Record<string, Run>} */
  const out = Object.create(null)
  for (const h of Array.isArray(history) ? history : Object.values(history ?? {})) {
    if (h && h.id != null) out[String(h.id)] = { ...h, source: 'history' }
  }
  for (const [id, r] of Object.entries(live ?? {})) {
    const h = Object.hasOwn(out, id) ? out[id] : undefined
    out[id] = { ...r, source: 'live', model: r.model ?? h?.model ?? null, effort: r.effort ?? h?.effort ?? null, taskId: r.taskId ?? h?.taskId ?? null }
  }
  return keepNewest(out, MAX_HISTORY_RUNS)
}

// ---------- Where each run belongs: a task, a sprint's overhead, or nothing ----------

const SPRINT_RE = /\bsprint\s*#?(\d{1,3})\b|(?<![a-z0-9#_-])s(\d{1,3})(?![a-z0-9_]|-\d)/i
const SPRINT_CODE_RE = /\b[Ss]print\s+([A-Za-z][A-Za-z0-9]{0,5})\b|(?<![A-Za-z0-9-])([A-Z][A-Z0-9]{0,5})\s+(?:plan|planning|review|retro|kickoff)\b/

/**
 * The sprint a description names ("Plan Sprint 4: ...", "Sprint 4 review", "S4
 * planning"), as the board group's name ("Sprint 4"), when the board has that
 * group and the description names no board task label. Else null.
 * @param {string} description
 * @param {BoardTask[]} tasks
 * @returns {string | null}
 */
export function sprintOf(description, tasks) {
  const d = String(description ?? '')
  const onBoard = new Set(tasks.map(t => String(t.label || '').toLowerCase()).filter(Boolean))
  if (labelsIn(d).some(l => onBoard.has(l))) return null
  const has = (/** @type {string} */ name) => tasks.some(t => (t.group ?? GROUP) === name)
  const m = SPRINT_RE.exec(d)
  if (m) {
    const name = `Sprint ${Number(m[1] ?? m[2])}`
    if (has(name)) return name
  }
  // A sprint named by a code: "Sprint RD ...", "sprint RD", "RD plan", "RD review".
  const c = SPRINT_CODE_RE.exec(d)
  const code = c ? (c[1] ?? c[2] ?? '').toUpperCase() : ''
  return code && has(`Sprint ${code}`) ? `Sprint ${code}` : null
}

const GROUP = 'Tasks'

export const MAX_LABELS = 10

/**
 * The board labels a text names (ranges included), as the board writes them
 * ("S3-02"), and the groups each is in.
 * @param {string} text
 * @param {BoardTask[]} tasks
 * @returns {{ labels: string[], groups: Set<string>[] }}
 */
function namedOnBoard(text, tasks) {
  const lower = labelsNamed(text, tasks.map(t => String(t.label || '').toLowerCase()))
  return {
    labels: lower.map(l => {
      const t = tasks.find(x => String(x.label || '').toLowerCase() === l)
      return (t && leadingLabel(t.title)) || l
    }),
    groups: lower.map(l => new Set(tasks.filter(t => String(t.label || '').toLowerCase() === l).map(t => t.group ?? GROUP))),
  }
}

/**
 * Where a run's cost goes, and how sure that is (`scope`), with the board labels
 * its description named (`labels`, at most MAX_LABELS):
 * - its board task: scope 'task';
 * - else, when it names board labels that all belong to one group (a range counts
 *   as naming every label in it), that group's overhead: scope 'sprint';
 * - else the sprint its description names with no task label: scope 'sprint';
 * - else nowhere: scope 'unmatched'. Labels spread over several groups stay here.
 * Nothing is ever split between tasks.
 * @param {Run} run
 * @param {BoardTask[]} tasks
 * @returns {{ kind: 'task', task: BoardTask, scope: 'task', labels: string[] } | { kind: 'sprint', group: string, scope: 'sprint', labels: string[] } | { kind: 'unmatched', scope: 'unmatched', labels: string[] }}
 */
export function classifyRun(run, tasks) {
  const text = run.full ?? run.description
  const named = namedOnBoard(text, tasks)
  const labels = named.labels.slice(0, MAX_LABELS)
  const task = run.taskId == null ? undefined : tasks.find(t => t.id === run.taskId)
  if (task) return { kind: 'task', task, scope: 'task', labels }
  if (named.groups.length) {
    // The groups every named label is in; exactly one means the labels share a group.
    const shared = [...(named.groups[0] ?? [])].filter(g => named.groups.every(set => set.has(g)))
    if (shared.length === 1) return { kind: 'sprint', group: shared[0] ?? GROUP, scope: 'sprint', labels }
    return { kind: 'unmatched', scope: 'unmatched', labels }
  }
  const group = sprintOf(text, tasks)
  return group ? { kind: 'sprint', group, scope: 'sprint', labels } : { kind: 'unmatched', scope: 'unmatched', labels }
}

/**
 * The board tasks a sprint-scope run names, in `group`: each label it names
 * (ranges included) gives the one task of the group with that label (else the
 * only one still open). The run is shown on each of them; its cost is not split.
 * @param {Run} run
 * @param {BoardTask[]} tasks
 * @param {string} group
 * @returns {BoardTask[]}
 */
export function sharedTasks(run, tasks, group) {
  const inGroup = tasks.filter(t => (t.group ?? GROUP) === group)
  const out = []
  for (const l of labelsNamed(run.full ?? run.description, inGroup.map(t => String(t.label || '').toLowerCase()))) {
    const t = pick(inGroup.filter(x => String(x.label || '').toLowerCase() === l))
    if (t && !out.includes(t)) out.push(t)
  }
  return out
}

/** @param {Tokens} a @param {Tokens} b @returns {Tokens} a minus b, never below zero */
const subTokens = (a, b) => ({
  input: Math.max(0, a.input - b.input),
  output: Math.max(0, a.output - b.output),
  cacheRead: Math.max(0, a.cacheRead - b.cacheRead),
  cacheWrite: Math.max(0, a.cacheWrite - b.cacheWrite),
  total: Math.max(0, a.total - b.total),
})

/**
 * The totals that follow from the runs and the board: by role, by task, by group
 * (a group's tasks' runs and its sprint overhead), the overhead (sprint runs, runs
 * matching nothing, the main conversation), and how many tasks have any usage.
 * @param {Run[]} list
 * @param {BoardTask[]} tasks
 * @param {number} now
 * @param {{ main: Tokens | null, sessionTotal: Tokens | null, sessionCostUsd: number | null, allTimeMain: ReturnType<typeof allTimeMainOf> }} session
 */
export function derive(list, tasks, now, session) {
  const { byRole, byTask } = aggregate(list, tasks, now)
  /** @type {Record<string, ReturnType<typeof bucket> & { tasks: number, tasksWithUsage: number }>} */
  const groups = Object.create(null)
  for (const t of tasks) {
    const g = (groups[t.group ?? GROUP] ??= { ...bucket(), tasks: 0, tasksWithUsage: 0 })
    g.tasks += 1
  }
  /** @type {Record<string, ReturnType<typeof bucket>>} */
  const sprints = Object.create(null)
  const unmatched = bucket()
  /** @type {Record<string, ReturnType<typeof bucket> & { labels: string[] }>} */
  const shared = Object.create(null)
  const used = new Set()
  for (const r of list) {
    const c = classifyRun(r, tasks)
    if (c.kind === 'task') {
      used.add(c.task.id)
      addRun(/** @type {any} */ (groups[c.task.group ?? GROUP]), r, now)
    } else if (c.kind === 'sprint') {
      addRun((sprints[c.group] ??= bucket()), r, now)
      addRun(/** @type {any} */ (groups[c.group]), r, now)
      for (const t of sharedTasks(r, tasks, c.group)) {
        const s = (shared[String(t.id)] ??= { ...bucket(), labels: /** @type {string[]} */ ([]) })
        addRun(s, r, now)
        for (const l of c.labels) if (!s.labels.includes(l) && s.labels.length < MAX_LABELS) s.labels.push(l)
      }
    } else addRun(unmatched, r, now)
  }
  for (const t of tasks) if (used.has(t.id)) /** @type {any} */ (groups[t.group ?? GROUP]).tasksWithUsage += 1
  const live = list.filter(r => r.source !== 'history')
  const liveTokens = live.reduce((t, r) => addTokens(t, r.tokens), emptyTokens())
  const liveCost = sumCost(live.map(r => r.costUsd))
  const main = session.main ?? emptyTokens()
  return {
    byRole,
    byTask,
    // Runs that named several tasks of one sprint ("AX-01..AX-04 server tasks"): each
    // named task shows them, while their cost stays in the sprint's overhead.
    sharedByTask: Object.fromEntries(Object.entries(shared)),
    byGroup: Object.fromEntries(
      Object.entries(groups).map(([name, g]) => [name, { tasks: g.tasks, tasksWithUsage: g.tasksWithUsage, ...plain(g) }]),
    ),
    coverage: { tasks: tasks.length, tasksWithUsage: used.size },
    overhead: {
      bySprint: Object.fromEntries(Object.entries(sprints).map(([name, g]) => [name, plain(g)])),
      unmatched: plain(unmatched),
      mainChat: {
        // The session's tokens without its agents' (never below zero); the hooks
        // note the main conversation's own tokens, so this is what they noted.
        tokens: session.sessionTotal ? subTokens(session.sessionTotal, liveTokens) : main,
        costUsd: session.sessionCostUsd == null ? null : Math.max(0, session.sessionCostUsd - (liveCost ?? 0)),
        allTime: session.allTimeMain,
      },
    },
  }
}

/** A run as /stats.json shows it: no `lastSeen`, no kept text, with its duration, source, scope and labels. @param {Run} r @param {number} now @param {BoardTask[]} tasks */
const publicRun = (r, now, tasks) => {
  const { lastSeen, full, ...rest } = r
  const { scope, labels } = classifyRun(r, tasks)
  return { ...rest, source: r.source === 'history' ? 'history' : 'live', scope, labels, durationMs: durationOf(r, now) }
}

/**
 * Stats from the module with the past runs of the history added. The live
 * runs (`source: 'live'`) come from the stats, the history's from `history`; the
 * sections that depend on the runs are worked out again, over the board's `tasks`.
 * What is about the session (its tokens, cost, all-time) is kept as it came.
 * @param {any} stats
 * @param {Run[]} history
 * @param {BoardTask[]} tasks
 * @returns {any}
 */
export function withHistory(stats, history, tasks) {
  if (!stats || typeof stats !== 'object' || stats.available !== true) return stats
  const now = typeof stats.updatedAt === 'number' ? stats.updatedAt : Date.now()
  /** @type {Record<string, Run>} */
  const live = Object.create(null)
  for (const a of Array.isArray(stats.agents) ? stats.agents : []) {
    if (!a || a.id == null || a.source === 'history') continue
    const { durationMs, scope, labels, ...r } = a
    live[String(a.id)] = { ...r, lastSeen: typeof a.endTime === 'number' ? a.endTime : now }
  }
  const list = Object.values(mergeRuns(live, history)).sort((a, b) => a.startTime - b.startTime)
  const mc = stats.overhead?.mainChat
  return {
    ...stats,
    agents: list.map(r => publicRun(r, now, tasks)),
    ...derive(list, tasks, now, {
      main: stats.session?.tokens ?? null,
      sessionTotal: stats.totals?.tokens ?? null,
      sessionCostUsd: usd(stats.session?.costUsd),
      allTimeMain: mc?.allTime ?? null,
    }),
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
    agents: list.map(r => publicRun(r, now, tasks)),
    ...derive(list, tasks, now, {
      main,
      sessionTotal: addTokens(main, agentTokens),
      sessionCostUsd: costUsd,
      allTimeMain: allTimeMainOf(records),
    }),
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

// ---------- Notifications (pure: the hooks module shows the toast) ----------

/** @param {Record<string, Run> | Run[] | null | undefined} runs @returns {Run[]} */
const runList = runs => (Array.isArray(runs) ? runs : runs && typeof runs === 'object' ? Object.values(runs) : [])

/**
 * The runs that finished between two looks: not finished (or not listed) before,
 * completed or failed now. History runs never count; `prev` null (the first look)
 * gives none. Each is `{ id, label, description, role, durationMs, tokens, status }`
 * with the task label written in the description ('' when none) and the total tokens.
 * @param {Record<string, Run> | Run[] | null | undefined} prev
 * @param {Record<string, Run> | Run[] | null | undefined} next
 */
export function finishedRuns(prev, next) {
  if (!prev || !next) return []
  const before = new Map(runList(prev).map(r => [r.id, r]))
  return runList(next)
    .filter(r => r && r.source !== 'history' && (r.status === 'completed' || r.status === 'failed'))
    .filter(r => {
      const was = before.get(r.id)
      return !was || (was.status !== 'completed' && was.status !== 'failed')
    })
    .map(r => ({
      id: r.id,
      label: leadingLabel(r.description) || (labelsIn(r.description)[0] ?? '').toUpperCase(),
      description: r.description,
      role: r.role,
      durationMs: durationOf(r, r.lastSeen),
      tokens: r.tokens?.total ?? 0,
      status: r.status,
    }))
}

/** @param {number} ms */
const clock = ms => {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

/** @param {number} n */
const short = n => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))

const SHOWN = 2
const TOAST_MAX = 120

/** One clean line: control characters and line breaks become a space. @param {unknown} v */
const oneLine = v => (v == null ? '' : String(v)).replace(/[\x00-\x1f\x7f\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim()

/** "A, B +1": the first names, then how many more. @param {string[]} names */
const names = names => (names.length > SHOWN ? `${names.slice(0, SHOWN).join(', ')} +${names.length - SHOWN} more` : names.join(', '))

/**
 * One batched toast line for the board's events and the finished runs, or null
 * when there is nothing to say. Order: sprint finished, runs done, ready, blocked.
 * Names are task labels (else a short title); more than two become "+N more". Under
 * about 120 characters: the run's time and tokens are dropped first, then the end is cut.
 * @param {ReadonlyArray<import('./board-model.js').BoardEvent>} events
 * @param {ReadonlyArray<ReturnType<typeof finishedRuns>[number]>} runs
 * @returns {string | null}
 */
export function toastText(events, runs) {
  const ev = Array.isArray(events) ? events : []
  const rs = Array.isArray(runs) ? runs : []
  /** @param {any} e */
  const nameOf = e => oneLine(e.label) || oneLine(e.title).slice(0, 24) || 'task'
  const sprints = ev.filter(e => e.kind === 'sprint-done').map(e => oneLine(/** @type {any} */ (e).group) || 'Sprint')
  const ready = ev.filter(e => e.kind === 'ready').map(nameOf)
  const blocked = ev.filter(e => e.kind === 'blocked').map(nameOf)
  /** @param {boolean} detail */
  const build = detail => {
    /** @type {string[]} */
    const parts = []
    if (sprints.length) parts.push(`${names(sprints)} finished`)
    const done = rs.filter(r => r.status !== 'failed')
    const failed = rs.filter(r => r.status === 'failed')
    /** @param {typeof rs} list @param {string} word */
    const runPart = (list, word) => {
      const one = list[0]
      if (!one) return
      if (list.length === 1 && detail) {
        const who = [oneLine(one.label), oneLine(one.role)].filter(Boolean).join(' ') || oneLine(one.description).slice(0, 24) || 'agent'
        parts.push(`${word}: ${who} · ${clock(one.durationMs)}${one.tokens > 0 ? ` · ${short(one.tokens)} tokens` : ''}`)
      } else parts.push(`${word}: ${names(list.map(r => oneLine(r.label) || oneLine(r.role) || oneLine(r.description).slice(0, 24) || 'agent'))}`)
    }
    runPart(done, 'Done')
    runPart(failed, 'Failed')
    if (ready.length) parts.push(`Ready: ${names(ready)}`)
    if (blocked.length) parts.push(`Blocked: ${names(blocked)}`)
    return parts.join(' · ')
  }
  const full = build(true)
  if (!full) return null
  const text = full.length <= TOAST_MAX ? full : build(false)
  return text.length <= TOAST_MAX ? text : `${text.slice(0, TOAST_MAX - 1)}…`
}

// ---------- Notifications: batching, cooldown and the off switch (pure) ----------

const SEEN_MS = 60000 // the same task+kind or run is not told twice within this
const TOAST_EVERY_MS = 10000 // at most one toast per this
const PENDING_MAX = 20 // events and runs kept for the next allowed toast

/**
 * The 1-based line of `Notifications: off` in project.md (any case, an optional
 * list mark before it), or 0 when there is none. Lines inside a fenced code block
 * and a leading BOM are ignored.
 * @param {unknown} text
 */
export function notificationsOffLine(text) {
  if (typeof text !== 'string') return 0
  let fenced = false
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (/^[ \t]*(```|~~~)/.test(line)) fenced = !fenced
    else if (!fenced && /^[ \t>*-]*notifications[ \t]*:[ \t]*off[ \t\r]*$/i.test(line)) return i + 1
  }
  return 0
}

/**
 * Whether notifications are on, and why: the project.md line (its number), the
 * environment variable BDH_NOTIFY (0, false, off, no), or the default (on).
 * @param {unknown} projectMd
 * @param {unknown} env the value of BDH_NOTIFY
 * @returns {{ on: boolean, why: 'project' | 'env' | 'default', line: number, env: string }}
 */
export function notifyState(projectMd, env) {
  const line = notificationsOffLine(projectMd)
  const e = String(env ?? '').trim()
  if (line > 0) return { on: false, why: 'project', line, env: e }
  if (/^(0|false|off|no)$/i.test(e)) return { on: false, why: 'env', line: 0, env: e }
  return { on: true, why: 'default', line: 0, env: e }
}

const NOTES_MAX = 5 // notifications kept for the pane and /team-notify
const NOTE_TEXT_MAX = 300

/**
 * The time of day, HH:MM, in the machine's own time zone ('--:--' for a bad time).
 * @param {unknown} ms
 */
export function clockHm(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '--:--'
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return '--:--'
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * The stored notes as a clean list (newest first, at most 5): drops anything that
 * is not `{ at: number, text: string }`.
 * @param {unknown} raw
 * @returns {{ at: number, text: string }[]}
 */
export function cleanNotes(raw) {
  if (!Array.isArray(raw)) return []
  /** @type {{ at: number, text: string }[]} */
  const out = []
  for (const n of raw) {
    if (!n || typeof n !== 'object') continue
    const at = /** @type {any} */ (n).at
    const text = oneLine(/** @type {any} */ (n).text).slice(0, NOTE_TEXT_MAX)
    if (typeof at === 'number' && Number.isFinite(at) && text) out.push({ at, text })
    if (out.length >= NOTES_MAX) break
  }
  return out
}

/**
 * The list with a new note first; only the newest 5 stay. Empty text adds nothing.
 * @param {unknown} list
 * @param {number} at
 * @param {unknown} text
 */
export function addNote(list, at, text) {
  const t = oneLine(text).slice(0, NOTE_TEXT_MAX)
  const old = cleanNotes(list)
  return t && typeof at === 'number' && Number.isFinite(at) ? [{ at, text: t }, ...old].slice(0, NOTES_MAX) : old
}

/**
 * One line per note, newest first: `HH:MM text`.
 * @param {unknown} list
 */
export function noteLines(list) {
  return cleanNotes(list).map(n => `${clockHm(n.at)} ${n.text}`)
}

/**
 * The text of /team-notify: on or off and why, whether the collector looks, the
 * last notifications, and what the test toast did.
 * @param {{
 *   state: ReturnType<typeof notifyState>,
 *   notes?: unknown,
 *   collector: string,
 *   toast: string,
 * }} r
 */
export function notifyReport(r) {
  const s = r.state
  const why = s.why === 'project' ? ` (.bdh-stack/project.md line ${s.line}: "Notifications: off")` : s.why === 'env' ? ` (BDH_NOTIFY=${s.env})` : ' (default: no off switch set)'
  const lines = [`Notifications: ${s.on ? 'on' : 'off'}${why}`, `Collector: ${r.collector}`]
  const notes = noteLines(r.notes)
  lines.push(notes.length ? 'Last notifications, newest first:' : 'Last notifications: none yet since this module loaded')
  for (const n of notes) lines.push(`  ${n}`)
  lines.push(`Test toast: ${r.toast}`)
  return lines.join('\n')
}

/**
 * Remembers the last board and runs, and says what to toast on each look. The
 * first look only stores (silent). `tick` returns the text to show now, or null.
 * It never throws. Events seen in the last 60 s are dropped; what is not shown
 * yet (a toast was less than 10 s ago) waits, up to 20 each. With `on` false
 * nothing waits and nothing is shown, but the looks are still stored.
 * @param {{ now?: () => number }} [options]
 */
export function createNotifier(options = {}) {
  const clockNow = options.now ?? Date.now
  /** @type {ReturnType<typeof parse> | null} */
  let board = null
  let boardText = ''
  /** @type {Record<string, Run> | null} */
  let prevRuns = null
  /** @type {Map<string, number>} */
  const seen = new Map()
  /** @type {import('./board-model.js').BoardEvent[]} */
  let events = []
  /** @type {ReturnType<typeof finishedRuns>} */
  let done = []
  let lastToast = -Infinity

  /** @param {{ board?: string | null, runs?: Record<string, Run> | null, on?: boolean, at?: number }} look */
  function tick(look) {
    try {
      const at = typeof look.at === 'number' ? look.at : clockNow()
      // An empty or failed read of the board changes nothing.
      const text = typeof look.board === 'string' && look.board.trim() ? look.board : null
      const nextBoard = text === null ? board : text === boardText && board ? board : parse(text)
      if (text !== null) boardText = text
      const nextRuns = look.runs && typeof look.runs === 'object' ? Object.fromEntries(Object.entries(look.runs).map(([k, r]) => [k, { ...r }])) : prevRuns
      const first = board === null && prevRuns === null
      const newEvents = first || !board || !nextBoard ? [] : diffBoard(board, nextBoard)
      const newRuns = first ? [] : finishedRuns(prevRuns, nextRuns)
      board = nextBoard
      prevRuns = nextRuns
      // A clock that went back: forget the cooldown and the seen marks from the future.
      if (at < lastToast) lastToast = -Infinity
      for (const [k, t] of seen) if (at - t >= SEEN_MS || t > at) seen.delete(k)
      if (!look.on) {
        events = []
        done = []
        return null
      }
      /** @param {string} key */
      const fresh = key => {
        if (seen.has(key)) return false
        seen.set(key, at)
        return true
      }
      for (const e of newEvents) if (fresh(e.kind === 'sprint-done' ? `sprint-done:${e.group}` : `${e.kind}:${e.id}`)) events.push(e)
      for (const r of newRuns) if (fresh(`run:${r.id}`)) done.push(r)
      events = events.slice(-PENDING_MAX)
      done = done.slice(-PENDING_MAX)
      // A negative time is not a real clock reading: keep what waits for the next look.
      if ((!events.length && !done.length) || at < 0 || at - lastToast < TOAST_EVERY_MS) return null
      const shown = toastText(events, done)
      events = []
      done = []
      lastToast = at
      return shown
    } catch {
      return null
    }
  }
  return { tick }
}

// ---------- Board sync: a task's mark follows its agent (pure) ----------
//
// The board used to move only when the main session remembered to edit it, and a
// long session forgets: a task stayed "working" after its agent had finished. The
// hooks module now moves the mark itself, on what it sees happen to a run:
//   - a run for a task starts:        [ ] becomes [~]
//   - that run completes, and no other run on the task is still going: [ ] or [~] becomes [x]
//   - a run that failed or was stopped moves nothing (the task stays working, and the
//     planet says its agents have finished, with a Mark done button).
// Only a change seen between two readings moves a mark, so a task reopened by hand
// is never ticked again by an old run. A done task is never touched. A run moves a
// task only when it names it (its label, or a range of labels for a shared run; else
// a clear title match) and is the owner's run: a reviewer (QA on the designer's task)
// moves nothing. Off with a line `Board sync: off` in project.md, or BDH_BOARD_SYNC=0.

// Agent types that may do any role's task: specialists, and agents with no role.
const ANY_ROLE = new Set(['maker', 'general-purpose', 'unknown', 'claude', 'fork', 'teammate'])

/** @param {string} role @param {string} owner */
const ownersRun = (role, owner) => !owner || owner === 'unassigned' || role === owner || ANY_ROLE.has(role)

/**
 * The board tasks a run names: every label of a shared run ("AX-01..AX-04"), else
 * the one task its description clearly names.
 * @param {Run} run
 * @param {ReturnType<typeof parse>['tasks']} tasks
 */
function tasksNamed(run, tasks) {
  const text = run.full ?? run.description
  const labels = labelsNamed(text, tasks.map(t => String(t.label || '').toLowerCase()))
  if (labels.length > 1) {
    const out = []
    for (const l of labels) {
      const t = pick(tasks.filter(x => String(x.label || '').toLowerCase() === l))
      if (t) out.push(t)
    }
    return /** @type {typeof tasks} */ (out)
  }
  const one = matchTask(text, tasks)
  return one ? [/** @type {(typeof tasks)[number]} */ (one)] : []
}

const going = (/** @type {Run | undefined} */ r) => !!r && !FINISHED.has(r.status)

/**
 * What the runs' changes since the last reading do to the board: the marks to set,
 * each with the line and rev it was read at. Never throws.
 * @param {Record<string, Run>} prev the runs at the last reading
 * @param {Record<string, Run>} next the runs now
 * @param {string} text the board as it is now
 * @returns {Array<{ label: string, title: string, line: number, rev: string, status: 'doing' | 'done', by: string }>}
 */
export function boardMoves(prev, next, text) {
  try {
    const tasks = parse(text).tasks
    if (!tasks.length) return []
    const all = Object.values(next ?? {})
    /** @type {Map<number, { status: 'doing' | 'done', by: string }>} */
    const want = new Map()
    for (const run of all) {
      if (run.source === 'history') continue
      const before = prev && Object.hasOwn(prev, run.id) ? prev[run.id] : undefined
      const started = going(run) && !before
      const completed = run.status === 'completed' && (!before || going(before))
      if (!started && !completed) continue
      for (const t of tasksNamed(run, tasks)) {
        if (!ownersRun(run.role, t.owner)) continue
        if (completed) {
          // Another run on the task still going keeps it working.
          if (all.some(o => o.id !== run.id && going(o) && tasksNamed(o, tasks).includes(t))) continue
          if (t.status !== 'done') want.set(t.id, { status: 'done', by: run.role })
        } else if (t.status !== 'done' && !t.doing && !want.has(t.id)) want.set(t.id, { status: 'doing', by: run.role })
      }
    }
    return tasks
      .filter(t => want.has(t.id))
      .map(t => {
        const w = /** @type {{ status: 'doing' | 'done', by: string }} */ (want.get(t.id))
        return { label: t.label, title: t.title, line: t.line, rev: t.rev, status: w.status, by: w.by }
      })
  } catch {
    return []
  }
}

/**
 * The board with the moves applied, and the ones that went in. A line that changed
 * since it was read is left as it is.
 * @param {string} text
 * @param {ReturnType<typeof boardMoves>} moves
 */
export function applyBoardMoves(text, moves) {
  let out = String(text ?? '')
  /** @type {typeof moves} */
  const done = []
  for (const m of moves) {
    const r = setTaskStatus(out, m.line, m.rev, m.status)
    if (r.ok && r.text !== out) {
      out = r.text
      done.push(m)
    }
  }
  return { text: out, moves: done }
}

/**
 * The 1-based line of `Board sync: off` in project.md, or 0 (as notificationsOffLine).
 * @param {unknown} text
 */
export function boardSyncOffLine(text) {
  if (typeof text !== 'string') return 0
  let fenced = false
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (/^[ \t]*(```|~~~)/.test(line)) fenced = !fenced
    else if (!fenced && /^[ \t>*-]*board[ \t]+sync[ \t]*:[ \t]*off[ \t\r]*$/i.test(line)) return i + 1
  }
  return 0
}

/** Whether the board follows the runs: off by project.md or by BDH_BOARD_SYNC=0. @param {unknown} projectMd @param {unknown} env */
export const boardSyncOn = (projectMd, env) => boardSyncOffLine(projectMd) === 0 && !/^(0|false|off|no)$/i.test(String(env ?? '').trim())

