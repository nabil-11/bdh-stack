'use strict';
// scripts/project-model.js: .bdh-stack/project.md as { title, facts, sections } for the Project tab; and the /project.json route.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const model = () => import(pathToFileURL(path.join(SCRIPTS, 'project-model.js')).href);

test('title, facts before the first section, sections with keyed and plain points', async () => {
  const { parseProject } = await model();
  const p = parseProject('\uFEFF# Vocab app\r\n\r\nConcept: Learn words by talking.\nStack: Go, `React`\n\n## Rules\n- The board is `tasks.md`; lines stay short.\n- designer: never flatten the planet\n\n## Checks\nFast: go test ./...\nFull: make ci\n');
  assert.equal(p.title, 'Vocab app');
  assert.deepEqual(p.facts, [{ key: 'Concept', text: 'Learn words by talking.' }, { key: 'Stack', text: 'Go, `React`' }]);
  assert.deepEqual(p.sections.map(s => s.name), ['Rules', 'Checks']);
  assert.deepEqual(p.sections[0].points, [{ key: '', text: 'The board is `tasks.md`; lines stay short.' }, { key: 'designer', text: 'never flatten the planet' }]);
  assert.deepEqual(p.sections[1].points, [{ key: 'Fast', text: 'go test ./...' }, { key: 'Full', text: 'make ci' }]);
});

test('a long sentence with a colon is not a key; code fences, comments and empty sections are skipped', async () => {
  const { parseProject } = await model();
  const p = parseProject('# X\nA plain intro line.\n## Notes\n- The planet window targets WCAG 2.2 AA: text contrast 4.5:1\n```\nKey: inside a fence\n```\n<!-- hidden -->\n## Empty\n');
  assert.deepEqual(p.facts, []);
  assert.deepEqual(p.sections.map(s => s.name), ['', 'Notes']);
  assert.equal(p.sections[0].points[0].text, 'A plain intro line.');
  assert.deepEqual(p.sections[1].points, [{ key: '', text: 'The planet window targets WCAG 2.2 AA: text contrast 4.5:1' }]);
});

test('caps: points, sections and text length; control characters go', async () => {
  const { parseProject, MAX_POINTS, MAX_SECTIONS, MAX_TEXT } = await model();
  const many = '## A\n' + Array.from({ length: MAX_POINTS + 5 }, (_, i) => `- p${i}`).join('\n');
  assert.equal(parseProject(many).sections[0].points.length, MAX_POINTS);
  const secs = Array.from({ length: MAX_SECTIONS + 3 }, (_, i) => `## S${i}\n- x`).join('\n');
  assert.equal(parseProject(secs).sections.length, MAX_SECTIONS);
  const long = parseProject('## A\n- ' + 'y'.repeat(MAX_TEXT * 2)).sections[0].points[0].text;
  assert.equal(long.length, MAX_TEXT);
  assert.equal(parseProject('## A\n- a\u0007b').sections[0].points[0].text, 'a b');
  assert.deepEqual(parseProject(''), { title: '', facts: [], sections: [] });
});

test('the server reads project.md for /project.json, behind the read key', () => {
  const src = fs.readFileSync(path.join(SCRIPTS, 'planet.js'), 'utf8');
  assert.match(src, /path === '\/project\.json'\) && !readAllowed\(req\)/);
  assert.match(src, /parseProject\(await readBoardText\(join\(root, PROJECT\)\)\)/);
  assert.match(src, /body = \{ missing: true \}/);
});
