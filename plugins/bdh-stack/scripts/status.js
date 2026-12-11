// The board as a short text, for the `/team-status` command: no model call.
//
//   node status.js <projectRoot> [--stdin] [--no-cache]
//
// Prints the progress, the next ready task, what is blocked, the current sprint's
// cost, tokens and time, and the git state, in about 10 lines. With --stdin it
// reads one JSON object `{ stats?, git? }`: the module's live statistics (see
// stats-model.js `buildStats`) and the output of `git status --porcelain -b` that
// the module already ran. Without them it runs git itself. The past agent runs
// come from Claude Code's history (history.js), read-only, for the cost. The
// layout is in status-model.js (`formatStatus`).

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { open, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { MAX_BOARD_BYTES } from './board-model.js'
import { createHistory } from './history.js'
import { tasksOf, withHistory } from './stats-model.js'
import { formatStatus } from './status-model.js'

const BOARD = '.bdh-stack/tasks.md'

/** @param {string} root */
async function readBoard(root) {
  let fh
  try {
    fh = await open(`${root}/${BOARD}`, 'r')
  } catch {
    return null
  }
  try {
    const buf = Buffer.alloc(MAX_BOARD_BYTES)
    const { bytesRead } = await fh.read(buf, 0, MAX_BOARD_BYTES, 0)
    return buf.subarray(0, bytesRead).toString('utf8')
  } finally {
    await fh.close()
  }
}

/** The output of `git status --porcelain=v1 -b` in `root`, or null. @param {string} root */
async function runGit(root) {
  return new Promise(resolve => {
    try {
      execFile('git', ['status', '--porcelain=v1', '-b'], { cwd: root, timeout: 3000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => resolve(err ? null : String(stdout)))
    } catch {
      resolve(null)
    }
  })
}

const CACHE_MS = 60000

/**
 * The past runs of the history, matched to the board. Reading every transcript
 * of a busy project takes about a second, so the result is kept for a minute in
 * the temp folder (never under Claude Code's own folder), keyed by the project and
 * the board's text. The planet server re-reads its history at the same pace.
 * @param {string} root @param {string} text @param {any[]} tasks @param {number} waitMs @param {boolean} useCache
 * @returns {Promise<any[]>}
 */
async function pastRuns(root, text, tasks, waitMs, useCache) {
  /** @type {string | null} */
  let file = null
  const sig = `${text.length}:${createHash('sha1').update(text).digest('hex')}`
  if (useCache) {
    file = `${tmpdir()}/bdh-stack-status-${createHash('sha1').update(root.toLowerCase()).digest('hex').slice(0, 16)}.json`
    try {
      const hit = JSON.parse(await readFile(file, 'utf8'))
      if (hit && hit.sig === sig && Date.now() - hit.at < CACHE_MS && Array.isArray(hit.runs)) return hit.runs
    } catch {
      // no cache, or an unreadable one: read the history
    }
  }
  try {
    const history = createHistory(root)
    let finished = false
    await Promise.race([history.refresh().then(() => (finished = true)), new Promise(r => setTimeout(r, waitMs).unref())])
    const runs = history.runs(tasks)
    // Only a complete read is kept; one cut short by the time limit is not.
    if (file && finished) {
      try {
        await writeFile(file, JSON.stringify({ at: Date.now(), sig, runs }))
      } catch {
        // the temp folder is not writable: no cache
      }
    }
    return runs
  } catch {
    return []
  }
}

/** The statistics with the past runs added; null when nothing can be said. @param {string} root @param {string} text @param {any} live @param {number} waitMs @param {boolean} useCache */
async function statsWithHistory(root, text, live, waitMs, useCache) {
  const tasks = tasksOf(text)
  const past = await pastRuns(root, text, tasks, waitMs, useCache)
  const base = live && live.available === true ? live : { available: true, updatedAt: Date.now(), agents: [], session: {}, totals: {}, overhead: {} }
  if (!past.length && base === live) return live
  if (!past.length) return null
  return withHistory(base, past, tasks)
}

async function readStdin() {
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

async function main() {
  const args = process.argv.slice(2)
  const root = args.find(a => !a.startsWith('--')) ?? process.cwd()
  const given = args.includes('--stdin') ? await readStdin() : {}
  const board = await readBoard(root)
  const [git, stats] = await Promise.all([
    typeof given.git === 'string' ? given.git : given.git === null ? null : runGit(root),
    board === null ? null : statsWithHistory(root, board, given.stats, 2500, !args.includes('--no-cache')),
  ])
  console.log(formatStatus({ board, stats, git, project: root.split(/[\\/]/).filter(Boolean).pop() ?? '' }))
  process.exit(0)
}

await main()
