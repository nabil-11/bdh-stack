import type { Register } from 'claude-code'
import {
  MAX_BOARD_BYTES,
  addNote,
  addTokens,
  applyBoardMoves,
  boardMoves,
  boardSyncOn,
  buildStats,
  cleanNotes,
  createNotifier,
  emptyTokens,
  keepNewest,
  mergeSessionRecord,
  notifyReport,
  notifyState,
  tasksOf,
  tokensOfUsage,
  updateRuns,
  type Note,
  type Run,
  type SessionRecord,
  type Tokens,
} from '../scripts/stats-model.js'
import { formatStatus } from '../scripts/status-model.js'

// The Team map pane: one button, "Open planet window". The planet and the board
// live in the window (scripts/planet.js, which parses .bdh-stack/tasks.md with
// scripts/board-model.js). The pane only checks that the board exists.

const PANE = 'bdh-team-map'
const TITLE = 'Team map'
const BOARD = '.bdh-stack/tasks.md'

let planetUrl = '' // the planet's address once its server is up
let planetStarting: Promise<string> | null = null
let hasBoard = false
let checked = false

async function checkBoard($: any, root: string): Promise<boolean> {
  let now = false
  try {
    await $.fs.stat(`${root}/${BOARD}`)
    now = true
  } catch {
    now = false
  }
  const changed = !checked || now !== hasBoard
  hasBoard = now
  checked = true
  return changed
}

// ---------- Statistics: tokens, cost, model and effort, for the session and each agent ----------
// Whenever the project has a .bdh-stack/tasks.md (the planet window open or not),
// every few seconds the module reads what the API gives (`$.session.usage()`,
// `$.agent.list()`, `$.session.model()`, the board) and keeps every agent run by
// id as last read, here and in `$.store` (the newest 200 runs of the session):
// agents drop off `$.agent.list()` when they end, and a window opened later still
// shows what they used. Only while the planet server runs does it turn that into
// the JSON of scripts/stats-model.js and hand it to the server: a one-shot
// `planet.js --push <url>` with the JSON on stdin and the run's secret in its
// environment (not on its command line). No process is started otherwise.
// Past runs (from before this session, or before the module loaded) are not
// collected here: the planet server reads them from Claude Code's own history,
// read-only, and adds them to the statistics it serves (scripts/history.js).
// The session's effort is only told on a model request, so a `turn.step` hook
// notes it, and the main conversation's own tokens, as the steps pass.
const STATS_EVERY_MS = 5000
const PUSH_AGAIN_MS = 30000
const KEY_RECORD = 'bdh-stack/stats/record/'
const KEY_RUNS = 'bdh-stack/stats/runs/'

let planetToken = '' // the run's secret, made when the server is started
let planetReadKey = '' // the one-session key the page sends to read the board and statistics
let statsRoot = ''
let sessionId = ''
let runs: Record<string, Run> = {}
let mainTokens: Tokens = emptyTokens()
let mainModel: string | null = null
let mainEffort: string | number | null = null
let others: SessionRecord[] | null = null // the stored records of this project's other sessions
let myRecord: SessionRecord | null = null
let storedSig = ''
let storedAt = 0
let boardText = '' // the board as last read, and the tasks read from it
let boardTasks: ReturnType<typeof tasksOf> = []
let pushedSig = ''
let pushedAt = 0
let collecting = false
let collectingSince = 0

// Notifications: one toast at most every 10 s, batched (the logic is createNotifier in
// scripts/stats-model.js). Each batch is shown as a toast (the planet window shows its
// own toasts). The last 5 are kept (memory and `$.store`) for /team-notify. Off with a line `Notifications: off` in .bdh-stack/project.md (read
// again at most every 30 s) or with the environment variable BDH_NOTIFY=0.
const PROJECT = '.bdh-stack/project.md'
const NOTIFY_CHECK_MS = 30000
const TOAST = { timeoutMs: 6000 }
const notifier = createNotifier()
let notifyOn = true
let notifyCheckedAt = -Infinity
let notes: Note[] = [] // newest first, at most 5
let notesLoadedFor = ''
let lastLookAt = 0 // wall clock of the last time the collector looked at the board

const notesKey = () => `bdh-stack/notes/${statsRoot}`

