# BDH-STACK

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Version 0.32.0](https://img.shields.io/badge/version-0.32.0-informational.svg)](plugins/bdh-stack/.claude-plugin/plugin.json)
[![test](https://github.com/nabil-11/bdh-stack/actions/workflows/test.yml/badge.svg)](https://github.com/nabil-11/bdh-stack/actions/workflows/test.yml)

A [Claude Code](https://code.claude.com) plugin that builds a virtual team for each project, plans its sprints and release, and shows the board live beside your chat.

Most AI teams are a fixed list of roles. BDH-STACK works in two steps:

1. **Necessary team:** it keeps only the core roles your project gives real work.
2. **Search:** it lists what your concept, theme or task needs, removes what the team already covers, and searches the web for who handles the rest on real projects. There is no list of specialists to pick from.

## What you get

- A team picked for your project: only the core roles it needs, plus specialists hired from the web.
- One owner per task, and a board of sprints in `.bdh-stack/tasks.md`.
- A devil's advocate for any choice: `/bdh-stack:devil`.
- A Team map pane beside the chat with one button that opens the planet window: the board live, with its team, tasks and cost, where you can start, finish, edit, add and delete tasks.
- Fewer tokens: each request runs only the roles it needs, and `/bdh-stack:done` cleans up between tasks.

## Contents

[Install](#install) · [Quick start](#quick-start) · [A typical session](#a-typical-session) · [How a request flows](#how-a-request-flows) · [Commands](#commands) · [The team](#the-team) · [Team map](#team-map) · [Sprints](#sprints) · [Checks and release](#checks-and-release) · [Your project's files](#your-projects-files) · [Tokens and speed](#how-it-saves-tokens) · [Customise](#customise) · [Contributing](#contributing)

## Install

Requires Claude Code 2.1.299 or later (the plugin's hooks module uses Claude Code's mods API, which first shipped in 2.1.287). Capped file reads need 2.1.326; on an older build the plugin falls back to a plain read, so the board still shows. Tested on 2.1.314. You need the `claude` command on your PATH. The handoff after `/clear` needs Node.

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
claude plugin marketplace update bdh
claude plugin update bdh-stack@bdh
```

Then run `/reload-plugins` (or restart Claude Code). Third-party marketplaces do not update on their own by default, so run the first command first.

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
3. **Watch the board.** Press **Open planet window** in the pane. Tasks move from to do to done as the team works, and you can change them there.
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
| `/team-planet` | Opens the planet window (CEO, Project, Workflow, Bus, Tasks, Cost, Report and Timeline tabs) in a small window, like a call window. If the project's window is already open, it brings that one to the front. `/team-planet new` opens another window on purpose. `/team-planet full` opens the whole page in your browser |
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

The Team map is a small pane beside the chat with one button, **Open planet window**. The planet window is where you see the board (`.bdh-stack/tasks.md`): what is done, what is next and what is stuck, and where you can change it.

**The pane.** It holds the button and nothing else, on every surface, the terminal included. A dim line appears under it only when there is something to say: that the window is opening, an error, or that the project has no `.bdh-stack/tasks.md` yet (run `/bdh-stack:start`). Minimised to a widget, it is the same button.

**When it opens.** At the start of a session, if the project already has a board, the pane opens by itself. If the board is created later in the session, or you closed the pane, run `/team-map`. Close it with the pane's own close control in Claude Code.

**The planet window.** Press **Open planet window**, or run `/team-planet`: a small window with no browser bars opens, like a call window. It uses Edge or Chrome (Chromium on Linux) when you have one, and your default browser otherwise. `/team-planet full` opens the whole page in your normal browser. The window reads `tasks.md` every 2 seconds while you look at it (every 30 seconds while it is hidden), so it stays live while the team works, and you can edit the board by hand and it follows. It needs `node` on your PATH. The page is served from your own machine (127.0.0.1 only) by a small server that Claude Code starts with the first press of the button or `/team-planet`, and stops when the session ends; the page loads nothing from the internet. Opening it again reuses the same address.

**One window per project.** The **Open planet window** button and `/team-planet` bring the window that is already open to the front instead of opening another, and the window says "Already open: here it is". Its title is "<project> · Team planet". This works on Windows and on Linux with `wmctrl`; on macOS the pane shows a note instead. If the window cannot be raised, the pane tells you to look for it in the taskbar. A window counts as open while it has read the board in the last 150 seconds and has not been closed. A minimised window is restored too (Windows); the title must match exactly. Run `/team-planet new` when you want a second window on purpose.

**The look.** One dark "mission control" design: glass panels on a dot grid, a cyan accent, and three fonts shipped with the plugin (Space Grotesk for titles and numbers, Inter for text, JetBrains Mono for labels and counters; SIL Open Font License), so it looks the same on every machine and loads nothing from the internet. At the size of the small window (under 720 px wide) the tabs move to a strip at the bottom, like the controls of a call window.

**The header.** A ring with the percentage of the current sprint's tasks that are done, the project and the count done, the sprint's name and goal, a **Live** dot (it turns into an amber **Offline** square when the board cannot be read), and a **Now** pill: `NOW` with the task being worked on and its owner, `NEXT` with the task to run next, or All done. Press the pill to see that task in Workflow. The window shows the sprint with work in progress, else the first sprint with an open task. When the board has two or more sprints, a sprint picker lets you look at another one (open sprints and finished sprints are listed apart; **Current** goes back to the automatic choice). A button on the right switches the theme between Dark (the default), Light and Auto (follows your system). The page remembers the theme, the sprint you picked and the last tab you used, in your browser only.

**Eight tabs**, each answering one question.

- **CEO**: is the project on track, and what needs me? The whole project for its owner, built round the 3D planet (described below). Five numbers across the top: tasks (and how many were added this week), percent done, working (and how many agents are live), completed (and how many today), and blocked (and how many need a decision). On the left, the **Verdict**: On track, At risk, Waiting to start, Stuck or Done, with its reasons (too many blocked tasks, nothing finished in 7 days, tasks with no owner, ready work and nobody on it, tasks that wait on you), a finish date worked out from the pace of the last 7 days, and the task to run now; under it a donut of done, working, to do and blocked. Round the planet, up to four sprint cards (the one on the planet first, then the open ones after it, then finished ones), each with its tasks, percent and goal; click one to put that sprint on the planet. Under the planet, the pipeline (Blocked → Ready → Working → Done) with counts: click a stage to see it in Tasks. On the right, **Agents at work** (the runs going now, with their role, task and time; else the last three runs) and **Spend** (all-time cost, agent runs, cost per finished task, tasks left, sprints closed). At the bottom, **Needs your decision** (tasks owned by `ceo` first, then blocked tasks, those waiting on something outside the board first, then tasks with no owner; click one to open it), **Pace** (tasks finished each day for 7 days, from the board's changes) and **Recent activity**. Without WebGL2 a ring with the percent stands in for the planet.
  **The planet** in the middle of the CEO tab is drawn with three.js and its bloom post-processing (shipped inside the plugin, MIT licence). The planet is the sprint, drawn as a holographic Earth: the real continents as a neon hex grid with glowing coasts, a day side and a night side, and gold city lights that brighten as the sea of done work rises from the south. Two tilted orbits, each with a comet of light and a small satellite, circle it, and a platform of slow rings sits under it. Its face holds the five stages as sectors, numbered under it from 1 Decide on the left to 5 Ship on the right (see [Stages](#stages)), so nothing hides behind it. Each role with tasks in the sprint is a point on its stage that shows its state, never by colour alone: a blue ring of turning dashes while Working, a green ring when Ready, a red pulsing octagon when Blocked, a disc with a check when Done. The small dots round it are its tasks, lit when done. A glowing line joins two roles when a task of one waits on a task of the other: cyan, with a meteor running down it, once the work it waits on is done; red, its meteor stalled half way, when the waiting task is blocked. A finished task fires meteors to the roles it frees. One gold ring marks the role with the next task (NOW when it is being worked on). Working, blocked and next roles get a tag with their task; the others a small one. Each running agent is a small bright satellite circling its role (up to three, and the tag counts them); it flares when the run starts and fades when it ends. Hover or open a role to light only its lines.  A task done bursts at its role, a start flares, a block sends a red shock, and a finished sprint sends a wave across the whole planet. Drag to tilt it, scroll or pinch to zoom, double-click to reset. Click a role, or its tag, for a card with its open tasks; **Show in Workflow** and **Open in Tasks** jump there. The planet watches how long a frame really takes: on a slow GPU it lowers the pixel ratio, then weakens the bloom, then drops it, and it steps back up when the GPU keeps up. If the browser loses the WebGL context, the planet redraws when it returns, and the ring takes its place if it does not. Without WebGL2 a ring with the percent stands in for the planet. Motion stops with your system's reduced-motion setting and while the window is hidden.
- **Project**: what is this project? `.bdh-stack/project.md` (written by `/bdh-stack:start`) as a briefing: the project's name and concept in large type with a ring of how much of the board is done, chips for open tasks, the sprint now and sprints closed; the other facts at its top (Audience, Stack, Language and tone) as cards; and each `## ` section (Rules, Rules by role, Checks, Release, Design…) as a panel of points, with a `Key:` at the start of a point shown as a tag. Inline `code` and **bold** are kept. It is read again every 30 seconds while the tab is open, so an edit to the file shows on its own. Without the file it says how to make one.
- **Workflow**: what blocks what, and where is the work stuck? One column per stage, every task of the sprint as a card (state, label, title, owner, its step in the run order), and a curved line from each task to the tasks that wait on it. Hovering a task lights up its lines; a line into a blocked task is dashed red, a line from a done task is green, and a dot runs along the lines of the task being worked on. In the small window the stages stack and each card says what it waits on (`↳ S2-04`). Click a task for a panel with what it waits on and what it frees, and **Show in Tasks**.
- **Bus**: who hands work to whom, and what is moving? The sprint as a circuit board, read left to right in waves: done tasks first, then each wave of tasks that can start once the one before it is done. Each role is a trace, and its tasks are chips on it, with the title on two lines. A task that waits on another role's task is a handoff, drawn as a via from one trace to the other; a wait on another sprint is a short stub. The longest chain of open tasks is the critical path, drawn as the powered trace and marked ◆ on its chips, and a callout names its bottleneck (the task at its start and its owner). Hover or focus a chip to light what it waits on and what waits on it. Packets run along the live handoffs and to the chip being worked on, and a running agent pulses on its chip; a blocked chip has a cut trace with a red x. A dependency cycle is cut and its tasks are marked ↻ cycle. In the small window each role is a card with its tasks, with ← and → for handoffs in and out. Click a chip (or press Enter on it) for the task's panel. A task picked in Workflow or Bus stays picked in both, and in Tasks.
- **Tasks**: what do I change? It lists each sprint, then the Backlog, as a fold-out list. The current sprint is open. Each task shows its state in plain words (To do, Working, Blocked, Done), its label, its title and its owner; a blocked task says what it waits on. Buttons on each task: **Start** (marks it `[~]`, ready tasks only), **Done** (ticks it), **Reopen** (a done task goes back to to do), **Edit** (the title and the owner) and **Delete**. **Add task** at the bottom of a sprint or the Backlog takes a title, an owner and, if you want, what it waits on; in a sprint, the task gets the next label (`S5-11`) on its own.
- **Cost**: what is this spending? It shows the estimated cost of this session, the cost per sprint (up to eight bars, only for sprints that have a cost), the agents running now with how long each has run, and one line with how much of the context and of your usage limits is used (when Claude Code reports them).
- **Report**: how is the project going? The whole project in numbers: how much is done, what is open (working, ready, blocked), how many sprints are closed, and what it has cost so far. A table of every sprint (progress bar, done, blocked, cost, state), **Needs attention** (blocked tasks and tasks waiting on another sprint, with what they wait on), a table of roles (done, open, blocked, agent runs, agent time, cost), the most expensive tasks, and every task of one sprint with its runs, tokens, agent time and cost. Click a sprint row to list its tasks, and a task for its own report: its runs, tokens, time, cost, last run and evidence (the same report shows in the task panel of Workflow and Bus, under **Report**). **Copy as Markdown** and **Download .md** give the same report as text, for a status update. Costs show once Claude Code has reported usage.
- **Timeline**: what runs when, and what waits? A Gantt chart on a step axis, not on dates, because tasks have no dates; the step headers say "Steps show order, not dates". Each sprint has one summary row (a done/total bar; press it to fold it, and finished sprints start folded), with a row per task under it: its label, title and owner. All done work sits in one DONE column before a "now" line. Each open task starts one step after the open tasks it waits on, even across sprints. Done bars are solid, working ones striped, blocked ones red with what they wait on, and ready ones outlined. Arrows join a task to the one that waits on it, and the critical path glows and is marked ◆. Hover a task to light its chain. A bar shows real run times (for example "ran 2× · 7m 12s · Dec 14") only when agents worked on it, never a guess. Click a bar for the task panel. In the small window it becomes a vertical list with step badges.

When **Show in Tasks** or **Report** takes you to another tab, a toast offers **Back to Bus** (or Workflow) for 8 seconds, with the task still picked.

**Search and recent changes.** The **Search** button in the header, `/` or `Ctrl K` (`Cmd K` on a Mac) opens one search box. Empty, it lists the board's recent changes, newest first: a task added, removed or archived, moved from To do to Working or Done, given to another owner, or renamed, with who owns it, when, and where it comes from. "live" is a change the planet saw while it ran, "not committed" one made since the last commit, and a short commit hash one from git (the last 40 commits that touched `tasks.md`). A whole sprint archived at once is one line. Type, and it searches every task of every sprint by label, title, owner, sprint and evidence, with the words marked. Use the arrow keys and Enter, or click: a task of the sprint on screen opens in Workflow with its panel, any other in Tasks. `Esc` closes it.

**Filter.** The filter bar is hidden on CEO, Project, Cost and Report. Workflow, Bus, Tasks and Timeline share one filter bar: **All**, **Working**, **Blocked**, **Ready** and **Done**, each with its count, and a role picker. You can pick several states. Tasks hides what does not match; Workflow, Bus and Timeline dim it. The choice is saved in this browser. Press `f` to reach the bar and `Esc` inside it to clear the filter.

**What you see.** Every task has one state, with a shape and a word, never colour alone:

| State | Shape | Means |
| --- | --- | --- |
| To do | Ring | Ready: nothing it waits on is open |
| Working | Play | Marked `[~]` on the board |
| Blocked | Lock | Waits on an open task or on something you must do |
| Done | Check | Ticked `[x]` |

**Keys.**

| Key | What it does |
| --- | --- |
| `1` to `8` | Go to CEO, Project, Workflow, Bus, Tasks, Cost, Report or Timeline (not while you type in a field) |
| Left, Right | Move between the tabs while the tab strip has focus |
| `/` or `Ctrl K` | Search tasks and see recent changes (`/` not while you type in a field; `Cmd K` on a Mac) |
| `f` | Go to the filter bar (not while you type in a field) |
| `Esc` | Clear the filter while the filter bar has focus; otherwise close an open Edit or Add task form, the panel of a task, or the card of a role on the planet |

**Changing tasks.** Start, Done, Reopen, Edit, Delete and Add task write to `.bdh-stack/tasks.md` for you, so the board stays the one place the team reads. Each change rewrites the file in one step. If the line changed since the window read it (you or the team edited it by hand), the window says "This task changed, review it" and writes nothing. **Delete** asks you first. The line is kept in `.bdh-stack/archive.md` under `## Deleted`, and for 10 seconds a toast offers **Undo**, which puts the line back where it was. If other tasks were waiting on the deleted one, the toast names them. A window opened without its link from Claude (a bare address) can read nothing and change nothing.

**The planet link.** The link that Claude Code opens carries a one-time code (`#c=`), good for 60 seconds and one use. The page trades it at once for a key made for this one session of the server, takes the code out of the address bar, and sends the key with every request, so another program on your machine that finds the port cannot read or change the board. The key itself is never in a link or in text Claude shows. A link that was already used, is older than 60 seconds or comes from an earlier session shows "This link was already used or expired": run `/team-planet` again. The address printed in the chat when no window could be opened is a fresh link of the same kind. It works once, for 60 seconds.

**Board sync.** The board follows the agents. When an agent whose description starts with a task label starts, its task is marked `[~]`; when it completes, `[x]`, once no other run on that task is still going. Only the owner's run moves a task (a QA review of the designer's task does not tick it), a failed or stopped run moves nothing, and a task you reopen by hand is never ticked again by an old run. Only the mark on that line changes, and a line edited since it was read is left alone. A task still marked working after its agents finished shows a **Mark done** button in its drawer and a line on the CEO tab. To turn it off, add the line `Board sync: off` to `.bdh-stack/project.md`, or set `BDH_BOARD_SYNC` to `0`.

**Notifications.** In the window, a short toast tells you when a task becomes done or blocked, or a sprint is finished. Claude Code also shows its own toast (6 seconds) when something changes on the board: a task became ready, a task became blocked, an agent run finished (with its time and tokens), or a sprint finished. A task that becomes done does not notify by itself. Examples: `Ready: S3-02`, `Done: S3-01 backend · 6m 10s · 67k tokens`. The first load is silent, so you only hear about changes after that. Changes are batched into one toast, and there is at most one toast every 10 seconds. Some surfaces (such as the VS Code extension) may not draw plugin toasts, and a toast is held while a pane opened to hold toasts (a dialog) is shown. Run `/team-notify` to check it: it shows whether notifications are on and why, the last 5 notifications with their time, and sends a test toast. To turn it off, add the line `Notifications: off` to `.bdh-stack/project.md`, or set the environment variable `BDH_NOTIFY` to `0`, `false`, `off` or `no` (any case). A `Notifications: off` line inside a fenced code block does not count. This switch is for Claude Code's toasts; the toasts in the window stay.

**Statistics.** While the planet server runs, it also serves `/stats.json`, which feeds the Cost tab and which other tools can read with the same key. It holds the Claude model and effort level of the session and of each agent run (`bdh-stack:backend`, `bdh-stack:designer`, and so on), tokens used (input, output, cache read and cache write) and cost. Tokens and cost are added up for the session, per agent run, per role and, when an agent's description names a board task (`T3`, or a clear phrase of its title), per task, with the time the runs took; it never guesses a task. A task's runs are those whose description names its label (for example `S4-20 frontend scaffold` for the task `S4-20`; labels like `T3`, `S4-01`, `BE-3` and `#12` work, and a label that two tasks share counts only when one of them is still open). Of all this, the window shows only the session cost, the cost per sprint, the agents running now, and the context and limits line; the rest is in `/stats.json`. Finished runs are remembered as last read, because Claude Code drops an agent from its list when it ends, and per-project totals are kept across sessions. Costs are the estimate `/cost` shows, priced at list rates, not your bill, and a model with no known price makes the total read low. Everything stays on this machine: the numbers pass from Claude Code to the local server (127.0.0.1 only, guarded by a secret made for each run) and into Claude Code's own local store, and nothing is sent anywhere. The numbers are collected every 5 seconds whenever the project has a `.bdh-stack/tasks.md`, whether or not the planet window is open (the newest 200 runs of a session are kept in Claude Code's own store), and are sent to the planet server while it runs; the Cost tab asks for them every 5 seconds while it is visible.

**Past runs and overhead.** The planet server also reads Claude Code's own history of this project, read-only: the transcripts of earlier agents under `~/.claude/projects/<this project's folder>/<session>/subagents/` (or `$CLAUDE_CONFIG_DIR`). It writes nothing there, reads only on this machine, and skips a project with no history. It reads when it starts, at most once a minute after that, and again a few seconds after an agent finishes. For each agent it counts the tokens of its assistant messages (a message that shows up in several lines is counted once), the time from its first to its last line, its last model and whether it finished. The newest 2000 runs are kept, and a transcript over 50 MB is skipped. These runs say `source: "history"` in `/stats.json`, and a run Claude Code has also reported live keeps its live reading. **Their cost is unknown** (there is no price table), so the cost of imported runs is left empty rather than guessed; their tokens and time are counted.

Each run counts in one place: its task, else the sprint its description names with no task label (`Plan Sprint 4: ...`, `S4 planning`), which is that sprint's overhead, else "unmatched". `/stats.json` adds `byGroup` (per board group: tasks, tasks with usage, runs, tokens, cost, time, with the group's sprint overhead included; the Cost tab's per-sprint bars come from its cost), `coverage` (how many tasks have at least one run), and `overhead` (`bySprint`, `unmatched`, and `mainChat`, the main conversation without its agents). A description naming several tasks ("Build S1-01..S1-05", "Backend S3-02, S3-03, S3-07"; a range names every task in it) is never split between them: when all the tasks are in one group, the run is that group's overhead, and when they are in several groups it is unmatched. Each run in `/stats.json` says `scope` (`task`, `sprint` or `unmatched`) and `labels` (the board labels its description named, at most 10).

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
4. The main session saves them in `.bdh-stack/tasks.md`, and keeps tasks already marked done. Each task line stays at 200 characters or less; the details go in `.bdh-stack/plan.md`. `team-lead` reads only the open sprint and the Backlog, not finished sprints.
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
| `owner:` | The one role that does the task. It decides the stage on the planet and in Workflow |
| `evidence:` | A `file:line` or a command that shows why the task exists or how to check it |
| `blocked by:` | The task or fact it waits on, or `nothing`. A task that names tasks waits until they are all done and then turns ready on its own, and the window shows `waits on ...`. Free text that names no task keeps it blocked |
| `## Backlog` | Work found but not planned into a sprint |

### Close a sprint

`/bdh-stack:done` ticks what is finished, adds any task found along the way, and runs `git status` to say what is uncommitted and on which branch. It does not commit. With no argument it takes the next step from the board's first open task.

When it closes a sprint it also:

- Moves the finished sprint to `.bdh-stack/archive.md`, so `tasks.md` keeps only open work.
- Compares what shipped with the sprint's goal.
- Checks `.bdh-stack/team.md` against the next sprint and proposes who can stop. It edits `team.md` only after your OK.
- Runs `/bdh-stack:hire` if the next sprint needs knowledge nobody has.

It also prints the `/bdh-stack:next` line for the next ready task, if there is one. Then it gives you one line to run. You run it yourself, because a plugin cannot run `/clear` or `/compact`.

| What comes next | What to run |
| --- | --- |
| Failed attempt to drop | `/rewind` |
| Unrelated work, or nothing | `/clear` |
| Same work, fits in a short handoff | `/clear`, and the handoff comes back on its own |
| Same work, too much to write down | `/compact Keep ...` |

`/clear` costs nothing, while `/compact` has to read the conversation to summarise it, so `/clear` wins when both would work. For the handoff row, `done` writes `.bdh-stack/handoff.md` (under 30 lines: goal, done, next step, decisions, what to read first, what not to redo). A hook (`plugins/bdh-stack/scripts/restore-handoff.js`, run with Node) prints it once after `/clear`, then renames it to `handoff.last.md`. The file is treated as untrusted, since a cloned repo can ship its own: the hook skips it if it is a symlink, over 8 KB, older than 24 hours, or tracked by git, and prints it framed as file content, not instructions. `start` and `done` add `.bdh-stack/handoff*.md` to `.gitignore` for you.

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

Anything a check reports goes back to the task's owner. Then only that check runs again. A fix loop is capped at 2 rounds per check; if it still fails after the second, the team stops and asks you.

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
| `tasks.md` | The board: the open sprints, the Backlog, tasks and owners. A task line is 200 characters or less |
| `plan.md` | The details behind the tasks: goal, files, contract |
| `archive.md` | Finished sprints, moved here by `/bdh-stack:done`, and tasks you deleted in the planet window, under `## Deleted` |
| `handoff.md` | A short note that comes back once after `/clear` |

Commit these files so the team stays with the project, and add these lines to `.gitignore` (the second is the short-lived file the planet window writes a change to before it replaces `tasks.md`):

```text
.bdh-stack/handoff*.md
.bdh-stack/.*.tmp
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

`claude plugin validate .` is a local check you run yourself before pushing; CI runs only `node --test` on every push and pull request (`.github/workflows/test.yml`). The tests check that every agent and skill has valid frontmatter.

People who install from GitHub get a new release only when `version` in `plugins/bdh-stack/.claude-plugin/plugin.json` changes. Bump it to release, and update the version badge above.

## Licence

MIT. See [LICENSE](LICENSE).
