# Team board

Finished sprints and closed items are in `.bdh-stack/archive.md`.

Updated: 2026-12-16

## Sprint 2: Launch gates and the receipt
Ships: a clean install that works, the planet proven in a real chat, a sprint cost for every run, `/bdh-stack:status`, and safer agent limits, in 0.12.0
- [ ] S2-02 Prove the planet window in a real VS Code chat: button, tabs, stats after a reply — owner: qa — evidence: only tested headless — blocked by: nothing
- [x] S2-03 Confirm the minimum Claude Code version for hooks modules and put it in the README — owner: researcher — evidence: `README.md` Install — blocked by: nothing
- [x] S2-04 Price imported history runs at list prices — owner: backend — evidence: `stats-model.js` historyRun — blocked by: nothing
- [x] S2-05 Add `/team-status`: next task, blocked, cost per sprint, git state, no model call — owner: backend — evidence: no status command — blocked by: nothing
- [x] S2-06 Add maxTurns to five agents and test that backend stops at 60 — owner: backend — evidence: `agents/*.md` — blocked by: nothing
- [x] S2-07 Add the keep-output-small rule and the label-first rule to every agent — owner: backend — evidence: Bash results up to 424k chars per run — blocked by: nothing
- [x] S2-08 Test the new commands and rules — owner: qa — evidence: `tests/` — blocked by: S2-04, S2-05, S2-06, S2-07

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

## Backlog
- [x] Save the specialist type (advisor/maker) in team.md and the brief template — owner: backend — evidence: start/SKILL.md:71,84, hire/SKILL.md:160-167 — blocked by: nothing
- [x] hire: define the team.md row format, re-run rule and a safe <role> file name — owner: backend — evidence: hire/SKILL.md:157 — blocked by: nothing
- [x] start: define the private profile format and keep private details out of project.md — owner: backend — evidence: start/SKILL.md:23 — blocked by: nothing
- [x] done: archive.md header, what "no open tasks" means, no next sprint, handoff expiry — owner: backend — evidence: done/SKILL.md:187-191 — blocked by: nothing
- [x] Review handoff.md injection on /clear from a cloned repo's .bdh-stack/ — owner: security — evidence: restore-handoff.js — blocked by: nothing — fixed: restore-handoff.js checks + frame, gitignore step
- [~] Optional PreToolUse guard so qa can Edit/Write only tests — owner: backend — evidence: hooks/hooks.json has SessionStart only — blocked by: owner decision
- [x] Check Sprint 8 in a real browser: tier steps, context loss and restore with a running agent, satellites, reduced motion — owner: qa — evidence: tests are source-only — blocked by: nothing — passed: headless Chromium, 7 screenshots
- [x] Decide whether to drop unshown stats.json fields in 0.19 — owner: ceo — evidence: `stats-model.js:260-269` — blocked by: nothing — decided: keep all, revisit past 100 KB
- [x] Test uncovered paths: private profile, done closing a sprint, hire step 6, note after /clear — owner: qa — evidence: 0 real runs of start or hire — blocked by: nothing — code paths tested; skill gaps listed below
- [x] Check whether qa edits only test files — owner: security — evidence: `agents/qa.md:4` allows Edit and Write — blocked by: nothing — no breach found; rule added to qa.md
- [x] Check turn.step effort, $.agent.list() usage and $.store totals in a real session — owner: researcher — evidence: `register.tsx` — blocked by: nothing — confirmed; agent.list fields are undocumented
- [ ] Test the planet window opening on macOS and Linux — owner: qa — evidence: `plugins/bdh-stack/scripts/planet.js` browser commands are only unit-tested — blocked by: nothing
- [x] Link a T-label blocker across groups like title phrases, or document it — owner: backend — evidence: `board-model.js` link() — blocked by: nothing — already done since 0.18.0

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
