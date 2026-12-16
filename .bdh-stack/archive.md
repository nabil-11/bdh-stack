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
