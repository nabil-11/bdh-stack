// Serves the team board as an interactive planet on this machine.
//
//   node planet.js [projectRoot] [--port N] [--no-open] [--watch-stdin]
//   node planet.js --open-window <url>
//   node planet.js --open-browser <url>
//   node planet.js --push <url>      (stats JSON on stdin; token in $PLANET_TOKEN)
//   node planet.js --code <url>      (prints a one-time link code; token in $PLANET_TOKEN)
//
// It listens on 127.0.0.1 only (port 0, a free one, unless --port says), prints
// one line, `PLANET_URL http://127.0.0.1:<port>/`, once it is listening, and
// opens that address in the default browser unless --no-open. It runs until it
// is killed. With --watch-stdin it also stops when its standard input closes,
// for a parent that holds a pipe open; a parent that starts it with stdin
// already closed must not pass it.
//
// --open-window <url> is a one-shot: it opens this machine's own address
// (http://127.0.0.1:<port>/, see safeLocalUrl) in a small chromeless app window,
// like a call window, and exits. It tries Edge, then Chrome (and Chromium on
// Linux), then the default browser. --open-browser <url> opens it in the default
// browser only. Exit code 0 if a window or tab was opened, 1 if none could be.
// Programs are started without a shell, so an address can never run a command.
//
//   /            the page (planet.html); holds no data, so it needs no key
//   /vendor/three.module.js, /vendor/three.core.js   three.js for the 3D Team view (MIT),
//                and /vendor/*.woff2, the page's fonts (OFL), shipped in scripts/vendor;
//                no key, cached an hour
//   /board.json  { project, updated, writable, groups, tasks } read from
//                <projectRoot>/.bdh-stack/tasks.md on every request, or
//                { missing: true, writable } when the file is not there. Each task
//                also has line (1-based line of the file), rev (8 hex of the sha1
//                of that line) and evidence. writable: the page may change tasks.
//                groups: [{ name, goal, kind: 'sprint' | 'backlog' | 'other', next }] in
//                file order; `name` is what POST /task/add takes as `group`, and `next`
//                is the label a task added there gets ('S5-11'; '' unless a sprint).
//                Both JSON files carry an ETag and answer 304 (no body) to a matching
//                If-None-Match, after the key check. They stay `no-store`: the page
//                sends If-None-Match itself.
//   /stats.json  the latest statistics (see stats-model.js), or
//                { available: false, reason } until some arrive
//                Per board task: byTask[taskId] = { runs, tokens, costUsd, durationMs,
//                lastRunAt, label, title }; each agents[] entry has durationMs.
//                It also holds what the module does not know: past agent runs read
//                from Claude Code's history on this machine, read-only (history.js),
//                re-read at most every 60 s, and sooner (5 s) when an agent has just
//                finished. Those runs say source: 'history'; the sections that
//                depend on runs (byRole, byTask, byGroup, overhead, coverage) are
//                worked out again with them. A project with no history gets none.
//                Both JSON files need the run's read key in the x-planet-key
//                header: $PLANET_READ_KEY, given by the module that started the
//                server. The page gets it by trading the link's one-time code (#c=, see /pair). Without
//                that variable (a dev run) they are open, and a warning is printed.
//   POST /task/edit    { line, rev, title?, owner? }   change a task's title and/or owner
//   POST /task/delete  { line, rev }   remove a task line; it is kept under
//                      "## Deleted" in .bdh-stack/archive.md
//   POST /task/restore { line, raw }   put a deleted line back before `line`
//   POST /task/status  { line, rev, status: 'todo' | 'doing' | 'done' }   set the mark
//                      to [ ], [~] or [x]; the rest of the line stays. 400 bad-status.
//   POST /task/add     { group, title, owner, blockedBy? }   append a task as the last
//                      task line of the group (a name from board.json's groups); a sprint
//                      gives it the next label, "- [ ] S5-11 <title> — owner: <owner> —
//                      evidence: added in the planet window — blocked by: <blockedBy or
//                      nothing>". 200 { ok, task }; 400 bad-title | bad-owner |
//                      bad-blocked | bad-body; 404 no-group.
//                Each needs x-planet-key (the read key), x-planet-write: 1 and
//                content-type: application/json, and a body of at most 16 KB. With no
//                read key the answer is 403 { error: 'read-only' }; a wrong key or
//                header, 403 { error: 'forbidden' }. Answers: 200 { ok: true, ... },
//                400 { error: bad-title | bad-owner | bad-status | bad-blocked | bad-body },
//                404 { error: 'no-task' | 'no-group' },
//                409 { error: 'changed' } (the line changed since the page read it),
//                413 too large, 500 { error: 'write-failed' }. No CORS headers are
//                ever sent, so no other web page can make these calls.
//   POST /code   (x-planet-token, like /stats) a one-time code for a link: { code }, 32 hex
//                characters, good for 60 s and one use; at most 5 wait at a time. The module
//                asks for it with `--code` and puts it in the link: <address>#c=<code>.
//   POST /pair   { code } trades a code for the read key: 200 { key }. It needs
//                x-planet-write: 1, content-type: application/json and (when sent) this
//                server's own Origin, like the /task/* routes, but no key. A wrong,
//                used or expired code: 401 { error: 'bad-code' }; after 10 wrong ones within a
//                minute, more wrong ones get 429 { error: 'slow-down'}. A valid code still pairs.
//   POST /stats  how they arrive: the hooks module runs `--push` with the JSON on
//                stdin. It needs the run's secret in the x-planet-token header; the
//                secret is $PLANET_TOKEN, given to the server by the module that
//                started it. Without that variable the server takes no statistics.
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { open, readFile, rename, rm, stat } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_BOARD_BYTES, addDeleted, addTaskLine, deleteTaskLine, editTaskLine, nextLabel, parse, removeDeleted, restoreTaskLine, setTaskStatus } from './board-model.js'
import { checkToken, MAX_BODY, parsePosted, withHistory } from './stats-model.js'
import { createHistory } from './history.js'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const BOARD = join('.bdh-stack', 'tasks.md')
const ARCHIVE = join('.bdh-stack', 'archive.md')
// The largest body a task change may carry.
export const MAX_WRITE_BODY = 16 * 1024
// A one-time link code: its life, how many wait at once, and how many wrong ones
// are allowed in a minute.
export const CODE_TTL_MS = 60000
const MAX_CODES = 5
const MAX_PAIR_FAILS = 10
const PAIR_WINDOW_MS = 60000
const JSON_TYPE = 'application/json; charset=utf-8'

