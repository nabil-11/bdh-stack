# BDH-STACK

Concept: A Claude Code plugin that builds a virtual team for each project, plans its sprints and release, and shows the board live beside the chat (the Team map pane, with the board drawn as a planet in VS Code and the desktop app).
Stack: Claude Code plugin: Markdown agents and skills, a TypeScript hooks module (`plugins/bdh-stack/hooks/register.tsx`), Node scripts, `node:test`, GitHub Actions.

## Checks
Fast: claude plugin validate plugins/bdh-stack
Full: node --test && claude plugin validate plugins/bdh-stack
