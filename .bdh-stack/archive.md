# Team board archive

Finished sprints and closed backlog items, moved out of `tasks.md` so runs read less.

## Sprint 1: See the board as a page
Ships: `/bdh-stack:board`, a live kanban and table of `.bdh-stack/tasks.md`, in v0.6.0
- [x] T1 Parser, CLI, `--hook` and `--open` in `scripts/board.js` — owner: backend — evidence: no board view exists — blocked by: nothing
- [x] T2 `render(model)` page in `scripts/board-view.js` — owner: designer — evidence: no board view exists — blocked by: nothing
- [x] T3 `tests/board.test.js` with `node:test` — owner: qa — evidence: no tests in the repo — blocked by: T1 and T2
- [x] T4 `/bdh-stack:board` skill and PostToolUse hook — owner: backend — evidence: `plugins/bdh-stack/hooks/hooks.json` — blocked by: T1
- [x] T5 README, `.gitignore` and version 0.6.0 — owner: release — evidence: `plugins/bdh-stack/.claude-plugin/plugin.json:4` — blocked by: T4

## Sprint N: Notifications
Ships: a Claude Code toast when a task becomes ready or blocked, an agent run finishes, or a sprint finishes
- [x] N-01 Pure diffBoard(prev, next) in board-model.js: ready, blocked, run finished, sprint done events, with unit tests — owner: backend — evidence: plugins/bdh-stack/scripts/board-model.js — blocked by: nothing
- [x] N-02 Toast from register.tsx: snapshot per tick, silent first load, one batched toast, 60 s cooldown, 10 s gap, off switch — owner: backend — evidence: plugins/bdh-stack/hooks/register.tsx — blocked by: N-01
- [x] N-03 Toast copy under 80 chars with label, time and tokens, and a README line on the off switch — owner: designer — evidence: README.md — blocked by: N-02
- [x] N-04 Test first-load silence, batching, cooldown and the off switch, then once in a real chat — owner: qa — evidence: tests/ — blocked by: N-03
- [x] N-05 Find why the Claude Code toast does not show, and add /team-notify to show status and send a test — owner: backend — evidence: plugins/bdh-stack/hooks/register.tsx — blocked by: nothing
- [x] N-07 Toasts and animations in the planet window: ready, blocked, run finished, sprint done — owner: designer — evidence: plugins/bdh-stack/scripts/planet.html — blocked by: nothing
- [x] N-06 Test N-05 and N-07 and try it in a real VS Code chat — owner: qa — evidence: tests/ — blocked by: N-05, N-07

## Sprint D: Planet design
Ships: the 0.13.0 planet, restyled as an AI and technology globe
- [x] D-01 Realistic Earth look (0.13.1): user rejected it, reverted to the 0.13.0 planet — owner: designer — evidence: commit b33bc38 — blocked by: nothing
- [x] D-03 AI and tech style on the 0.13.0 planet: holographic grid, neon, data flow on arcs, same data and zoom — owner: designer — evidence: plugins/bdh-stack/scripts/planet.html — blocked by: nothing
- [x] D-04 Workflow sprint chips overlap when a board has many sprints: fix the chip row and audit the toolbar at narrow widths — owner: designer — evidence: plugins/bdh-stack/scripts/planet.html — blocked by: nothing
- [x] D-02 Test the new globe: frame time, zoom, hit targets, mini view, reduced motion, CSP — owner: qa — evidence: tests/ — blocked by: D-03