function options(argv) {
  const out = { root: '', port: 0, open: true, watchStdin: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--no-open') out.open = false
    else if (a === '--watch-stdin') out.watchStdin = true
    else if (a === '--port') out.port = Number(argv[++i])
    else if (a.startsWith('--port=')) out.port = Number(a.slice(7))
    else if (!a.startsWith('--') && !out.root) out.root = a
  }
  if (!Number.isInteger(out.port) || out.port < 0 || out.port > 65535) {
    console.error('planet: --port needs a number from 0 to 65535')
    process.exit(2)
  }
  out.root = resolve(out.root || process.cwd())
  return out
}

// The command that opens an address in the default browser, with no shell: on
// Windows rundll32 hands it to the shell's URL handler, so no `&` or quote in it
// is ever read by cmd.exe.
export function browserCommand(url, platform = process.platform) {
  if (platform === 'win32') return ['rundll32', ['url.dll,FileProtocolHandler', url], { windowsHide: true }]
  if (platform === 'darwin') return ['open', [url], {}]
  return ['xdg-open', [url], {}]
}

// Opens a local address in the default browser; false when it is not one of ours
// or no browser could be started.
export async function openBrowser(url) {
  const safe = safeLocalUrl(url)
  if (!safe) return false
  const [cmd, args, extra] = browserCommand(safe)
  return launch(cmd, args, extra)
}

// Runs a program detached and says whether it started: false when it cannot be
// found or exits with an error, true when it exits 0 or is still running after
// a moment (a browser that became the window's process keeps running).
function launch(cmd, args, extra = {}) {
  return new Promise(done => {
    let child
    const end = ok => {
      clearTimeout(timer)
      done(ok)
    }
    const timer = setTimeout(() => end(true), 1500)
    try {
      child = spawn(cmd, args, { stdio: 'ignore', detached: true, ...extra })
    } catch {
      return end(false)
    }
    child.on('error', () => end(false))
    child.on('exit', code => end(code === 0))
    child.unref()
  })
}

export const WINDOW = { width: 440, height: 620, x: 60, y: 60 }

