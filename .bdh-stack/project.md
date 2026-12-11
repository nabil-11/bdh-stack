# BDH-STACK

Concept: A Claude Code plugin that builds a virtual team for each project, plans its sprints and release, and shows the board live in a small planet window that a one-button Team map pane opens.
Stack: Claude Code plugin: Markdown agents and skills, a TypeScript hooks module (`plugins/bdh-stack/hooks/register.tsx`), Node scripts (the planet server `scripts/planet.js` and its page), `node:test`, GitHub Actions.

## Checks
Fast: claude plugin validate plugins/bdh-stack
Full: node --test && claude plugin validate plugins/bdh-stack
