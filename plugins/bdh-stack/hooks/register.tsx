import type { Register } from 'claude-code'

// The team board (.bdh-stack/tasks.md) drawn as a workflow in a pane beside
// the chat. It re-reads the board every 2 s and redraws when it changed.

const PANE = 'bdh-team-map'
const TITLE = 'Team map'
const BOARD = '.bdh-stack/tasks.md'

type Status = 'ready' | 'blocked' | 'done'
type Task = {
  id: number
  label: string // "t3" when the title starts with T3, else ''
  title: string
  owner: string
  blockedBy: string
  group: string
  status: Status
  deps: number[] // ids of the tasks this one waits on, when the board names them
}
type Group = { name: string; goal: string; kind: 'sprint' | 'backlog' | 'other'; tasks: Task[] }
type Board = { updated: string; groups: Group[]; tasks: Task[] }


const NOT_BLOCKED = new Set(['', 'nothing', 'none', 'n/a', 'na', '-', '—', 'no'])

// A task line is "title — owner: x — evidence: y — blocked by: z", and may carry
// other fields ("— files: ...", "— notes: ..."). Split before any " — name:" (up
// to three words); only owner, evidence and blocked by are kept.
const FIELD_SPLIT = /\s(?:—|–|--)\s(?=[a-z][a-z-]*(?: [a-z-]+){0,2}:)/i