// The command lines to try for a call-style window, best first. Only programs
// that exist on this machine (Windows) or that can be started (elsewhere).
export function windowCommands(url, platform = process.platform, env = process.env, exists = existsSync) {
  const app = [`--app=${url}`, `--window-size=${WINDOW.width},${WINDOW.height}`, `--window-position=${WINDOW.x},${WINDOW.y}`]
  if (platform === 'win32') {
    const roots = [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean)
    const find = rel => roots.map(r => join(r, rel)).filter(p => exists(p))
    return [
      ...find(join('Microsoft', 'Edge', 'Application', 'msedge.exe')),
      ...find(join('Google', 'Chrome', 'Application', 'chrome.exe')),
    ].map(cmd => [cmd, app, {}])
  }
  if (platform === 'darwin')
    return ['Google Chrome', 'Microsoft Edge'].map(name => ['open', ['-na', name, '--args', ...app], {}])
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].map(cmd => [cmd, app, {}])
}

// Only this machine's own address: this is not a general launcher. The address
// is parsed, then rebuilt from its parts, and only an input equal to the rebuilt
// string passes: http:, the host exactly 127.0.0.1 (the server binds IPv4 only, so
// not `localhost`), no user or password, a whole-number port, a plain path, no
// query, and a hash of letters, digits and = & , - only (a one-time code rides in it).
// Returns the rebuilt address, or null.
export function safeLocalUrl(input) {
  if (typeof input !== 'string' || input.length > 400) return null
  let u
  try {
    u = new URL(input)
  } catch {
    return null
  }
  if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || u.username || u.password || u.search) return null
  if (u.port !== '' && !(/^\d{1,5}$/.test(u.port) && Number(u.port) >= 1 && Number(u.port) <= 65535)) return null
  if (!/^\/[a-z0-9._~/-]*$/i.test(u.pathname)) return null
  const hash = /^#[a-z0-9=&,-]*$/i.test(u.hash) ? u.hash : ''
  const rebuilt = `http://127.0.0.1${u.port ? `:${u.port}` : ''}${u.pathname}${hash}`
  return rebuilt === input ? rebuilt : null
}

export const isLocalUrl = url => safeLocalUrl(url) !== null

export async function openWindow(url) {
  const safe = safeLocalUrl(url)
  if (!safe) return false
  for (const [cmd, args, extra] of windowCommands(safe)) if (await launch(cmd, args, extra)) return true
  // No Chromium browser: the default one opens it as a tab.
  return openBrowser(safe)
}

// Reads a request's body as text, at most `limit` bytes; null when it is longer.
// A body that is too long ends the connection, unless `keepOpen`: then what is
// still coming is thrown away, so the caller can answer before closing it.
function readBody(req, limit, keepOpen = false) {
  return new Promise(done => {
    let size = 0
    let over = false
    const chunks = []
    req.on('data', c => {
      if (over) return
      size += c.length
      if (size > limit) {
        over = true
        chunks.length = 0
        done(null)
        if (!keepOpen) req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => done(Buffer.concat(chunks).toString('utf8')))
    req.on('error', () => done(null))
  })
}

// The board file as text: at most MAX_BOARD_BYTES of it, so a huge file cannot
// hold the server.
export async function readBoardText(file) {
  const fh = await open(file, 'r')
  try {
    const buf = Buffer.alloc(MAX_BOARD_BYTES)
    const { bytesRead } = await fh.read(buf, 0, MAX_BOARD_BYTES, 0)
    return buf.subarray(0, bytesRead).toString('utf8')
  } finally {
    await fh.close()
  }
}

// A file as text for a change that will write it back: all of it (a file over the
// cap is refused, not cut short) and only if it is valid UTF-8 (so no byte is
// changed by the round trip). null when the file is not there.
async function readWhole(file) {
  let size
  try {
    size = (await stat(file)).size
  } catch (e) {
    if (e?.code === 'ENOENT') return null
    throw e
  }
  if (size > MAX_BOARD_BYTES) throw new Error('file too large to change')
  const buf = await readFile(file)
  const text = buf.toString('utf8')
  if (!Buffer.from(text, 'utf8').equals(buf)) throw new Error('file is not valid UTF-8')
  return text
}

// Renames a file over another; on Windows a program holding the target (an editor,
// a virus scan) makes this fail for a moment, so try a few times.
async function renameOver(from, to) {
  for (let i = 0; ; i++) {
    try {
      return await rename(from, to)
    } catch (e) {
      if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e?.code)) throw e
      await new Promise(r => setTimeout(r, 25 * (i + 1)))
    }
  }
}

