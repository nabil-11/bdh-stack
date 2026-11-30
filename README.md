# BDH-STACK

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Version 0.7.0](https://img.shields.io/badge/version-0.7.0-informational.svg)](plugins/bdh-stack/.claude-plugin/plugin.json)
[![test](https://github.com/nabil-11/bdh-stack/actions/workflows/test.yml/badge.svg)](https://github.com/nabil-11/bdh-stack/actions/workflows/test.yml)

A [Claude Code](https://code.claude.com) plugin that builds a virtual team for each project, plans its sprints and release, and shows the board live beside your chat.

Most AI teams are a fixed list of roles. BDH-STACK works in two steps:

1. **Necessary team:** it keeps only the core roles your project gives real work.
2. **Search:** it lists what your concept, theme or task needs, removes what the team already covers, and searches the web for who handles the rest on real projects. There is no list of specialists to pick from.

## What you get

- A team picked for your project: only the core roles it needs, plus specialists hired from the web.
- One owner per task, and a board of sprints in `.bdh-stack/tasks.md`.
- A devil's advocate for any choice: `/bdh-stack:devil`.
- A live Team map pane beside the chat: workflow, next task, what is blocked.
- Fewer tokens: each request runs only the roles it needs, and `/bdh-stack:done` cleans up between tasks.

<!-- screenshot: docs/team-map.png -->

## Install

You need a recent Claude Code, with the `claude` command on your PATH. The Team map pane needs a version that supports plugin hooks modules. The handoff after `/clear` needs Node.

```bash
claude plugin install bdh-stack --marketplace nabil-11/bdh-stack
```

Or in two steps:

```bash
claude plugin marketplace add nabil-11/bdh-stack
claude plugin install bdh-stack@bdh
```

Restart Claude Code to load it. To get a new version later:

```bash
claude plugin update bdh-stack@bdh
```

## Quick start

Open Claude Code in your project folder, then:

1. `/bdh-stack:start a reading app for children aged 6 to 8` builds the team from your concept, asks you to OK it, and plans the first sprint and the release.
2. `/bdh-stack:team` scans the project and fills the board.
3. `/bdh-stack:team add the first reading exercise` sends a request through only the roles it needs.
4. `/bdh-stack:done` closes the task and tells you what to run next.

`start` reads the project and asks at most three questions. It shows the whole team and waits for your OK. You can add, remove or change anyone. It then hears the agents marked `before start` and turns their requirements into project rules.

You can skip `start`. If a project has no `.bdh-stack/project.md`, `team` writes a short one from your README and manifests, with no questions.

## How a request flows

`/bdh-stack:team <request>` picks a size first, then runs only the steps the request needs.

```mermaid
flowchart TD
    R[Request] --> S{Size?}
    S -->|Small| O[Owner runs the fast check]
    S -->|Medium or large| C{A real choice?}
    C -->|Yes| D[devil]
    C -->|No| F
    D --> F{New feature or cost?}
    F -->|Yes| CE[commercial, then ceo]
    CE -->|No-go| STOP[Stop]
    CE -->|Go| K
    F -->|No| K{Facts missing?}
    K -->|Yes| RE[researcher]
    K -->|No| H
    RE --> H{Knowledge nobody has?}
    H -->|Yes| HI[hire a specialist]
    H -->|No| SP
    HI --> SP[Specialists listen first]
    SP --> TL[team-lead writes the tasks]
    TL --> B[Owners build]
    B --> Q[qa, and security for sensitive changes]
    Q --> RL[release, then team-lead reviews]
    RL --> DONE["/bdh-stack:done"]
    O --> DONE
```

| Size | Example | What runs |
| --- | --- | --- |
| Small | One clear change | Its owner, with the fast check |
| Medium | One feature | Only the roles the feature needs |
| Large | Several sprints | One sprint, then it stops and shows you the result |

To run every sprint in one go, say so in your request. The team does not commit, push, merge or deploy unless you ask.

## Commands

| Command | What it does |
| --- | --- |
| `/bdh-stack:start <concept>` | Builds the team, hears the specialists, and plans the first sprint and the release |
| `/bdh-stack:team` | Scans the project and adds tasks to the board |
| `/bdh-stack:team <request>` | Sends a request through only the roles it needs |
| `/bdh-stack:hire <concept, theme or task>` | Searches for an agent the work needs, then adds it to the team |
| `/bdh-stack:devil <choice>` | Argues the opposite side, finds bugs, and gives the best solution |
| `/bdh-stack:done [what comes next]` | Closes a task or sprint, then tells you to run `/clear` or `/compact` |
| `/team-map` | Reopens the Team map pane |

To call one role directly, use `@agent-bdh-stack:<role>`.

## The team

| Role | Job | Model | Can edit |
| --- | --- | --- | --- |
| `ceo` | Whether to build, priority, scope | Sonnet | No |
| `commercial` | Revenue, adoption, pricing, announcements | Sonnet | No |
| `team-lead` | Tasks, sprints, owners, review against plan | Sonnet | No |
| `researcher` | Facts, options, root causes | Sonnet | No |
| `designer` | Front end, UX, copy | Sonnet | Yes |
| `backend` | Server code, migrations, integrations | Sonnet | Yes |
| `qa` | Tests and readiness | Sonnet | Tests only |
| `security` | Security review | Opus | No |
| `release` | CI, deploy, rollback, readiness to ship | Sonnet | Yes |
| `advisor` | Runs any hired agent that sets requirements, from its brief | Sonnet | No |
| `maker` | Runs any hired agent that produces work, from its brief | Sonnet | Yes |

"No" means the role has no edit tools. Some of these roles can still run shell commands to read the project, such as `git log`.

Each task has one owner. Hired agents work right away, with no restart. Agents are AI, not qualified professionals. Each brief names what a real professional must still sign off.

### Hire agents at any time

- `/bdh-stack:team <request>` runs the search when a task needs knowledge nobody on the team has.
- `/bdh-stack:done` runs it when the next sprint does.
- You can run `/bdh-stack:hire` yourself.

If the team already covers the work, it stops without searching. A new agent joins only after your OK, and each search adds at most three.

## Team map

When the project has a board (`.bdh-stack/tasks.md`), a Team map pane opens beside the chat by itself. `/team-map` reopens it.

- It shows the workflow Decide, Plan, Build, Check, Ship. Each task sits in the stage of its owner.
- A progress bar and a count of done, to do and blocked tasks.
- A Next up box with the first ready task, in workflow order.
- A blocked task shows what it waits on.
- It re-reads `tasks.md` every 2 seconds, so it stays live while the team works.
- Toggles for the current sprint only, and for finished tasks.

## Your project's files

Each project keeps its own files in `.bdh-stack/`:

| File | What it holds |
| --- | --- |
| `project.md` | Concept, audience, stack, checks, rules and release |
| `team.md` | Who is on the team, why, and when they join |
| `specialists/<role>.md` | The brief for each hired agent |
| `tasks.md` | The board: sprints, tasks and owners |
| `handoff.md` | A short note that comes back once after `/clear` |

Commit these files so the team stays with the project, and add this line to `.gitignore`:

```text
.bdh-stack/handoff*.md
```

### Finish a task or sprint

`/bdh-stack:done` updates the board, reports uncommitted work, and gives you one line to run. You run that line yourself, because a plugin cannot run `/clear` or `/compact`.

| What comes next | What to run |
| --- | --- |
| Failed attempt to drop | `/rewind` |
| Unrelated work, or nothing | `/clear` |
| Same work, fits in a short handoff | `/clear`, and the handoff comes back on its own |
| Same work, too much to write down | `/compact Keep ...` |

A hook (`plugins/bdh-stack/scripts/restore-handoff.js`, run with Node) prints `handoff.md` once after `/clear`, then renames it to `handoff.last.md`.

## How it saves tokens

- Only the roles a request needs are used.
- Roles and hired agents run on Sonnet, except `security` on Opus.
- Each agent starts empty, and gets only its task, its files and the contract.
- Agents keep reports short, with no pasted code or logs.
- The project scan runs in a separate agent, so the reading stays out of your main session.
- Clearing between tasks keeps the conversation small.

Do not clear the prompt cache: cached reads make each turn cheaper.

## How it stays fast

Waiting for checks usually takes longer than the team's planning, so every role follows the same rule:

- Finish the edits first, then check them together.
- Use the fast check while working: one test file, or one screen at one size.
- Run the full check once, after the last edit.
- Test other sizes, languages and themes only in that full check, and only on the screens that changed.
- `qa` starts from the owner's report, and does not repeat what already passed.

`designer`, `backend` and `qa` stop after 60 turns, so a run cannot go on for an hour unseen. The main session resumes the agent once, then shows you what is done and what is left.

Set your project's two checks under `## Checks` in `.bdh-stack/project.md`:

```markdown
## Checks
Fast: npx vitest run src/theme
Full: npx tsc --noEmit && npx vitest run && npx eslint src
```

## Customise

| What | Where |
| --- | --- |
| Rules for every role | `plugins/bdh-stack/skills/project-context/SKILL.md` |
| Roles, models, effort and `maxTurns` | `plugins/bdh-stack/agents/` |
| Commands | `plugins/bdh-stack/skills/` |
| Hooks (handoff) | `plugins/bdh-stack/hooks/hooks.json` |
| Team map pane | `plugins/bdh-stack/hooks/register.tsx` |
| Starting facts for your own repos | `~/.claude/bdh-stack/profiles/` (your own folder, outside the plugin) |

To work from a local copy, run `claude plugin marketplace add <path to your copy>`. Edits take effect at the next session, or after `/reload-plugins`.

## Contributing

Run the tests, then validate the plugin:

```bash
node --test
claude plugin validate .
```

CI runs `node --test` on every push and pull request (`.github/workflows/test.yml`). The tests check that every agent and skill has valid frontmatter.

People who install from GitHub get a new release only when `version` in `plugins/bdh-stack/.claude-plugin/plugin.json` changes. Bump it to release, and update the version badge above.

## Licence

MIT. See [LICENSE](LICENSE).