async function loadNotes($: any) {
  if (notesLoadedFor === statsRoot) return
  notesLoadedFor = statsRoot
  try {
    const stored = cleanNotes(await $.store.get(notesKey()))
    // What came in while the store was read stays on top.
    notes = [...notes, ...stored.filter(s => !notes.some(n => n.at === s.at && n.text === s.text))].slice(0, 5)
  } catch {
    // no store: the list lives in memory only
  }
}

// The toast. Never throws; says what it did (the surface does not report back).
function raise($: any, text: string): string {
  try {
    $.ui.toast(text, TOAST)
    return 'requested (the surface does not report whether it was drawn)'
  } catch (e) {
    return `failed: ${e instanceof Error ? e.message : String(e)}`
  }
}

// A read of at most `max` characters. Where the capped read is not supported (it throws, or does not
// answer with text), the whole file is read and cut here. Throws when the file cannot be read at all.
async function readCapped($: any, path: string, max: number): Promise<string> {
  try {
    const t = await $.fs.read(path, { offset: 0, length: max })
    if (typeof t === 'string') return t.length > max ? t.slice(0, max) : t
  } catch {
    // fall back to the plain read
  }
  const all = await $.fs.read(path)
  if (typeof all !== 'string') throw new Error('read did not return text')
  return all.length > max ? all.slice(0, max) : all
}

async function readNotifyState($: any, root: string) {
  const md = await readCapped($, `${root}/${PROJECT}`, 20000).catch(() => '')
  const env = await $.env.get('BDH_NOTIFY').catch(() => undefined)
  return notifyState(md, env)
}

async function notify($: any, now: number, text: string, runList: Record<string, Run>) {
  try {
    lastLookAt = Date.now()
    if (now - notifyCheckedAt >= NOTIFY_CHECK_MS) {
      notifyCheckedAt = now
      notifyOn = (await readNotifyState($, statsRoot)).on
    }
    const shown = notifier.tick({ board: text, runs: runList, on: notifyOn, at: now })
    if (!shown) return
    await loadNotes($)
    notes = addNote(notes, now, shown)
    try {
      await $.store.set(notesKey(), notes)
    } catch {
      // kept in memory only
    }
    raise($, shown)
    $.ui.invalidate('ui.render')
  } catch {
    // A notification must never break the collector.
  }
}

// Board sync: a task's mark follows its agent (the rules are boardMoves in
// scripts/stats-model.js). A run that starts marks its task working, one that
// completes marks it done, so the board no longer waits for the main session to
// remember. Only the mark of the lines named changes; a line edited since it was
// read is left alone. Off with `Board sync: off` in project.md or BDH_BOARD_SYNC=0
// (read again at most every 30 s). Returns the board as it now is.
let syncOn = true
let syncCheckedAt = -Infinity

async function syncBoard($: any, now: number, before: Record<string, Run>, after: Record<string, Run>, text: string): Promise<string> {
  try {
    // A board cut at the read cap is never written back.
    if (!text || text.length >= MAX_BOARD_BYTES) return text
    if (now - syncCheckedAt >= NOTIFY_CHECK_MS) {
      syncCheckedAt = now
      const md = await readCapped($, `${statsRoot}/${PROJECT}`, 20000).catch(() => '')
      syncOn = boardSyncOn(md, await $.env.get('BDH_BOARD_SYNC').catch(() => undefined))
    }
    if (!syncOn) return text
    const moves = boardMoves(before, after, text)
    if (!moves.length) return text
    const r = applyBoardMoves(text, moves)
    if (!r.moves.length) return text
    await $.fs.write(`${statsRoot}/${BOARD}`, r.text)
    boardText = r.text
    boardTasks = tasksOf(r.text)
    return r.text
  } catch {
    // The board stays as it was; the planet still says when a working task's agents have finished.
    return text
  }
}

const recordKey = () => `${KEY_RECORD}${statsRoot}/${sessionId}`
const runsKey = () => `${KEY_RUNS}${statsRoot}/${sessionId}`