// Writes `after` over `file` without ever leaving it half written: the new text goes
// to a temporary file in the same folder, which is renamed over the file. `before`
// is the text the change was made from (null: the file was not there); when the file
// is not that any more at the last moment, nothing is written and the answer is false.
// The temporary file is removed whatever happens.
export async function replaceFile(file, before, after) {
  const tmp = join(dirname(file), `.${basename(file)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
  try {
    const fh = await open(tmp, 'wx')
    try {
      await fh.writeFile(after, 'utf8')
      await fh.sync()
    } finally {
      await fh.close()
    }
    // Accepted race: a program that writes the file between this check and the rename
    // is overwritten; the window is a few milliseconds and no lock is available.
    if ((await readWhole(file)) !== before) return false
    await renameOver(tmp, file)
    return true
  } finally {
    await rm(tmp, { force: true }).catch(() => {})
  }
}

// The status each answer of a board change has.
const WRITE_ERRORS = { 'bad-title': 400, 'bad-owner': 400, 'bad-status': 400, 'bad-blocked': 400, 'bad-body': 400, 'no-task': 404, 'no-group': 404, changed: 409 }

// The Content-Security-Policy of a page: its one inline script is allowed by its
// sha256, not by 'unsafe-inline'. Styles stay 'unsafe-inline': the page sets
// style="" attributes, which a hash cannot cover. Nothing may frame the page,
// change its base address or submit a form.
export function pageCsp(html) {
  const hashes = [...String(html).matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .filter(m => !/\ssrc\s*=/i.test(m[0].slice(0, m[0].indexOf('>'))))
    .map(m => `'sha256-${createHash('sha256').update(m[1] ?? '', 'utf8').digest('base64')}'`)
  return [
    "default-src 'none'",
    // 'self' lets the page import three.js from /vendor/ (the server's only scripts).
    `script-src 'self' ${hashes.join(' ') || "'none'"}`,
    "style-src 'unsafe-inline'",
    // the page's fonts, shipped in vendor/ (OFL)
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}
const DATA_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
// The only script files the server gives out: three.js (MIT, see vendor/three.LICENSE),
// which the page imports for its 3D Team view. three.module.js imports ./three.core.js.
export const VENDOR = {
  '/vendor/three.module.js': 'three.module.js',
  '/vendor/three.core.js': 'three.core.js',
  // bloom post-processing: three.js add-ons joined into one file that imports ./three.module.js
  '/vendor/three-bloom.js': 'three-bloom.js',
  // fonts (SIL OFL 1.1, see vendor/*.LICENSE): Space Grotesk, Inter, JetBrains Mono
  '/vendor/space-grotesk-500.woff2': 'space-grotesk-latin-500-normal.woff2',
  '/vendor/space-grotesk-600.woff2': 'space-grotesk-latin-600-normal.woff2',
  '/vendor/inter.woff2': 'inter-latin-wght-normal.woff2',
  '/vendor/jetbrains-mono-500.woff2': 'jetbrains-mono-latin-500-normal.woff2',
}
const vendorCache = {}

// `token`: the secret a POST /stats must carry; none (or a short one) means
// statistics are not taken. `readKey`: the key GET /board.json and /stats.json
// need in x-planet-key; none means they are open (a dev run), a short one means
// nobody gets in.
//
// `history`: a reader of the project's past agent runs (createHistory); none means
// the statistics are the module's alone. It is read at most every `historyEveryMs`.
export function makeServer(root, { token = '', readKey = '', history = null, historyEveryMs = 60000, clock = Date.now } = {}) {
  const project = basename(root)
  // Tasks can be changed only with a read key (a short one lets nobody in).
  const writable = readKey.length >= 16
  let stats = null
  let historyAt = 0 // when the history was last looked at; 0 = never
  let finishedSeen = -1 // agents seen finished in the last statistics
  let again = null // the timer of a refresh asked for by a finished agent
  const reload = () => {
    if (!history) return Promise.resolve()
    return history
      .refresh()
      .catch(() => {})
      .finally(() => {
        historyAt = Date.now()
      })
  }
  // A finished agent has just written its transcript: look again soon (not at
  // once, and not more often than every 5 s).
  const soon = () => {
    if (!history || again) return
    const wait = Math.max(1500, 5000 - (Date.now() - historyAt))
    again = setTimeout(() => {
      again = null
      void reload()
    }, wait)
    again.unref()
  }
  let merged = { key: '', body: null }
  const withPast = async () => {
    if (!history) return stats
    if (historyAt === 0) await Promise.race([reload(), new Promise(r => setTimeout(r, 3000).unref())])
    else if (Date.now() - historyAt > historyEveryMs) void reload()
    let tasks = []
    let text = ''
    try {
      text = await readBoardText(join(root, BOARD))
      tasks = parse(text).tasks
    } catch {
      // no board: the past runs match nothing
    }
    const key = `${stats.receivedAt}|${history.version}|${text.length}|${text.slice(0, 64)}|${text.slice(-64)}`
    if (merged.key !== key) merged = { key, body: withHistory(stats, history.runs(tasks), tasks) }
    return merged.body
  }
  const send = (res, status, type, body, csp = DATA_CSP, extra = {}) => {
    res.writeHead(status, {
      ...extra,
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': csp,
    })
    res.end(body)
  }
  const json = (res, status, body) => send(res, status, JSON_TYPE, JSON.stringify(body))
  // A JSON answer with an ETag: 304 with no body when the request already has it.
  const tagged = (req, res, body) => {
    const etag = `"${createHash('sha1').update(body, 'utf8').digest('hex').slice(0, 20)}"`
    const same = String(req.headers['if-none-match'] ?? '')
      .split(',')
      .some(v => v.trim().replace(/^W\//, '') === etag || v.trim() === '*')
    return send(res, same ? 304 : 200, JSON_TYPE, same ? '' : body, DATA_CSP, { etag })
  }
  // One-time link codes: random, kept in memory, each good once for CODE_TTL_MS.
  let codes = [] // { code, expires }, oldest first
  let misses = [] // when a wrong code was tried
  const issueCode = () => {
    if (!writable) return ''
    const now = clock()
    codes = codes.filter(c => c.expires > now)
    const code = randomBytes(16).toString('hex')
    codes.push({ code, expires: now + CODE_TTL_MS })
    if (codes.length > MAX_CODES) codes.splice(0, codes.length - MAX_CODES)
    return code
  }
  // True once for a code that was issued and has not expired; it is spent at once.
  // Every waiting code is compared, in constant time, whatever the first answer.
  const takeCode = provided => {
    const now = clock()
    codes = codes.filter(c => c.expires > now)
    let hit = -1
    codes.forEach((c, i) => {
      if (checkToken(provided, c.code)) hit = i
    })
    if (hit < 0) return false
    codes.splice(hit, 1)
    return true
  }
  // The board file is changed by one request at a time.
  let queue = Promise.resolve()
  const alone = job => {
    const run = queue.then(job)
    queue = run.catch(() => {})
    return run
  }
  const today = () => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  // Changes archive.md: `change` gets its text (null: no file) and answers the new
  // text, or null for no change. Tries again when the file moved under it.
  const changeArchive = async change => {
    const file = join(root, ARCHIVE)
    for (let i = 0; i < 3; i++) {
      const before = await readWhole(file)
      const after = change(before)
      if (after === null || after === before || (await replaceFile(file, before, after))) return
    }
    throw new Error('archive.md keeps changing')
  }
  const failed = error => ({ status: WRITE_ERRORS[error] ?? 400, body: { error } })
  // The change a /task/* request asks for: { status, body }.
  const changeBoard = async (path, body) => {
    const file = join(root, BOARD)
    const before = await readWhole(file)
    if (before === null) return failed(path === '/task/add' ? 'no-group' : 'no-task')
    if (path === '/task/restore') {
      const r = restoreTaskLine(before, body.line, body.raw)
      if (!r.ok) return failed(r.error)
      // Only a line that is in archive.md's Deleted can come back: this route must not
      // be a way to write any task line. (A line already on the board needs no write.)
      if (r.text === before) return { status: 200, body: { ok: true } }
      const archived = await readWhole(join(root, ARCHIVE))
      if (archived === null || removeDeleted(archived, body.raw) === null) return failed('no-task')
      if (!(await replaceFile(file, before, r.text))) return failed('changed')
      try {
        await changeArchive(text => (text === null ? null : removeDeleted(text, body.raw)))
      } catch (e) {
        // The archive could not be updated: put the board back as it was.
        await replaceFile(file, r.text, before).catch(() => {})
        throw e
      }
      return { status: 200, body: { ok: true } }
    }
    if (path === '/task/status') {
      const r = setTaskStatus(before, body.line, body.rev, body.status)
      if (!r.ok) return failed(r.error)
      if (r.text !== before && !(await replaceFile(file, before, r.text))) return failed('changed')
      return { status: 200, body: { ok: true, task: parse(r.text).tasks.find(t => t.line === body.line) } }
    }
    if (path === '/task/add') {
      const r = addTaskLine(before, body)
      if (!r.ok) return failed(r.error)
      if (!(await replaceFile(file, before, r.text))) return failed('changed')
      return { status: 200, body: { ok: true, task: parse(r.text).tasks.find(t => t.line === r.line) } }
    }
    if (path === '/task/edit') {
      const r = editTaskLine(before, body.line, body.rev, { title: body.title, owner: body.owner })
      if (!r.ok) return failed(r.error)
      if (r.text !== before && !(await replaceFile(file, before, r.text))) return failed('changed')
      return { status: 200, body: { ok: true, task: parse(r.text).tasks.find(t => t.line === body.line) } }
    }
    // /task/delete: the line is kept in archive.md first, so it is never lost.
    const r = deleteTaskLine(before, body.line, body.rev)
    if (!r.ok) return failed(r.error)
    await changeArchive(text => addDeleted(text ?? '', r.raw, today()))
    let written = false
    try {
      written = await replaceFile(file, before, r.text)
    } finally {
      if (!written) await changeArchive(text => (text === null ? null : removeDeleted(text, r.raw))).catch(() => {})
    }
    if (!written) return failed('changed')
    return { status: 200, body: { ok: true, removed: r.removed, raw: r.raw, dangling: r.dangling } }
  }
  // POST /task/edit, /task/delete, /task/restore, /task/status, /task/add: see the top of this file.
  const taskRoute = async (req, res, host, path) => {
    // Any other method, OPTIONS included, is refused with no CORS headers, so a
    // web page's preflight never succeeds.
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST')
      return send(res, 405, 'text/plain; charset=utf-8', 'Method not allowed')
    }
    if (!readKey) return json(res, 403, { error: 'read-only' })
    const origin = req.headers.origin
    const allowed =
      checkToken(req.headers['x-planet-key'], readKey) &&
      req.headers['x-planet-write'] === '1' &&
      /^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] || '')) &&
      (origin === undefined || String(origin).toLowerCase() === `http://${host}`)
    if (!allowed) return json(res, 403, { error: 'forbidden' })
    const tooLarge = () => {
      res.setHeader('connection', 'close')
      return json(res, 413, { error: 'too-large' })
    }
    if (Number(req.headers['content-length']) > MAX_WRITE_BODY) return tooLarge()
    const text = await readBody(req, MAX_WRITE_BODY, true)
    if (text === null) return tooLarge()
    let body = null
    try {
      body = JSON.parse(text)
    } catch {
      // not JSON: answered below
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { error: 'bad-body' })
    let done
    try {
      done = await alone(() => changeBoard(path, body))
    } catch {
      return json(res, 500, { error: 'write-failed' })
    }
    return json(res, done.status, done.body)
  }
  const onlyPost = (req, res) => {
    if (req.method === 'POST') return false
    res.setHeader('allow', 'POST')
    send(res, 405, 'text/plain; charset=utf-8', 'Method not allowed')
    return true
  }
  // POST /code: a one-time code for the module that started this server.
  const codeRoute = (req, res) => {
    if (onlyPost(req, res)) return
    if (!checkToken(req.headers['x-planet-token'], token)) return send(res, 403, 'text/plain; charset=utf-8', 'Forbidden')
    if (!writable) return json(res, 403, { error: 'read-only' })
    return json(res, 200, { code: issueCode(), expiresInMs: CODE_TTL_MS })
  }
  // POST /pair: the page trades a code for the read key.
  const pairRoute = async (req, res, host) => {
    if (onlyPost(req, res)) return
    if (!writable) return json(res, 403, { error: 'read-only' })
    const origin = req.headers.origin
    const allowed =
      req.headers['x-planet-write'] === '1' &&
      /^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] || '')) &&
      (origin === undefined || String(origin).toLowerCase() === `http://${host}`)
    if (!allowed) return json(res, 403, { error: 'forbidden' })
    const text = await readBody(req, 1024, true)
    let body = null
    try {
      body = text === null ? null : JSON.parse(text)
    } catch {
      // not JSON: answered below
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { error: 'bad-body' })
    // A valid code always pairs, so wrong guesses cannot lock the page out. The limit
    // does not stop guessing: after MAX_PAIR_FAILS wrong codes in a minute the answer to
    // a wrong one is 429 instead of 401, which only slows a client that reads the status.
    // What keeps a code safe is its size (128 bits) and its life (60 s, one use). Misses
    // are counted after the body is read, so parallel connections are counted too.
    if (takeCode(body.code)) return json(res, 200, { key: readKey })
    const now = clock()
    misses = misses.filter(m => m > now - PAIR_WINDOW_MS)
    if (misses.length >= MAX_PAIR_FAILS) {
      res.setHeader('retry-after', String(Math.ceil(PAIR_WINDOW_MS / 1000)))
      return json(res, 429, { error: 'slow-down' })
    }
    misses.push(now)
    return json(res, 401, { error: 'bad-code' })
  }
  const readAllowed = req => !readKey || checkToken(req.headers['x-planet-key'], readKey)
  const server = createServer(async (req, res) => {
    try {
      // Only this machine's own address as the Host: other names are refused,
      // so a web page cannot reach the board through DNS rebinding.
      const host = String(req.headers.host || '').toLowerCase()
      if (!/^127\.0\.0\.1(:\d+)?$/.test(host)) return send(res, 403, 'text/plain; charset=utf-8', 'Forbidden')
      const path = (req.url || '/').split('?')[0]
      if (req.method === 'POST' && path === '/stats') {
        if (!checkToken(req.headers['x-planet-token'], token)) return send(res, 403, 'text/plain; charset=utf-8', 'Forbidden')
        const text = await readBody(req, MAX_BODY)
        if (text === null) return send(res, 413, 'text/plain; charset=utf-8', 'Too large')
        const posted = parsePosted(text)
        if (!posted) return send(res, 400, 'text/plain; charset=utf-8', 'Bad statistics')
        stats = { ...posted, project: posted.project || project, receivedAt: Date.now() }
        const finished = Array.isArray(posted.agents) ? posted.agents.filter(a => a && a.source !== 'history' && a.endTime != null).length : 0
        if (finishedSeen >= 0 && finished > finishedSeen) soon()
        finishedSeen = finished
        return send(res, 204, 'text/plain; charset=utf-8', '')
      }
      if (path === '/code') return codeRoute(req, res)
      if (path === '/pair') return await pairRoute(req, res, host)
      if (['/task/edit', '/task/delete', '/task/restore', '/task/status', '/task/add'].includes(path)) return await taskRoute(req, res, host, path)
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain; charset=utf-8', 'Method not allowed')
      if (path === '/') {
        // A git checkout on Windows may give the file CRLF endings. The browser
        // hashes a script after turning CRLF into LF, so serve LF and hash that.
        const html = (await readFile(join(HERE, 'planet.html'), 'utf8')).replace(/\r\n?/g, '\n')
        return send(res, 200, 'text/html; charset=utf-8', html, pageCsp(html))
      }
      if (Object.hasOwn(VENDOR, path)) {
        // three.js and the fonts: fixed files shipped with the plugin, read once. They hold no data, so they need no key.
        const body = (vendorCache[path] ??= await readFile(join(HERE, 'vendor', VENDOR[path])))
        res.writeHead(200, {
          'content-type': path.endsWith('.woff2') ? 'font/woff2' : 'text/javascript; charset=utf-8',
          'cache-control': 'max-age=3600',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
          'content-security-policy': DATA_CSP,
        })
        return res.end(req.method === 'HEAD' ? undefined : body)
      }
      if ((path === '/board.json' || path === '/stats.json') && !readAllowed(req)) return send(res, 401, 'text/plain; charset=utf-8', 'Unauthorized')
      if (path === '/board.json') {
        let body
        try {
          const model = parse(await readBoardText(join(root, BOARD)))
          body = {
            project,
            updated: model.updated,
            writable,
            groups: model.groups.map(g => ({ name: g.name, goal: g.goal, kind: g.kind, next: nextLabel(g.name, g.tasks) })),
            tasks: model.tasks,
          }
        } catch {
          body = { missing: true, writable }
        }
        return tagged(req, res, JSON.stringify(body))
      }
      if (path === '/stats.json') {
        let body = stats ?? { available: false, reason: token ? 'no statistics yet' : 'statistics are off in this planet' }
        if (stats) {
          try {
            body = await withPast()
          } catch {
            body = stats // the module's own statistics still stand
          }
        }
        return tagged(req, res, JSON.stringify(body))
      }
      return send(res, 404, 'text/plain; charset=utf-8', 'Not found')
    } catch {
      return send(res, 500, 'text/plain; charset=utf-8', 'Server error')
    }
  })
  // Resolves when no board change is running (the program waits for it before it stops).
  server.idle = () => queue.catch(() => {})
  // A one-time code made here, for the program that opens its own link ('' when tasks cannot be read).
  server.issueCode = issueCode
  return server
}

