// Serves the team board as an interactive planet on this machine.
//
//   node planet.js [projectRoot] [--port N] [--no-open] [--watch-stdin]
//   node planet.js --open-window <url>
//
// It listens on 127.0.0.1 only (port 0, a free one, unless --port says), prints
// one line, `PLANET_URL http://127.0.0.1:<port>/`, once it is listening, and
// opens that address in the default browser unless --no-open. It runs until it
// is killed. With --watch-stdin it also stops when its standard input closes,
// for a parent that holds a pipe open; a parent that starts it with stdin
// already closed must not pass it.
//
// --open-window <url> is a one-shot: it opens a local address (127.0.0.1 or
// localhost) in a small chromeless app window, like a call window, and exits.
// It tries Edge, then Chrome (and Chromium on Linux), then the default browser.
// Exit code 0 if a window or tab was opened, 1 if none could be.
//
//   /            the page (planet.html)
//   /board.json  { project, updated, groups, tasks } read from
//                <projectRoot>/.bdh-stack/tasks.md on every request, or
//                { missing: true } when the file is not there
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from './board-model.js'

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

export function openBrowser(url) {
  const [cmd, args, extra] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '""', url], { windowsVerbatimArguments: true }]
      : process.platform === 'darwin'
        ? ['open', [url], {}]
        : ['xdg-open', [url], {}]
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true, ...extra })
    child.on('error', () => {})
    child.unref()
  } catch {
    // No browser to open: the URL is printed, the person can open it.
  }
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

// Only this machine's own address: this is not a general launcher.
export const isLocalUrl = url => /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(url)

export async function openWindow(url) {
  if (!isLocalUrl(url)) return false
  for (const [cmd, args, extra] of windowCommands(url)) if (await launch(cmd, args, extra)) return true
  // No Chromium browser: the default one opens it as a tab.
  openBrowser(url)
  return true
}

export function makeServer(root) {
  const project = basename(root)
  const send = (res, status, type, body) => {
    res.writeHead(status, {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
    })
    res.end(body)
  }
  return createServer(async (req, res) => {
    try {
      // Only this machine's own address as the Host: other names are refused,
      // so a web page cannot reach the board through DNS rebinding.
      const host = String(req.headers.host || '').toLowerCase()
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return send(res, 403, 'text/plain; charset=utf-8', 'Forbidden')
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain; charset=utf-8', 'Method not allowed')
      const path = (req.url || '/').split('?')[0]
      if (path === '/') {
        return send(res, 200, 'text/html; charset=utf-8', await readFile(join(HERE, 'planet.html')))
      }
      if (path === '/board.json') {
        let body
        try {
          const model = parse(await readFile(join(root, BOARD), 'utf8'))
          body = { project, updated: model.updated, groups: model.groups, tasks: model.tasks }
        } catch {
          body = { missing: true }
        }
        return send(res, 200, 'application/json; charset=utf-8', JSON.stringify(body))
      }
      return send(res, 404, 'text/plain; charset=utf-8', 'Not found')
    } catch {
      return send(res, 500, 'text/plain; charset=utf-8', 'Server error')
    }
  })
}

// Run as a program, not when a test imports it.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--open-window')
  if (at >= 0) {
    const url = process.argv[at + 1] ?? ''
    openWindow(url).then(ok => {
      if (!ok) console.error('planet: --open-window needs a http://127.0.0.1 or http://localhost address')
      // Give a detached opener a moment to take hold before this process ends.
      setTimeout(() => process.exit(ok ? 0 : 1), 200)
    })
  } else main()
}

function main() {
  const opt = options(process.argv.slice(2))
  const server = makeServer(opt.root)
  server.on('error', err => {
    console.error(`planet: ${err.message}`)
    process.exit(1)
  })
  server.listen(opt.port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/`
    console.log(`PLANET_URL ${url}`)
    if (opt.open) openBrowser(url)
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