// The stored side: this session's runs come back after a reload, the other
// sessions' records make the all-time totals, and the runs of old sessions go.
async function loadStats($: any, root: string) {
  statsRoot = root
  try {
    sessionId = await $.session.id()
    const keys: string[] = await $.store.keys()
    const kept = (await $.store.get(runsKey())) as { runs?: Record<string, Run>; main?: Tokens } | undefined
    runs = keepNewest(kept?.runs && typeof kept.runs === 'object' ? kept.runs : {})
    // Steps seen since this module loaded stay; a stored reading from before a reload wins when it is larger.
    if (kept?.main && kept.main.total > mainTokens.total) mainTokens = kept.main
    for (const k of keys) if (k.startsWith(`${KEY_RUNS}${root}/`) && k !== runsKey()) await $.store.delete(k)
    const list: SessionRecord[] = []
    for (const k of keys) {
      if (!k.startsWith(`${KEY_RECORD}${root}/`) || k === recordKey()) continue
      const r = (await $.store.get(k)) as SessionRecord | undefined
      if (r && typeof r.sessionId === 'string') list.push(r)
    }
    others = list
    myRecord = ((await $.store.get(recordKey())) as SessionRecord | undefined) ?? null
  } catch {
    // The store or the session id failed: empty stats; the other sessions' records are left out.
    others = []
    myRecord = null
  }
}

async function collectStats($: any) {
  // Without a board there is nothing to show, so nothing is collected.
  // A look that never ended (an API call that did not answer) must not stop the next ones for good.
  if (!hasBoard || (collecting && Date.now() - collectingSince < 60000)) return
  collecting = true
  collectingSince = Date.now()
  try {
    if (others === null) {
      const root = await $.session.root()
      try {
        await loadStats($, root)
      } catch {
        // The store failed: collect without the other sessions' records, and keep telling of changes.
        statsRoot = root
        others = []
      }
    }
    const now: number = await $.clock.now()
    const [list, usage, model, board] = await Promise.all([
      $.agent.list().catch(() => []),
      $.session.usage().catch(() => null),
      $.session.model().catch(() => null),
      readCapped($, `${statsRoot}/${BOARD}`, MAX_BOARD_BYTES).catch(() => ''),
    ])
    let text = typeof board === 'string' ? board : ''
    if (text !== boardText) {
      boardText = text
      boardTasks = tasksOf(text)
    }
    const before = runs
    runs = updateRuns(runs, list, now, boardTasks)
    text = await syncBoard($, now, before, runs, text)
    await notify($, now, text, runs)
    const agentTokens = Object.values(runs).reduce((t, r) => addTokens(t, r.tokens), emptyTokens())
    myRecord = mergeSessionRecord(myRecord, {
      sessionId,
      at: now,
      costUsd: typeof usage?.cost?.usd === 'number' && Number.isFinite(usage.cost.usd) ? usage.cost.usd : null,
      tokens: addTokens(mainTokens, agentTokens),
      runs: Object.keys(runs).length,
      mainTokens: mainTokens, // what the main conversation used alone, for the all-time overhead line
    })
    // Written when what is kept changes, not with every tick of a run still going,
    // and, while a run is going, at least every 30 s so its last sighting of a run stays near the truth.
    const keptSig = JSON.stringify([{ ...myRecord, at: 0 }, Object.values(runs).map(r => ({ ...r, lastSeen: 0 })), mainTokens])
    if (keptSig !== storedSig || (now - storedAt > PUSH_AGAIN_MS && Object.values(runs).some(r => r.endTime === null))) {
      storedSig = keptSig
      storedAt = now
      await $.store.set(recordKey(), myRecord)
      await $.store.set(runsKey(), { runs, main: mainTokens })
    }
    // Pushed only while the planet server runs.
    if (!planetUrl) return
    const stats = buildStats({
      now,
      project: statsRoot.split(/[\\/]/).filter(Boolean).pop() ?? '',
      usage,
      model: model ?? mainModel,
      effort: mainEffort,
      main: mainTokens.total > 0 ? mainTokens : null,
      runs,
      tasks,
      records: [...(others ?? []), myRecord],
    })
    const sig = JSON.stringify({ ...stats, updatedAt: 0 })
    if (sig !== pushedSig || now - pushedAt > PUSH_AGAIN_MS) {
      const r = await $.process.run(['node', `${$.plugin.root}/scripts/planet.js`, '--push', planetUrl], {
        stdin: JSON.stringify(stats),
        env: { PLANET_TOKEN: planetToken },
        timeoutMs: 8000,
      })
      if (r.exitCode === 0) {
        pushedSig = sig
        pushedAt = now
      } else pushedSig = ''
    }
  } catch {
    pushedSig = ''
  } finally {
    collecting = false
  }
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
        // Two secrets, made for this run: one lets the hooks push statistics (and ask
        // for link codes), the other lets the page read the board and statistics. The
        // read key never goes in a link: the page trades a one-time code for it.
        planetToken = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, '')
        planetReadKey = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, '')
        const child = $.process.spawn({
          argv: ['node', `${$.plugin.root}/scripts/planet.js`, root, '--no-open'],
          env: { PLANET_TOKEN: planetToken, PLANET_READ_KEY: planetReadKey },
        })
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
            pushedSig = ''
            void collectStats($)
            $.ui.invalidate('ui.render')
          }
        }
        if (!found) reject(new Error(err.trim() || 'the planet server stopped before it was ready'))
      } catch (e) {
        if (!found) reject(e instanceof Error ? e : new Error(String(e)))
      } finally {
        // The server is gone: the next /team-planet starts a new one.
        planetUrl = ''
        planetToken = ''
        planetReadKey = ''
        pushedSig = ''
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

// The planet's links: the address with a one-time code in the hash (good for 60 s and
// one use; the page trades it for the read key and clears it from the address bar). The
// read key is never in a link, so it is never in text Claude shows. The code comes from
// `planet.js --code`, with the run's secret in its environment. Null when none could be made.
async function planetLink($: any, url: string, mini = false): Promise<string | null> {
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/scripts/planet.js`, '--code', url], {
      env: { PLANET_TOKEN: planetToken },
      timeoutMs: 8000,
    })
    const code = typeof r.stdout === 'string' ? r.stdout.trim() : ''
    if (r.exitCode === 0 && /^[0-9a-f]{32}$/.test(code)) return `${url}#${mini ? 'mini&' : ''}c=${code}`
  } catch {
    // no code: the caller says so
  }
  return null
}