## Backlog (done items)
- [x] Quote the `description` value in `commercial.md`, so its frontmatter parses and it runs read-only on Sonnet — owner: backend — evidence: `plugins/bdh-stack/agents/commercial.md:3`, 3 real runs on Opus with Write and Edit — blocked by: nothing
- [x] Add a frontmatter check that parses every agent and skill file as YAML — owner: qa — evidence: `claude plugin validate` passed with `commercial.md:3` broken — blocked by: nothing
- [x] Run the check on every push — owner: release — evidence: `.github/workflows/test.yml` runs `node --test` on push and pull request — blocked by: nothing
- [x] Decide whether to go public — owner: ceo — evidence: CEO says go public by cleaning this repo, after v0.6.0 ships — blocked by: nothing
- [x] Remove the profile, fix `start/SKILL.md:23`, reword the marketplace description, audit internal strings (incl. `tasks.md`), add a licence and the `license` field — owner: release — evidence: `.claude-plugin/marketplace.json:3`, the bundled profile under `skills/start/profiles/` — blocked by: v0.6.0 committed, and the owner's choices (licence, name, keep profile where)
- [x] Rewrite history to drop the profile and personal email, grep the full history, force-push — owner: release — evidence: `git log`, 7 commits — blocked by: the cleanup commit, and the owner accepting a force-push
- [x] Clean install test from the public URL — owner: qa — evidence: `README.md:17` — blocked by: the repo going public — closed: merged into S2-01
- [x] Add a `.gitignore` with `.bdh-stack/handoff*.md`, as the README tells users to — owner: release — evidence: no `.gitignore`, `README.md` under Your project's files — blocked by: nothing
- [x] Check the planet page for the old Sprint only crash: a sprint task blocked by a task outside the sprint (the pane code that crashed is removed in 0.10.0) — owner: backend — evidence: QA run on 0.10.0: cross-group links render with 0 console errors — blocked by: nothing
- [x] Confirm the hooks-module facts: minimum Claude Code version for modules and `Svg`, whether a module may import a sibling file, and the plugin directory's rules for modules; put the minimum version in the README — owner: researcher — evidence: `README.md:31`, `claude plugin validate` warning on `hooks/hooks.json` modules — blocked by: nothing — closed: done by S2-03
- [x] Move `parse()` and `link()` into a plain module that `node --test` can load — owner: backend — evidence: `plugins/bdh-stack/scripts/board-model.js` is the only parser (0.10.0) — blocked by: Confirm the hooks-module facts
- [x] Add `tests/board.test.js`: CRLF, sprint headings, BOM, not-blocked words, T-id and phrase links, Next up picking the task that frees the most, the Sprint only crash — owner: qa — evidence: `tests/board-model.test.js` and `tests/stats-model.test.js`, 66 tests pass — blocked by: Move `parse()` and `link()`
- [x] Unblock a task by itself when every linked blocker is done, instead of only by its `blocked by` text — owner: backend — evidence: `register.tsx:67,76`, `README.md:208` — blocked by: Add `tests/board.test.js` — closed: done in 814003b
- [x] Redraw `docs/team-map.svg` — owner: designer — evidence: dropped: the pane is now one button and the image is deleted in 0.10.0 — blocked by: nothing
- [x] Bring the board up to date: a done Sprint 2 for the Team map pane and planet, and a note that Sprint 1's board page was replaced — owner: team-lead — evidence: `.bdh-stack/tasks.md:5-11`, `git show --stat 09fceeb` — blocked by: nothing — closed: done sprints moved to archive.md
- [x] Try the 0.10.0 pane button, planet window and Stats inside a real Claude Code chat in VS Code: window opens, tabs work, stats fill in after a reply — owner: qa — evidence: only tested outside Claude Code (headless Edge, unit tests) — blocked by: nothing — closed: merged into S2-02

## Sprint R: Planet window from scratch
Ships: a redesigned planet window: clear Now / Next / Blocked, token spend, clean layout and colours, same data
- [x] R-01 What users of a Claude Code team view value most: features, layout, colours — owner: commercial — evidence: plugins/bdh-stack/scripts/planet.html — blocked by: nothing
- [x] R-02 Redesign the planet window from scratch with the needed features, keeping the board and stats contracts — owner: designer — evidence: plugins/bdh-stack/scripts/planet.html — blocked by: R-01
- [x] R-03 Test the new window: all tabs, mini view, toasts, zoom, errors, speed — owner: qa — evidence: tests/ — blocked by: R-02

## Deleted

- [ ] Hold the LinkedIn posts until others can install the repo — owner: commercial — evidence: repo private at last check — blocked by: the clean install test — deleted: 2026-12-16
- [ ] Find out why researcher ran on Haiku in 2 runs — owner: researcher — evidence: `agents/researcher.md`, transcripts — blocked by: nothing — deleted: 2026-12-16
- [ ] Flip the repo to public on GitHub — owner: ceo — evidence: owner-only action — blocked by: nothing — approved 2026-12-16; gh CLI missing, owner flips it in GitHub settings — deleted: 2026-12-16
- [ ] S2-01 Clean install test from the public URL, then start, team and done on a fresh project — owner: qa — evidence: `README.md` Install, never run — blocked by: the repo going public — deleted: 2026-12-16
- [~] S3-07 Re-run .bdh-stack/measure/base.mjs on runs after 0.15.0 (20+ single-task backend runs, no batched or 4h+ runs) and compare — owner: researcher — evidence: S3-01 — blocked by: nothing — deleted: 2026-12-16

