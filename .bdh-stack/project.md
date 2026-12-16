# BDH-STACK

Concept: A Claude Code plugin that builds a virtual team for each project, plans its sprints and release, and shows the board live in a small planet window that a one-button Team map pane opens.
Stack: Claude Code plugin: Markdown agents and skills, a TypeScript hooks module (`plugins/bdh-stack/hooks/register.tsx`), Node scripts (the planet server `scripts/planet.js` and its page), `node:test`, GitHub Actions.

## Checks
Fast: claude plugin validate plugins/bdh-stack
Full: node --test && claude plugin validate plugins/bdh-stack

## Design (owner's concept, do not drop)
- The planet window is a 3D, animated AI/tech scene drawn with three.js (`scripts/vendor/`), not a flat admin page. The Team tab is a planet with stage orbits and agents as glowing satellites.
- Dark space viewport, cyan accent, neon glow, motion on every board change. A realistic Earth was rejected (0.13.1); keep the holographic look.
- Clarity features (Tasks, Cost, edit/add/delete, org chart) live beside the 3D view, never instead of it. Any task that removes or flattens the visuals needs the owner's yes first.
