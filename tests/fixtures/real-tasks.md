# Team board

Updated: 2026-11-30

## Sprint 1: See the board as a page
Ships: `/bdh-stack:board`, a live kanban and table of `.bdh-stack/tasks.md`, in v0.6.0
- [x] T1 Parser, CLI, `--hook` and `--open` in `scripts/board.js` — owner: backend — evidence: no board view exists — blocked by: nothing
- [x] T2 `render(model)` page in `scripts/board-view.js` — owner: designer — evidence: no board view exists — blocked by: nothing
- [ ] T3 `tests/board.test.js` with `node:test` — owner: qa — evidence: no tests in the repo — blocked by: T1 and T2
- [x] T4 `/bdh-stack:board` skill and PostToolUse hook — owner: backend — evidence: `plugins/bdh-stack/hooks/hooks.json` — blocked by: T1
- [x] T5 README, `.gitignore` and version 0.6.0 — owner: release — evidence: `plugins/bdh-stack/.claude-plugin/plugin.json:4` — blocked by: T4

## Backlog
- [ ] Quote the `description` value in `commercial.md`, so its frontmatter parses and it runs read-only on Sonnet — owner: backend — evidence: `plugins/bdh-stack/agents/commercial.md:3`, 3 real runs on Opus with Write and Edit — blocked by: nothing
- [ ] Add a frontmatter check that parses every agent and skill file as YAML — owner: qa — evidence: `claude plugin validate` passed with `commercial.md:3` broken — blocked by: nothing
- [ ] Run the check on every push — owner: release — evidence: no CI files in the repo — blocked by: the frontmatter check
- [ ] Test the paths no run has covered: a private starting-facts profile, a sprint closing through `/bdh-stack:done`, `hire` step 6, and Claude acting on the note restored after `/clear` — owner: qa — evidence: no test files in the repo, 0 real runs of `start` or `hire` — blocked by: nothing
- [ ] Check whether `qa` edits only test files, because that limit is only an instruction — owner: security — evidence: `plugins/bdh-stack/agents/qa.md:4` allows Edit and Write — blocked by: nothing
- [ ] Find out why `researcher` ran on Haiku in 2 runs when its file says Sonnet — owner: researcher — evidence: `plugins/bdh-stack/agents/researcher.md`, session transcripts — blocked by: nothing
- [x] Decide whether to go public — owner: ceo — evidence: CEO says go public by cleaning this repo, after v0.6.0 ships — blocked by: nothing
- [ ] Remove the profile, fix `start/SKILL.md:23`, reword the marketplace description, audit internal strings (incl. `tasks.md`), add a licence and the `license` field — owner: release — evidence: `.claude-plugin/marketplace.json:3`, the bundled profile under `skills/start/profiles/` — blocked by: v0.6.0 committed, and the owner's choices (licence, name, keep profile where)
- [ ] Rewrite history to drop the profile and personal email, grep the full history, force-push — owner: release — evidence: `git log`, 7 commits — blocked by: the cleanup commit, and the owner accepting a force-push
- [ ] Flip the repo to public on GitHub — owner: ceo — evidence: owner-only action — blocked by: the history rewrite
- [ ] Clean install test from the public URL — owner: qa — evidence: `README.md:17` — blocked by: the repo going public
- [x] Add a `.gitignore` with `.bdh-stack/handoff*.md`, as the README tells users to — owner: release — evidence: no `.gitignore`, `README.md` under Your project's files — blocked by: nothing
- [ ] Hold the LinkedIn posts with the install link until the repo can be installed by others — owner: commercial — evidence: the repo was private at the last check — blocked by: the clean install test
