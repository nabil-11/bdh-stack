'use strict';
// The board parser: the planet page and its server load scripts/board-model.js.
// register.tsx holds a copy for the Team map pane; keep the two in step.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const MODEL = pathToFileURL(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'board-model.js')).href;
const load = () => import(MODEL);

test('extra fields do not leak into the owner', async () => {
  const { parse } = await load();
  const { tasks } = parse(
    '## Sprint 1: Go\n- [ ] T1 Pages — owner: designer — files: Resources/js/pages/{completion,home}.tsx — notes: later — blocked by: nothing\n',
  );
  assert.equal(tasks[0].owner, 'designer');
  assert.equal(tasks[0].title, 'T1 Pages');
  assert.equal(tasks[0].status, 'ready');
});

test('fields may come in any order and keep hyphenated owners', async () => {
  const { parse } = await load();
  const { tasks } = parse('- [ ] Plan it — files: a.md — owner: team-lead — blocked by: the clean install test\n');
  assert.equal(tasks[0].owner, 'team-lead');
  assert.equal(tasks[0].blockedBy, 'the clean install test');
  assert.equal(tasks[0].status, 'blocked');
});

test('an owner list keeps the first role', async () => {
  const { ownerOf, parse } = await load();
  assert.equal(parse('- [ ] X — owner: designer, then qa\n').tasks[0].owner, 'designer');
  assert.equal(parse('- [ ] X — owner: QA (with security)\n').tasks[0].owner, 'qa');
  assert.equal(ownerOf('Team lead'), 'team-lead');
  assert.equal(ownerOf(''), 'unassigned');
  assert.equal(parse('- [ ] X\n').tasks[0].owner, 'unassigned');
});

test('CRLF boards read the same', async () => {
  const { parse } = await load();
  const board = parse('Updated: today\r\n## Sprint 2: Ship\r\n- [x] T1 One — owner: backend — evidence: ok\r\n- [ ] T2 Two — owner: qa — blocked by: T1\r\n');
  assert.equal(board.updated, 'today');
  assert.equal(board.groups[0].name, 'Sprint 2');
  assert.deepEqual(board.tasks.map(t => [t.owner, t.status]), [['backend', 'done'], ['qa', 'blocked']]);
});

test('blocked by links a T-id in the same group', async () => {
  const { parse } = await load();
  const { tasks } = parse('## Sprint 1: A\n- [ ] T1 First — owner: backend\n- [ ] T2 Second — owner: qa — files: x — blocked by: T1 and T9\n## Sprint 2: B\n- [ ] T1 Other — owner: qa\n');
  assert.deepEqual(tasks[1].deps, [1]);
  assert.deepEqual(tasks[2].deps, []);
});

test('blocked by links a phrase from a task title', async () => {
  const { parse } = await load();
  const { tasks } = parse('- [ ] Write the clean install test — owner: qa\n- [ ] Ship it — owner: release — blocked by: the clean install test.\n');
  assert.deepEqual(tasks[1].deps, [1]);
});

test('planet window: only local addresses, Chromium app flags per platform', async () => {
  const { isLocalUrl, windowCommands } = await import(
    pathToFileURL(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'planet.js')).href
  );
  assert.ok(isLocalUrl('http://127.0.0.1:47123/#mini'));
  assert.ok(isLocalUrl('http://localhost:3000/'));
  assert.ok(!isLocalUrl('http://127.0.0.1.evil.example/'));
  assert.ok(!isLocalUrl('https://example.com/'));
  const url = 'http://127.0.0.1:1/#mini';
  const win = windowCommands(url, 'win32', { ProgramFiles: 'C:\\P' }, p => /Edge/.test(p));
  assert.equal(win.length, 1);
  assert.ok(win[0][0].endsWith('msedge.exe'));
  assert.ok(win[0][1].includes(`--app=${url}`) && win[0][1].includes('--window-size=440,620'));
  const mac = windowCommands(url, 'darwin');
  assert.deepEqual(mac[0].slice(0, 2), ['open', ['-na', 'Google Chrome', '--args', `--app=${url}`, '--window-size=440,620', '--window-position=60,60']]);
  assert.equal(windowCommands(url, 'linux')[0][0], 'google-chrome');
});
