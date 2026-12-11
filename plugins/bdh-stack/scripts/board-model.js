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
      label: (/^T(\d+)\b/i.exec(title)?.[0] ?? '').toLowerCase(),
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

// "blocked by" is free text. Link it to tasks where it names them: "T1 and T2"
// in the same group, or a phrase that a task's title contains ("the clean
// install test"). Anything else stays text, with no arc on the planet.
/** @param {Task[]} tasks */
export function link(tasks) {
  for (const t of tasks) {
    const by = t.blockedBy.toLowerCase().replace(/`/g, '')
    if (NOT_BLOCKED.has(by.replace(/[.!,;]+$/, '').trim())) continue
    const ids = new Set()
    for (const ref of by.match(/\bt\d+\b/g) ?? []) {
      const hit = tasks.find(o => o !== t && o.group === t.group && o.label === ref)
      if (hit) ids.add(hit.id)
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