// What to tell the user when no window opened: a fresh link they can open by hand
// (it works once, for 60 s), or the bare address when no code could be made.
async function handLink($: any, url: string): Promise<string> {
  const link = await planetLink($, url)
  return link ? `${link} (works once, for 60 seconds)` : `${url} (could not make a link that opens the board; try /team-planet again)`
}

// Everything is opened by `planet.js`, which checks the address (http://127.0.0.1
// only) and starts the browser without a shell. The module itself never starts a
// browser, so an address can not run a command.
async function planetOpen($: any, flag: '--open-window' | '--open-browser', link: string | null): Promise<boolean> {
  if (!link) return false
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/scripts/planet.js`, flag, link], { timeoutMs: 10000 })
    return r.exitCode === 0
  } catch {
    return false
  }
}

// The full page in the default browser. False when none could be started.
const openInBrowser = async ($: any, url: string) => planetOpen($, '--open-browser', await planetLink($, url))

// The call-style window: a small chromeless app window with the compact planet
// (`#mini`). If that fails, the old way: the full page in the default browser.
// Says which one it was, or that neither opened.
async function openPlanetWindow($: any, url: string): Promise<'window' | 'browser' | 'none'> {
  if (await planetOpen($, '--open-window', await planetLink($, url, true))) return 'window'
  return (await openInBrowser($, url)) ? 'browser' : 'none'
}

// ---------- /team-status: the board as text, with no model call ----------
// `git status` runs here ($.process.run). The board, the sprint's cost from the
// history and the layout are scripts/status.js, started as a program because the
// history is a folder of files to read; the live statistics go to it on stdin. If
// node is missing or the script fails, the same text is made here from the board
// and git alone (no history), so the command always answers.
const GIT_STATUS = ['git', 'status', '--porcelain=v1', '-b']

async function gitStatus($: any, root: string): Promise<string | null> {
  try {
    const r = await $.process.run(GIT_STATUS, { cwd: root, timeoutMs: 3000 })
    return r.exitCode === 0 && typeof r.stdout === 'string' ? r.stdout : null
  } catch {
    return null
  }
}

// The statistics as the module has them now (the session's agents), or null with no board.
async function liveStats($: any, root: string): Promise<unknown> {
  try {
    await checkBoard($, root)
    if (!hasBoard) return null
    if (others === null) await collectStats($)
    if (others === null) return null
    const [usage, model] = await Promise.all([$.session.usage().catch(() => null), $.session.model().catch(() => null)])
    return buildStats({
      now: await $.clock.now(),
      project: root.split(/[\\/]/).filter(Boolean).pop() ?? '',
      usage,
      model: model ?? mainModel,
      effort: mainEffort,
      main: mainTokens.total > 0 ? mainTokens : null,
      runs,
      tasks: boardTasks,
      records: [...(others ?? []), ...(myRecord ? [myRecord] : [])],
    })
  } catch {
    return null
  }
}

async function statusText($: any): Promise<string> {
  const root: string = await $.session.root()
  const [git, stats] = await Promise.all([gitStatus($, root), liveStats($, root)])
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/scripts/status.js`, root, '--stdin'], {
      stdin: JSON.stringify({ git, stats }),
      timeoutMs: 8000,
    })
    if (r.exitCode === 0 && typeof r.stdout === 'string' && r.stdout.trim()) return r.stdout.trimEnd()
  } catch {
    // no node: the text is made here
  }
  let board: string | null = null
  try {
    board = await readCapped($, `${root}/${BOARD}`, MAX_BOARD_BYTES)
  } catch {
    board = null
  }
  return formatStatus({ board, stats: null, git, project: root.split(/[\\/]/).filter(Boolean).pop() ?? '' })
}

// One planet window per project. Before it opens one, the module asks the server
// (`planet.js --window`, the run's secret in its environment) whether a page is open:
// the server counts a page as open while it keeps asking for the board. If one is, no
// new window opens. `planet.js --focus-window` (the title, "<project> · Team planet", in $PLANET_WINDOW_TITLE) brings it to
// the front (the page sets that title itself), and the open page also calls
// window.focus() and says so, when the server's x-planet-focus count rises. If the
// server cannot be asked, a window opens as it always did.
const projectOf = (root: string) => root.split(/[\\/]/).filter(Boolean).pop() ?? ''

// True when a page is open, false when none is, null when the server could not be asked.
async function planetWindowOpen($: any, url: string): Promise<boolean | null> {
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/scripts/planet.js`, '--window', url], {
      env: { PLANET_TOKEN: planetToken },
      timeoutMs: 8000,
    })
    const said = typeof r.stdout === 'string' ? r.stdout.trim() : ''
    if (r.exitCode !== 0) return null
    return said === 'open' ? true : said === 'closed' ? false : null
  } catch {
    return null
  }
}