## Sprint 8: A planet that stays alive
Ships: bloom that steps down instead of dying, a world that survives a GPU reset, and live agent runs as satellites on their role's hub
- [x] S8-01 Quality tiers from real frame cost (not rAF gap) and WebGL context-loss recovery in world() — owner: designer — evidence: planet.html:1042, no webglcontextlost — blocked by: nothing
- [x] S8-02 Live run satellites: each running agent orbits its role's hub with task label and run time, from stats.json — owner: designer — evidence: planet.html:734 runs only in Cost tab — blocked by: S8-01
- [x] S8-03 Test tiers, context loss and run satellites — owner: qa — evidence: tests/planet-page.test.js — blocked by: S8-01, S8-02

## Sprint 9: The bus shows the bottleneck
Ships: a Bus tab that says who blocks the sprint, packs parallel work into waves, traces the critical path and shows live runs
- [x] S9-01 Bus model: waves by dependency depth, critical path, waiting time, cross-sprint deps, pure and tested — owner: designer — evidence: planet.html:632 busModel — blocked by: nothing
- [x] S9-02 Bus board: wave columns, powered critical trace, bottleneck callout, hover lights up/downstream, live runs on traces — owner: designer — evidence: planet.html:644 busBoard — blocked by: S9-01
- [x] S9-03 Test the bus model and board: waves, critical path, cycles, cross-sprint, narrow cards, reduced motion — owner: qa — evidence: tests/ — blocked by: S9-02

## Sprint 10: One filter for every view
Ships: state and role filters (Working, Blocked, Ready, Done) shared by Tasks, Workflow, Bus and the 3D planet, with counts, saved between visits
- [x] S10-01 Filter state and bar: state chips with counts, role picker, saved, keyboard, one bar for all tabs — owner: designer — evidence: planet.html no filter — blocked by: S9-02
- [x] S10-02 Apply it: Tasks hides, Workflow, Bus and 3D dim the rest but keep blockers lit, empty states — owner: designer — evidence: planet.html renderTasks, renderFlow, world() — blocked by: S10-01
- [x] S10-03 Test filters in every view: counts, persistence, blockers kept, empty states, keyboard, 3D dim — owner: qa — evidence: tests/ — blocked by: S10-02

## Sprint 3: Leaner runs
Ships: `/bdh-stack:next` with an in-progress marker, short task lines, a fix-loop cap and sprint archiving, in 0.18.0
- [x] S3-01 Baseline: single-task backend run median 2.50M tokens, $0.82 — owner: researcher — evidence: .bdh-stack/measure/baseline.json — blocked by: nothing
- [x] S3-02 Add `/bdh-stack:next [label]`: one ready task, its line and contract only, label first, ticks it — owner: backend — evidence: owner retypes vague team requests — blocked by: S2-07
- [x] S3-03 Short task lines (200 chars) and team-lead reads only open sprint and backlog — owner: backend — evidence: `agents/team-lead.md` — blocked by: nothing
- [x] S3-04 Cap fix loops at 2 rounds, then stop and ask the owner — owner: backend — evidence: `skills/team/SKILL.md` Check step — blocked by: nothing
- [x] S3-05 Make done archive finished sprints and print the next `/bdh-stack:next` line — owner: backend — evidence: `skills/done/SKILL.md` — blocked by: S3-02
- [x] S3-06 Set release and team-lead effort to medium, after the owner approves — owner: backend — evidence: `agents/release.md`, `agents/team-lead.md` — blocked by: nothing
- [x] S3-08 (superseded by S4) Neural pipeline view as the main tab — owner: designer — evidence: `planet.html` — blocked by: nothing
- [x] S3-10 (superseded by S4) AI core and circuit bus views — owner: designer — evidence: prototype artifact — blocked by: S3-08
- [x] S3-09 (superseded by S4) Test the neural pipeline view — owner: qa — evidence: `tests/` — blocked by: S3-08, S3-10

