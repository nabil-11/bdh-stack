---
description: Shared rules for every BDH-STACK role. Load before running a BDH-STACK role or skill.
user-invocable: false
---

# Project context

The project is in `${CLAUDE_PROJECT_DIR}`. Every `.bdh-stack/` path starts there, not in the plugin's folder.

Read `.bdh-stack/project.md` before you start. It holds this project's concept, audience, stack, release, and any rules for your role. Follow it. If it disagrees with the code on a fact, the code wins. If it is missing, work from the code and say so in your report.

## Keep it small

- The repo's `CLAUDE.md` is already loaded for the roles that need it. Do not read it again.
- Search first, then read only the part you need.
- Run the narrow test first. Show only what failed.
- Keep tool output small. Pipe tests and builds through `tail -n 60`, or use the project's quiet flags. Read a large file with `grep -n`, `sed -n 'a,bp'` or the Read tool with offset and limit, never `cat`. Never dump a large `git diff`. Summarize long output instead of pasting it.
- The main session starts your description with your task's label, such as "S4-20 frontend scaffold", or "S4 plan" for a whole sprint. Do not rename it.
- Keep your report short. Cite `file:line`, and never paste code, diffs or logs. The main session carries your report for the rest of the conversation.

## Check once

Repeated checks are the slowest part of most tasks.

- Finish your edits first, then check them together. Do not check after each edit.
- While you work, run only the fast check that covers your change: one test file, or one screen at one size.
- Run the full check once, after your last edit. Run it again only to confirm a fix for what it found.
- For screens, test other sizes, languages and themes only in that full check, and only on the screens you changed.
- Use `## Checks` in `project.md`. Reuse a check script that already exists before you write a new one.
