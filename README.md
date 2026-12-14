# BDH-STACK

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Version 0.16.0](https://img.shields.io/badge/version-0.16.0-informational.svg)](plugins/bdh-stack/.claude-plugin/plugin.json)
[![test](https://github.com/nabil-11/bdh-stack/actions/workflows/test.yml/badge.svg)](https://github.com/nabil-11/bdh-stack/actions/workflows/test.yml)

A [Claude Code](https://code.claude.com) plugin that builds a virtual team for each project, plans its sprints and release, and shows the board live beside your chat.

Most AI teams are a fixed list of roles. BDH-STACK works in two steps:

1. **Necessary team:** it keeps only the core roles your project gives real work.
2. **Search:** it lists what your concept, theme or task needs, removes what the team already covers, and searches the web for who handles the rest on real projects. There is no list of specialists to pick from.

## What you get

- A team picked for your project: only the core roles it needs, plus specialists hired from the web.
- One owner per task, and a board of sprints in `.bdh-stack/tasks.md`.
- A devil's advocate for any choice: `/bdh-stack:devil`.
- A Team map pane beside the chat with one button that opens the planet window: the board drawn live as a planet.
- Fewer tokens: each request runs only the roles it needs, and `/bdh-stack:done` cleans up between tasks.

## Contents

[Install](#install) · [Quick start](#quick-start) · [A typical session](#a-typical-session) · [How a request flows](#how-a-request-flows) · [Commands](#commands) · [The team](#the-team) · [Team map](#team-map) · [Sprints](#sprints) · [Checks and release](#checks-and-release) · [Your project's files](#your-projects-files) · [Tokens and speed](#how-it-saves-tokens) · [Customise](#customise) · [Contributing](#contributing)

## Install

Requires Claude Code 2.1.299 or later (the plugin's hooks module uses Claude Code's mods API, which first shipped in 2.1.287). Tested on 2.1.314. You need the `claude` command on your PATH. The handoff after `/clear` needs Node.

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

## A typical session

<p align="center"><img src="docs/team-run.svg" alt="A chat running /bdh-stack:team add password reset, followed by the team's report by role: what each role did, the test results, what is still open and what the user must decide" width="760"></p>
<p align="center"><em>A request and its report. An illustration of the real output.</em></p>

1. **Start.** `/bdh-stack:start` builds the team, you OK it, and Sprint 1 is written to `.bdh-stack/tasks.md`. `/team-map` opens the Team map pane beside the chat. In later sessions it opens by itself.
2. **Ask.** `/bdh-stack:team add password reset` picks a size, then runs only the roles the request needs. Owners build, `qa` checks, and `security` joins because sign-in is sensitive.
3. **Watch the planet.** Press **Open planet window** in the pane. Tasks move from to do to done as the team works.
4. **Read the report.** The main session answers by role: what each did, the test results, what is open, and what you must decide. Nothing is committed or pushed.
5. **Close.** `/bdh-stack:done` ticks the board, reports uncommitted work, and gives you one line to run: `/clear` or `/compact`. After `/clear`, a short handoff comes back on its own.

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

For a large request, see [Sprints](#sprints). The team does not commit, push, merge or deploy unless you ask.

## Commands

| Command | What it does |
| --- | --- |
| `/bdh-stack:start <concept>` | Builds the team, hears the specialists, and plans the first sprint and the release |
| `/bdh-stack:team` | Scans the project and adds tasks to the board |
| `/bdh-stack:team <request>` | Sends a request through only the roles it needs |
| `/bdh-stack:next [label]` | Marks the next ready task (or the one you name) in progress with `[~]`, shows only its line, blockers and contract, and sends it to its owner |
| `/bdh-stack:hire <concept, theme or task>` | Searches for an agent the work needs, then adds it to the team |
| `/bdh-stack:devil <choice>` | Argues the opposite side, finds bugs, and gives the best solution |
| `/bdh-stack:done [what comes next]` | Closes a task or sprint, then tells you to run `/clear` or `/compact` |
| `/team-map` | Opens the Team map pane: one button, **Open planet window** |
| `/team-planet` | Opens the team planet in a small window, like a call window. `/team-planet full` opens the whole page in your browser |
| `/team-status` | Prints the board in the chat with no model call: progress, the next ready task, what is blocked, the current sprint's cost, tokens and time, and the git branch |
| `/team-notify` | Checks the notifications in one step: on or off and why, the last 5, and a test toast |

While the Team map runs, it also shows toasts for ready and blocked tasks, finished runs and finished sprints. See [Team map](#team-map).

To call one role directly, use `@agent-bdh-stack:<role>`.

A task being worked on is marked `[~]` on the board (`- [~] S3-02 ... — owner: backend`). It counts as open, only one at a time, and `/bdh-stack:done` ticks it to `[x]`; `/team-status` shows it as "Working on".

`/team-status` costs no tokens: it reads `.bdh-stack/tasks.md`, the statistics the Team map module collects, Claude Code's own history of past agent runs (read-only, kept for a minute in your temp folder), and `git status`, and prints about ten lines. It is not named `/status` because Claude Code has its own `/status`. It needs a Claude Code version that supports plugin hooks modules, and Node for the sprint cost. Without Node it still prints the board and git.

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

The Team map is a small pane beside the chat with one button, **Open planet window**. The planet window is where you see the board (`.bdh-stack/tasks.md`): what is done, what is next and what is stuck.

**The pane.** It holds the button and nothing else, on every surface, the terminal included. A dim line appears under it only when there is something to say: that the window is opening, an error, or that the project has no `.bdh-stack/tasks.md` yet (run `/bdh-stack:start`). Minimised to a widget, it is the same button.

**When it opens.** At the start of a session, if the project already has a board, the pane opens by itself. If the board is created later in the session, or you closed the pane, run `/team-map`. Close it with the pane's own close control in Claude Code.

**The planet window.** Press **Open planet window**, or run `/team-planet`: a small window with no browser bars opens, like a call window, with the planet in it. It uses Edge or Chrome (Chromium on Linux) when you have one, and your default browser otherwise. `/team-planet full` opens the whole page in your normal browser. The window follows `tasks.md` every 2 seconds, so it stays live while the team works, and you can edit the board by hand and it follows. It needs `node` on your PATH. The page is served from your own machine (127.0.0.1 only) by a small server that Claude Code starts with the first press of the button or `/team-planet`, and stops when the session ends; the page loads nothing from the internet. Opening it again reuses the same address.

**Three tabs.** The window has three views, and the page remembers the last one you used. **Planet** draws the board as a planet: each workflow stage is a continent, each task a light (green ready, red blocked, grey done) and each running agent a satellite; click a light for details. **Workflow** lays the same tasks out as a tree in the order the team works (Decide, Plan, Build, Check, Ship), with lines for what blocks what, so you can follow what finishing one task frees. **Agents** is a map of the agent runs like Claude Code's own: the main session on the left and each run as a card grouped by sprint, with its time and tokens (running ones count up live); click a card for its model, token split and cost.

**The planet link.** The link that Claude Code opens carries a key made for this one session of the server. The page keeps it for its own tab, takes it out of the address bar at once and sends it with every request for the board and the statistics, so another program on your machine that finds the port cannot read them. A link from an earlier session, or one you pasted without its key, shows "This planet link has expired": run `/team-planet` again. The bare address printed in the chat does not carry the key.

**Statistics.** While the planet window is open, the server also serves `/stats.json`: the Claude model and effort level of the session and of each agent run (`bdh-stack:backend`, `bdh-stack:designer`, and so on), tokens used (input, output, cache read and cache write) and cost. Tokens and cost are added up for the session, per agent run, per role and, when an agent's description names a board task (`T3`, or a clear phrase of its title), per task, with the time the runs took; it never guesses a task. Tasks show the time and tokens of the agent runs whose description names the task's label (for example `S4-20 frontend scaffold` for the task `S4-20`; labels like `T3`, `S4-01`, `BE-3` and `#12` work, and a label that two tasks share counts only when one of them is still open). Finished runs are remembered as last read, because Claude Code drops an agent from its list when it ends, and per-project totals are kept across sessions. Costs are the estimate `/cost` shows, priced at list rates, not your bill. Everything stays on this machine: the numbers pass from Claude Code to the local server (127.0.0.1 only, guarded by a secret made for each run) and into Claude Code's own local store, and nothing is sent anywhere. The numbers are collected every 5 seconds whenever the project has a `.bdh-stack/tasks.md`, whether or not the planet window is open (the newest 200 runs of a session are kept in Claude Code's own store), and are sent to the planet server while it runs; the Agents tab refreshes as often while it is open. The costs are `/cost` estimates, never a bill, and a model with no known price makes the total read low (the tab says so). The effort level shows once the first request of the session has been made.

**Past runs and overhead.** The planet server also reads Claude Code's own history of this project, read-only: the transcripts of earlier agents under `~/.claude/projects/<this project's folder>/<session>/subagents/` (or `$CLAUDE_CONFIG_DIR`). It writes nothing there, reads only on this machine, and skips a project with no history. It reads when it starts, at most once a minute after that, and again a few seconds after an agent finishes. For each agent it counts the tokens of its assistant messages (a message that shows up in several lines is counted once), the time from its first to its last line, its last model and whether it finished. The newest 2000 runs are kept, and a transcript over 50 MB is skipped. These runs say `source: "history"` in `/stats.json`, and a run Claude Code has also reported live keeps its live reading. **Their cost is unknown** (there is no price table), so the cost of imported runs is left empty rather than guessed; their tokens and time are counted.

Each run counts in one place: its task, else the sprint its description names with no task label (`Plan Sprint 4: ...`, `S4 planning`), which is that sprint's overhead, else "unmatched". `/stats.json` adds `byGroup` (per board group: tasks, tasks with usage, runs, tokens, cost, time, with the group's sprint overhead included), `coverage` (how many tasks have at least one run), and `overhead` (`bySprint`, `unmatched`, and `mainChat`, the main conversation without its agents). A description naming several tasks ("Build S1-01..S1-05", "Backend S3-02, S3-03, S3-07"; a range names every task in it) is never split between them: when all the tasks are in one group, the run is that group's overhead, and when they are in several groups it is unmatched. Each run in `/stats.json` says `scope` (`task`, `sprint` or `unmatched`) and `labels` (the board labels its description named, at most 10).

**Notifications.** Claude Code shows a short toast (6 seconds) when something changes on the board: a task became ready, a task became blocked, an agent run finished (with its time and tokens), or a sprint finished. A task that becomes done does not notify by itself. Examples: `Ready: S3-02`, `Done: S3-01 backend · 6m 10s · 67k tokens`. The first load is silent, so you only hear about changes after that. Changes are batched into one toast, and there is at most one toast every 10 seconds. Some surfaces (such as the VS Code extension) may not draw plugin toasts, and a toast is held while a pane opened to hold toasts (a dialog) is shown. Run `/team-notify` to check it: it shows whether notifications are on and why, the last 5 notifications with their time, and sends a test toast. To turn it off, add the line `Notifications: off` to `.bdh-stack/project.md`, or set the environment variable `BDH_NOTIFY` to `0`, `false`, `off` or `no` (any case). A `Notifications: off` line inside a fenced code block does not count.

### Stages

Every task sits in the stage of its owner:

| Stage | Roles |
| --- | --- |
| 1. Decide | `ceo`, `commercial` |
| 2. Plan | `team-lead`, `researcher` |
| 3. Build | `designer`, `backend`, `maker` |
| 4. Check | `qa`, `security` |
| 5. Ship | `release` |

An owner not in this table, such as a hired specialist or a missing owner, goes to Build.

The planet window reads only the board format in [Sprints](#sprints). A task's status follows what it is blocked by:

- A `- [x]` task is done.
- `blocked by:` empty or `nothing` (also `none`, `n/a`, `no`, `-`) is ready.
- Text that names tasks (`S4-01`, `T1 and T2`, a range `S4-21..S4-24`, or a phrase of a task's title) is blocked until every task it names is done, then ready by itself. You do not have to set it to `nothing`.
- Free text that names no task ("the client's sign-off") is blocked until you change it.
- Text that names some tasks and some free text ("S4-01, legal sign-off", or a label no task has, such as `T9`) counts the free part as still open, so it stays blocked.

## Sprints

A sprint is a small batch of tasks with one goal and one thing it ships. Nothing about sprints is fixed: the team plans them from your project.

<p align="center"><img src="docs/sprint-board.svg" alt="The file .bdh-stack/tasks.md with a Sprint 2 called Password reset, whose tasks each show an owner, evidence and what blocks them, followed by a Backlog" width="760"></p>
<p align="center"><em>The board file. An illustration of the real output.</em></p>

### How work becomes a sprint

1. `/bdh-stack:start` asks `team-lead` for the smallest first sprint that delivers something real, using only the roles on your team.
2. `/bdh-stack:team <request>` sizes the request itself. Small is one clear change and goes straight to its owner, with no new sprint. Medium is one feature. Large is several features or sprints.
3. For more than a couple of files, `team-lead` writes the tasks: the goal, the files, one owner, what it depends on, and how it is checked. A front-end page and its server code are two tasks, with the contract between them written in the plan.
4. The main session saves them in `.bdh-stack/tasks.md`, and keeps tasks already marked done.
5. `/bdh-stack:team` with no request scans the project and adds what it finds to the Backlog, with evidence for each item.

Each task has exactly one owner. If two roles seem to share a task, it is split.

A large request runs one sprint, then stops and shows you what changed, so a wrong direction costs one sprint. To run every sprint in one go, say so in the request.

### The board format

```markdown
# Team board

Updated: 2026-11-30

## Sprint 2: Password reset
Ships: a user can reset a forgotten password by email
- [x] Plan the reset flow — owner: team-lead — evidence: docs/reset.md:1 — blocked by: nothing
- [ ] Reset endpoint and email — owner: backend — evidence: src/auth/reset.ts:1 — blocked by: nothing
- [ ] Reset page — owner: designer — evidence: src/pages/reset.tsx:1 — blocked by: Reset endpoint and email
- [ ] Tests for the flow — owner: qa — evidence: npm test — blocked by: Reset page

## Backlog
- [ ] Rate limit sign-in — owner: security — evidence: src/auth/login.ts:12 — blocked by: nothing
```

| Part | Meaning |
| --- | --- |
| `## Sprint <n>: <goal>` | A sprint, with its goal |
| `Ships:` | What comes out of the sprint. `/bdh-stack:done` compares it with what shipped |
| `- [ ]` and `- [x]` | To do and done |
| `owner:` | The one role that does the task. It decides the stage on the map |
| `evidence:` | A `file:line` or a command that shows why the task exists or how to check it |
| `blocked by:` | The task or fact it waits on, or `nothing`. A task that names tasks waits until they are all done and then turns ready on its own, and the map shows `waits on ...`. Free text that names no task keeps it blocked |
| `## Backlog` | Work found but not planned into a sprint |

### Close a sprint

`/bdh-stack:done` ticks what is finished, adds any task found along the way, and runs `git status` to say what is uncommitted and on which branch. It does not commit. With no argument it takes the next step from the board's first open task.

When it closes a sprint it also:

- Compares what shipped with the sprint's goal.
- Checks `.bdh-stack/team.md` against the next sprint and proposes who can stop. It edits `team.md` only after your OK.
- Runs `/bdh-stack:hire` if the next sprint needs knowledge nobody has.

It then gives you one line to run. You run it yourself, because a plugin cannot run `/clear` or `/compact`.

| What comes next | What to run |
| --- | --- |
| Failed attempt to drop | `/rewind` |
| Unrelated work, or nothing | `/clear` |
| Same work, fits in a short handoff | `/clear`, and the handoff comes back on its own |
| Same work, too much to write down | `/compact Keep ...` |

`/clear` costs nothing, while `/compact` has to read the conversation to summarise it, so `/clear` wins when both would work. For the handoff row, `done` writes `.bdh-stack/handoff.md` (under 30 lines: goal, done, next step, decisions, what to read first, what not to redo). A hook (`plugins/bdh-stack/scripts/restore-handoff.js`, run with Node) prints it once after `/clear`, then renames it to `handoff.last.md`.

## Checks and release

Checking happens once, after the last build task, and shipping comes after that.

```mermaid
flowchart LR
    B[Build] --> Q[qa]
    Q --> S{Sensitive change?}
    S -->|Yes| SE[security]
    S -->|No| R
    SE --> R[release]
    R --> SP[Specialists marked before release]
    SP --> TL[team-lead reviews against the plan]
    TL --> D["/bdh-stack:done"]
```

| Step | Who | What |
| --- | --- | --- |
| Check | `qa` | Runs for every code change, from the owner's report, without repeating what passed |
| Sensitive check | `security` | Runs for any change to sign-in, tokens, sessions, permissions, webhooks, payments, personal data or secrets |
| Readiness | `release` | Reads `## Release` in `project.md` and reports whether shipping is safe |
| Sign-off | Specialists marked `before release` | Must agree before shipping |
| Review | `team-lead` | Compares `git status` and `git diff` with the plan, and lists what is missing, with `file:line` |

Anything a check reports goes back to the task's owner. Then only that check runs again.

### The release role

Each project ships its own way, so `release` follows `## Release` in `.bdh-stack/project.md`: where it ships, what done means, who must agree, and the steps. Before anything ships it confirms that:

1. Every item under `Done means` is true, with evidence.
2. Everyone under `Must agree` has agreed.
3. The project's checks and build pass.
4. New settings and environment variables are documented.
5. A rollback is possible, or the reason it is not is stated, including what a rollback does not undo.

`release` owns CI and deploy files and their docs. It does not own application code, secret values or server changes: for those it writes the exact steps for you. Its report gives a verdict (safe to ship or not), the risks, the rollback plan, and the steps you must run by hand. If `## Release` is missing, it says so and asks how the project ships.

The team never commits, pushes, merges or deploys unless you ask.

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

Every agent has a `maxTurns` cap, so a run cannot go on for an hour unseen: 60 for `designer`, `backend`, `qa`, `security` and `maker`, 50 for `team-lead` and `release`, 30 for `researcher` and `advisor`, 15 for `ceo` and `commercial`. A turn is one model response, so a cap of 60 is about 60 tool rounds. When an agent hits its cap, its work comes back partial and the main session resumes it once. A resume starts a fresh count, so one task can use up to twice the cap before it shows you what is done and what is left.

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