## Sprint 4: A planet window anyone understands
Ships: three tabs (Team, Tasks, Cost), an org chart of who does what in which order, and Edit and Delete on every task, and start, done and add from the window, in 0.18.0
- [x] S4-01 board-model: line, rev, evidence per task; editTaskLine, deleteTaskLine — owner: backend — evidence: `board-model.js` — blocked by: nothing
- [x] S4-02 POST /task/edit, /delete, /restore, atomic write, 409, write guard — owner: backend — evidence: `planet.js` routes — blocked by: S4-01
- [x] S4-04 New planet.html shell: ring, Now line, tabs Team/Tasks/Cost, 360px first — owner: designer — evidence: `planet.html` — blocked by: nothing
- [x] S4-05 Team tab: org chart by stage, active roles only, numbered run order — owner: designer — evidence: `planet.html` Team tab — blocked by: S4-04
- [x] S4-06 Tasks tab: plain states, Edit, Delete with confirm and Undo — owner: designer — evidence: `planet.html` Tasks tab — blocked by: S4-04, S4-02
- [x] S4-07 Cost tab: cost per sprint, running agents, context and limits as one line — owner: designer — evidence: `planet.html:344` Cost tab — blocked by: S4-04
- [x] S4-08 Remove globe, Workflow, Bus, Core, Pipeline, help, sparkline — owner: designer — evidence: `tests/planet-page.test.js` — blocked by: S4-05, S4-06
- [x] S4-09 Tests for edit, delete, restore — owner: qa — evidence: `tests/board-write.test.js` — blocked by: S4-02
- [x] S4-10 Browser check at 360px and 1100px: tabs, keys, confirm, edit, undo, no external requests, CSP hash valid — owner: qa — evidence: planet.html untested — blocked by: S4-08
- [x] S4-11 Review the write endpoints: DNS rebinding, cross-site POST, title injection, body cap, temp files — owner: security — evidence: first write path — blocked by: S4-02

