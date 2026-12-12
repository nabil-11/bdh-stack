# Team board

Updated: 2026-12-11

## Sprint 1: See the board as a page
Ships: `/bdh-stack:board`, a live kanban and table of `.bdh-stack/tasks.md`, in v0.6.0
- [x] T1 Parser, CLI, `--hook` and `--open` in `scripts/board.js` — owner: backend — evidence: no board view exists — blocked by: nothing
- [x] T2 `render(model)` page in `scripts/board-view.js` — owner: designer — evidence: no board view exists — blocked by: nothing
- [x] T3 `tests/board.test.js` with `node:test` — owner: qa — evidence: no tests in the repo — blocked by: T1 and T2
- [x] T4 `/bdh-stack:board` skill and PostToolUse hook — owner: backend — evidence: `plugins/bdh-stack/hooks/hooks.json` — blocked by: T1
- [x] T5 README, `.gitignore` and version 0.6.0 — owner: release — evidence: `plugins/bdh-stack/.claude-plugin/plugin.json:4` — blocked by: T4

## Sprint 2: Launch gates and the receipt
Ships: a clean install that works, the planet proven in a real chat, a sprint cost for every run, `/bdh-stack:status`, and safer agent limits, in 0.12.0
- [ ] S2-01 Clean install test from the public URL, then start, team and done on a fresh project — owner: qa — evidence: `README.md` Install, never run — blocked by: the repo going public
- [ ] S2-02 Prove the planet window in a real VS Code chat: button, tabs, stats after a reply — owner: qa — evidence: only tested headless — blocked by: nothing
- [x] S2-03 Confirm the minimum Claude Code version for hooks modules and put it in the README — owner: researcher — evidence: `README.md` Install — blocked by: nothing
- [x] S2-04 Price imported history runs at list prices so sprint cost is complete — owner: backend — evidence: `plugins/bdh-stack/scripts/stats-model.js` historyRun costUsd null — blocked by: nothing
- [x] S2-05 Add `/team-status`: next task, blocked, cost per sprint, git state, no model call — owner: backend — evidence: no status command — blocked by: nothing
- [x] S2-06 Add maxTurns to team-lead, release, security, researcher and ceo, and test that backend's 60 stops a run — owner: backend — evidence: `plugins/bdh-stack/agents/*.md`, a 111-turn backend run in apex-laravel — blocked by: nothing
- [x] S2-07 Add the keep-output-small rule and the label-first rule to every agent — owner: backend — evidence: Bash results up to 424k chars per run — blocked by: nothing
- [x] S2-08 Test the new commands and rules — owner: qa — evidence: `tests/` — blocked by: S2-04, S2-05, S2-06, S2-07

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

## Sprint 3: Leaner runs
Ships: `/bdh-stack:next`, short task lines, a fix-loop cap and sprint archiving, in 0.13.0
- [ ] S3-01 Measure a baseline: one identical backend task on the old flow, tokens and cost — owner: researcher — evidence: no measured saving — blocked by: S2-04
- [ ] S3-02 Add `/bdh-stack:next [label]`: one ready task, its line and contract only, label first, ticks it — owner: backend — evidence: owner retypes vague team requests — blocked by: S2-07
- [ ] S3-03 Require short task lines in new plans (200 chars, details in plan.md) and make team-lead read only the open sprint and backlog — owner: backend — evidence: apex-laravel `tasks.md` 72 KB — blocked by: nothing
- [ ] S3-04 Cap fix loops at 2 rounds, then stop and ask the owner — owner: backend — evidence: `skills/team/SKILL.md` Check step — blocked by: nothing
- [ ] S3-05 Make done archive finished sprints and print the next `/bdh-stack:next` line — owner: backend — evidence: `skills/done/SKILL.md` — blocked by: S3-02
- [ ] S3-06 Set release and team-lead effort to medium, after the owner approves — owner: backend — evidence: `agents/release.md`, `agents/team-lead.md` — blocked by: nothing
- [ ] S3-07 Measure the same task on the new flow and compare — owner: researcher — evidence: S3-01 — blocked by: S3-01, S3-02, S3-03

