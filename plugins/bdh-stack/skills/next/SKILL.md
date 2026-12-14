---
description: Start the next board task. Marks it in progress, shows only its line, blockers and contract, then sends it to its owner. Use to begin the next task or a named one.
argument-hint: "[task label]"
disable-model-invocation: true
---

# Next

Task: $ARGUMENTS

1. Read `.bdh-stack/tasks.md`. With a label, take that task. With none, take the first ready task (no open "blocked by") of the first sprint that has an open task, as `/team-status` does for "Next". If there is none, say so and stop.
2. Edit its line from `[ ]` to `[~]`, and any other `[~]` back to `[ ]`: only one task is in progress.
3. Print only: that line, the status of each task it is blocked by, and the contract or plan lines it names (a file:line, a `Ships:` line). Not the board.
4. Run it as `/bdh-stack:team <label> <title>` for its owner only, with the label first in the agent description, for example "S3-02 next skill".

When it is finished, `/bdh-stack:done` ticks it.