// Brings the open window to the front; false when the system could not do it.
async function focusPlanetWindow($: any, root: string): Promise<boolean> {
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/scripts/planet.js`, '--focus-window'], {
      env: { PLANET_WINDOW_TITLE: `${projectOf(root)} · Team planet` },
      timeoutMs: 10000,
    })
    return r.exitCode === 0
  } catch {
    return false
  }
}

// 'focused' or 'hidden' when a window is already open (nothing new should open), null when none is.
async function reusePlanetWindow($: any, url: string, root: string): Promise<'focused' | 'hidden' | null> {
  if ((await planetWindowOpen($, url)) !== true) return null
  return (await focusPlanetWindow($, root)) ? 'focused' : 'hidden'
}

const hiddenNote = (root: string) => `The planet window is already open: look for “${projectOf(root)} · Team planet” in your taskbar.`

let opening = false
let note = '' // what the last press of "Open planet window" did, shown in the pane
async function openFromPane($: any) {
  if (opening) return
  opening = true
  note = 'Opening the planet window…'
  $.ui.invalidate('ui.render')
  try {
    const root: string = await $.session.root()
    const url = await startPlanet($, root)
    const reuse = await reusePlanetWindow($, url, root)
    if (reuse) {
      note = reuse === 'focused' ? '' : hiddenNote(root)
      return
    }
    const how = await openPlanetWindow($, url)
    note = how === 'window' ? '' : how === 'browser' ? `Opened in your browser: ${url}` : `Could not open a window. Open this address yourself: ${await handLink($, url)}`
  } catch (e) {
    note = `Could not start the planet: ${e instanceof Error ? e.message : String(e)}`
  } finally {
    opening = false
    $.ui.invalidate('ui.render')
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    let root = ''
    try {
      const commands = [
        { name: 'team-map', description: 'Open the Team map pane, with the button for the planet window' },
        {
          name: 'team-planet',
          description: 'Open the team planet in a small window, or bring the open one to the front (new: another window, full: in your browser)',
        },
        // Not "status": Claude Code has its own /status.
        { name: 'team-status', description: 'Print the board: progress, next task, blocked, sprint cost, git. No model call' },
        { name: 'team-notify', description: 'Check the notifications: on or off and why, the last 5, and send a test toast' },
      ]
      for (const c of commands) {
        try {
          await $.command.register(c)
        } catch {
          // one command that cannot register must not stop the others
        }
      }
      try {
        root = await $.session.root()
        if (!statsRoot) statsRoot = root
      } catch {
        // tried again by the timer below
      }
      try {
        await loadNotes($) // the last notifications come back after a reload
      } catch {
        // no earlier notifications
      }
      if (root) {
        try {
          await checkBoard($, root)
        } catch {
          // the timer looks again
        }
      }
      try {
        if (hasBoard) void $.ui.open({ id: PANE, title: TITLE })
      } catch {
        // no pane
      }
    } finally {
      try {
        $.clock.every(2000, async () => {
          try {
            if (!root) {
              root = await $.session.root()
              if (!statsRoot) statsRoot = root
            }
            if (await checkBoard($, root)) $.ui.invalidate('ui.render')
          } catch {
            // the next tick looks again
          }
        })
      } catch {
        // no board timer
      }
      try {
        $.clock.every(STATS_EVERY_MS, () => collectStats($))
      } catch {
        // no stats timer
      }
    }
    return next(e)
  })

  // Notes the main conversation's model, its effort and its tokens as each model
  // request ends; changes nothing in the request.
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    try {
      if (!e.agentId) {
        mainModel = r?.usage?.model ?? e.model
        mainEffort = e.effort ?? null
        if (r?.usage) mainTokens = addTokens(mainTokens, tokensOfUsage([r.usage]))
      }
    } catch {
      // Statistics must never touch a request.
    }
    return r
  })

  on('command.run', { command: 'team-map' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    return { text: 'Team map opened.' }
  })

  on('command.run', { command: 'team-planet' }, async ($, e) => {
    try {
      const root: string = await $.session.root()
      const url = await startPlanet($, root)
      if (/^\s*full\b/i.test(e.args ?? '')) {
        return {
          text: (await openInBrowser($, url))
            ? `Planet opened in your browser: ${url}`
            : `Could not open a browser. Open this address yourself: ${await handLink($, url)}`,
        }
      }
      // One window per project: an open one is brought to the front; `new` opens another anyway.
      if (!/^\s*new\b/i.test(e.args ?? '')) {
        const reuse = await reusePlanetWindow($, url, root)
        if (reuse)
          return {
            text:
              reuse === 'focused'
                ? 'The planet window is already open: brought to the front. (/team-planet new opens another one)'
                : `${hiddenNote(root)} (/team-planet new opens another one)`,
          }
      }
      const how = await openPlanetWindow($, url)
      return {
        text:
          how === 'window'
            ? `Planet window opened: ${url} (/team-planet full for the whole page)`
            : how === 'browser'
              ? `Planet opened in your browser: ${url}`
              : `Could not open a window. Open this address yourself: ${await handLink($, url)}`,
      }
    } catch (e) {
      return { text: `Could not start the planet: ${e instanceof Error ? e.message : String(e)}. It needs node on your PATH.` }
    }
  })

  // The board as text, from the board file, the statistics and git: no model call.
  on('command.run', { command: 'team-status' }, async $ => {
    try {
      return { text: await statusText($) }
    } catch (e) {
      return { text: `Could not read the board: ${e instanceof Error ? e.message : String(e)}` }
    }
  })

  // Checks the notifications in one step: the state, the last ones, and a test of both ways.
  on('command.run', { command: 'team-notify' }, async $ => {
    try {
      const root: string = await $.session.root()
      await checkBoard($, root)
      if (hasBoard) await collectStats($)
      if (!statsRoot) statsRoot = root
      await loadNotes($)
      const state = await readNotifyState($, root)
      const ago = lastLookAt ? Math.max(0, Math.round((Date.now() - lastLookAt) / 1000)) : -1
      const collector = !hasBoard
        ? 'not running: there is no .bdh-stack/tasks.md here (run /bdh-stack:start)'
        : ago < 0
          ? 'waiting for its first look at the board (every 5 s)'
          : `running, last look ${ago} s ago`
      const toast = raise($, 'bdh-stack notifications work')
      return { text: notifyReport({ state, notes, collector, toast }) }
    } catch (e) {
      return { text: `Could not check the notifications: ${e instanceof Error ? e.message : String(e)}` }
    }
  })

  // The same on every surface: one button, and a dim line only when there is
  // something to say.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e) as any
    const line = note || (checked && !hasBoard ? 'No .bdh-stack/tasks.md here yet: run /bdh-stack:start' : '')
    return (
      <Box flexDirection="column" paddingX={1}>
        <Button
          label={opening ? 'Opening…' : 'Open planet window'}
          variant="primary"
          onPress={() => {
            void openFromPane($)
          }}
        />
        {line && <Text dimColor>{line}</Text>}
      </Box>
    )
  })
}