## Backlog
- [x] Quote the `description` value in `commercial.md`, so its frontmatter parses and it runs read-only on Sonnet — owner: backend — evidence: `plugins/bdh-stack/agents/commercial.md:3`, 3 real runs on Opus with Write and Edit — blocked by: nothing
- [x] Add a frontmatter check that parses every agent and skill file as YAML — owner: qa — evidence: `claude plugin validate` passed with `commercial.md:3` broken — blocked by: nothing
- [x] Run the check on every push — owner: release — evidence: `.github/workflows/test.yml` runs `node --test` on push and pull request — blocked by: nothing
- [ ] Test the paths no run has covered: a private starting-facts profile, a sprint closing through `/bdh-stack:done`, `hire` step 6, and Claude acting on the note restored after `/clear` — owner: qa — evidence: one test file (`tests/frontmatter.test.js`), no parser, planet or handoff tests, 0 real runs of `start` or `hire` — blocked by: nothing
- [ ] Check whether `qa` edits only test files, because that limit is only an instruction — owner: security — evidence: `plugins/bdh-stack/agents/qa.md:4` allows Edit and Write — blocked by: nothing
- [ ] Find out why `researcher` ran on Haiku in 2 runs when its file says Sonnet — owner: researcher — evidence: `plugins/bdh-stack/agents/researcher.md`, session transcripts — blocked by: nothing
- [x] Decide whether to go public — owner: ceo — evidence: CEO says go public by cleaning this repo, after v0.6.0 ships — blocked by: nothing
- [x] Remove the profile, fix `start/SKILL.md:23`, reword the marketplace description, audit internal strings (incl. `tasks.md`), add a licence and the `license` field — owner: release — evidence: `.claude-plugin/marketplace.json:3`, the bundled profile under `skills/start/profiles/` — blocked by: v0.6.0 committed, and the owner's choices (licence, name, keep profile where)
- [x] Rewrite history to drop the profile and personal email, grep the full history, force-push — owner: release — evidence: `git log`, 7 commits — blocked by: the cleanup commit, and the owner accepting a force-push
- [ ] Flip the repo to public on GitHub — owner: ceo — evidence: owner-only action — blocked by: nothing
- [ ] Clean install test from the public URL — owner: qa — evidence: `README.md:17` — blocked by: the repo going public
- [x] Add a `.gitignore` with `.bdh-stack/handoff*.md`, as the README tells users to — owner: release — evidence: no `.gitignore`, `README.md` under Your project's files — blocked by: nothing
- [ ] Hold the LinkedIn posts with the install link until the repo can be installed by others — owner: commercial — evidence: the repo was private at the last check — blocked by: the clean install test
- [x] Check the planet page for the old Sprint only crash: a sprint task blocked by a task outside the sprint (the pane code that crashed is removed in 0.10.0) — owner: backend — evidence: QA run on 0.10.0: cross-group links render with 0 console errors — blocked by: nothing
- [ ] Confirm the hooks-module facts: minimum Claude Code version for modules and `Svg`, whether a module may import a sibling file, and the plugin directory's rules for modules; put the minimum version in the README — owner: researcher — evidence: `README.md:31`, `claude plugin validate` warning on `hooks/hooks.json` modules — blocked by: nothing
- [x] Move `parse()` and `link()` into a plain module that `node --test` can load — owner: backend — evidence: `plugins/bdh-stack/scripts/board-model.js` is the only parser (0.10.0) — blocked by: Confirm the hooks-module facts
- [x] Add `tests/board.test.js`: CRLF, sprint headings, BOM, not-blocked words, T-id and phrase links, Next up picking the task that frees the most, the Sprint only crash — owner: qa — evidence: `tests/board-model.test.js` and `tests/stats-model.test.js`, 66 tests pass — blocked by: Move `parse()` and `link()`
- [ ] Unblock a task by itself when every linked blocker is done, instead of only by its `blocked by` text — owner: backend — evidence: `register.tsx:67,76`, `README.md:208` — blocked by: Add `tests/board.test.js`
- [x] Redraw `docs/team-map.svg` — owner: designer — evidence: dropped: the pane is now one button and the image is deleted in 0.10.0 — blocked by: nothing
- [ ] Fix the README where it contradicts the code: Next up at line 187, task lookup at line 208, and the `Frees N` line in the What you see table — owner: release — evidence: `README.md:162` vs `:187`, `:208` — blocked by: Unblock a task by itself
- [ ] Run `claude plugin validate` in CI, or say in the README that it is a local check — owner: release — evidence: `.github/workflows/test.yml:15`, `.bdh-stack/project.md` Full check — blocked by: nothing
- [ ] Test that the `plugin.json` version equals the README badge, that every command the README names exists, and that the README role table matches each agent's `model:` — owner: qa — evidence: `tests/frontmatter.test.js:147` checks only semver — blocked by: nothing
- [ ] Bring the board up to date: a done Sprint 2 for the Team map pane and planet, and a note that Sprint 1's board page was replaced — owner: team-lead — evidence: `.bdh-stack/tasks.md:5-11`, `git show --stat 09fceeb` — blocked by: nothing
- [ ] Make `restore-handoff.js` safe to fail, and test it with a temp project folder — owner: backend — evidence: `plugins/bdh-stack/scripts/restore-handoff.js:7-10` has no try/catch — blocked by: nothing
- [ ] Keep, label or remove `docs/prototypes/team-planet.html` before the repo goes public — owner: release — evidence: `docs/prototypes/team-planet.html:7` loads Google Fonts, nothing links to it — blocked by: nothing
- [ ] Try the 0.10.0 pane button, planet window and Stats inside a real Claude Code chat in VS Code: window opens, tabs work, stats fill in after a reply — owner: qa — evidence: only tested outside Claude Code (headless Edge, unit tests) — blocked by: nothing
- [ ] Check that the `turn.step` hook gives the effort level, `$.agent.list()` gives agent usage, and `$.store` keeps all-time totals in a real session — owner: researcher — evidence: `plugins/bdh-stack/hooks/register.tsx`, `scripts/stats-model.js`, untested in a session — blocked by: nothing
- [ ] Test the planet window opening on macOS and Linux — owner: qa — evidence: `plugins/bdh-stack/scripts/planet.js` browser commands are only unit-tested — blocked by: nothing
- [ ] Link a T-label blocker across groups the same way title phrases already are, or document the difference — owner: backend — evidence: `plugins/bdh-stack/scripts/board-model.js` link(), QA run on 0.10.0 — blocked by: nothing
