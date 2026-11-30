import type { Register } from 'claude-code'

// The team board (.bdh-stack/tasks.md) drawn as a workflow in a pane beside
// the chat. It re-reads the board every 2 s and redraws when it changed.

const PANE = 'bdh-team-map'
const TITLE = 'Team map'
const BOARD = '.bdh-stack/tasks.md'

type Status = 'ready' | 'blocked' | 'done'
type Task = {
  id: number
  title: string
  owner: string
  blockedBy: string
  group: string
  status: Status
}
type Group = { name: string; goal: string; kind: 'sprint' | 'backlog' | 'other'; tasks: Task[] }
type Board = { updated: string; groups: Group[]; tasks: Task[] }


const NOT_BLOCKED = new Set(['', 'nothing', 'none', 'n/a', 'na', '-', '—', 'no'])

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
    const parts = (item[2] ?? '').split(/\s(?:—|–|--)\s(?=(?:owner|evidence|blocked by):)/i)
    let owner = 'unassigned'
    let blockedBy = ''
    for (const part of parts.slice(1)) {
      const field = /^(owner|evidence|blocked by):\s*([\s\S]*)$/i.exec(part)
      if (!field) continue
      const key = (field[1] ?? '').toLowerCase()
      const value = (field[2] ?? '').trim()
      if (key === 'owner') owner = value || 'unassigned'
      if (key === 'blocked by') blockedBy = value
    }
    const done = item[1] !== ' '
    const free = NOT_BLOCKED.has(blockedBy.toLowerCase().replace(/[.!,;]+$/, '').trim())
    const task: Task = {
      id: tasks.length + 1,
      title: (parts[0] ?? '').trim(),
      owner: owner.toLowerCase(),
      blockedBy,
      group: current.name,
      status: done ? 'done' : free ? 'ready' : 'blocked',
    }
    current.tasks.push(task)
    tasks.push(task)
  }
  return { updated, groups, tasks }
}


// The workflow: every task sits in the stage of its owner, in the order the
// team works (decide, plan, build, check, ship). Owners not listed build.
type Stage = { key: string; name: string; roles: string[] }
const STAGES: Stage[] = [
  { key: 'decide', name: 'Decide', roles: ['ceo', 'commercial'] },
  { key: 'plan', name: 'Plan', roles: ['team-lead', 'researcher'] },
  { key: 'build', name: 'Build', roles: ['designer', 'backend', 'maker'] },
  { key: 'check', name: 'Check', roles: ['qa', 'security'] },
  { key: 'ship', name: 'Ship', roles: ['release'] },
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
let missing = false
let seen = -1
let showDone = false
let scope: 'board' | 'sprint' = 'board'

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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'team-map',
      description: 'Show the team board as a workflow beside the chat',
    })
    const root = await $.session.root()
    await load($, root)
    if (board) void $.ui.open({ id: PANE, title: TITLE })
    $.clock.every(2000, async () => {
      if (await load($, root)) $.ui.invalidate('ui.render')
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

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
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

    // What to do next: the first ready task in workflow order.
    const next = STAGES.flatMap(s => pool.filter(t => t.status === 'ready' && stageOf(t.owner) === s))[0]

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
        </Box>

        {/* Controls */}
        <Box flexDirection="row" gap={1} marginTop={1}>
          {sprint && toggle('Sprint only', scope === 'sprint', () => (scope = scope === 'sprint' ? 'board' : 'sprint'))}
          {toggle('Show done', showDone, () => (showDone = !showDone))}
        </Box>

        {/* The workflow */}
        <Box flexDirection="column" marginTop={1}>
          {STAGES.map((stage, i) => {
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
      </Box>
    )
  })
}
