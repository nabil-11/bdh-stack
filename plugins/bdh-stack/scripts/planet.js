// Serves the team board as an interactive planet on this machine.
//
//   node planet.js [projectRoot] [--port N] [--no-open] [--watch-stdin]
//   node planet.js --open-window <url>
//   node planet.js --open-browser <url>
//   node planet.js --push <url>      (stats JSON on stdin; token in $PLANET_TOKEN)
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
//   /board.json  { project, updated, groups, tasks } read from
//                <projectRoot>/.bdh-stack/tasks.md on every request, or
//                { missing: true } when the file is not there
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
//                server, which puts it in the link it opens (#k=<key>). Without
//                that variable (a dev run) they are open, and a warning is printed.
//   POST /stats  how they arrive: the hooks module runs `--push` with the JSON on
//                stdin. It needs the run's secret in the x-planet-token header; the
//                secret is $PLANET_TOKEN, given to the server by the module that
//                started it. Without that variable the server takes no statistics.
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { open, readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_BOARD_BYTES, parse } from './board-model.js'
import { checkToken, MAX_BODY, parsePosted, withHistory } from './stats-model.js'
import { createHistory } from './history.js'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const BOARD = join('.bdh-stack', 'tasks.md')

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
// query, and a hash of letters, digits and = & , - only (the read key rides in it).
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
function readBody(req, limit) {
  return new Promise(done => {
    let size = 0
    const chunks = []
    req.on('data', c => {
      size += c.length
      if (size > limit) {
        done(null)
        req.destroy()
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
    `script-src ${hashes.join(' ') || "'none'"}`,
    "style-src 'unsafe-inline'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}
const DATA_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

// `token`: the secret a POST /stats must carry; none (or a short one) means
// statistics are not taken. `readKey`: the key GET /board.json and /stats.json
// need in x-planet-key; none means they are open (a dev run), a short one means
// nobody gets in.
//
// `history`: a reader of the project's past agent runs (createHistory); none means
// the statistics are the module's alone. It is read at most every `historyEveryMs`.
export function makeServer(root, { token = '', readKey = '', history = null, historyEveryMs = 60000 } = {}) {
  const project = basename(root)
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
  const send = (res, status, type, body, csp = DATA_CSP) => {
    res.writeHead(status, {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': csp,
    })
    res.end(body)
  }
  const readAllowed = req => !readKey || checkToken(req.headers['x-planet-key'], readKey)
  return createServer(async (req, res) => {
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
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain; charset=utf-8', 'Method not allowed')
      if (path === '/') {
        // A git checkout on Windows may give the file CRLF endings. The browser
        // hashes a script after turning CRLF into LF, so serve LF and hash that.
        const html = (await readFile(join(HERE, 'planet.html'), 'utf8')).replace(/\r\n?/g, '\n')
        return send(res, 200, 'text/html; charset=utf-8', html, pageCsp(html))
      }
      if ((path === '/board.json' || path === '/stats.json') && !readAllowed(req)) return send(res, 401, 'text/plain; charset=utf-8', 'Unauthorized')
      if (path === '/board.json') {
        let body
        try {
          const model = parse(await readBoardText(join(root, BOARD)))
          body = { project, updated: model.updated, groups: model.groups, tasks: model.tasks }
        } catch {
          body = { missing: true }
        }
        return send(res, 200, 'application/json; charset=utf-8', JSON.stringify(body))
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
        return send(res, 200, 'application/json; charset=utf-8', JSON.stringify(body))
      }
      return send(res, 404, 'text/plain; charset=utf-8', 'Not found')
    } catch {
      return send(res, 500, 'text/plain; charset=utf-8', 'Server error')
    }
  })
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
  if (pushAt >= 0) {
    push(process.argv[pushAt + 1] ?? '', process.env.PLANET_TOKEN ?? '', await readStdin()).then(ok => process.exit(ok ? 0 : 1))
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
    if (opt.open) void openBrowser(readKey ? `${url}#k=${readKey}` : url)
  })
  const stop = () => process.exit(0)
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  if (opt.watchStdin) {
    process.stdin.on('end', stop)
    process.stdin.on('close', stop)
    process.stdin.resume()
  }
}
