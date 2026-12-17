// The team board (.bdh-stack/tasks.md) as data: a plain ES module with no
// dependencies, so the planet page, its server, the hooks module and `node --test`
// can load it.

/**
 * @typedef {'ready' | 'blocked' | 'done'} Status
 * @typedef {{ id: number, label: string, title: string, owner: string, blockedBy: string, group: string, status: Status, deps: number[], unlinked: boolean, doing: boolean, line: number, rev: string, evidence: string }} Task
 * @typedef {{ name: string, goal: string, kind: 'sprint' | 'backlog' | 'other', at: number, tasks: Task[] }} Group
 */

// Longest line read; the board is a small hand-kept list.
export const MAX_LINE = 4000
// Largest board file read, by the planet server and the hooks module.
export const MAX_BOARD_BYTES = 1024 * 1024

const NOT_BLOCKED = new Set(['', 'nothing', 'none', 'n/a', 'na', '-', '—', 'no'])

// A task line is "title — owner: x — evidence: y — blocked by: z", and may carry
// other fields ("— files: ...", "— notes: ..."). Split before any " — name:" (up
// to three words); only owner, evidence and blocked by are kept.
const FIELD_SPLIT = /\s(?:—|–|--)\s(?=[a-z][a-z-]*(?: [a-z-]+){0,2}:)/i

