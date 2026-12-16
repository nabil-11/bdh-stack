# Team board

Finished sprints and closed items are in `.bdh-stack/archive.md`.

Updated: 2026-12-16

## Sprint 2: Launch gates and the receipt
Ships: a clean install that works, the planet proven in a real chat, a sprint cost for every run, `/bdh-stack:status`, and safer agent limits, in 0.12.0
- [ ] S2-02 Prove the planet window in a real VS Code chat: button, tabs, stats after a reply — owner: qa — evidence: only tested headless — blocked by: S11-01 — close when S11-01 passes
- [x] S2-03 Confirm the minimum Claude Code version for hooks modules and put it in the README — owner: researcher — evidence: `README.md` Install — blocked by: nothing
- [x] S2-04 Price imported history runs at list prices — owner: backend — evidence: `stats-model.js` historyRun — blocked by: nothing
- [x] S2-05 Add `/team-status`: next task, blocked, cost per sprint, git state, no model call — owner: backend — evidence: no status command — blocked by: nothing
- [x] S2-06 Add maxTurns to five agents and test that backend stops at 60 — owner: backend — evidence: `agents/*.md` — blocked by: nothing
- [x] S2-07 Add the keep-output-small rule and the label-first rule to every agent — owner: backend — evidence: Bash results up to 424k chars per run — blocked by: nothing
- [x] S2-08 Test the new commands and rules — owner: qa — evidence: `tests/` — blocked by: S2-04, S2-05, S2-06, S2-07

## Sprint 11: Prove it on real machines and ship 0.25
Ships: the planet window shown working in a real VS Code chat and on macOS and Linux, a README that matches the commands, and 0.25.0 pushed.
- [ ] S11-01 Prove the planet window in a real VS Code chat: button, tabs, search and recent changes, stats after a reply (folds in S2-02) — owner: qa — evidence: only tested headless — blocked by: nothing
- [ ] S11-02 Test planet.js opening the browser on macOS and Linux, and fix any bug found (folds in the in-progress backlog item) — owner: qa — evidence: `plugins/bdh-stack/scripts/planet.js` is only unit-tested — blocked by: nothing
- [ ] S11-03 Review the 3D Team view after 0.25: frame budget, bloom and readability at tier steps — owner: graphics-3d — evidence: 0.20-0.25 added a lot to the globe — blocked by: nothing
- [ ] S11-04 Make README commands, tabs, search and filter match the code, and split guide from reference — owner: docs — evidence: README mixes guide, reference and reasoning — blocked by: S11-01
- [ ] S11-05 Review the new search and recent-changes paths: read keys, local server, git and file paths — owner: security — evidence: 0.25.0 added them, unreviewed — blocked by: nothing
- [ ] S11-06 Check version, CI and licence list, then push 0.25.0 — owner: release — evidence: 0.25.0 is committed locally, not pushed — blocked by: S11-01, S11-02, S11-04, S11-05

## Sprint 12: First specialist reviews, then real-machine proof
Ships: findings fixed for Timeline and Bus readability and for the plugin and upgrade path, plus bring-to-front tested again, after Sprint 11
- [x] S12-01 Review Timeline, Bus and Workflow for colour-only cues, WCAG 2.2 AA 1.4.1/1.4.11 contrast, arrows and critical path; list fixes — owner: schedule-dataviz — evidence: Timeline tab, 0.24.0 — blocked by: nothing
- [x] S12-02 Review plugin.json, marketplace entry, hooks module on the undocumented mods API; list install and upgrade checks — owner: claude-code-platform — evidence: `claude plugin validate plugins/bdh-stack` — blocked by: nothing
- [x] S12-03 Harden register.tsx: guard session.start and loadStats, read files without {offset,length} on old builds — owner: backend — evidence: register.tsx:162,510 — blocked by: S12-02
- [x] S12-06 Contrast and cues: solid lines in both themes, done bars 3:1, CP marker, Bus titles on 2 lines, done bars stacked — owner: designer — evidence: S12-01 review — blocked by: S12-01
- [x] S12-04 Test bring-to-front again: minimised window, two projects open; clean-profile install and upgrade — owner: qa — evidence: `planet.js` --focus-window — blocked by: S12-03
- [x] S12-05 Browser check at 1400 and 440 after the fixes, then version, CI and licence list — owner: release — evidence: `node --test && claude plugin validate plugins/bdh-stack` — blocked by: S12-03, S12-04
- [x] S12-07 README for Sprint 12: update steps, minimum version and fallback, Bus and Timeline markers, minimised window; version 0.26.0 — owner: docs — evidence: S12-05 README gaps — blocked by: S12-05

## Backlog
- [x] Save the specialist type (advisor/maker) in team.md and the brief template — owner: backend — evidence: start/SKILL.md:71,84, hire/SKILL.md:160-167 — blocked by: nothing
- [x] hire: define the team.md row format, re-run rule and a safe <role> file name — owner: backend — evidence: hire/SKILL.md:157 — blocked by: nothing
- [x] start: define the private profile format and keep private details out of project.md — owner: backend — evidence: start/SKILL.md:23 — blocked by: nothing
- [x] done: archive.md header, what "no open tasks" means, no next sprint, handoff expiry — owner: backend — evidence: done/SKILL.md:187-191 — blocked by: nothing
- [x] Review handoff.md injection on /clear from a cloned repo's .bdh-stack/ — owner: security — evidence: restore-handoff.js — blocked by: nothing — fixed: restore-handoff.js checks + frame, gitignore step
- [x] Optional PreToolUse guard so qa can Edit/Write only tests — owner: backend — evidence: hooks/hooks.json has SessionStart only — blocked by: owner decision
- [x] Check Sprint 8 in a real browser: tier steps, context loss and restore with a running agent, satellites, reduced motion — owner: qa — evidence: tests are source-only — blocked by: nothing — passed: headless Chromium, 7 screenshots
- [x] Decide whether to drop unshown stats.json fields in 0.19 — owner: ceo — evidence: `stats-model.js:260-269` — blocked by: nothing — decided: keep all, revisit past 100 KB
- [x] Test uncovered paths: private profile, done closing a sprint, hire step 6, note after /clear — owner: qa — evidence: 0 real runs of start or hire — blocked by: nothing — code paths tested; skill gaps listed below
- [x] Check whether qa edits only test files — owner: security — evidence: `agents/qa.md:4` allows Edit and Write — blocked by: nothing — no breach found; rule added to qa.md
- [x] Check turn.step effort, $.agent.list() usage and $.store totals in a real session — owner: researcher — evidence: `register.tsx` — blocked by: nothing — confirmed; agent.list fields are undocumented
- [x] Test the planet window opening on macOS and Linux — owner: qa — evidence: `plugins/bdh-stack/scripts/planet.js` browser commands are only unit-tested — blocked by: S11-02 — close when S11-02 passes
- [x] Link a T-label blocker across groups like title phrases, or document it — owner: backend — evidence: `board-model.js` link() — blocked by: nothing — already done since 0.18.0