// --push: sends stdin to POST /stats of a running planet and exits 0 when it took
// it. The secret is read from the environment, never from the command line.
export async function push(url, token, text) {
  const safe = safeLocalUrl(url)
  if (!safe || !token) return false
  try {
    const res = await fetch(new URL('stats', safe), { method: 'POST', headers: { 'x-planet-token': token, 'content-type': 'application/json' }, body: text })
    return res.ok
  } catch {
    return false
  }
}

// --code: asks a running planet for a one-time link code (the same secret as --push,
// from the environment); '' when it gives none.
export async function fetchCode(url, token) {
  const safe = safeLocalUrl(url)
  if (!safe || !token) return ''
  try {
    const res = await fetch(new URL('code', safe), { method: 'POST', headers: { 'x-planet-token': token } })
    const body = res.ok ? await res.json() : null
    return typeof body?.code === 'string' && /^[0-9a-f]{32}$/.test(body.code) ? body.code : ''
  } catch {
    return ''
  }
}

async function readStdin() {
  let text = ''
  process.stdin.setEncoding('utf8')
  for await (const piece of process.stdin) text += piece
  return text
}

// Run as a program, not when a test imports it.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--open-window')
  const pushAt = process.argv.indexOf('--push')
  const browserAt = process.argv.indexOf('--open-browser')
  const codeAt = process.argv.indexOf('--code')
  if (pushAt >= 0) {
    push(process.argv[pushAt + 1] ?? '', process.env.PLANET_TOKEN ?? '', await readStdin()).then(ok => process.exit(ok ? 0 : 1))
  } else if (codeAt >= 0) {
    fetchCode(process.argv[codeAt + 1] ?? '', process.env.PLANET_TOKEN ?? '').then(code => {
      if (!code) process.exit(1)
      process.stdout.write(code, () => process.exit(0))
    })
  } else if (browserAt >= 0) {
    openBrowser(process.argv[browserAt + 1] ?? '').then(ok => {
      if (!ok) console.error('planet: --open-browser needs a http://127.0.0.1:<port>/ address')
      setTimeout(() => process.exit(ok ? 0 : 1), 200)
    })
  } else if (at >= 0) {
    const url = process.argv[at + 1] ?? ''
    openWindow(url).then(ok => {
      if (!ok) console.error('planet: --open-window needs a http://127.0.0.1:<port>/ address')
      // Give a detached opener a moment to take hold before this process ends.
      setTimeout(() => process.exit(ok ? 0 : 1), 200)
    })
  } else main()
}

