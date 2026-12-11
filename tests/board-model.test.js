'use strict';
// The board parser: the planet page and its server load scripts/board-model.js.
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
  const { isLocalUrl, safeLocalUrl, windowCommands, browserCommand } = await import(
    pathToFileURL(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'planet.js')).href
  );
  assert.ok(isLocalUrl('http://127.0.0.1:47123/#mini'));
  assert.ok(isLocalUrl('http://127.0.0.1:47123/#mini&k=0123456789abcdef&sel=3'));
  assert.ok(isLocalUrl('http://127.0.0.1:47123/'));
  // localhost is not accepted: the server binds IPv4 only.
  assert.ok(!isLocalUrl('http://localhost:3000/'));
  assert.ok(!isLocalUrl('http://127.0.0.1.evil.example/'));
  assert.ok(!isLocalUrl('https://example.com/'));
  // Characters a Windows shell would read as a second command, and other tricks.
  for (const bad of [
    'http://127.0.0.1/&calc',
    'http://127.0.0.1:80/&calc',
    'http://127.0.0.1:47123/#mini&calc|x',
    'http://127.0.0.1:47123/#mini"&calc',
    'http://127.0.0.1:47123/ &calc',
    'http://127.0.0.1:47123/?x=1',
    'http://user:pw@127.0.0.1:47123/',
    'http://127.0.0.1@evil.example/',
    'http://127.0.0.1:99999/',
    'http://127.0.0.1:abc/',
    'http://127.1/',
    'http://0x7f.0.0.1/',
    'http://[::1]:47123/',
    'file:///c:/windows/system32/calc.exe',
    'javascript:alert(1)',
    'http://127.0.0.1:47123/#',
    '',
    null,
    undefined,
  ]) assert.ok(!isLocalUrl(bad), String(bad));
  assert.equal(safeLocalUrl('http://127.0.0.1:47123/#k=abc'), 'http://127.0.0.1:47123/#k=abc');
  const url = 'http://127.0.0.1:1/#mini';
  const win = windowCommands(url, 'win32', { ProgramFiles: 'C:\\P' }, p => /Edge/.test(p));
  assert.equal(win.length, 1);
  assert.ok(win[0][0].endsWith('msedge.exe'));
  assert.ok(win[0][1].includes(`--app=${url}`) && win[0][1].includes('--window-size=440,620'));
  const mac = windowCommands(url, 'darwin');
  assert.deepEqual(mac[0].slice(0, 2), ['open', ['-na', 'Google Chrome', '--args', `--app=${url}`, '--window-size=440,620', '--window-position=60,60']]);
  assert.equal(windowCommands(url, 'linux')[0][0], 'google-chrome');
  // The default browser is never started through cmd.exe.
  const [cmd, args, extra] = browserCommand(url, 'win32');
  assert.equal(cmd, 'rundll32');
  assert.deepEqual(args, ['url.dll,FileProtocolHandler', url]);
  assert.ok(!extra.windowsVerbatimArguments);
  assert.equal(browserCommand(url, 'darwin')[0], 'open');
  assert.equal(browserCommand(url, 'linux')[0], 'xdg-open');
});

test('--open-window and --open-browser refuse a hostile address and open nothing', async () => {
  const { spawnSync } = await import('node:child_process');
  const planet = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'planet.js');
  for (const flag of ['--open-window', '--open-browser']) {
    const r = spawnSync(process.execPath, [planet, flag, 'http://127.0.0.1/&calc'], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /needs a http:\/\/127\.0\.0\.1/);
  }
});

// ---- edge cases ----

test('empty and heading-only boards parse to nothing, without throwing', async () => {
  const { parse } = await load();
  assert.deepEqual(parse(''), { updated: '', groups: [], tasks: [] });
  const b = parse('## Sprint 1: Go\n\n## Backlog\n## Notes\n');
  assert.deepEqual(b.groups.map(g => [g.name, g.kind, g.tasks.length]), [['Sprint 1', 'sprint', 0], ['Backlog', 'backlog', 0], ['Notes', 'other', 0]]);
  assert.equal(b.tasks.length, 0);
});