// "designer, then qa" is the designer's task: the first role word, hyphens kept.
/** @param {string} value */
export function ownerOf(value) {
  const v = value.toLowerCase().replace(/`/g, '').replace(/^\s*team[\s_]lead\b/, 'team-lead')
  return /[a-z][a-z0-9_-]*/.exec(v)?.[0].replace(/[-_]+$/, '') || 'unassigned'
}

/**
 * Reads the board's text into groups and tasks.
 * @param {string} text
 * @returns {{ updated: string, groups: Group[], tasks: Task[] }}
 */
export function parse(text) {
  /** @type {Group[]} */
  const groups = []
  /** @type {Task[]} */
  const tasks = []
  let updated = ''
  /** @type {Group | null} */
  let current = null
  // A leading BOM (some editors add one) must not hide the first heading.
  const body = String(text ?? '').replace(/^\uFEFF/, '')
  const rows = body.split(/\r\n|\r|\n/)
  for (let row = 0; row < rows.length; row++) {
    const raw = rows[row] ?? ''
    // A line this long is not a board line; skipping it also keeps every pattern below linear.
    if (raw.length > MAX_LINE) continue
    // Captures are greedy on a line already trimmed at its end, then trimmed again:
    // a lazy capture followed by \s*$ is quadratic on a long run of spaces.
    const line = raw.trimEnd()
    const heading = /^##\s+(.+)$/.exec(line)
    if (heading) {
      const name = (heading[1] ?? '').trim()
      // "Sprint 4: goal", and a sprint named by a code, "Sprint RC: goal" (capitals and digits, up to 6).
      const sprint = /^sprint\s+(\d+)\s*[:\-—–]?\s*(.*)$/i.exec(name) ?? /^[Ss]print\s+([A-Z][A-Z0-9]{0,5})(?:\s*[:\-—–]\s*(.*))?$/.exec(name)
      current = sprint
        ? { name: `Sprint ${sprint[1] ?? ''}`, goal: (sprint[2] ?? '').trim(), kind: 'sprint', at: row + 1, tasks: [] }
        : { name, goal: '', kind: /^backlog$/i.test(name) ? 'backlog' : 'other', at: row + 1, tasks: [] }
      groups.push(current)
      continue
    }
    const up = /^updated:\s*(.*)$/i.exec(line)
    if (up && !current) {
      updated = (up[1] ?? '').trim()
      continue
    }
    const item = /^\s*[-*]\s+\[([ xX~])\]\s+(.*)$/.exec(line)
    if (!item) continue
    if (!current) {
      current = { name: 'Tasks', goal: '', kind: 'other', at: 0, tasks: [] }
      groups.push(current)
    }
    const parts = (item[2] ?? '').trim().split(FIELD_SPLIT)
    let owner = 'unassigned'
    let blockedBy = ''
    let evidence = ''
    for (const part of parts.slice(1)) {
      const field = /^([a-z][a-z -]*?):\s*([\s\S]*)$/i.exec(part)
      if (!field) continue
      const key = (field[1] ?? '').toLowerCase()
      const value = (field[2] ?? '').trim()
      if (key === 'owner') owner = ownerOf(value)
      if (key === 'blocked by') blockedBy = value
      if (key === 'evidence') evidence = value
    }
    // [ ] open, [x] done, [~] in progress: open (ready or blocked as ever) and `doing`.
    const done = item[1] !== ' ' && item[1] !== '~'
    const title = (parts[0] ?? '').trim()
    /** @type {Task} */
    const task = {
      id: tasks.length + 1,
      label: labelOf(title),
      title,
      owner,
      blockedBy,
      group: current.name,
      // Settled below, once the tasks a "blocked by" names are known.
      status: done ? 'done' : 'blocked',
      deps: [],
      unlinked: false,
      doing: item[1] === '~',
      line: row + 1,
      rev: lineRev(raw),
      evidence,
    }
    current.tasks.push(task)
    tasks.push(task)
  }
  regroup(groups)
  link(tasks)
  settle(tasks)
  return { updated, groups, tasks }
}

/**
 * The sprint group a label names: "s5-03" is "Sprint 5" (or "Sprint S5"), "ps-09" is
 * "Sprint PS", the same codes nextLabel() writes. Empty when the label names none.
 * @param {string} label lower-case
 * @param {Set<string>} sprints the names of the sprint groups on the board
 * @returns {string[]} the sprint names it may belong to, best first
 */
function sprintsNamed(label, sprints) {
  const code = /^([a-z][a-z0-9]{0,5})-\d{1,4}/.exec(label)?.[1]
  if (!code) return []
  const num = /^s(\d{1,4})$/.exec(code)?.[1]
  const names = [num ? `Sprint ${num}` : '', `Sprint ${code.toUpperCase()}`]
  return names.filter(n => n && sprints.has(n))
}

// A labelled task sits in the sprint its label names ("PS-09" in "Sprint PS"), even
// when it was written under another heading (another sprint, the backlog, any group):
// its `group` and its place in that group's `tasks` follow. Without such a sprint on
// the board it stays where it is. The task's `line` is untouched: every writer finds
// a task by its line, never by its group.
/** @param {Group[]} groups */
function regroup(groups) {
  const byName = new Map(groups.filter(g => g.kind === 'sprint').map(g => [g.name, g]))
  if (byName.size === 0) return
  const names = new Set(byName.keys())
  /** @type {Array<[Task, Group]>} */
  const moves = []
  for (const g of groups) {
    for (const t of g.tasks) {
      const named = t.label ? sprintsNamed(t.label, names) : []
      const to = named.includes(g.name) ? undefined : byName.get(named[0] ?? '')
      if (to) moves.push([t, to])
    }
  }
  if (moves.length === 0) return
  const gone = new Set(moves.map(m => m[0]))
  for (const g of groups) g.tasks = g.tasks.filter(t => !gone.has(t))
  for (const [t, to] of moves) {
    t.group = to.name
    to.tasks.push(t)
  }
  for (const [, to] of moves) to.tasks.sort((x, y) => x.line - y.line)
}

// ---------- Task labels: "T12", "S4-01", "BE-3", "#12" ----------

// A task's label is the leading token of its title: one to four capital letters
// with an optional hyphen, then digits, then more digits after a hyphen and a
// lower-case letter at the end ("T12", "S4-20", "BE-3", "S2-05b"), or "#12". Always
// at least one digit and at most 8 characters, so an ordinary word is never a
// label. A lower-case "t12" counts too (older boards).
const LEAD = /^(?:#\d{1,6}|[A-Z]{1,4}-?\d{1,4}(?:-\d{1,4})?[a-z]?|[Tt]\d{1,6})(?![A-Za-z0-9_]|-\d)/
export const MAX_LABEL = 8

/** The label a title starts with as written ("S4-20"), or ''. @param {string} title */
export function leadingLabel(title) {
  const m = LEAD.exec(String(title ?? ''))
  return m && m[0].length <= MAX_LABEL ? m[0] : ''
}

/** The label of a title, lower-case ("s4-20"), or ''. @param {string} title */
export const labelOf = title => leadingLabel(title).toLowerCase()

// The same shape inside free text (already lower-case), at word bounds.
const REF = '#\\d{1,6}|[a-z]{1,4}-?\\d{1,4}(?:-\\d{1,4})?[a-z]?'
const REF_TAIL = '(?![a-z0-9_]|-\\d)'
const REF_START = '(?<![a-z0-9#_-])'

/**
 * Every label named in a text, lower-case, each once, in order. "S4-20" in
 * "start S4-20, then S4-21." gives two; "S4-200" or "xS4-20" give none.
 * @param {string} text
 * @returns {string[]}
 */
export function labelsIn(text) {
  const out = new Set()
  const re = new RegExp(`${REF_START}(${REF})${REF_TAIL}`, 'g')
  for (const m of String(text ?? '').toLowerCase().matchAll(re)) {
    const l = m[1] ?? ''
    if (l.length <= MAX_LABEL) out.add(l)
  }
  return [...out]
}

/**
 * Every board label a text names, in order, each once: the labels written out
 * and, for a range ("S1-01..S1-05", "S4-21 to S4-24"), every board label between
 * its ends with the same prefix. Only labels in `boardLabels` (lower-case) count.
 * @param {string} text
 * @param {Iterable<string>} boardLabels
 * @returns {string[]}
 */
export function labelsNamed(text, boardLabels) {
  const board = [...new Set(boardLabels)].filter(Boolean)
  const known = new Set(board)
  const out = new Set()
  const t = String(text ?? '').toLowerCase()
  const re = new RegExp(`${REF_START}(${REF})(?:\\s*(?:\\.{2,}|…|–|—|\\bto\\b|\\bthrough\\b)\\s*(${REF}|\\d{1,4}))?${REF_TAIL}`, 'g')
  for (const m of t.matchAll(re)) {
    const from = m[1] ?? ''
    const to = m[2]
    if (from.length > MAX_LABEL) continue
    if (known.has(from)) out.add(from)
    const a = split(from)
    const b = to === undefined ? null : /^\d+$/.test(to) ? (a ? { prefix: a.prefix, n: Number(to) } : null) : split(to)
    if (a && b && a.prefix === b.prefix && a.n <= b.n && b.n - a.n <= 200) {
      for (const l of board) {
        const x = split(l)
        if (x && x.prefix === a.prefix && x.n >= a.n && x.n <= b.n) out.add(l)
      }
    } else if (to !== undefined && !/^\d+$/.test(to) && to.length <= MAX_LABEL && known.has(to)) out.add(to)
  }
  return [...out]
}

/** "s4-21" is { prefix: 's4-', n: 21 }; null when it ends in no number. @param {string} label */
const split = label => {
  const m = /^(.*?)(\d{1,6})[a-z]?$/.exec(label)
  return m ? { prefix: m[1] ?? '', n: Number(m[2]) } : null
}

// "blocked by" is free text. Link it to tasks where it names them: labels
// ("T1 and T2", "S4-01, S4-02", a range "S4-21..S4-24"), or a phrase that a
// task's title contains ("the clean install test"). A label is looked up in the
// task's own group first, then across the board when only one task has it;
// anything else stays text, with no arc on the planet. A task's `unlinked` says
// that some part of its text ("T9" that no task has, "legal sign-off") linked to
// nothing.
/** @param {Task[]} tasks */
export function link(tasks) {
  for (const t of tasks) {
    t.deps = []
    t.unlinked = false
    const by = t.blockedBy.toLowerCase().replace(/`/g, '')
    if (NOT_BLOCKED.has(by.replace(/[.!,;]+$/, '').trim())) continue
    const ids = new Set()
    /** Adds the task a label names; false when it names none (or none but this task). @param {string} label */
    const resolve = label => {
      if (!label) return false
      const same = tasks.filter(o => o !== t && o.label === label && o.group === t.group)
      if (same.length === 1) return ids.add(same[0]?.id), true
      if (same.length > 1) return false
      const all = tasks.filter(o => o.label === label)
      if (all.length === 1 && all[0] !== t) return ids.add(all[0]?.id), true
      return false
    }
    const re = new RegExp(
      `${REF_START}(${REF})(?:\\s*(?:\\.{2,}|…|–|—|\\bto\\b|\\bthrough\\b)\\s*(${REF}|\\d{1,4})|\\s*-\\s*(?=[a-z#])(${REF}))?${REF_TAIL}`,
      'g',
    )
    for (const piece of by.split(/,|;|\band\b/)) {
      // Each piece is linked whole or not at all: its labels must all resolve and
      // nothing but connecting words may be left once they are taken out.
      let rest = piece
      let missed = false
      for (const m of piece.matchAll(re)) {
        const from = m[1] ?? ''
        const to = m[2] ?? m[3]
        const a = split(from)
        const b = to === undefined ? null : /^\d+$/.test(to) ? (a ? { prefix: a.prefix, n: Number(to) } : null) : split(to)
        let ok = false
        if (a && b && a.prefix === b.prefix && a.n <= b.n && b.n - a.n <= 200) {
          // A range: every label of the board between the two ends, same prefix.
          const labels = new Set(tasks.map(o => o.label).filter(l => l && split(l)?.prefix === a.prefix && (split(l)?.n ?? -1) >= a.n && (split(l)?.n ?? -1) <= b.n))
          for (const l of labels) ok = resolve(l) || ok
        } else {
          ok = resolve(from)
          // A second label that does not make a range ("T1 - T9" across prefixes) stands alone.
          if (to !== undefined && !/^\d+$/.test(to)) ok = resolve(to) && ok
        }
        if (ok) {
          rest = rest.replace(m[0], ' ')
        } else missed = true
      }
      const phrase = piece.trim().replace(/^(the|a|an)\s+/, '').replace(/[.!]+$/, '')
      const task = phrase.length < 10 ? undefined : tasks.find(o => o !== t && o.title.toLowerCase().replace(/`/g, '').includes(phrase))
      if (task) {
        ids.add(task.id)
        continue
      }
      // What is left of the piece, without connecting words and punctuation.
      const left = rest.replace(/\b(?:and|or|plus|both|all|of|the|a|an|then|once|after|when|is|are|done|finished|complete|completed|merged)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '')
      if (missed || left) t.unlinked = true
    }
    t.deps = [...ids]
  }
}

// A task's status once its links are known. Done stays done. Otherwise:
// no "blocked by" text (or "nothing") is ready; text that links to tasks blocks
// until every linked task is done; free text that links to nothing blocks, as it
// always did. Text that links in part counts its unlinked parts as open.
/** @param {Task[]} tasks */
export function settle(tasks) {
  const wasDone = new Set(tasks.filter(t => t.status === 'done').map(t => t.id))
  for (const t of tasks) {
    if (wasDone.has(t.id)) continue
    const free = NOT_BLOCKED.has(t.blockedBy.toLowerCase().replace(/[.!,;]+$/, '').trim())
    if (free) t.status = 'ready'
    else if (t.deps.length === 0) t.status = 'blocked'
    else t.status = t.unlinked || t.deps.some(d => !wasDone.has(d)) ? 'blocked' : 'ready'
  }
}

// ---------- Changes between two reads of the board ----------

/**
 * @typedef {{ kind: 'ready' | 'blocked', id: number, label: string, title: string, group: string }
 *   | { kind: 'sprint-done', group: string, total: number }} BoardEvent
 */

/**
 * What changed for the team between two parsed boards (the output of `parse`).
 * `ready`: a task that was not ready is ready now (a freed one, a reopened one, or
 * a new one that starts ready). `blocked`: a task that was not blocked now is.
 * `sprint-done`: every task of a sprint is done and was not before. Done tasks,
 * edits, and new tasks that are already done or blocked give nothing. No `prev`
 * (the first read) gives nothing. Tasks are matched by label (as written, kept in
 * order when it repeats), else by title text; leftover unlabelled tasks of a group
 * pair by position when both sides have the same number (a rename). Pure: no I/O.
 * @param {{ tasks: Task[], groups?: Group[] } | null | undefined} prev
 * @param {{ tasks: Task[], groups?: Group[] } | null | undefined} next
 * @returns {BoardEvent[]}
 */
export function diffBoard(prev, next) {
  if (!prev || !next || !Array.isArray(prev.tasks) || !Array.isArray(next.tasks)) return []
  /** @param {string} s */
  const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  /** @param {Map<string, Task[]>} m @param {string} k @param {Task} t */
  const push = (m, k, t) => {
    const l = m.get(k)
    if (l) l.push(t)
    else m.set(k, [t])
  }
  /** @type {Map<string, Task[]>} */
  const byLabel = new Map()
  /** @type {Map<string, Task[]>} */
  const byTitle = new Map()
  for (const t of prev.tasks) {
    if (t.label) push(byLabel, t.label, t)
    push(byTitle, norm(t.title), t)
  }
  const used = new Set()
  /** @param {Map<string, Task[]>} m @param {string} k */
  const take = (m, k) => {
    const hit = m.get(k)?.find(t => !used.has(t))
    if (hit) used.add(hit)
    return hit
  }
  /** @type {BoardEvent[]} */
  const ready = []
  /** @type {BoardEvent[]} */
  const blocked = []
  /** @type {Map<Task, Task | undefined>} */
  const match = new Map()
  for (const t of next.tasks) match.set(t, (t.label ? take(byLabel, t.label) : undefined) ?? take(byTitle, norm(t.title)))
  // An unlabelled task that was renamed: when a group has as many leftover unlabelled
  // tasks on each side, pair them by position so the rename is not a new task.
  /** @type {Map<string, Task[]>} */
  const lostNext = new Map()
  /** @type {Map<string, Task[]>} */
  const lostPrev = new Map()
  for (const t of next.tasks) if (!t.label && !match.get(t)) push(lostNext, String(t.group), t)
  for (const t of prev.tasks) if (!t.label && !used.has(t)) push(lostPrev, String(t.group), t)
  for (const [g, list] of lostNext) {
    const old = lostPrev.get(g)
    if (old && old.length === list.length) list.forEach((t, i) => match.set(t, old[i]))
  }
  for (const t of next.tasks) {
    const before = match.get(t)
    const info = { id: t.id, label: leadingLabel(t.title), title: t.title, group: t.group }
    if (t.status === 'ready' && before?.status !== 'ready') ready.push({ kind: 'ready', ...info })
    else if (t.status === 'blocked' && before && before.status !== 'blocked') blocked.push({ kind: 'blocked', ...info })
  }
  /** @type {BoardEvent[]} */
  const sprints = []
  /** @param {{ tasks: Task[] }} b @param {string} name */
  const groupTasks = (b, name) => b.tasks.filter(t => t.group === name)
  for (const g of next.groups ?? []) {
    if (g.kind !== 'sprint' || g.tasks.length === 0 || !g.tasks.every(t => t.status === 'done')) continue
    const was = groupTasks(prev, g.name)
    if (was.length > 0 && !was.every(t => t.status === 'done')) sprints.push({ kind: 'sprint-done', group: g.name, total: g.tasks.length })
  }
  return [...sprints, ...ready, ...blocked]
}

// ---------- Changing the board file: edit, delete, restore ----------
//
// These work on the file's text and give the new text back; they read and write
// no file. Only the line asked for changes: every other byte (line endings,
// a BOM, other lines) stays as it was. A line is named by its number (1-based, as
// `parse` counts) and its `rev`, so a line that changed since it was read is
// refused ("changed") instead of overwritten.

// sha1 written out here because the hooks module may import nothing but its own
// files, so `node:crypto` is not an option. It only tells a changed line from an
// unchanged one; it guards nothing secret.
/** @param {Uint8Array} bytes */
function sha1(bytes) {
  const words = new Uint32Array((((bytes.length + 8) >> 6) + 1) * 16)
  bytes.forEach((b, i) => {
    words[i >> 2] = (words[i >> 2] ?? 0) | (b << (24 - (i % 4) * 8))
  })
  words[bytes.length >> 2] = (words[bytes.length >> 2] ?? 0) | (0x80 << (24 - (bytes.length % 4) * 8))
  words[words.length - 1] = (bytes.length * 8) >>> 0
  words[words.length - 2] = Math.floor(bytes.length / 0x20000000)
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]
  const w = new Uint32Array(80)
  /** @param {number} x @param {number} n */
  const rol = (x, n) => (x << n) | (x >>> (32 - n))
  for (let at = 0; at < words.length; at += 16) {
    for (let i = 0; i < 80; i++) w[i] = i < 16 ? (words[at + i] ?? 0) : rol((w[i - 3] ?? 0) ^ (w[i - 8] ?? 0) ^ (w[i - 14] ?? 0) ^ (w[i - 16] ?? 0), 1)
    let [a, b, c, d, e] = h
    for (let i = 0; i < 80; i++) {
      const [f, k] =
        i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6]
      const t = (rol(a, 5) + f + e + k + (w[i] ?? 0)) >>> 0
      e = d
      d = c
      c = rol(b, 30)
      b = a
      a = t
    }
    ;[a, b, c, d, e].forEach((v, i) => {
      h[i] = ((h[i] ?? 0) + v) >>> 0
    })
  }
  return h.map(v => v.toString(16).padStart(8, '0')).join('')
}

/** The first 8 hex digits of the sha1 of a raw line, without its line ending or a BOM. @param {string} raw */
export function lineRev(raw) {
  return sha1(new TextEncoder().encode(String(raw ?? ''))).slice(0, 8)
}

const TASK_LINE = /^(\s*[-*]\s+\[[ xX~]\]\s+)(.*)$/
const FIELD_SPLIT_ALL = new RegExp(FIELD_SPLIT.source, 'gi')
const MAX_TITLE = 200
const MAX_OWNER = 40
// What may not sit in a title or a restored line: line breaks and other control
// characters (a tab is fine).
const CONTROL = /[\u0000-\u0008\u000a-\u001f\u007f\u0085\u2028\u2029]/

/**
 * A file's text as lines, the line endings between them and a BOM, so it can be
 * put back together exactly. `eols[i]` follows `lines[i]`; a file that ends with a
 * line ending has an empty last line.
 * @param {string} text
 */
function splitText(text) {
  const t = String(text ?? '')
  const bom = t.startsWith('\uFEFF') ? '\uFEFF' : ''
  const pieces = t.slice(bom.length).split(/(\r\n|\r|\n)/)
  return {
    bom,
    lines: pieces.filter((_p, i) => i % 2 === 0),
    eols: pieces.filter((_p, i) => i % 2 === 1),
  }
}

/**
 * Puts lines in at `at`, each followed by the line ending of its neighbour, so the
 * file's own endings (even mixed ones) are kept.
 * @param {{ lines: string[], eols: string[] }} f
 * @param {number} at
 * @param {string[]} items
 */
function insertLines(f, at, items) {
  const eol = f.eols[Math.min(at, f.eols.length - 1)] ?? f.eols[0] ?? '\n'
  f.lines.splice(at, 0, ...items)
  f.eols.splice(at, 0, ...items.map(() => eol))
}

/**
 * Takes a line out with its line ending; the last line has none after it, so the
 * one before it gives up its own.
 * @param {{ lines: string[], eols: string[] }} f
 * @param {number} at
 */
function removeLine(f, at) {
  f.lines.splice(at, 1)
  f.eols.splice(at < f.eols.length ? at : at - 1, 1)
}

/** @param {{ bom: string, lines: string[], eols: string[] }} f */
function joinText(f) {
  return f.bom + f.lines.map((l, i) => l + (f.eols[i] ?? '')).join('')
}

/**
 * A task line cut the way `parse` cuts it: what comes before the fields (mark and
 * spaces), the title, then each field with the " — " that leads it. Joined again
 * it is the line.
 * @param {string} raw
 * @returns {{ head: string, title: string, fields: { sep: string, text: string }[], tail: string } | null}
 */
function cutTaskLine(raw) {
  const trimmed = raw.trimEnd()
  const item = TASK_LINE.exec(trimmed)
  if (!item) return null
  const rest = item[2] ?? ''
  const cuts = [...rest.matchAll(FIELD_SPLIT_ALL)]
  const first = cuts[0]
  const title = first ? rest.slice(0, first.index) : rest
  const fields = cuts.map((m, i) => ({ sep: m[0], text: rest.slice(m.index + m[0].length, cuts[i + 1]?.index ?? rest.length) }))
  return { head: item[1] ?? '', title, fields, tail: raw.slice(trimmed.length) }
}

/** @param {NonNullable<ReturnType<typeof cutTaskLine>>} c */
const pasteTaskLine = c => c.head + c.title + c.fields.map(f => f.sep + f.text).join('') + c.tail

/** A new title is one line, 1-200 characters, and carries no " — name:" that would read as a field. @param {unknown} title */
function validTitle(title) {
  return typeof title === 'string' && title.trim().length > 0 && title.trim().length <= MAX_TITLE && !CONTROL.test(title) && !new RegExp(FIELD_SPLIT.source, 'i').test(` ${title} `)
}

/** @param {unknown} owner */
const validOwner = owner => typeof owner === 'string' && owner.length <= MAX_OWNER && /^[a-z][a-z0-9:-]*$/.test(owner)

/**
 * Finds the task line a request names, checking its rev.
 * @param {string[]} lines
 * @param {unknown} line
 * @param {unknown} rev
 * @returns {{ ok: true, raw: string, at: number } | { ok: false, error: 'bad-body' | 'no-task' | 'changed' }}
 */
function findTask(lines, line, rev) {
  if (typeof line !== 'number' || !Number.isInteger(line) || line < 1 || typeof rev !== 'string' || !/^[0-9a-f]{8}$/.test(rev)) return { ok: false, error: 'bad-body' }
  const raw = lines[line - 1]
  if (raw === undefined || raw.length > MAX_LINE || !TASK_LINE.test(raw.trimEnd())) return { ok: false, error: 'no-task' }
  if (lineRev(raw) !== rev) return { ok: false, error: 'changed' }
  return { ok: true, raw, at: line - 1 }
}

/**
 * Changes the title and/or the owner of one task line. The title is the text after
 * the label ("S4-01 "), or the whole text when there is no label. The mark, label,
 * evidence, blocked by, other fields and line endings stay. An owner that the line
 * does not have yet is added right after the title.
 * @param {string} text the board file's text
 * @param {number} line
 * @param {string} rev
 * @param {{ title?: unknown, owner?: unknown }} change
 * @returns {{ ok: true, text: string, raw: string } | { ok: false, error: 'bad-body' | 'bad-title' | 'bad-owner' | 'no-task' | 'changed' }}
 */
export function editTaskLine(text, line, rev, change) {
  const { title, owner } = change ?? {}
  if (title === undefined && owner === undefined) return { ok: false, error: 'bad-body' }
  if (title !== undefined && !validTitle(title)) return { ok: false, error: 'bad-title' }
  if (owner !== undefined && !validOwner(owner)) return { ok: false, error: 'bad-owner' }
  const file = splitText(text)
  const found = findTask(file.lines, line, rev)
  if (!found.ok) return found
  const cut = cutTaskLine(found.raw)
  if (!cut) return { ok: false, error: 'no-task' }
  let expectFields = cut.fields.length
  if (typeof title === 'string') {
    const label = leadingLabel(cut.title)
    const gap = label ? /^\s*/.exec(cut.title.slice(label.length))?.[0] || ' ' : ''
    cut.title = label + gap + title.trim()
  }
  /** The text of the owner field that was set, to find it again below. */
  let ownerText = ''
  if (typeof owner === 'string') {
    let at = -1
    cut.fields.forEach((f, i) => {
      if (/^owner\s*:/i.test(f.text)) at = i
    })
    const old = at >= 0 ? /^([a-z][a-z -]*?:)(\s*)/i.exec(cut.fields[at]?.text ?? '') : null
    ownerText = `${old?.[1] ?? 'owner:'}${old?.[2] || ' '}${owner}`
    if (at >= 0) cut.fields[at] = { sep: cut.fields[at]?.sep ?? ' — ', text: ownerText }
    else {
      cut.fields.unshift({ sep: ' — ', text: ownerText })
      expectFields++
    }
  }
  const next = pasteTaskLine(cut)
  // Belt and braces: cut the new line again. It must still be one task whose title and
  // fields are exactly what was set, or the title smuggled in something.
  const again = cutTaskLine(next)
  const ok =
    next.length <= MAX_LINE &&
    again !== null &&
    again.title === cut.title &&
    again.fields.length === expectFields &&
    again.fields.every((f, i) => f.text === cut.fields[i]?.text)
  if (!ok) return { ok: false, error: typeof title === 'string' ? 'bad-title' : 'bad-owner' }
  file.lines[found.at] = next
  return { ok: true, text: joinText(file), raw: next }
}

/**
 * Removes one task line (and its line ending). Answers the line as it was, the
 * task's label and title, and the labels of the other open tasks that still name
 * it in "blocked by" (what the deletion leaves dangling; a task with no label is
 * named by its title).
 * @param {string} text
 * @param {number} line
 * @param {string} rev
 * @returns {{ ok: true, text: string, raw: string, removed: { label: string, title: string }, dangling: string[] } | { ok: false, error: 'bad-body' | 'no-task' | 'changed' }}
 */
export function deleteTaskLine(text, line, rev) {
  const file = splitText(text)
  const found = findTask(file.lines, line, rev)
  if (!found.ok) return found
  const model = parse(text)
  const gone = model.tasks.find(t => t.line === line)
  if (!gone) return { ok: false, error: 'no-task' }
  const dangling = gone.label
    ? model.tasks.filter(t => t !== gone && t.status !== 'done' && labelsNamed(t.blockedBy, [gone.label]).includes(gone.label)).map(t => t.label || t.title)
    : []
  removeLine(file, found.at)
  return { ok: true, text: joinText(file), raw: found.raw, removed: { label: gone.label, title: gone.title }, dangling }
}

/** A line fit to put back: one task line, at most 600 characters. @param {unknown} raw */
export const isRestorable = raw => typeof raw === 'string' && raw.length <= 600 && /^[ \t]{0,8}[-*][ \t]+\[[ xX~]\]\s+\S/.test(raw) && !CONTROL.test(raw)

/**
 * Puts a deleted line back before line `line` (the end of the file when that is
 * past it). A line that is already in the file is not added twice.
 * @param {string} text
 * @param {number} line
 * @param {unknown} raw
 * @returns {{ ok: true, text: string } | { ok: false, error: 'bad-body' }}
 */
export function restoreTaskLine(text, line, raw) {
  if (typeof line !== 'number' || !Number.isInteger(line) || line < 1 || !isRestorable(raw)) return { ok: false, error: 'bad-body' }
  const file = splitText(text)
  if (file.lines.includes(/** @type {string} */ (raw))) return { ok: true, text: String(text) }
  // A file that ends with a line ending has an empty last line: stay before it.
  const end = file.lines.at(-1) === '' ? file.lines.length - 1 : file.lines.length
  const at = Math.min(line - 1, end)
  insertLines(file, at, [/** @type {string} */ (raw)])
  return { ok: true, text: joinText(file) }
}

// ---------- Status and new tasks ----------

const MARKS = { todo: ' ', doing: '~', done: 'x' }
const MAX_BLOCKED = 120
const ADDED_EVIDENCE = 'added in the planet window'

/**
 * Sets the mark of one task line: todo is [ ], doing [~], done [x]. Everything else
 * on the line stays; a line that already has the mark (a [X] for done too) is left
 * as it is.
 * @param {string} text
 * @param {number} line
 * @param {string} rev
 * @param {unknown} status
 * @returns {{ ok: true, text: string, raw: string } | { ok: false, error: 'bad-body' | 'bad-status' | 'no-task' | 'changed' }}
 */
export function setTaskStatus(text, line, rev, status) {
  if (typeof status !== 'string' || !Object.hasOwn(MARKS, status)) return { ok: false, error: 'bad-status' }
  const file = splitText(text)
  const found = findTask(file.lines, line, rev)
  if (!found.ok) return found
  const cut = cutTaskLine(found.raw)
  if (!cut) return { ok: false, error: 'no-task' }
  const mark = MARKS[/** @type {'todo' | 'doing' | 'done'} */ (status)]
  const now = /\[([ xX~])\]/.exec(cut.head)?.[1] ?? ' '
  if (now === mark || (mark === 'x' && now === 'X')) return { ok: true, text: String(text), raw: found.raw }
  cut.head = cut.head.replace(/\[[ xX~]\]/, `[${mark}]`)
  const next = pasteTaskLine(cut)
  file.lines[found.at] = next
  return { ok: true, text: joinText(file), raw: next }
}

/**
 * The label the next task of a sprint group gets: "S5-11" when the highest label of
 * "Sprint 5" is S5-10 (two digits at least); '' for any other group.
 * @param {string} group the group's name
 * @param {Array<{ label: string }>} tasks the tasks of that group
 */
export function nextLabel(group, tasks) {
  const sprint = /^Sprint (\d{1,4})$/.exec(group)
  const code = sprint ? '' : (/^Sprint ([A-Z][A-Z0-9]{0,5})$/.exec(group)?.[1] ?? '')
  if (!sprint && !code) return ''
  const prefix = sprint ? `S${sprint[1]}` : code
  const re = new RegExp(`^${prefix.toLowerCase()}-(\\d{1,4})`, 'i')
  let max = 0
  for (const t of tasks) max = Math.max(max, Number(re.exec(t.label)?.[1] ?? 0))
  return `${prefix}-${String(max + 1).padStart(2, '0')}`
}

/** A text for one field of a new line: one line, filled, up to `max` characters, no " — name:" in it. @param {unknown} v @param {number} max */
const validField = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max && !CONTROL.test(v) && !new RegExp(FIELD_SPLIT.source, 'i').test(` ${v} `)

/**
 * Adds a task as the last task line of a group (named as parse names it). A sprint
 * gets the next label, the backlog none. The line is
 * "- [ ] <label> <title> — owner: <owner> — evidence: added in the planet window — blocked by: <blockedBy or nothing>".
 * @param {string} text
 * @param {{ group?: unknown, title?: unknown, owner?: unknown, blockedBy?: unknown }} change
 * @returns {{ ok: true, text: string, raw: string, line: number } | { ok: false, error: 'bad-body' | 'bad-title' | 'bad-owner' | 'bad-blocked' | 'no-group' }}
 */
export function addTaskLine(text, change) {
  const { group, title, owner, blockedBy } = change ?? {}
  if (typeof group !== 'string') return { ok: false, error: 'bad-body' }
  if (!validTitle(title)) return { ok: false, error: 'bad-title' }
  if (!validOwner(owner)) return { ok: false, error: 'bad-owner' }
  const blocked = blockedBy === undefined || blockedBy === null || (typeof blockedBy === 'string' && blockedBy.trim() === '') ? 'nothing' : blockedBy
  if (!validField(blocked, MAX_BLOCKED)) return { ok: false, error: 'bad-blocked' }
  const model = parse(text)
  // A title that starts with a sprint-style label ("S5-01 dup") would give the line two
  // labels; one that starts with a label the board already has would copy it. Other
  // leading words ("MP3 player", "Q4 plan", "T2 fix") are ordinary titles.
  const lead = leadingLabel(/** @type {string} */ (title).trim())
  if (lead && (/^S\d+-\d+\b/i.test(lead) || model.tasks.some(t => t.label === lead.toLowerCase()))) return { ok: false, error: 'bad-title' }
  const g = model.groups.find(x => x.name === group)
  if (!g) return { ok: false, error: 'no-group' }
  const file = splitText(text)
  const label = nextLabel(g.name, g.tasks)
  const raw = `- [ ] ${label ? label + ' ' : ''}${/** @type {string} */ (title).trim()} — owner: ${owner} — evidence: ${ADDED_EVIDENCE} — blocked by: ${/** @type {string} */ (blocked).trim()}`
  if (raw.length > MAX_LINE) return { ok: false, error: 'bad-title' }
  // After the group's last task; in a group with none, after its heading (and the blank line under it).
  // The tasks written under its own heading, whatever group they now display in: a
  // task regrouped here from another heading lives elsewhere in the file, and one
  // regrouped away from here still sits above the new line.
  const end = model.groups.filter(x => x.at > g.at).reduce((m, x) => Math.min(m, x.at), Infinity)
  const own = model.tasks.filter(t => t.line > g.at && t.line < end)
  let at = own.length ? Math.max(...own.map(t => t.line)) : g.at
  if (!own.length && file.lines[at] === '') at++
  insertLines(file, at, [raw])
  const next = joinText(file)
  // Belt and braces: the new line must read back as one open task, in the group (or in the sprint its label names).
  const added = parse(next).tasks.find(t => t.line === at + 1)
  if (!added || (added.group !== g.name && !added.label) || added.status === 'done' || added.owner !== owner || added.title !== raw.slice(6).split(FIELD_SPLIT)[0]) return { ok: false, error: 'bad-title' }
  return { ok: true, text: next, raw, line: at + 1 }
}

// ---------- The "Deleted" part of archive.md ----------

const DELETED = /^##\s+Deleted\s*$/i
const STAMP = ' — deleted: '

/** The archive's line for a deleted task line: the line itself, then when. @param {string} raw @param {string} date */
const deletedEntry = (raw, date) => `${raw.trimEnd()}${STAMP}${date}`

/**
 * Adds a deleted line under "## Deleted" in the archive's text, making the section
 * (or the whole text) when it is missing. `date` is "YYYY-MM-DD".
 * @param {string} archive
 * @param {string} raw
 * @param {string} date
 */
export function addDeleted(archive, raw, date) {
  const file = splitText(archive)
  const entry = deletedEntry(raw, date)
  const lines = file.lines
  const head = lines.findIndex(l => DELETED.test(l.trim()))
  if (head < 0) {
    // A new section at the end, before the empty last line a final line ending leaves.
    const empty = lines.length === 1 && lines[0] === ''
    const closed = lines.at(-1) === ''
    const items = ['## Deleted', '', entry]
    if (empty) items.unshift('# Team board archive', '')
    else if (!(closed && lines.at(-2) === '')) items.unshift('')
    if (!closed) items.push('')
    insertLines(file, closed ? lines.length - 1 : lines.length, items)
  } else {
    let end = lines.findIndex((l, i) => i > head && /^##\s/.test(l))
    if (end < 0) end = lines.length
    let last = head
    for (let i = head + 1; i < end; i++) if (lines[i]?.trim()) last = i
    // After the last entry; or, in an empty section, after one blank line.
    if (last > head) insertLines(file, last + 1, [entry])
    else if (lines[head + 1] === '') insertLines(file, head + 2, [entry])
    else insertLines(file, head + 1, ['', entry])
    if (lines.at(-1) !== '') insertLines(file, lines.length, [''])
  }
  return joinText(file)
}

/**
 * Takes the newest entry for a line out of "## Deleted"; null when there is none.
 * @param {string} archive
 * @param {string} raw
 * @returns {string | null}
 */
export function removeDeleted(archive, raw) {
  const file = splitText(archive)
  const lines = file.lines
  const head = lines.findIndex(l => DELETED.test(l.trim()))
  if (head < 0) return null
  const prefix = raw.trimEnd() + STAMP
  let at = -1
  for (let i = head + 1; i < lines.length && !/^##\s/.test(lines[i] ?? ''); i++) {
    const l = lines[i] ?? ''
    if (l.startsWith(prefix) && /^\d{4}-\d\d-\d\d\s*$/.test(l.slice(prefix.length))) at = i
  }
  if (at < 0) return null
  removeLine(file, at)
  return joinText(file)
}
