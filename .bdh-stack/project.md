# BDH-STACK

Concept: A Claude Code plugin that builds a virtual team for each project, plans its sprints and release, and shows the board live in a small planet window that a one-button Team map pane opens.
Audience: Developers who already use Claude Code (CLI, VS Code, desktop) on real projects, alone or in small teams, on Windows, macOS and Linux. They want an AI team that plans and checks work without losing control, and a board they can read at a glance. The owner uses it daily on several projects (Laravel, travel, vocab apps).
Stack: Claude Code plugin: Markdown agents and skills, a TypeScript hooks module (`plugins/bdh-stack/hooks/register.tsx`), Node scripts (the planet server `scripts/planet.js`, its page `scripts/planet.html`, `board-model.js`, `changes-model.js`, `stats-model.js`), three.js r187 vendored in `scripts/vendor/`, `node:test`, GitHub Actions.
Language and tone: Plain, short English. Say what happens and what to do next; no hype, no jargon a Claude Code user would not know. Answers to the owner in the owner's language.

## Rules
- The board is `.bdh-stack/tasks.md`; task lines stay short (about 200 characters), details go in `.bdh-stack/plan.md`.
- The planet page loads nothing from the internet: three.js and fonts are served from `/vendor`, the CSP stays strict (inline scripts by hash, `script-src 'self'`, `font-src 'self'`).
- Board data needs the read key; no CORS; programs run without a shell and with fixed arguments.
- Keep the user's email and private details out of commits, files and outside requests.
- Every change keeps `node --test` green and `claude plugin validate plugins/bdh-stack` passing.
- Commit, release and push only with the owner's yes, each time.
- The planet window targets WCAG 2.2 AA: text contrast 4.5:1, non-text 3:1, state never by colour alone, motion can be paused and follows reduced motion.

## Rules by role
- designer: never flatten or remove the 3D planet; clarity features live beside it (see Design).
- graphics-3d: one animation loop (`wloop`/`wkick`), reduced motion respected, bloom dropped on slow GPUs, no per-frame allocation.
- docs: README commands, keys and version must match the code (`tests/readme.test.js`).
- release: version in `plugin.json` equals the README badge; vendored code and fonts keep their licence files next to them.
- qa: edits test files only.

## Checks
Fast: claude plugin validate plugins/bdh-stack
Full: node --test && claude plugin validate plugins/bdh-stack

## Release
Ships to: the GitHub plugin marketplace `nabil-11/bdh-stack` (`claude plugin install bdh-stack --marketplace nabil-11/bdh-stack`).
Done means: Full checks pass, version bumped in `plugin.json` and the README badge, README matches the change, the planet checked in a browser at 1400x900 and 440x620 when the page changed.
Must agree: owner, qa, release; graphics-3d when the 3D planet changed; docs when commands or the README changed.
Steps: commit `release: x.y.z, <what>` on main, push after the owner's yes; users run `claude plugin update bdh-stack@bdh`. Undo: revert the release commit and push a new patch version.

## Design (owner's concept, do not drop)
- The planet window is a 3D, animated AI/tech scene drawn with three.js (`scripts/vendor/`), not a flat admin page. The Team tab is the command globe: stages as sectors of the planet, roles as hubs, hand-offs as meteor lines.
- Dark space viewport, cyan accent, neon glow, motion on every board change. A realistic Earth was rejected (0.13.1); keep the holographic look.
- Clarity features (Tasks, Cost, Workflow, Bus, Timeline, Report, search, edit/add/delete, org chart) live beside the 3D view, never instead of it. Any task that removes or flattens the visuals needs the owner's yes first.
