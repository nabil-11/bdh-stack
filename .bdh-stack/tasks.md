# Team board

Finished sprints and closed items are in `.bdh-stack/archive.md`.

Updated: 2026-12-14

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

## Sprint R: Planet window from scratch
Ships: a redesigned planet window: clear Now / Next / Blocked, token spend, clean layout and colours, same data
- [x] R-01 What users of a Claude Code team view value most: features, layout, colours — owner: commercial — evidence: plugins/bdh-stack/scripts/planet.html — blocked by: nothing
- [x] R-02 Redesign the planet window from scratch with the needed features, keeping the board and stats contracts — owner: designer — evidence: plugins/bdh-stack/scripts/planet.html — blocked by: R-01
- [x] R-03 Test the new window: all tabs, mini view, toasts, zoom, errors, speed — owner: qa — evidence: tests/ — blocked by: R-02

## Sprint 3: Leaner runs
Ships: `/bdh-stack:next` with an in-progress marker, short task lines, a fix-loop cap and sprint archiving, in 0.15.0
- [x] S3-01 Baseline from apex history: single-task backend run median 2.50M tokens (p75 4.36M), cache-write 95k, $0.82 — owner: researcher — evidence: .bdh-stack/measure/baseline.json — blocked by: nothing
- [x] S3-02 Add `/bdh-stack:next [label]`: one ready task, its line and contract only, label first, ticks it — owner: backend — evidence: owner retypes vague team requests — blocked by: S2-07
- [ ] S3-03 Require short task lines in new plans (200 chars, details in plan.md) and make team-lead read only the open sprint and backlog — owner: backend — evidence: apex-laravel `tasks.md` 72 KB — blocked by: nothing
- [ ] S3-04 Cap fix loops at 2 rounds, then stop and ask the owner — owner: backend — evidence: `skills/team/SKILL.md` Check step — blocked by: nothing
- [ ] S3-05 Make done archive finished sprints and print the next `/bdh-stack:next` line — owner: backend — evidence: `skills/done/SKILL.md` — blocked by: S3-02
- [ ] S3-06 Set release and team-lead effort to medium, after the owner approves — owner: backend — evidence: `agents/release.md`, `agents/team-lead.md` — blocked by: nothing
- [ ] S3-07 Re-run .bdh-stack/measure/base.mjs on runs after 0.15.0 (20+ single-task backend runs, no batched or 4h+ runs) and compare — owner: researcher — evidence: S3-01 — blocked by: S3-01, S3-02, S3-03

## Backlog
- [ ] Test the paths no run has covered: a private starting-facts profile, a sprint closing through `/bdh-stack:done`, `hire` step 6, and Claude acting on the note restored after `/clear` — owner: qa — evidence: one test file (`tests/frontmatter.test.js`), no parser, planet or handoff tests, 0 real runs of `start` or `hire` — blocked by: nothing
- [ ] Check whether `qa` edits only test files, because that limit is only an instruction — owner: security — evidence: `plugins/bdh-stack/agents/qa.md:4` allows Edit and Write — blocked by: nothing
- [ ] Find out why `researcher` ran on Haiku in 2 runs when its file says Sonnet — owner: researcher — evidence: `plugins/bdh-stack/agents/researcher.md`, session transcripts — blocked by: nothing
- [ ] Flip the repo to public on GitHub — owner: ceo — evidence: owner-only action — blocked by: nothing
- [ ] Hold the LinkedIn posts with the install link until the repo can be installed by others — owner: commercial — evidence: the repo was private at the last check — blocked by: the clean install test
- [ ] Fix the README where it contradicts the code: Next up at line 187, task lookup at line 208, and the `Frees N` line in the What you see table — owner: release — evidence: `README.md:162` vs `:187`, `:208` — blocked by: Unblock a task by itself
- [ ] Run `claude plugin validate` in CI, or say in the README that it is a local check — owner: release — evidence: `.github/workflows/test.yml:15`, `.bdh-stack/project.md` Full check — blocked by: nothing
- [ ] Test that the `plugin.json` version equals the README badge, that every command the README names exists, and that the README role table matches each agent's `model:` — owner: qa — evidence: `tests/frontmatter.test.js:147` checks only semver — blocked by: nothing
- [ ] Make `restore-handoff.js` safe to fail, and test it with a temp project folder — owner: backend — evidence: `plugins/bdh-stack/scripts/restore-handoff.js:7-10` has no try/catch — blocked by: nothing
- [ ] Keep, label or remove `docs/prototypes/team-planet.html` before the repo goes public — owner: release — evidence: `docs/prototypes/team-planet.html:7` loads Google Fonts, nothing links to it — blocked by: nothing
- [ ] Check that the `turn.step` hook gives the effort level, `$.agent.list()` gives agent usage, and `$.store` keeps all-time totals in a real session — owner: researcher — evidence: `plugins/bdh-stack/hooks/register.tsx`, `scripts/stats-model.js`, untested in a session — blocked by: nothing
- [ ] Test the planet window opening on macOS and Linux — owner: qa — evidence: `plugins/bdh-stack/scripts/planet.js` browser commands are only unit-tested — blocked by: nothing
- [ ] Link a T-label blocker across groups the same way title phrases already are, or document the difference — owner: backend — evidence: `plugins/bdh-stack/scripts/board-model.js` link(), QA run on 0.10.0 — blocked by: nothing