// "designer, then qa" is the designer's task: the first role word, hyphens kept.
function ownerOf(value: string): string {
  const v = value.toLowerCase().replace(/`/g, '').replace(/^\s*team[\s_]lead\b/, 'team-lead')
  return /[a-z][a-z0-9_-]*/.exec(v)?.[0].replace(/[-_]+$/, '') || 'unassigned'
}

function parse(text: string): Board {
  const groups: Group[] = []
  const tasks: Task[] = []
  let updated = ''
  let current: Group | null = null
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trimEnd()
    const heading = /^##\s+([^\r\n]+?)\s*$/.exec(line)
    if (heading) {
      const name = heading[1] ?? ''
      const sprint = /^sprint\s+(\d+)\s*[:\-—–]?\s*([^\r\n]*)$/i.exec(name)
      current = sprint
        ? { name: `Sprint ${sprint[1] ?? ''}`, goal: (sprint[2] ?? '').trim(), kind: 'sprint', tasks: [] }
        : { name, goal: '', kind: /^backlog$/i.test(name) ? 'backlog' : 'other', tasks: [] }
      groups.push(current)
      continue
    }
    const up = /^updated:\s*([^\r\n]*?)\s*$/i.exec(line)
    if (up && !current) {
      updated = up[1] ?? ''
      continue
    }
    const item = /^\s*[-*]\s+\[([ xX])\]\s+([^\r\n]*?)\s*$/.exec(line)
    if (!item) continue
    if (!current) {
      current = { name: 'Tasks', goal: '', kind: 'other', tasks: [] }
      groups.push(current)
    }
    const parts = (item[2] ?? '').split(FIELD_SPLIT)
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
    const task: Task = {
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
function link(tasks: Task[]) {
  for (const t of tasks) {
    const by = t.blockedBy.toLowerCase().replace(/`/g, '')
    if (NOT_BLOCKED.has(by.replace(/[.!,;]+$/, '').trim())) continue
    const ids = new Set<number>()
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
function downstream(tasks: Task[], id: number): Task[] {
  const out: Task[] = []
  const walk = (i: number) =>
    tasks.forEach(k => {
      if (k.deps.includes(i) && !out.includes(k)) {
        out.push(k)
        walk(k.id)
      }
    })
  walk(id)
  return out
}


// The workflow: every task sits in the stage of its owner, in the order the
// team works (decide, plan, build, check, ship). Owners not listed build.
type Stage = { key: string; name: string; roles: string[]; color: string }
const STAGES: Stage[] = [
  { key: 'decide', name: 'Decide', roles: ['ceo', 'commercial'], color: '#f4a259' },
  { key: 'plan', name: 'Plan', roles: ['team-lead', 'researcher'], color: '#7aa2ff' },
  { key: 'build', name: 'Build', roles: ['designer', 'backend', 'maker'], color: '#4fd1a5' },
  { key: 'check', name: 'Check', roles: ['qa', 'security'], color: '#ef7fb0' },
  { key: 'ship', name: 'Ship', roles: ['release'], color: '#c4b5fd' },
]
const ROLE_NAME: Record<string, string> = {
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
const ORDER: Record<Status, number> = { blocked: 0, ready: 1, done: 2 }

const roleName = (r: string) =>
  ROLE_NAME[r] ?? r.replace(/(^|[-_\s])(\w)/g, (_m, s, c) => (s ? ' ' : '') + c.toUpperCase())
const strip = (s: string) => s.replace(/`/g, '')
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s)
const stageOf = (owner: string) => STAGES.find(s => s.roles.includes(owner)) ?? STAGES[2]!

let board: Board | null = null
let planetUrl = '' // the interactive planet's address once its server is up
let planetStarting: Promise<string> | null = null
let missing = false
let seen = -1
let showDone = false
let scope: 'board' | 'sprint' = 'board'


// ---------- The planet: the board drawn as a world, for surfaces with Svg ----------
// Each stage is a continent, each task a light on its stage's continent, each
// owner a satellite. Red animated arcs join a blocked task to what it waits on.
// It is an SVG image: it turns on button presses (and with Spin, once a second).
type V = [number, number, number]
const RAD = Math.PI / 180
const vec = (la: number, lo: number): V => [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)]
const dot3 = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const CONTINENT = STAGES.map((_, i) => {
  const la = [16, -12, 12, -16, 10][i]! * RAD
  const lo = (-144 + 72 * i) * RAD
  return { la, lo, v: vec(la, lo), label: vec(la + 24 * RAD, lo) }
})
let world: { v: V; land: number }[] | null = null
function dots() {
  if (world) return world
  world = []
  const n = 3000
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n
    const r = Math.sqrt(1 - y * y)
    const th = i * 2.399963
    const v: V = [Math.cos(th) * r, y, Math.sin(th) * r]
    const la = Math.asin(y)
    const lo = Math.atan2(v[0], v[2])
    let land = -1
    let best = 0
    CONTINENT.forEach((c, k) => {
      const d = Math.acos(Math.min(1, dot3(v, c.v))) / RAD
      const wobble = Math.sin(la * 4 + k * 1.7) * Math.cos(lo * 3 - k) * 0.6 + Math.sin(la * 9 + lo * 7 + k) * 0.4
      const m = d - (26 + 9 * wobble)
      if (m < best) {
        best = m
        land = k
      }
    })
    world.push({ v, land })
  }
  return world
}
function slerp(a: V, b: V, t: number, lift: number): V {
  const o = Math.acos(Math.max(-1, Math.min(1, dot3(a, b))))
  const s = Math.sin(o) || 1
  const ka = Math.sin((1 - t) * o) / s
  const kb = Math.sin(t * o) / s
  const l = 1 + lift * Math.sin(Math.PI * t)
  return [(a[0] * ka + b[0] * kb) * l, (a[1] * ka + b[1] * kb) * l, (a[2] * ka + b[2] * kb) * l]
}
const xml = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const stageIndex = (owner: string) => STAGES.indexOf(stageOf(owner))

let yaw = 0.6
let pitch = 0.25
let focus = -1 // the stage the planet faces, -1 for none
let spin = false
const face = (k: number) => {
  yaw = -CONTINENT[k]!.lo
  pitch = CONTINENT[k]!.la
}

// `size` is the width and height it is drawn at. The picture keeps its own 420
// units, so a small one gets larger type and only a few short labels.
function planet(tasks: Task[], size = 420): string {
  const S = 420
  const small = size < S
  const C = S / 2
  const R = 140
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch)
  const proj = (v: V): V => {
    const x = v[0] * cy + v[2] * sy
    const z = -v[0] * sy + v[2] * cy
    return [C + x * R, C - (v[1] * cp - z * sp) * R, v[1] * sp + z * cp]
  }
  const seen3 = (q: V) => q[2] > 0 || (q[0] - C) ** 2 + (q[1] - C) ** 2 > R * R
  const f = (n: number) => n.toFixed(1)
  const curve = (fn: (t: number) => V, n: number, keep: (q: V) => boolean = seen3) => {
    let d = ''
    let pen = false
    for (let i = 0; i <= n; i++) {
      const q = proj(fn(i / n))
      if (keep(q)) {
        d += `${pen ? 'L' : 'M'}${f(q[0])} ${f(q[1])}`
        pen = true
      } else pen = false
    }
    return d
  }
  const out: string[] = []
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${size}" height="${size}" font-family="Inter,Segoe UI,sans-serif">`,
    `<defs><radialGradient id="a"><stop offset=".7" stop-color="#6496ff" stop-opacity=".3"/><stop offset="1" stop-color="#6496ff" stop-opacity="0"/></radialGradient>`,
    `<radialGradient id="b" cx=".3" cy=".25"><stop offset="0" stop-color="#1a2a5c"/><stop offset="1" stop-color="#050916"/></radialGradient></defs>`,
    `<rect width="${S}" height="${S}" rx="16" fill="#04060c"/>`,
  )
  // Stars, the same every draw.
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  let stars = ''
  for (let i = 0; i < 70; i++) stars += `M${f(rnd() * S)} ${f(rnd() * S)}h1v1h-1z`
  out.push(`<path d="${stars}" fill="#fff" opacity=".5"/>`, `<circle cx="${C}" cy="${C}" r="${R * 1.38}" fill="url(#a)"/>`)

  // Satellites: one per owner on the board, on its own tilted orbit.
  // Busiest first: the six with the most open tasks carry a short label, the
  // rest are dots.
  const open = (o: string) => tasks.filter(t => t.owner === o && t.status !== 'done').length
  const owners = [...new Set(tasks.map(t => t.owner))]
  const named = new Set([...owners].sort((a, b) => open(b) - open(a)).slice(0, 6))
  const orbit = (i: number, t: number): V => {
    const r = 1.27 + i * 0.022
    const inc = (((i * 23) % 60) - 30) * RAD
    const node = i * 40 * RAD
    const x0 = Math.cos(t) * r, z0 = Math.sin(t) * r
    const y = z0 * Math.sin(inc), z = z0 * Math.cos(inc)
    return [x0 * Math.cos(node) + z * Math.sin(node), y, -x0 * Math.sin(node) + z * Math.cos(node)]
  }
  const sats = (front: boolean) =>
    owners.forEach((o, i) => {
      const color = stageOf(o).color
      const ring = curve(t => orbit(i, t * 2 * Math.PI), 72, q => (q[2] >= 0) === front)
      if (ring) out.push(`<path d="${ring}" fill="none" stroke="${color}" stroke-opacity=".14"/>`)
      const q = proj(orbit(i, i * 0.9 + 1.2))
      if ((q[2] >= 0) !== front) return
      const busy = tasks.filter(t => t.owner === o && t.status === 'ready').length
      const op = front ? 1 : 0.45
      if (busy) out.push(`<circle cx="${f(q[0])}" cy="${f(q[1])}" r="10" fill="${color}" opacity="${0.25 * op}"/>`)
      const label = named.has(o)
      out.push(`<circle cx="${f(q[0])}" cy="${f(q[1])}" r="${label ? 4.5 : 3}" fill="${color}" opacity="${op}"/>`)
      if (front && label) {
        const right = q[0] <= C
        out.push(
          `<text x="${f(q[0] + (right ? 9 : -9))}" y="${f(q[1] + 4)}" text-anchor="${right ? 'start' : 'end'}" font-size="${small ? 17 : 12}" fill="#aab3c7">${xml(cut(roleName(o), 14))}</text>`,
        )
      }
    })
  sats(false)
  out.push(`<circle cx="${C}" cy="${C}" r="${R}" fill="url(#b)"/>`)

  // Land and sea, as dots in a few paths by colour and depth.
  const paths = new Map<string, string>()
  for (const p of dots()) {
    const q = proj(p.v)
    if (q[2] <= 0) continue
    const band = q[2] < 0.35 ? 0 : q[2] < 0.7 ? 1 : 2
    const s = p.land < 0 ? 1.2 : 3
    const key = `${p.land}|${band}`
    paths.set(key, (paths.get(key) ?? '') + `M${f(q[0] - s / 2)} ${f(q[1] - s / 2)}h${s}v${s}h-${s}z`)
  }
  for (const [key, d] of paths) {
    const [land, band] = key.split('|').map(Number) as [number, number]
    const sea = land < 0
    const op = (sea ? [0.12, 0.18, 0.24] : [0.4, 0.7, 1])[band]! * (sea || focus < 0 || focus === land ? 1 : 0.25)
    out.push(`<path d="${d}" fill="${sea ? '#7b93d6' : STAGES[land]!.color}" opacity="${op.toFixed(2)}"/>`)
  }

  // The workflow route, Decide to Ship and round again, with a comet on it.
  let route = ''
  for (let k = 0; k < 5; k++) {
    const a = CONTINENT[k]!.v, b = CONTINENT[(k + 1) % 5]!.v
    route += curve(t => slerp(a, b, t, 0.06), 30)
  }
  if (route) {
    out.push(`<path d="${route}" fill="none" stroke="#fff" stroke-opacity=".3" stroke-dasharray="2 6"/>`)
    out.push(`<circle r="3.5" fill="#fff"><animateMotion dur="14s" repeatCount="indefinite" path="${route}"/></circle>`)
  }

  // Where each task sits: a sunflower around its continent's centre.
  const at = new Map<number, V>()
  STAGES.forEach((_, k) => {
    const mine = tasks.filter(t => stageIndex(t.owner) === k)
    mine.forEach((t, j) => {
      const rr = 15 * Math.sqrt((j + 0.5) / mine.length) * RAD
      const a = j * 2.4 + k
      const la = CONTINENT[k]!.la + rr * Math.cos(a)
      at.set(t.id, vec(la, CONTINENT[k]!.lo + (rr * Math.sin(a)) / Math.cos(la)))
    })
  })
  const byId = new Map(tasks.map(t => [t.id, t]))

  // What waits on what.
  for (const t of tasks)
    for (const id of t.deps) {
      const a = at.get(id)!, b = at.get(t.id)!
      const live = byId.get(id)!.status !== 'done' && t.status !== 'done'
      const d = curve(u => slerp(a, b, u, 0.05 + 0.12 * Math.acos(Math.min(1, dot3(a, b)))), 30)
      if (!d) continue
      out.push(
        live
          ? `<path d="${d}" fill="none" stroke="#ff6b6b" stroke-width="1.6" stroke-dasharray="5 5"><animate attributeName="stroke-dashoffset" values="0;-20" dur="1s" repeatCount="indefinite"/></path>`
          : `<path d="${d}" fill="none" stroke="${stageOf(t.owner).color}" stroke-opacity=".2" stroke-width="1.2"/>`,
      )
    }

  // Continent names.
  CONTINENT.forEach((c, k) => {
    const q = proj(c.label)
    if (q[2] < 0.2) return
    const op = Math.min(1, q[2] * 1.3) * (focus < 0 || focus === k ? 1 : 0.35)
    out.push(
      `<text x="${f(q[0])}" y="${f(q[1])}" text-anchor="middle" font-size="${small ? 20 : 14}" font-weight="700" fill="${STAGES[k]!.color}" opacity="${op.toFixed(2)}">${STAGES[k]!.name}</text>`,
    )
  })

  // Task lights: green pulsing when ready, red ringed when blocked, small when done.
  for (const t of tasks) {
    const q = proj(at.get(t.id)!)
    if (q[2] <= 0.03) continue
    const op = (0.35 + 0.65 * q[2]) * (focus < 0 || stageIndex(t.owner) === focus ? 1 : 0.2)
    const x = f(q[0]), y = f(q[1])
    if (t.status === 'ready')
      out.push(
        `<circle cx="${x}" cy="${y}" r="5" fill="none" stroke="#7dffb2" stroke-width="1.5"><animate attributeName="r" values="5;20" dur="1.6s" begin="${(t.id % 7) * 0.2}s" repeatCount="indefinite"/><animate attributeName="opacity" values="${op.toFixed(2)};0" dur="1.6s" begin="${(t.id % 7) * 0.2}s" repeatCount="indefinite"/></circle>`,
      )
    if (t.status === 'blocked')
      out.push(`<circle cx="${x}" cy="${y}" r="8" fill="none" stroke="#ff6b6b" stroke-width="1.5" opacity="${op.toFixed(2)}"/>`)
    const fill = t.status === 'ready' ? '#7dffb2' : t.status === 'blocked' ? '#ff6b6b' : '#cfd6e6'
    out.push(`<circle cx="${x}" cy="${y}" r="${t.status === 'done' ? 2.8 : 4.6}" fill="${fill}" opacity="${op.toFixed(2)}"/>`)
  }

  sats(true)
  out.push('</svg>')
  return out.join('')
}

async function load($: any, root: string): Promise<boolean> {
  const path = `${root}/${BOARD}`
  try {
    const { mtimeMs, size } = await $.fs.stat(path)
    const stamp = mtimeMs * 1e6 + size
    if (stamp === seen && !missing) return false
    seen = stamp
    board = parse(await $.fs.read(path))
    missing = false
  } catch {
    if (missing) return false
    board = null
    missing = true
  }
  return true
}

// ---------- The interactive planet: scripts/planet.js, in the browser ----------
// A small local server (127.0.0.1 only) that serves the page and the board as
// JSON. It is started once per session, kept alive by the loop that reads its
// output, and stopped with the module. It needs `node` on the PATH.
function startPlanet($: any, root: string): Promise<string> {
  if (planetUrl) return Promise.resolve(planetUrl)
  if (planetStarting) return planetStarting
  const starting = new Promise<string>((resolve, reject) => {
    void (async () => {
      let found = false
      let said = ''
      let err = ''
      try {
        const child = $.process.spawn({ argv: ['node', `${$.plugin.root}/scripts/planet.js`, root, '--no-open'] })
        for await (const piece of child as AsyncIterable<{ stream?: string; text?: string }>) {
          if (typeof piece.text !== 'string') continue
          if (piece.stream === 'stderr') {
            err = (err + piece.text).slice(-300)
            continue
          }
          if (found) continue
          said += piece.text
          const hit = /PLANET_URL (\S+)/.exec(said)
          if (hit) {
            found = true
            planetUrl = hit[1] ?? ''
            resolve(planetUrl)
            $.ui.invalidate('ui.render')
          }
        }
        if (!found) reject(new Error(err.trim() || 'the planet server stopped before it was ready'))
      } catch (e) {
        if (!found) reject(e instanceof Error ? e : new Error(String(e)))
      } finally {
        // The server is gone: the next /team-planet starts a new one.
        planetUrl = ''
        planetStarting = null
        $.ui.invalidate('ui.render')
      }
    })()
  })
  planetStarting = starting
  // A server that never says its address must not hold the command forever.
  return Promise.race([
    starting,
    $.clock.sleep(10000).then((): string => {
      throw new Error('the planet server did not start in 10 s')
    }),
  ])
}

async function openInBrowser($: any, url: string) {
  let platform: string = (await $.session.info().catch(() => ({})))?.platform ?? 'unknown'
  if (platform === 'unknown') {
    const r = await $.process.run(['node', '-p', 'process.platform']).catch(() => null)
    const p = r?.stdout?.trim()
    platform = p === 'win32' ? 'windows' : p === 'darwin' ? 'macos' : 'linux'
  }
  const argv = platform === 'windows' ? ['cmd', '/c', 'start', '', url] : platform === 'macos' ? ['open', url] : ['xdg-open', url]
  try {
    await $.process.run(argv, { timeoutMs: 10000 })
  } catch {
    // No browser to open: the address is in the reply, the person can open it.
  }
}

// The call-style window: a small chromeless app window with the compact planet
// (`#mini`), opened by `planet.js --open-window`. If that fails, the old way:
// the full page in the default browser. Says which one it was.
async function openPlanetWindow($: any, url: string): Promise<'window' | 'browser'> {
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/scripts/planet.js`, '--open-window', `${url}#mini`], { timeoutMs: 10000 })
    if (r.exitCode === 0) return 'window'
  } catch {
    // Fall back to the browser below.
  }
  await openInBrowser($, url)
  return 'browser'
}