function main() {
  const opt = options(process.argv.slice(2))
  const readKey = process.env.PLANET_READ_KEY ?? ''
  if (readKey && readKey.length < 16) {
    console.error('planet: PLANET_READ_KEY must be at least 16 characters')
    process.exit(2)
  }
  if (!readKey) console.error('planet: warning: no PLANET_READ_KEY, so /board.json and /stats.json are open to every program on this machine (fine for development only)')
  const history = createHistory(opt.root)
  void history.refresh().catch(() => {})
  const server = makeServer(opt.root, { token: process.env.PLANET_TOKEN ?? '', readKey, history })
  server.on('error', err => {
    console.error(`planet: ${err.message}`)
    process.exit(1)
  })
  server.listen(opt.port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/`
    console.log(`PLANET_URL ${url}`)
    // With a key, the link carries a one-time code, never the key itself.
    if (opt.open) void openBrowser(readKey ? `${url}#c=${server.issueCode()}` : url)
  })
  // Stop once a board change in progress is finished (at most 3 s), so no temporary
  // file is left behind.
  let stopping = false
  const stop = () => {
    if (stopping) return
    stopping = true
    void Promise.race([server.idle(), new Promise(r => setTimeout(r, 3000))]).then(() => process.exit(0))
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  if (opt.watchStdin) {
    process.stdin.on('end', stop)
    process.stdin.on('close', stop)
    process.stdin.resume()
  }
}
