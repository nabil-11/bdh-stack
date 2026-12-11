// Past agent runs, read from Claude Code's own history on this machine.
//
// Claude Code keeps every subagent's transcript under
//   <config dir>/projects/<project folder>/<session id>/subagents/
//     agent-<id>.meta.json   agentType, description, model, finished, ...
//     agent-<id>.jsonl       one line a message: timestamp, message.usage, message.model
// The config dir is $CLAUDE_CONFIG_DIR, else ~/.claude. Everything here is
// read-only: nothing is ever written under it. A missing folder is not an error
// (the project has no history). The turn of a transcript into a run is in
// stats-model.js (`scanLine`, `historyRun`); this file finds and reads the files.

import { createReadStream } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { MAX_HISTORY_RUNS, historyRun, newScan, priceScan, scanLine, tokensOfUsage } from './stats-model.js'

// A transcript larger than this is skipped (its run is left out); a meta file larger than 64 KB is not one.
export const MAX_TRANSCRIPT_BYTES = 50 * 1024 * 1024
const MAX_META_BYTES = 64 * 1024

/**
 * The folder name Claude Code gives a project: every character that is not a
 * letter or digit becomes "-" ("C:\Users\me\app" is "C--Users-me-app"). A trailing
 * separator does not count.
 * @param {string} root
 */
export const encodeProject = root => String(root).replace(/[\\/]+$/, '').replace(/[^a-zA-Z0-9]/g, '-')

/** The config folder: $CLAUDE_CONFIG_DIR, else ~/.claude. */
export const configDirOf = (env = process.env, home = homedir()) => (env.CLAUDE_CONFIG_DIR ? env.CLAUDE_CONFIG_DIR : join(home, '.claude'))

/**
 * The project's history folder, matched without regard to case (Windows drive
 * letters differ), or null when there is none.
 * @param {string} root
 * @param {string} [configDir]
 * @returns {Promise<string | null>}
 */
export async function findProjectDir(root, configDir = configDirOf()) {
  const projects = join(configDir, 'projects')
  const want = encodeProject(root).toLowerCase()
  try {
    for (const e of await readdir(projects, { withFileTypes: true })) {
      if (e.isDirectory() && e.name.toLowerCase() === want) return join(projects, e.name)
    }
  } catch {
    // no history folder at all
  }
  return null
}

/** The agent files of a project folder: { id, meta, jsonl } for each agent-<id>.meta.json. @param {string} dir */
async function agentFiles(dir) {
  /** @type {Array<{ id: string, meta: string, jsonl: string }>} */
  const out = []
  let sessions = []
  try {
    sessions = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const s of sessions) {
    if (!s.isDirectory()) continue
    const sub = join(dir, s.name, 'subagents')
    let names = []
    try {
      names = await readdir(sub)
    } catch {
      continue
    }
    for (const name of names) {
      const m = /^agent-([A-Za-z0-9_-]{1,64})\.meta\.json$/.exec(name)
      if (m) out.push({ id: m[1] ?? '', meta: join(sub, name), jsonl: join(sub, `agent-${m[1]}.jsonl`) })
    }
  }
  return out
}

/** @param {string} file @returns {Promise<{ size: number, mtimeMs: number } | null>} */
const statOf = async file => {
  try {
    const s = await stat(file)
    return s.isFile() ? { size: s.size, mtimeMs: s.mtimeMs } : null
  } catch {
    return null
  }
}

/** A transcript read line by line, so its size never sits in memory. @param {string} file */
async function scanFile(file) {
  const scan = newScan()
  const input = createReadStream(file, { encoding: 'utf8' })
  const rl = createInterface({ input, crlfDelay: Infinity })
  try {
    for await (const line of rl) scanLine(scan, line)
  } finally {
    rl.close()
    input.destroy()
  }
  return { first: scan.first, last: scan.last, model: scan.model, tokens: tokensOfUsage([...scan.usage.values()]), cost: priceScan(scan) }
}

/**
 * A reader of one project's history. `refresh()` looks at the folder again (a
 * transcript is read again only when its size or time changed); `runs(tasks)`
 * gives the runs it holds, matched to the board's tasks, newest first.
 * @param {string} root the project's folder
 * @param {{ configDir?: string, maxBytes?: number, maxRuns?: number, concurrency?: number }} [opt]
 */
export function createHistory(root, opt = {}) {
  const maxBytes = opt.maxBytes ?? MAX_TRANSCRIPT_BYTES
  const maxRuns = opt.maxRuns ?? MAX_HISTORY_RUNS
  const concurrency = Math.max(1, opt.concurrency ?? 6)
  /** @type {Map<string, { sig: string, entry: any }>} */
  let cache = new Map()
  /** @type {any[]} */
  let entries = []
  /** @type {Promise<void> | null} */
  let inflight = null
  let version = 0

  async function load() {
    const dir = await findProjectDir(root, opt.configDir ?? configDirOf())
    const files = dir ? await agentFiles(dir) : []
    const stamped = await Promise.all(
      files.map(async f => ({ ...f, j: await statOf(f.jsonl), m: await statOf(f.meta) })),
    )
    // The newest by transcript time (the meta's when it has none), at most maxRuns.
    const newest = stamped
      .filter(f => f.m)
      .sort((a, b) => (b.j?.mtimeMs ?? b.m?.mtimeMs ?? 0) - (a.j?.mtimeMs ?? a.m?.mtimeMs ?? 0))
      .slice(0, maxRuns)
    const next = new Map()
    const done = /** @type {any[]} */ ([])
    let at = 0
    const work = async () => {
      while (at < newest.length) {
        const f = newest[at++]
        if (!f?.m) continue
        const sig = `${f.m.size}:${f.m.mtimeMs}:${f.j?.size ?? -1}:${f.j?.mtimeMs ?? -1}`
        const hit = cache.get(f.meta)
        if (hit && hit.sig === sig) {
          next.set(f.meta, hit)
          if (hit.entry) done.push(hit.entry)
          continue
        }
        let entry = null
        try {
          if (f.m.size <= MAX_META_BYTES && (!f.j || f.j.size <= maxBytes)) {
            const meta = JSON.parse(await readFile(f.meta, 'utf8'))
            const scan = f.j ? await scanFile(f.jsonl) : { first: null, last: null, model: null, tokens: tokensOfUsage([]) }
            entry = { id: f.id, meta, scan, fallback: Math.round(f.j?.mtimeMs ?? f.m.mtimeMs) }
          }
        } catch {
          entry = null // an unreadable or half-written file is left out, and tried again next time
        }
        next.set(f.meta, { sig: entry ? sig : `bad:${sig}:${Date.now()}`, entry })
        if (entry) done.push(entry)
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, newest.length) }, work))
    cache = next
    // One run for an id, whichever folder holds it.
    entries = [...new Map(done.map(e => [e.id, e])).values()]
    version++
  }

  return {
    /** Reads the folder again. Calls that overlap share one read. */
    refresh() {
      inflight ??= load().finally(() => {
        inflight = null
      })
      return inflight
    },
    /** @param {import('./stats-model.js').BoardTask[]} tasks */
    runs(tasks) {
      return entries
        .map(e => historyRun(e.id, e.meta, e.scan, tasks, e.fallback))
        .sort((a, b) => b.startTime - a.startTime)
        .slice(0, maxRuns)
    },
    /** Changes whenever a refresh has run. */
    get version() {
      return version
    },
    get count() {
      return entries.length
    },
  }
}
