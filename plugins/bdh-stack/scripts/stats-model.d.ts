// Types of stats-model.js for the hooks module (register.tsx).
export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number; total: number }
export type BoardTask = { id: number; label: string; title: string; status?: string }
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
}
export type SessionRecord = { sessionId: string; at: number; costUsd: number | null; tokens: Tokens; runs: number }

export const MAX_RUNS: number
export const MAX_DESCRIPTION: number
export const MAX_BOARD_BYTES: number
export const CAP_TOKENS: number
export const CAP_USD: number
export function emptyTokens(): Tokens
export function addTokens(a: Tokens | null | undefined, b: Tokens | null | undefined): Tokens
export function tokensOfUsage(usage: ReadonlyArray<Record<string, unknown>> | null | undefined, fallbackTotal?: number): Tokens
export function roleOf(type: string): string
export function durationOf(run: Run, now: number): number
export function keepNewest(runs: Record<string, Run>): Record<string, Run>
export function tasksOf(text: string): BoardTask[]
export function matchTask(description: string, tasks: BoardTask[]): BoardTask | null
export function agentRun(info: unknown, now: number, prev: Run | undefined, tasks: BoardTask[]): Run
export function updateRuns(runs: Record<string, Run>, list: unknown[], now: number, tasks: BoardTask[]): Record<string, Run>
export function allTimeOf(records: SessionRecord[]): { sessions: number; costUsd: number | null; tokens: Tokens; runs: number }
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
