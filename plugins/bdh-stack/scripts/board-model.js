// The team board (.bdh-stack/tasks.md) as data: a plain ES module with no
// dependencies, so the planet page, its server and `node --test` can load it.

/**
 * @typedef {'ready' | 'blocked' | 'done'} Status
 * @typedef {{ id: number, label: string, title: string, owner: string, blockedBy: string, group: string, status: Status, deps: number[] }} Task
 * @typedef {{ name: string, goal: string, kind: 'sprint' | 'backlog' | 'other', tasks: Task[] }} Group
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
  for (const raw of body.split(/\r\n|\r|\n/)) {
    // A line this long is not a board line; skipping it also keeps every pattern below linear.
    if (raw.length > MAX_LINE) continue
    // Captures are greedy on a line already trimmed at its end, then trimmed again:
    // a lazy capture followed by \s*$ is quadratic on a long run of spaces.
    const line = raw.trimEnd()
    const heading = /^##\s+(.+)$/.exec(line)
    if (heading) {
      const name = (heading[1] ?? '').trim()
      const sprint = /^sprint\s+(\d+)\s*[:\-—–]?\s*(.*)$/i.exec(name)
      current = sprint
        ? { name: `Sprint ${sprint[1] ?? ''}`, goal: (sprint[2] ?? '').trim(), kind: 'sprint', tasks: [] }
        : { name, goal: '', kind: /^backlog$/i.test(name) ? 'backlog' : 'other', tasks: [] }
      groups.push(current)
      continue
    }
    const up = /^updated:\s*(.*)$/i.exec(line)
    if (up && !current) {
      updated = (up[1] ?? '').trim()
      continue
    }
    const item = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line)
    if (!item) continue
    if (!current) {
      current = { name: 'Tasks', goal: '', kind: 'other', tasks: [] }
      groups.push(current)
    }
    const parts = (item[2] ?? '').trim().split(FIELD_SPLIT)
    let owner = 'unassigned'
    let blockedBy = ''
    for (const part of parts.slice(1)) {
      const field = /^([a-z][a-z -]*?):\s*([\s\S]*)$/i.exec(part)
      if (!field) continue
      const key = (field[1] ?? '').toLowerCase()
      const value = (field[2] ?? '').trim()
      if (key === 'owner') owner = ownerOf(value)
      if (key === 'blocked by') blockedBy = value
    }
    const done = item[1] !== ' '
    const free = NOT_BLOCKED.has(blockedBy.toLowerCase().replace(/[.!,;]+$/, '').trim())
    const title = (parts[0] ?? '').trim()
    /** @type {Task} */
    const task = {
      id: tasks.length + 1,
      label: labelOf(title),
      title,
      owner,
      blockedBy,
      group: current.name,
      status: done ? 'done' : free ? 'ready' : 'blocked',
      deps: [],
    }
    current.tasks.push(task)
    tasks.push(task)
  }
  link(tasks)
  return { updated, groups, tasks }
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

/** "s4-21" is { prefix: 's4-', n: 21 }; null when it ends in no number. @param {string} label */
const split = label => {
  const m = /^(.*?)(\d{1,6})[a-z]?$/.exec(label)
  return m ? { prefix: m[1] ?? '', n: Number(m[2]) } : null
}