test('BOM at the start of the file does not hide the first heading', async () => {
  const { parse } = await load();
  const b = parse('\uFEFF## Sprint 1: Go\n- [ ] T1 a — owner: qa\n');
  assert.equal(b.groups[0].name, 'Sprint 1');
  assert.equal(parse('\uFEFFUpdated: today\n## A\n').updated, 'today');
});

test('titles with HTML, quotes and emoji are kept as plain text', async () => {
  const { parse } = await load();
  const t = parse('- [ ] <img src=x onerror=alert(1)> "q" \'s\' 🚀 — owner: `qa` — blocked by: nothing\n').tasks[0];
  assert.equal(t.title, '<img src=x onerror=alert(1)> "q" \'s\' 🚀');
  assert.equal(t.owner, 'qa');
  assert.equal(t.status, 'ready');
});

test('cyclic blocked-by terminates; downstream and self-reference stay finite', async () => {
  const { parse, downstream } = await load();
  const { tasks } = parse('## S\n- [ ] T1 a — owner: qa — blocked by: T2\n- [ ] T2 b — owner: qa — blocked by: T1\n- [ ] T3 c — owner: qa — blocked by: T3\n');
  assert.deepEqual(tasks.map(t => t.deps), [[2], [1], []]);
  const out = downstream(tasks, 1);
  assert.ok(out.length <= tasks.length);
  assert.ok(out.some(t => t.id === 2));
});

test('downstream of a task in a cycle does not list the task itself', async () => {
  const { parse, downstream } = await load();
  const { tasks } = parse('## S\n- [ ] T1 a — blocked by: T2\n- [ ] T2 b — blocked by: T1\n');
  assert.ok(!downstream(tasks, 1).some(t => t.id === 1));
});

test('a very long run of spaces parses fast (no quadratic backtracking)', async () => {
  const { parse } = await load();
  const gap = ' '.repeat(200000);
  const t0 = Date.now();
  parse(`##${gap}x${gap}\n`);
  parse(`Updated:${gap}x${gap}\n`);
  parse(`- [ ]${gap}x${gap}\n- [x]${gap}\n##${gap}\n`);
  parse(`- [ ] T1 a${gap}— owner:${gap}qa${gap}\n`);
  parse(`- [ ] a — blocked by: ${'.'.repeat(200000)}x\n`);
  parse(`${gap}\n${gap}-\n`);
  assert.ok(Date.now() - t0 < 200, `took ${Date.now() - t0} ms`);
  // A line over the limit is skipped, the ones around it are read.
  const b = parse(`## S\n- [ ] ${'x'.repeat(5000)}\n- [ ] ok — owner: qa\n`);
  assert.deepEqual(b.tasks.map(t => t.title), ['ok']);
});

test('role names and owners named like Object members stay plain text', async () => {
  const { roleName, parse } = await load();
  assert.equal(roleName('constructor'), 'Constructor');
  assert.equal(roleName('qa'), 'QA');
  assert.equal(parse('- [ ] a — owner: toString\n').tasks[0].owner, 'tostring');
});

test('300 tasks in a chain parse and walk quickly', async () => {
  const { parse, downstream } = await load();
  let text = '## S\n';
  for (let i = 1; i <= 300; i++) text += `- [ ] T${i} step ${i} — owner: qa — blocked by: ${i > 1 ? 'T' + (i - 1) : 'nothing'}\n`;
  const t0 = Date.now();
  const { tasks } = parse(text);
  assert.equal(tasks.length, 300);
  assert.equal(downstream(tasks, 1).length, 299);
  assert.ok(Date.now() - t0 < 2000);
});

test('a T-label link does not cross groups; a title phrase may', async () => {
  const { parse } = await load();
  const { tasks } = parse('## Backlog\n- [ ] T1 Write the clean install test — owner: qa\n## Sprint 1: A\n- [ ] T2 Ship — owner: release — blocked by: T1\n- [ ] T3 Ship more — owner: release — blocked by: the clean install test\n');
  assert.deepEqual(tasks[1].deps, []);
  assert.deepEqual(tasks[2].deps, [1]);
  assert.equal(tasks[1].status, 'blocked');
});

test('blocked by naming only unknown things stays blocked with no arcs', async () => {
  const { parse } = await load();
  const t = parse('- [ ] X — blocked by: the CEO decision\n').tasks[0];
  assert.equal(t.status, 'blocked');
  assert.deepEqual(t.deps, []);
});