let opening = false
let note = '' // what the last press of "Open planet window" did, shown in the pane
async function openFromPane($: any) {
  if (opening) return
  opening = true
  note = 'Opening the planet window…'
  $.ui.invalidate('ui.render')
  try {
    const url = await startPlanet($, await $.session.root())
    note = (await openPlanetWindow($, url)) === 'window' ? '' : `Opened in your browser: ${url}`
  } catch (e) {
    note = `Could not start the planet: ${e instanceof Error ? e.message : String(e)}`
  } finally {
    opening = false
    $.ui.invalidate('ui.render')
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'team-map',
      description: 'Show the team board as a workflow beside the chat',
    })
    await $.command.register({
      name: 'team-planet',
      description: 'Open the team planet in a small window (full: in your browser)',
    })
    const root = await $.session.root()
    await load($, root)
    if (board) void $.ui.open({ id: PANE, title: TITLE })
    $.clock.every(2000, async () => {
      if (await load($, root)) $.ui.invalidate('ui.render')
    })
    // Spin turns the planet a little each second, on surfaces that draw it.
    $.clock.every(1000, () => {
      if (!spin) return
      yaw -= 6 * RAD
      $.ui.invalidate('ui.render')
    })
    return next(e)
  })

  on('command.run', { command: 'team-map' }, async $ => {
    await load($, await $.session.root())
    await $.ui.open({ id: PANE, title: TITLE })
    if (!board) return { text: 'No .bdh-stack/tasks.md here yet: run /bdh-stack:start or /bdh-stack:team first.' }
    const t = board.tasks
    const done = t.filter(x => x.status === 'done').length
    return { text: `Team map opened: ${done}/${t.length} done, ${t.filter(x => x.status === 'blocked').length} blocked.` }
  })

  on('command.run', { command: 'team-planet' }, async ($, e) => {
    try {
      const url = await startPlanet($, await $.session.root())
      if (/^\s*full\b/i.test(e.args ?? '')) {
        await openInBrowser($, url)
        return { text: `Planet opened in your browser: ${url}` }
      }
      const how = await openPlanetWindow($, url)
      return {
        text: how === 'window' ? `Planet window opened: ${url} (/team-planet full for the whole page)` : `Planet opened in your browser: ${url}`,
      }
    } catch (e) {
      return { text: `Could not start the planet: ${e instanceof Error ? e.message : String(e)}. It needs node on your PATH.` }
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const table = $.ui.resolve(e) as any
    const { Box, Text, Button } = table
    // The terminal draws no Svg: there the pane stays the text workflow.
    const Svg = e.surface !== 'terminal' ? table.Svg : undefined
    const redraw = () => $.ui.invalidate('ui.render')

    if (!board) {
      return (
        <Box flexDirection="column" paddingX={1}>
          <Text bold>No team board yet</Text>
          <Text dimColor>{missing ? 'This project has no .bdh-stack/tasks.md.' : 'Reading the board…'}</Text>
          <Text dimColor>Run /bdh-stack:start, then /bdh-stack:team.</Text>
        </Box>
      )
    }

    const sprints = board.groups.filter(g => g.kind === 'sprint')
    const sprint = sprints.find(g => g.tasks.some(t => t.status !== 'done')) ?? sprints[sprints.length - 1]
    const pool = scope === 'sprint' && sprint ? sprint.tasks : board.tasks
    const done = pool.filter(t => t.status === 'done').length
    const blocked = pool.filter(t => t.status === 'blocked').length
    const open = pool.length - done
    const cols = Math.max(30, e.props.bodyColumns ?? 60)

    // Widget: one glance, no clicks.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column">
          <Text bold>
            {done}/{pool.length} done
          </Text>
          <Text color={blocked ? 'warning' : 'success'}>{blocked ? `${blocked} blocked` : 'nothing blocked'}</Text>
        </Box>
      )
    }

    // A text bar: it reads the same on every surface.
    const barWidth = Math.max(10, Math.min(40, cols - 22))
    const filled = pool.length ? Math.round((done / pool.length) * barWidth) : 0
    const percent = pool.length ? Math.round((done / pool.length) * 100) : 0

    // What to do next: the ready task that frees the most others; on a tie, the
    // first in workflow order.
    const inOrder = STAGES.flatMap(s => pool.filter(t => t.status === 'ready' && stageOf(t.owner) === s))
    const frees = new Map(inOrder.map(t => [t.id, downstream(board!.tasks, t.id).filter(k => k.status !== 'done')]))
    const next = [...inOrder].sort((a, b) => frees.get(b.id)!.length - frees.get(a.id)!.length)[0]
    const freed = next ? frees.get(next.id)! : []

    const toggle = (label: string, isOn: boolean, press: () => void) => (
      <Button
        key={label}
        label={isOn ? `● ${label}` : `○ ${label}`}
        variant={isOn ? 'primary' : 'secondary'}
        onPress={() => {
          press()
          redraw()
        }}
      />
    )

    const row = (t: Task, room: number) => {
      const mark = t.status === 'done' ? '✓' : t.status === 'blocked' ? '⏸' : '○'
      const color = t.status === 'done' ? 'success' : t.status === 'blocked' ? 'warning' : 'text'
      return (
        <Box key={String(t.id)} flexDirection="column" paddingLeft={2}>
          <Box flexDirection="row" justifyContent="space-between" gap={1}>
            <Text color={color} dimColor={t.status === 'done'} strikethrough={t.status === 'done'} wrap="truncate-end">
              {mark} {cut(strip(t.title), room)}
            </Text>
            <Text dimColor>{roleName(t.owner)}</Text>
          </Box>
          {t.status === 'blocked' && (
            <Text color="warning" dimColor wrap="truncate-end">
              {'   waits on '}
              {cut(strip(t.blockedBy), room - 10)}
            </Text>
          )}
        </Box>
      )
    }

    const room = Math.max(16, cols - 18)

    return (
      <Box flexDirection="column" paddingX={1}>
        {/* Header */}
        <Text bold size="heading">
          {scope === 'sprint' && sprint ? `${sprint.name} · ${strip(sprint.goal)}` : 'Team workflow'}
        </Text>
        {/* The planet, where the surface draws Svg */}
        {Svg && (
          <Box flexDirection="column" marginTop={1}>
            <Svg
              width={260}
              height={260}
              source={planet(pool, 260)}
              alt={`The board as a planet: ${STAGES.map(s => s.name).join(', ')} as continents, ${done} tasks done, ${open - blocked} ready, ${blocked} blocked`}
            />
            <Box flexDirection="row" gap={1} flexWrap="wrap" marginTop={1}>
              <Button label="◀" variant="secondary" onPress={() => { yaw += 40 * RAD; focus = -1; redraw() }} />
              <Button label="▶" variant="secondary" onPress={() => { yaw -= 40 * RAD; focus = -1; redraw() }} />
              <Button label={spin ? 'Stop' : 'Spin'} variant={spin ? 'primary' : 'secondary'} onPress={() => { spin = !spin; redraw() }} />
            </Box>
            {/* The window is the main interactive view: stages, tasks and details are there. */}
            <Box marginTop={1}>
              <Button
                label={opening ? 'Opening…' : 'Open planet window'}
                variant="primary"
                onPress={() => {
                  void openFromPane($)
                }}
              />
            </Box>
            {note && <Text dimColor>{note}</Text>}
          </Box>
        )}
        <Box flexDirection="row" gap={1}>
          <Text color="success">{'█'.repeat(filled)}</Text>
          <Text dimColor>{'░'.repeat(barWidth - filled)}</Text>
          <Text bold>{percent}%</Text>
        </Box>
        <Text dimColor>
          {done} done · {open - blocked} to do · {blocked} blocked{board.updated ? ` · ${board.updated}` : ''}
        </Text>

        {/* Next up */}
        <Box flexDirection="column" marginTop={1} borderStyle="round" borderColor={next ? 'claude' : 'success'} paddingX={1}>
          <Text bold color={next ? 'claude' : 'success'}>
            {next ? 'Next up' : open ? 'Nothing ready: everything open is blocked' : 'All done'}
          </Text>
          {next && (
            <Text wrap="truncate-end">
              {cut(strip(next.title), cols - 8)}
            </Text>
          )}
          {next && (
            <Text dimColor>
              {roleName(next.owner)} · {stageOf(next.owner).name}
            </Text>
          )}
          {freed.length > 0 && (
            <Text color="success" wrap="truncate-end">
              {`Frees ${freed.length}: ${cut(freed.map(k => strip(k.title)).join(' → '), cols - 16)}`}
            </Text>
          )}
        </Box>

        {/* Controls */}
        <Box flexDirection="row" gap={1} marginTop={1}>
          {sprint && toggle('Sprint only', scope === 'sprint', () => (scope = scope === 'sprint' ? 'board' : 'sprint'))}
          {toggle('Show done', showDone, () => (showDone = !showDone))}
        </Box>

        {/* The workflow */}
        <Box flexDirection="column" marginTop={1}>
          {STAGES.map((stage, i) => {
            if (Svg && focus >= 0 && focus !== i) return null
            const mine = pool.filter(t => stageOf(t.owner) === stage)
            const left = mine.filter(t => t.status !== 'done')
            const stuck = left.filter(t => t.status === 'blocked').length
            const finished = mine.length > 0 && left.length === 0
            const dot = mine.length === 0 ? '·' : finished ? '✓' : stuck === left.length ? '⏸' : '●'
            const color = mine.length === 0 ? 'subtle' : finished ? 'success' : stuck === left.length ? 'warning' : 'claude'
            const shown = [...(showDone ? mine : left)].sort((a, b) => ORDER[a.status] - ORDER[b.status])
            const owners = [...new Set(mine.map(t => roleName(t.owner)))].join(' · ')
            const last = i === STAGES.length - 1
            return (
              <Box key={stage.key} flexDirection="column">
                <Box flexDirection="row" justifyContent="space-between" gap={1}>
                  <Text bold color={color} dimColor={mine.length === 0}>
                    {dot} {i + 1}. {stage.name}
                    
                  </Text>
                  <Text dimColor>
                    {mine.length === 0
                      ? 'no tasks'
                      : finished
                        ? `${mine.length} done`
                        : `${left.length} open${stuck ? ` · ${stuck} blocked` : ''}`}
                  </Text>
                </Box>
                {owners && <Text dimColor>{`│  ${owners}`}</Text>}
                {shown.map(t => row(t, room))}
                {!last && <Text dimColor>│</Text>}
              </Box>
            )
          })}
        </Box>

        <Box marginTop={1}>
          <Text dimColor>○ to do  ⏸ blocked  ✓ done · live from {BOARD}</Text>
        </Box>
        <Text dimColor wrap="truncate-end">
          {`Planet window: /team-planet (full: /team-planet full)${planetUrl ? ` · ${planetUrl}` : ''}`}
        </Text>
      </Box>
    )
  })
}
