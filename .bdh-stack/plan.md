# Plan details

## Full task lines (moved from tasks.md on 2026-12-16)

- [x] S2-04 Price imported history runs at list prices so sprint cost is complete — owner: backend — evidence: `plugins/bdh-stack/scripts/stats-model.js` historyRun costUsd null — blocked by: nothing
- [x] S2-06 Add maxTurns to team-lead, release, security, researcher and ceo, and test that backend's 60 stops a run — owner: backend — evidence: `plugins/bdh-stack/agents/*.md`, a 111-turn backend run in apex-laravel — blocked by: nothing
- [x] S3-01 Baseline from apex history: single-task backend run median 2.50M tokens (p75 4.36M), cache-write 95k, $0.82 — owner: researcher — evidence: .bdh-stack/measure/baseline.json — blocked by: nothing
- [x] S3-03 Require short task lines in new plans (200 chars, details in plan.md) and make team-lead read only the open sprint and backlog — owner: backend — evidence: apex-laravel `tasks.md` 72 KB — blocked by: nothing
- [x] S3-08 (superseded by S4) Neural pipeline view replaces the globe as the main planet tab; globe moves last — owner: designer — evidence: `plugins/bdh-stack/scripts/planet.html` globe hides tasks — blocked by: nothing
- [x] S3-10 (superseded by S4) AI core and circuit bus views (prototype B and C) as tabs beside Pipeline; Earth stays — owner: designer — evidence: prototype artifact CfNEueNDArVGX5LHH6gM5v — blocked by: S3-08
- [x] S4-01 board-model: give each task line, rev (sha1 of raw line, 8 hex) and evidence; add pure editTaskLine and deleteTaskLine — owner: backend — evidence: `board-model.js:34-101` — blocked by: nothing
- [x] S4-02 planet.js: POST /task/edit, /task/delete, /task/restore with atomic write, 409 on stale rev, write guard, `writable` in board.json; deleted lines go to archive.md "Deleted" — owner: backend — evidence: `planet.js:297` 405 — blocked by: S4-01
- [x] S4-04 New planet.html shell: header orb as sprint % ring, one Now line, tabs Team/Tasks/Cost, 360px first, theme tokens kept — owner: designer — evidence: `planet.html` 3 tabs, `tests/planet-page.test.js` — blocked by: nothing
- [x] S4-05 Team tab: org chart in stage rows Decide/Plan/Build/Check/Ship, only roles with open-sprint tasks, idle roles folded, numbered run order — owner: designer — evidence: owner asks who does what, in what order — blocked by: S4-04
- [x] S4-06 Tasks tab: one row per task, plain states To do/Working/Blocked (waits on X)/Done, Edit, Delete with confirm and 10 s Undo, 409 path — owner: designer — evidence: no task actions — blocked by: S4-04, S4-02
- [x] S4-08 Remove globe, Workflow, Bus, Core, Pipeline, help dialog, sparkline, empty updatePill; toasts only done, blocked, sprint-done — owner: designer — evidence: README has no old view names, `tests/planet-page.test.js` — blocked by: S4-05, S4-06
- [x] S4-09 Tests for edit, delete, restore: CRLF, BOM, fields kept, stale rev 409, bad title/owner, 403 without key or write header, failed write leaves file intact — owner: qa — evidence: no makeServer board test — blocked by: S4-02
- [x] S5-11 Animate task changes: rows and org-chart nodes move between states and stages, a done burst, ring fill; no library, reduced motion respected — owner: designer — evidence: owner asked to see status changes animated — blocked by: nothing
- [x] S5-07 Test plugin.json version equals README badge and README commands exist; plugin validate in CI or documented as local — owner: qa — evidence: `tests/readme.test.js` — blocked by: S5-03
- [x] S5-10 One-time code in the planet link (#c=) that the page trades once for the key, so the fallback address works without showing the key — owner: backend — evidence: `register.tsx:428`, `:496`, `:506` now show a bare address that cannot load the board — blocked by: nothing
- [ ] Decide whether to drop the stats.json fields the window no longer shows (byRole, byTask, coverage, overhead, allTime) in 0.19 — owner: ceo — evidence: `stats-model.js:260-269`, README /stats.json — blocked by: nothing
- [ ] Test the paths no run has covered: a private starting-facts profile, a sprint closing through `/bdh-stack:done`, `hire` step 6, and Claude acting on the note restored after `/clear` — owner: qa — evidence: one test file (`tests/frontmatter.test.js`), one test file for hire and start, 0 real runs of `start` or `hire` — blocked by: nothing
- [ ] Check whether `qa` edits only test files, because that limit is only an instruction — owner: security — evidence: `plugins/bdh-stack/agents/qa.md:4` allows Edit and Write — blocked by: nothing
- [ ] Find out why `researcher` ran on Haiku in 2 runs when its file says Sonnet — owner: researcher — evidence: `plugins/bdh-stack/agents/researcher.md`, session transcripts — blocked by: nothing
- [ ] Hold the LinkedIn posts with the install link until the repo can be installed by others — owner: commercial — evidence: the repo was private at the last check — blocked by: the clean install test
- [ ] Check that the `turn.step` hook gives the effort level, `$.agent.list()` gives agent usage, and `$.store` keeps all-time totals in a real session — owner: researcher — evidence: `plugins/bdh-stack/hooks/register.tsx`, `scripts/stats-model.js`, untested in a session — blocked by: nothing
- [ ] Link a T-label blocker across groups the same way title phrases already are, or document the difference — owner: backend — evidence: `plugins/bdh-stack/scripts/board-model.js` link(), QA run on 0.10.0 — blocked by: nothing


## Sprint 9: The bus shows the bottleneck (2026-12-16)
Devil review of the Bus tab (planet.html:630-681). Keep the circuit-board metaphor (the owner likes it). What is wrong today:
- One column per task (CW=132): 12 tasks make a 1,800 px board with each row mostly empty, so it scrolls sideways and parallel work is invisible.
- It shows every handoff equally, so it cannot answer the one question a lead asks: which chain decides when the sprint ends, and who is the bottleneck.
- A handoff that goes back in run order is drawn with a detour that crosses chips; vias of different handoffs can sit on the same x.
- Deps on a task in another sprint/backlog are dropped (busModel only keeps a.g===g), so a cut chip can look blocked by nothing.
- Packets run on every live trace forever; motion is not tied to meaning. Live agent runs (stats.json, now in the 3D world) are absent here.
Decision: mix. Keep the board, change the layout and add strategy:
- S9-01 model: column = wave (longest dependency depth among open tasks in the sprint; done tasks in one "done" column on the left). Critical path = the longest chain of open tasks by count (tie: blocked first, then lowest id). For each waiting task: what it waits on and since when it is ready/blocked if the board gives it. Cross-sprint deps kept as "external" stubs. Guard cycles (no infinite loop; mark cycle members).
- S9-02 board: wave columns (several chips per column, stacked per role row), the critical path as one powered trace (accent, thicker, the only one with packets when not hovered), a bottleneck callout in the header ("Critical path: 4 steps · bottleneck: Backend (S9-02)"), hover/focus a chip lights its upstream and downstream and dims the rest, external deps as a stub with the label, live runs from S.agents (status running, matched by role) as a pulse on that role's trace with run time. Handoffs routed in the gutter between waves, vias spaced so none overlap. Narrow cards keep the same facts (wave, on critical path, waits on). Reduced motion: no packets, static highlight.


## Sprint 10: One filter for every view (2026-12-16)
Owner asked for filters by ticket state (blocked, working, ...) on Workflow, the 3D planet and Tasks.
Devil review: a filter that removes tasks breaks a dependency picture: filter "Blocked" in Workflow and you lose the task that blocks it, which is the one thing you need. In a list, hiding is right; in a graph, hiding lies. Four separate filters per tab would also disagree with each other.
Decision:
- One filter state for the whole window, saved in localStorage (`bdh-planet-filter`), shown as one bar under the tabs on Tasks, Workflow, Bus and Team: state chips All · Working · Blocked · Ready · Done, each with its live count for the current sprint, plus a role picker (All roles or one owner). Multi-select of states allowed; All clears. Keyboard: chips are toggle buttons (aria-pressed); `f` focuses the bar; Esc clears.
- Tasks tab: hide non-matching rows; group headers show "n of m". Empty result: a one-line empty state naming the filter and a Clear button ("No blocked tasks in Sprint 9." reads as good news).
- Workflow and Bus: never hide. Matching tasks stay bright; their direct blockers (deps) and what they free stay lit at half strength so the chain reads; everything else dims to ~25%. The Bus critical path stays visible but dims if it does not touch a match.
- 3D planet: hubs of roles with no matching task dim and lose their tags; tubes not touching a match dim; satellites only on matching roles. The HUD says the filter ("Showing: Blocked · 2"). No re-layout: positions never move when filtering, so the picture stays stable.
- Counts and matching come from one pure function (task → state via vs(), owner) so all views agree, tested.
- Reduced motion and narrow (440x620) layouts: the bar wraps to a scrollable chip row.
