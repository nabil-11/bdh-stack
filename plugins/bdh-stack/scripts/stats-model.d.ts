// Types of stats-model.js for the hooks module (register.tsx).
export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number; total: number }
export type BoardTask = { id: number; label: string; title: string; status?: string; group?: string }
export type Run = {
  id: string
  type: string
  role: string
  description: string
  model: string | null
  effort: string | number | null
  status: string
  startTime: number
  endTime: number | null
  tokens: Tokens
  costUsd: number | null
  taskId: number | null
  lastSeen: number
  source?: 'live' | 'history'
  /** History runs: the cost is a list-price estimate of the tokens, not Claude Code's /cost. */
  costEstimated?: true
  /** History runs: the model has no list price here, so costUsd is null. */
  costUnpriced?: true
  /** The longer description a history run was matched from; never in /stats.json. */
  full?: string
}
export type SessionRecord = { sessionId: string; at: number; costUsd: number | null; tokens: Tokens; runs: number; mainTokens?: Tokens }
export type Bucket = { runs: number; tokens: Tokens; costUsd: number | null; durationMs: number }
export type Scan = { first: number | null; last: number | null; model: string | null; usage: Map<string, Record<string, number>>; models: Map<string, string> }
export type Rates = { input: number; output: number; write5m: number; write1h: number; read: number }
export type PriceResult = { costUsd: number | null; unpriced: boolean }
export type Classified =
  | { kind: 'task'; task: BoardTask; scope: 'task'; labels: string[] }
  | { kind: 'sprint'; group: string; scope: 'sprint'; labels: string[] }
  | { kind: 'unmatched'; scope: 'unmatched'; labels: string[] }

export const MAX_RUNS: number
export const MAX_HISTORY_RUNS: number
export const MAX_LABELS: number
export const MAX_DESCRIPTION: number
export const MAX_BOARD_BYTES: number
export const CAP_TOKENS: number
export const CAP_USD: number
export function emptyTokens(): Tokens
export function addTokens(a: Tokens | null | undefined, b: Tokens | null | undefined): Tokens
export function tokensOfUsage(usage: ReadonlyArray<Record<string, unknown>> | null | undefined, fallbackTotal?: number): Tokens
export function roleOf(type: string): string
export function durationOf(run: Run, now: number): number
export function keepNewest(runs: Record<string, Run>, max?: number): Record<string, Run>
export function tasksOf(text: string): BoardTask[]
export function matchTask(description: string, tasks: BoardTask[]): BoardTask | null
export function agentRun(info: unknown, now: number, prev: Run | undefined, tasks: BoardTask[]): Run
export function updateRuns(runs: Record<string, Run>, list: unknown[], now: number, tasks: BoardTask[]): Record<string, Run>
export function allTimeOf(records: SessionRecord[]): { sessions: number; costUsd: number | null; tokens: Tokens; runs: number }
export function allTimeMainOf(records: SessionRecord[]): { sessions: number; tokens: Tokens; costUsd: null } | null
export const PRICES_CHECKED: string
export const PRICES_SOURCE: string
export const PRICES: Record<string, Rates & { long?: Rates & { over: number } }>
export function priceOf(model: unknown): (Rates & { long?: Rates & { over: number } }) | null
export function priceRequest(model: unknown, t: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number; write1h?: number }): number | null
export function priceScan(scan: Scan): PriceResult
export function priceTotals(model: string | null, tokens: Tokens): PriceResult
export function newScan(): Scan
export function scanLine(scan: Scan, line: string): void
export function historyRun(
  id: string,
  meta: unknown,
  scan: Scan | { first: number | null; last: number | null; model: string | null; tokens: Tokens; cost?: PriceResult },
  tasks: BoardTask[],
  fallbackTime: number,
): Run
export function mergeRuns(live: Record<string, Run>, history: Record<string, Run> | Run[]): Record<string, Run>
export function sprintOf(description: string, tasks: BoardTask[]): string | null
export function classifyRun(run: Run, tasks: BoardTask[]): Classified
export function sharedTasks(run: Run, tasks: BoardTask[], group: string): BoardTask[]
export function withHistory(stats: any, history: Run[], tasks: BoardTask[]): any
export function mergeSessionRecord(prev: SessionRecord | null | undefined, now: SessionRecord): SessionRecord
export function buildStats(input: {
  now: number
  project: string
  usage: unknown
  model: string | null
  effort: string | number | null
  main: Tokens | null
  runs: Record<string, Run>
  tasks: BoardTask[]
  records: SessionRecord[]
}): Record<string, unknown>
export function checkToken(provided: unknown, expected: unknown): boolean
export const MAX_BODY: number
export function parsePosted(text: string): Record<string, unknown> | null

export type BoardEvent =
  | { kind: 'ready' | 'blocked'; id: number; label: string; title: string; group: string }
  | { kind: 'sprint-done'; group: string; total: number }
export type FinishedRun = { id: string; label: string; description: string; role: string; durationMs: number; tokens: number; status: string }
type ParsedBoard = { tasks: ReadonlyArray<{ id: number; label: string; title: string; status: string; group: string }>; groups?: ReadonlyArray<{ name: string; kind: string; tasks: ReadonlyArray<{ status: string }> }> }
export function diffBoard(prev: ParsedBoard | null | undefined, next: ParsedBoard | null | undefined): BoardEvent[]
export function finishedRuns(prev: Record<string, Run> | Run[] | null | undefined, next: Record<string, Run> | Run[] | null | undefined): FinishedRun[]
export function toastText(events: ReadonlyArray<BoardEvent>, runs: ReadonlyArray<FinishedRun>): string | null
export function notificationsOffLine(text: unknown): number
export function notifyState(projectMd: unknown, env: unknown): { on: boolean; why: 'project' | 'env' | 'default'; line: number; env: string }
export type Note = { at: number; text: string }
export function clockHm(ms: unknown): string
export function cleanNotes(raw: unknown): Note[]
export function addNote(list: unknown, at: number, text: unknown): Note[]
export function noteLines(list: unknown): string[]
export function notifyReport(r: {
  state: { on: boolean; why: 'project' | 'env' | 'default'; line: number; env: string }
  notes?: unknown
  collector: string
  toast: string
}): string
export function createNotifier(options?: { now?: () => number }): {
  tick(look: { board?: string | null; runs?: Record<string, Run> | null; on?: boolean; at?: number }): string | null
}
export type BoardMove = { label: string; title: string; line: number; rev: string; status: 'doing' | 'done'; by: string }
export function boardMoves(prev: Record<string, Run> | null | undefined, next: Record<string, Run> | null | undefined, text: string): BoardMove[]
export function applyBoardMoves(text: string, moves: BoardMove[]): { text: string; moves: BoardMove[] }
export function boardSyncOffLine(text: unknown): number
export function boardSyncOn(projectMd: unknown, env: unknown): boolean
