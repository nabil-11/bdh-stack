// What changed on the board, and when: the events behind the planet's "Recent changes" list.
//
// Three sources, newest first once merged:
//   live         changes this server saw between two reads of tasks.md while it ran (the
//                time is the file's modification time when it was read);
//   uncommitted  `git diff HEAD` of tasks.md: what changed since the last commit (one time
//                for all of them: the file's modification time);
//   git          `git log -p` of tasks.md: each commit's changes, at the commit's time.
// A task is the same task on both sides when its label matches (as written), else its title.
// Its state comes from its mark only ([ ] todo, [~] doing, [x] done), so a change that only
// unblocks another task is not an event. Pure: no I/O here; planet.js runs git and reads files.

import { parse } from './board-model.js'

/** The most events a list keeps. */
export const MAX_CHANGES = 120
/** The most commits read from the history. */
export const MAX_COMMITS = 40

/**
 * @typedef {{ at: number, kind: 'added' | 'removed' | 'status' | 'owner' | 'renamed', label: string, title: string,
 *   owner: string, from?: string, to?: string, group?: string, source: 'live' | 'uncommitted' | 'git', commit?: string, count?: number }} Change
 */

/** @param {{ status: string, doing: boolean }} t */
const stateOf = t => (t.status === 'done' ? 'done' : t.doing ? 'doing' : 'todo')
/** @param {string} s */
const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
/** The title without its leading label, to tell a rename from a new task. @param {{ title: string, label: string }} t */
const rest = t => norm(t.label ? t.title.slice(t.label.length).replace(/^[\s:.\-–]+/, '') : t.title)

/**
 * The changes between two task lists (both from board-model's `parse`).
 * @param {Array<{ label: string, title: string, owner: string, status: string, doing: boolean, group?: string }>} prev
 * @param {Array<{ label: string, title: string, owner: string, status: string, doing: boolean, group?: string }>} next
 * @param {{ at: number, source: Change['source'], commit?: string, groups?: boolean }} meta
 * @returns {Change[]}
 */
export function taskChanges(prev, next, meta) {
  /** @type {Change[]} */
  const out = []
  const used = new Set()
  /** @param {(t: any) => boolean} f */
  const find = f => {
    const hit = prev.find(t => !used.has(t) && f(t))
    if (hit) used.add(hit)
    return hit
  }
  /** @param {any} t @param {Partial<Change>} extra */
  const ev = (t, extra) => {
    /** @type {Change} */
    const c = { at: meta.at, kind: 'added', label: t.label ? t.title.slice(0, t.label.length) : '', title: t.title, owner: t.owner, source: meta.source, ...extra }
    if (meta.commit) c.commit = meta.commit
    if (meta.groups && t.group) c.group = t.group
    out.push(c)
  }
  /** @type {Array<[any, any]>} */
  const pairs = []
  const lone = []
  for (const t of next) {
    const before = (t.label && find(p => p.label === t.label)) || find(p => norm(p.title) === norm(t.title))
    if (before) pairs.push([before, t])
    else lone.push(t)
  }
  // A task whose label stayed but whose text changed was matched above; an unlabelled one whose
  // text changed shows up on both sides: pair those by position when the counts agree (a rename).
  const gone = prev.filter(t => !used.has(t))
  const loneNo = lone.filter(t => !t.label)
  const goneNo = gone.filter(t => !t.label)
  if (loneNo.length && loneNo.length === goneNo.length)
    loneNo.forEach((t, i) => {
      pairs.push([goneNo[i], t])
      used.add(goneNo[i])
    })
  for (const [b, t] of pairs) {
    const from = stateOf(b),
      to = stateOf(t)
    if (from !== to) ev(t, { kind: 'status', from, to })
    if (b.owner !== t.owner) ev(t, { kind: 'owner', from: b.owner, to: t.owner })
    if (rest(b) !== rest(t)) ev(t, { kind: 'renamed', from: b.title })
  }
  for (const t of lone) if (!pairs.some(p => p[1] === t)) ev(t, { kind: 'added', to: stateOf(t) })
  for (const t of prev) if (!used.has(t)) ev(t, { kind: 'removed', from: stateOf(t) })
  return collapse(out)
}