## Sprint 5: Clean, faster, current
Ships: no dead files or code, a README that matches the window, lighter polling, in 0.18.x
- [x] S5-01 Delete docs/prototypes/team-planet.html and the empty folder — owner: release — evidence: unreferenced, loads Google Fonts — blocked by: nothing
- [x] S5-02 Commit or ignore plugins/bdh-stack/tsconfig.json — owner: release — evidence: untracked — blocked by: nothing
- [x] S5-03 README: new tabs, Next up, keyboard table, task actions; bump version — owner: release — evidence: README names old tabs — blocked by: S4-08
- [x] S5-04 ETag/304 on /board.json and slower polling when hidden — owner: backend — evidence: `planet.js:394-400`, `planet.html:512-514` — blocked by: S4-08
- [x] S5-05 Remove exports in stats-model.js and board-model.js that no view reads, with their tests — owner: backend — evidence: old views gone — blocked by: S4-08
- [x] S5-06 Make restore-handoff.js safe to fail, with a temp-folder test — owner: backend — evidence: `restore-handoff.js:7-10` — blocked by: nothing
- [x] S5-11 Animate task changes: morph, slide, pulse, burst, ring fill — owner: designer — evidence: `planet.html` motion block — blocked by: nothing
- [x] S5-07 Test version, README commands and role table — owner: qa — evidence: `tests/readme.test.js` — blocked by: S5-03
- [x] S5-08 Mark done/start and Add task from the window, if the owner approves — owner: designer — evidence: owner asked for needed features — blocked by: S4-06
- [x] S5-09 Contrast, keyboard and reduced-motion pass on the new page — owner: qa — evidence: tokens promise 4.5:1 — blocked by: S4-08
- [x] S5-10 One-time link code (#c=) instead of the key in links — owner: backend — evidence: `planet.js` /pair, `register.tsx` — blocked by: nothing

## Sprint 6: The planet, back in 3D
Ships: a three.js planet with bloom on the Team tab, Workflow and Bus back as views, one dark mission-control design with shipped fonts, in 0.19.0
- [x] S6-01 CEO: five tabs, one question each (Team, Workflow, Bus, Tasks, Cost) — owner: ceo — evidence: owner wants Workflow and Bus back — blocked by: nothing
- [x] S6-02 Design spec: dark glass system, Space Grotesk, Inter, JetBrains Mono, Workflow and Bus anatomy — owner: designer — evidence: owner: fonts too basic — blocked by: S6-01
- [x] S6-03 Vendor three.js r187, its bloom add-ons and the fonts; serve them from /vendor; font-src in the CSP — owner: backend — evidence: `planet.js` VENDOR — blocked by: nothing
- [x] S6-04 Team 3D: hex-grid planet, bloom, orbit bands, state satellites, holo tags, telemetry HUD — owner: designer — evidence: 3D review scored the first pass 5/10 — blocked by: S6-03
- [x] S6-05 Workflow and Bus views, selection kept across views — owner: designer — evidence: `planet.html` — blocked by: S6-02
- [x] S6-06 Tests: vendor files, fonts, unique ids, five tabs; browser check at 440 and 1400 px — owner: qa — evidence: `tests/planet-page.test.js` — blocked by: S6-04, S6-05

## Sprint 7: The command globe
Ships: a clearer 3D Team screen (stages as sectors of the planet, roles on its face, hand-offs as meteor lines, one gold next ring), in 0.20.0

- [x] S7-01 Pick the metaphor with the CEO, designer, 3D advisor and devil — owner: ceo — evidence: command globe, rings dropped — blocked by: nothing
- [x] S7-02 Rebuild world() in planet.html: sectors, hubs with state shapes and task moons, hand-off tubes with meteors, gold next ring, label rules — owner: designer — evidence: screenshots at 1400x900 and 440x620 — blocked by: S7-01
- [x] S7-03 README Team text and version 0.20.0 — owner: release — evidence: README.md, plugin.json — blocked by: S7-02

## Sprint 8: The timeline
Ships: a Timeline tab, a Gantt on a step axis across every sprint (summary bars, finish-to-start arrows, now line, real run times), in 0.24.0

- [x] S8-01 Pick the diagram: Gantt by steps, not dates (tasks have no dates; 14 of 59 have runs) — owner: ceo — evidence: devil review, owner said yes — blocked by: nothing
- [x] S8-02 Timeline tab in planet.html: step Gantt, sprint summary bars, F-S arrows, now line, critical path, run times, narrow list — owner: designer — evidence: Bus clips titles at 17 chars — blocked by: S8-01
- [x] S8-03 Test the timeline model and markup; browser check at 1400 and 440 — owner: qa — evidence: tests/ — blocked by: S8-02
- [x] S8-05 One planet window per project: Open again focuses the open window, no duplicate; /team-planet new forces one — owner: backend — evidence: owner: every click opens a window — blocked by: S8-02
- [x] S8-04 README Timeline text, keys 1-7, version 0.24.0 — owner: release — evidence: README.md, plugin.json — blocked by: S8-03

## Sprint 12: First specialist reviews, then real-machine proof
Ships: findings fixed for Timeline and Bus readability and for the plugin and upgrade path, plus bring-to-front tested again, after Sprint 11
- [x] S12-01 Review Timeline, Bus and Workflow for colour-only cues, WCAG 2.2 AA 1.4.1/1.4.11 contrast, arrows and critical path; list fixes — owner: schedule-dataviz — evidence: Timeline tab, 0.24.0 — blocked by: nothing
- [x] S12-02 Review plugin.json, marketplace entry, hooks module on the undocumented mods API; list install and upgrade checks — owner: claude-code-platform — evidence: `claude plugin validate plugins/bdh-stack` — blocked by: nothing
- [x] S12-03 Harden register.tsx: guard session.start and loadStats, read files without {offset,length} on old builds — owner: backend — evidence: register.tsx:162,510 — blocked by: S12-02
- [x] S12-06 Contrast and cues: solid lines in both themes, done bars 3:1, CP marker, Bus titles on 2 lines, done bars stacked — owner: designer — evidence: S12-01 review — blocked by: S12-01
- [x] S12-04 Test bring-to-front again: minimised window, two projects open; clean-profile install and upgrade — owner: qa — evidence: `planet.js` --focus-window — blocked by: S12-03
- [x] S12-05 Browser check at 1400 and 440 after the fixes, then version, CI and licence list — owner: release — evidence: `node --test && claude plugin validate plugins/bdh-stack` — blocked by: S12-03, S12-04
- [x] S12-07 README for Sprint 12: update steps, minimum version and fallback, Bus and Timeline markers, minimised window; version 0.26.0 — owner: docs — evidence: S12-05 README gaps — blocked by: S12-05
