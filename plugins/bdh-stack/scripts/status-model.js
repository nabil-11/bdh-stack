// The text of `/team-status`: the board as a short report, with no model call.
// Pure functions only (no file, process or Node module), so the hooks module can
// import them and `node --test` can reach them. scripts/status.js is the program
// that reads the board, the history and git and prints `formatStatus`.

import { leadingLabel, parse } from './board-model.js'

const MAX_BLOCKED = 5
const MAX_TITLE = 70

/** @param {string} s @param {number} n */
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/** The title without its label, and the label as the board writes it ("S2-05"). @param {{ title: string, label: string }} t */
const labelOf = t => leadingLabel(t.title) || t.label
const nameOf = (/** @type {{ title: string, label: string }} */ t) => clip(t.title.slice(leadingLabel(t.title).length).trim() || t.title, MAX_TITLE)

/** 1234 -> "1.2k", 3400000 -> "3.4M". @param {number} n */
export function formatTokens(n) {
  if (!Number.isFinite(n) || n < 0) return '0'
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`
  return String(Math.round(n))
}

/** 3900000 -> "1h 05m", 250000 -> "4m 10s", 12000 -> "12s". @param {number} ms */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0s'
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

/**
 * The git line from the output of `git status --porcelain=v1 -b`, or null when git
 * could not be run (not installed, not a repository).
 * @param {string | null | undefined} out
 */
export function gitLine(out) {
  if (typeof out !== 'string' || !out.trim()) return 'Git: not available (git is missing or this is not a repository)'
  const lines = out.split(/\r?\n/).filter(l => l.trim() !== '')
  const head = lines[0]?.startsWith('## ') ? (lines.shift() ?? '').slice(3) : ''
  const files = lines.length
  let branch = head.replace(/\.\.\..*$/, '').replace(/ \[.*\]$/, '')
  const gone = /^No commits yet on (.+)$/.exec(branch)
  if (gone) branch = `${gone[1]} (no commits yet)`
  if (/^HEAD \(no branch\)/.test(branch)) branch = 'detached HEAD'
  const track = /\[([^\]]+)\]$/.exec(head)?.[1]
  return `Git: ${branch || 'unknown branch'} · ${files === 0 ? 'clean' : `${files} uncommitted file${files === 1 ? '' : 's'}`}${track ? ` · ${track}` : ''}`
}

/** Dependencies still open, as labels, or the free text it waits on. @param {any} t @param {any[]} all */
function waitsOn(t, all) {
  const open = all.filter(o => t.deps.includes(o.id) && o.status !== 'done').map(labelOf)
  const text = clip(String(t.blockedBy || '').replace(/`/g, '').trim(), 50)
  if (open.length && !t.unlinked) return open.join(', ')
  if (open.length) return `${open.join(', ')}, ${text}`
  return text || 'something not named'
}

/**
 * What the board says, as data: the current sprint (the first one with an open
 * task), its counts, the next ready task and the blocked ones.
 * @param {string} text the board's text
 */
export function summarize(text) {
  const { updated, groups, tasks } = parse(text)
  const count = (/** @type {any[]} */ list) => ({
    total: list.length,
    done: list.filter(t => t.status === 'done').length,
    ready: list.filter(t => t.status === 'ready').length,
    blocked: list.filter(t => t.status === 'blocked').length,
  })
  const open = (/** @type {any} */ g) => g.tasks.some((/** @type {any} */ t) => t.status !== 'done')
  const sprints = groups.filter(g => g.kind === 'sprint' && g.tasks.length)
  const current = sprints.find(open) ?? (sprints.length ? sprints[sprints.length - 1] : undefined) ?? groups.find(open) ?? null
  const scope = current ? current.tasks : tasks
  const next = scope.find(t => t.status === 'ready' && !t.doing) ?? tasks.find(t => t.status === 'ready' && !t.doing && t.group !== current?.name) ?? null
  const blocked = scope.filter(t => t.status === 'blocked')
  return {
    updated,
    tasks,
    group: current ? { name: current.name, goal: current.goal } : null,
    sprint: count(scope),
    board: count(tasks),
    next,
    doing: tasks.find(t => t.doing && t.status !== 'done') ?? null,
    blocked: blocked.slice(0, MAX_BLOCKED).map(t => ({ label: labelOf(t), name: nameOf(t), owner: t.owner, waitsOn: waitsOn(t, tasks) })),
    blockedMore: Math.max(0, blocked.length - MAX_BLOCKED),
  }
}

