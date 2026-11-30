---
description: Open the team board as a page in the browser, with tasks by status. Use when the user asks to show the board, the tasks screen, the kanban, or which tasks are done.
---

# Board

Run this from the project folder. Do not read `.bdh-stack/tasks.md` yourself.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/board.js" --open
```

The script writes `.bdh-stack/board.html` and opens it.

## Answer

Two or three lines, from the script's output only:

- **Page:** the path it printed.
- **Counts:** total, ready, blocked, done, and the percent done.
- **Live:** the page refreshes itself while agents edit the board.

If the script says there is no `.bdh-stack/tasks.md`, tell the user to run `/bdh-stack:team` (or `/bdh-stack:start`) first. Answer in the user's language.