// "blocked by" is free text. Link it to tasks where it names them: labels
// ("T1 and T2", "S4-01, S4-02", a range "S4-21..S4-24"), or a phrase that a
// task's title contains ("the clean install test"). A label is looked up in the
// task's own group first, then across the board when only one task has it;
// anything else stays text, with no arc on the planet.
/** @param {Task[]} tasks */
export function link(tasks) {
  for (const t of tasks) {
    const by = t.blockedBy.toLowerCase().replace(/`/g, '')
    if (NOT_BLOCKED.has(by.replace(/[.!,;]+$/, '').trim())) continue
    const ids = new Set()
    /** @param {string} label */
    const resolve = label => {
      if (!label) return
      const same = tasks.filter(o => o !== t && o.label === label && o.group === t.group)
      if (same.length === 1) return void ids.add(same[0]?.id)
      if (same.length > 1) return
      const all = tasks.filter(o => o.label === label)
      if (all.length === 1 && all[0] !== t) ids.add(all[0]?.id)
    }
    const re = new RegExp(
      `${REF_START}(${REF})(?:\\s*(?:\\.{2,}|…|–|—|\\bto\\b|\\bthrough\\b)\\s*(${REF}|\\d{1,4})|\\s*-\\s*(?=[a-z#])(${REF}))?${REF_TAIL}`,
      'g',
    )
    for (const m of by.matchAll(re)) {
      const from = m[1] ?? ''
      const to = m[2] ?? m[3]
      const a = split(from)
      const b = to === undefined ? null : /^\d+$/.test(to) ? (a ? { prefix: a.prefix, n: Number(to) } : null) : split(to)
      if (a && b && a.prefix === b.prefix && a.n <= b.n && b.n - a.n <= 200) {
        // A range: every label of the board between the two ends, same prefix.
        const labels = new Set(tasks.map(o => o.label).filter(l => l && split(l)?.prefix === a.prefix && (split(l)?.n ?? -1) >= a.n && (split(l)?.n ?? -1) <= b.n))
        for (const l of labels) resolve(l)
        continue
      }
      resolve(from)
      // A second label that does not make a range ("T1 - T9" across prefixes) stands alone.
      if (to !== undefined && !/^\d+$/.test(to)) resolve(to)
    }
    for (const piece of by.split(/,|;|\band\b/)) {
      const phrase = piece.trim().replace(/^(the|a|an)\s+/, '').replace(/[.!]+$/, '')
      if (phrase.length < 10) continue
      const hit = tasks.find(o => o !== t && o.title.toLowerCase().replace(/`/g, '').includes(phrase))
      if (hit) ids.add(hit.id)
    }
    t.deps = [...ids]
  }
}

// Every task downstream of `id`: what finishing it eventually frees.
/**
 * @param {Task[]} tasks
 * @param {number} id
 * @returns {Task[]}
 */
export function downstream(tasks, id) {
  /** @type {Task[]} */
  const out = []
  /** @param {number} i */
  const walk = i =>
    tasks.forEach(k => {
      // The start task is never its own downstream, even in a cycle.
      if (k.id !== id && k.deps.includes(i) && !out.includes(k)) {
        out.push(k)
        walk(k.id)
      }
    })
  walk(id)
  return out
}

// The workflow: every task sits in the stage of its owner, in the order the
// team works (decide, plan, build, check, ship). Owners not listed build.
export const STAGES = [
  { key: 'decide', name: 'Decide', roles: ['ceo', 'commercial'], color: '#f4a259' },
  { key: 'plan', name: 'Plan', roles: ['team-lead', 'researcher'], color: '#7aa2ff' },
  { key: 'build', name: 'Build', roles: ['designer', 'backend', 'maker'], color: '#4fd1a5' },
  { key: 'check', name: 'Check', roles: ['qa', 'security'], color: '#ef7fb0' },
  { key: 'ship', name: 'Ship', roles: ['release'], color: '#c4b5fd' },
]

export const ROLE_NAME = {
  ceo: 'CEO',
  commercial: 'Commercial',
  'team-lead': 'Team lead',
  researcher: 'Researcher',
  designer: 'Designer',
  backend: 'Backend',
  qa: 'QA',
  security: 'Security',
  release: 'Release',
}

/** @param {string} r */
export const roleName = r =>
  (Object.hasOwn(ROLE_NAME, r) ? ROLE_NAME[r] : null) ?? r.replace(/(^|[-_\s])(\w)/g, (_m, s, c) => (s ? ' ' : '') + c.toUpperCase())

/** The stage of an owner; owners not listed build. @param {string} owner */
export const stageOf = owner => STAGES.find(s => s.roles.includes(owner)) ?? STAGES[2]