const pct = (/** @type {number} */ done, /** @type {number} */ total) => (total ? Math.round((done / total) * 100) : 0)

/** The sprint's cost line from the statistics' `byGroup`, or why there is none. @param {any} stats @param {string} group */
export function costLine(stats, group) {
  const g = stats && typeof stats === 'object' ? stats.byGroup?.[group] : null
  if (!g || !g.runs) return `${group} cost: no agent runs recorded for it yet`
  const cost = typeof g.costUsd === 'number' && Number.isFinite(g.costUsd) ? `$${g.costUsd.toFixed(2)}` : 'cost not priced'
  const used = typeof g.tasksWithUsage === 'number' && typeof g.tasks === 'number' ? ` · ${g.tasksWithUsage}/${g.tasks} tasks with usage` : ''
  return `${group} cost: ${cost} · ${formatTokens(g.tokens?.total ?? 0)} tokens · agent time ${formatDuration(g.durationMs)} · ${g.runs} run${g.runs === 1 ? '' : 's'}${used}`
}

/**
 * The whole answer.
 * @param {{ board: string | null, stats?: any, git?: string | null, project?: string }} input
 *   `board` is the board's text, null when there is no board file.
 * @returns {string}
 */
export function formatStatus({ board, stats = null, git = null, project = '' }) {
  const head = `bdh-stack status${project ? ` · ${project}` : ''}`
  const gitText = gitLine(git)
  if (board === null) return [head, 'No board here yet: run /bdh-stack:start <concept> to build the team and plan the first sprint.', gitText].join('\n')
  const s = summarize(board)
  if (s.tasks.length === 0) return [head, 'The board has no tasks yet: run /bdh-stack:team to scan the project and add some.', gitText].join('\n')
  const lines = [head + (s.updated ? ` · board updated ${s.updated}` : '')]
  const doing = s.doing
  lines.push(doing ? `Working on: ${labelOf(doing) ? `${labelOf(doing)} ` : ''}${nameOf(doing)} (${doing.owner})` : `Working on: nothing${s.next ? ` · next: ${labelOf(s.next) || nameOf(s.next)}` : ''}`)
  const name = s.group?.name ?? 'Board'
  lines.push(`${name}${s.group?.goal ? `: ${clip(s.group.goal, 60)}` : ''}`)
  const c = s.sprint
  lines.push(`Progress: ${c.done}/${c.total} done (${pct(c.done, c.total)}%) · ${c.ready} ready · ${c.blocked} blocked` + (s.group ? ` · whole board ${s.board.done}/${s.board.total} (${pct(s.board.done, s.board.total)}%)` : ''))
  if (s.next) {
    const label = labelOf(s.next)
    lines.push(`Next: ${label ? `${label} ` : ''}${nameOf(s.next)} (${s.next.owner})${s.next.group !== s.group?.name && s.group ? ` [${s.next.group}]` : ''}`)
    lines.push(`  run: /bdh-stack:next ${label || nameOf(s.next)}`)
  } else if (c.done === c.total) {
    lines.push('Next: nothing open here. Run /bdh-stack:done, then plan the next sprint with /bdh-stack:team.')
  } else if (c.ready > 0) {
    lines.push('Next: nothing else is ready; finish the task in progress, then run /bdh-stack:done.')
  } else lines.push('Next: nothing is ready; every open task is blocked (below).')
  if (s.blocked.length) {
    lines.push(`Blocked (${c.blocked}):`)
    for (const b of s.blocked) lines.push(`  ${b.label ? `${b.label} ` : ''}${b.name} (${b.owner}) waits on ${b.waitsOn}`)
    if (s.blockedMore) lines.push(`  …and ${s.blockedMore} more`)
  }
  lines.push(stats ? costLine(stats, name) : `${name} cost: no usage statistics yet`)
  lines.push(gitText)
  return lines.join('\n')
}
