---
description: Close a finished task or sprint. Saves the work, then picks /clear or /compact for what comes next. Use when a task, sprint or feature is finished.
argument-hint: "[what comes next]"
---

# Done

What comes next: $ARGUMENTS

You cannot run `/clear` or `/compact`; only the user can. Your job is to leave nothing important only in this conversation, pick one command, and give the exact line to run.

## 1. Save

- If `.bdh-stack/tasks.md` exists, tick what is finished (`[~]` or `[ ]` to `[x]`) and add any new task you found.
- If a sprint now has no open tasks, move it to `.bdh-stack/archive.md`: append the whole sprint block as it is, keep what is already there, then remove it from `tasks.md`. If `archive.md` does not exist, create it with the header `# Team board archive`. No open tasks means every task is `[x]`. A sprint with no tasks, or with only blocked tasks, is not finished.
- Run `git status`. Say plainly what is uncommitted and on which branch. Do not commit.
- If nothing was given above, take the next step from the board's first open task. If the board has none, or there is no next sprint, treat it as nothing next: pick `/clear`, no handoff.

If this closes a sprint, also compare what shipped with the sprint's goal, and check `.bdh-stack/team.md` against the next sprint. Propose who can stop, and edit `team.md` only after the user's OK. If the next sprint needs knowledge nobody has, run `/bdh-stack:hire` with its goal. A role with no work in the next sprint costs nothing while it stays out of the tasks.

## 2. Pick

Use the first row that fits:

| Situation | Pick |
| --- | --- |
| This attempt failed and should be dropped | `/rewind` |
| The next work is unrelated, or nothing is next | `/clear`, no handoff |
| The same work continues, and the next step fits in a short handoff | Handoff, then `/clear` |
| The same work continues, and it depends on too much to write down, such as a bug hunt in progress | `/compact` with a focus |

`/clear` costs nothing, and `/compact` has to read the conversation to summarize it, so prefer `/clear` when both would work. Never suggest clearing the prompt cache: it makes each turn cheaper.

## 3. Handoff

Only for the handoff row. First make sure the project's `.gitignore` has the line `.bdh-stack/handoff*.md`, so a handoff is never committed by accident. Add it if it is missing, and create `.gitignore` if there is none. Then write `.bdh-stack/handoff.md`, under 30 lines:

```markdown
# Handoff

Goal: <what this work is for>
Done: <what is finished>
Next step: <the first thing to do>
Decisions: <what was decided, and why>
Read first: <file:line>
Do not redo: <what was tried and failed>
```

Use `file:line` instead of code or logs. Never write a secret's value. On any other row, delete an old `handoff.md` if there is one, because it comes back after the next `/clear`. A handoff is for the next `/clear` only: the hook prints it once, then renames it to `handoff.last.md`.

## Answer

- **Closed:** what finished, in one line.
- **Uncommitted:** the files and branch, or "nothing".
- **Next:** the one line to run, in a code block. For `/compact`, write the focus into the line: `/compact Keep <what the next step needs>`.
- **Next task:** when the board has a ready task, also print its `/bdh-stack:next` line (with its label). Do this after archiving a sprint too, for the next sprint's first ready task.

After a handoff, say that it comes back on its own after `/clear`. Answer in the user's language.
