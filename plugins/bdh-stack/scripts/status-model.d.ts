// Types of status.js for the hooks module (register.tsx).
export function formatTokens(n: number): string
export function formatDuration(ms: number): string
export function gitLine(out: string | null | undefined): string
export function costLine(stats: unknown, group: string): string
export function summarize(text: string): {
  updated: string
  group: { name: string; goal: string } | null
  sprint: { total: number; done: number; ready: number; blocked: number }
  board: { total: number; done: number; ready: number; blocked: number }
  blocked: Array<{ label: string; name: string; owner: string; waitsOn: string }>
  blockedMore: number
}
export function formatStatus(input: { board: string | null; stats?: unknown; git?: string | null; project?: string }): string