/** More removed (or added) tasks than this at once, a sprint archived or planned, is one event. */
export const COLLAPSE = 4
/** @param {Change[]} list */
function collapse(list) {
  for (const kind of /** @type {const} */ (['removed', 'added'])) {
    const many = list.filter(c => c.kind === kind)
    if (many.length <= COLLAPSE) continue
    const names = many.map(c => c.label || c.title)
    /** @type {Change} */
    const one = { ...many[0], label: '', owner: '', count: many.length, title: `${names.slice(0, 3).join(', ')} and ${many.length - 3} more` }
    delete one.from
    delete one.to
    delete one.group
    list = [...list.filter(c => c.kind !== kind), one]
  }
  return list
}

/** Task lines only, parsed without their groups. @param {string[]} lines */
const tasksOf = lines => parse(lines.join('\n')).tasks

/**
 * Reads unified diff text (from `git diff -U0` or one commit of `git log -p -U0`) into the
 * task lines it removed and added. Other lines (headings, notes, the "Updated:" line) are left out.
 * @param {string} text
 */
export function diffLines(text) {
  /** @type {string[]} */
  const removed = []
  /** @type {string[]} */
  const added = []
  let inHunk = false
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (line.startsWith('@@')) {
      inHunk = true
      continue
    }
    if (line.startsWith('diff --git')) inHunk = false
    if (!inHunk) continue
    if (line.startsWith('-') && !line.startsWith('---')) removed.push(line.slice(1))
    else if (line.startsWith('+') && !line.startsWith('+++')) added.push(line.slice(1))
  }
  return { removed, added }
}

/**
 * The changes of uncommitted work: `git diff -U0 HEAD -- .bdh-stack/tasks.md`.
 * @param {string} text @param {number} at
 */
export function uncommittedChanges(text, at) {
  const { removed, added } = diffLines(text)
  return taskChanges(tasksOf(removed), tasksOf(added), { at, source: 'uncommitted' })
}

/**
 * The changes of each commit in `git log -p -U0 --format=%x1e%h%x09%ct -- .bdh-stack/tasks.md`:
 * a record separator (\x1e), the short hash, a tab and the commit time in seconds, then its diff.
 * @param {string} text
 */
export function gitChanges(text) {
  /** @type {Change[]} */
  const out = []
  for (const rec of String(text ?? '').split('\x1e').slice(1, MAX_COMMITS + 1)) {
    const nl = rec.indexOf('\n')
    const head = (nl < 0 ? rec : rec.slice(0, nl)).trim()
    const m = /^([0-9a-f]{4,40})\t(\d{1,12})$/.exec(head)
    if (!m) continue
    const { removed, added } = diffLines(nl < 0 ? '' : rec.slice(nl + 1))
    out.push(...taskChanges(tasksOf(removed), tasksOf(added), { at: Number(m[2]) * 1000, source: 'git', commit: m[1] }))
  }
  return out
}

/** @param {Change} c */
const keyOf = c => [c.kind, norm(c.label || c.title), c.to ?? '', c.from ?? ''].join('\u0000')

/**
 * One list, newest first, at most MAX_CHANGES: live changes, then uncommitted ones the live
 * list does not already hold, then the history.
 * @param {Change[]} live @param {Change[]} uncommitted @param {Change[]} git
 */
export function mergeChanges(live, uncommitted, git) {
  const seen = new Set(live.map(keyOf))
  const all = [...live, ...uncommitted.filter(c => !seen.has(keyOf(c))), ...git]
  return all
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.at - a.c.at || a.i - b.i)
    .slice(0, MAX_CHANGES)
    .map(x => x.c)
}
