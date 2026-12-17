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
  // T1 is done, so the task that waits on it is ready.
  assert.deepEqual(board.tasks.map(t => [t.owner, t.status]), [['backend', 'done'], ['qa', 'ready']]);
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

test('cyclic blocked-by terminates and self-reference stays finite', async () => {
  const { parse } = await load();
  const { tasks } = parse('## S\n- [ ] T1 a — owner: qa — blocked by: T2\n- [ ] T2 b — owner: qa — blocked by: T1\n- [ ] T3 c — owner: qa — blocked by: T3\n');
  assert.deepEqual(tasks.map(t => t.deps), [[2], [1], []]);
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

test('owners named like Object members stay plain text', async () => {
  const { parse } = await load();
  assert.equal(parse('- [ ] a — owner: toString\n').tasks[0].owner, 'tostring');
});

test('300 tasks in a chain parse and walk quickly', async () => {
  const { parse } = await load();
  let text = '## S\n';
  for (let i = 1; i <= 300; i++) text += `- [ ] T${i} step ${i} — owner: qa — blocked by: ${i > 1 ? 'T' + (i - 1) : 'nothing'}\n`;
  const t0 = Date.now();
  const { tasks } = parse(text);
  assert.equal(tasks.length, 300);
  assert.ok(Date.now() - t0 < 2000);
});

test('a unique label links across groups, and so does a title phrase', async () => {
  const { parse } = await load();
  const { tasks } = parse('## Backlog\n- [ ] T1 Write the clean install test — owner: qa\n## Sprint 1: A\n- [ ] T2 Ship — owner: release — blocked by: T1\n- [ ] T3 Ship more — owner: release — blocked by: the clean install test\n');
  assert.deepEqual(tasks[1].deps, [1]);
  assert.deepEqual(tasks[2].deps, [1]);
  assert.equal(tasks[1].status, 'blocked');
});

test('blocked by naming only unknown things stays blocked with no arcs', async () => {
  const { parse } = await load();
  const t = parse('- [ ] X — blocked by: the CEO decision\n').tasks[0];
  assert.equal(t.status, 'blocked');
  assert.deepEqual(t.deps, []);
});

test('labels: T12, S4-01, BE-3, #12 and S2-05b are read; ordinary words are not', async () => {
  const { parse, labelOf } = await load();
  assert.equal(labelOf('T12 Pages'), 't12');
  assert.equal(labelOf('S4-01 schema'), 's4-01');
  assert.equal(labelOf('S4-20: frontend scaffold'), 's4-20');
  assert.equal(labelOf('BE-3 Mail jobs'), 'be-3');
  assert.equal(labelOf('#12 Fix it'), '#12');
  assert.equal(labelOf('S2-05b exercises package'), 's2-05b');
  assert.equal(labelOf('t7 old style'), 't7');
  for (const none of ['Exercise quality', 'Sprint 4 gate', 'Plan the reset flow', 'Admin', 'S4-0123456 too long', 'S4-01x2', 'TOOLONG1 x', '12 things', '']) assert.equal(labelOf(none), '', none);
  const { tasks } = parse('## Sprint 4: X\n- [ ] S4-01 schema — owner: backend\n- [ ] Plan the work — owner: team-lead\n');
  assert.deepEqual(tasks.map(t => t.label), ['s4-01', '']);
});

test('blocked by links S4-01, S4-02, S4-03 and ranges, in the group and across the board', async () => {
  const { parse } = await load();
  const ids = (tasks, label) => tasks.find(t => t.label === label).deps.map(d => tasks[d - 1].label);
  const { tasks } = parse(
    [
      '## Sprint 3: Old',
      '- [x] S3-01 old — owner: backend — blocked by: nothing',
      '## Sprint 4: New',
      '- [ ] S4-01 schema — owner: backend — blocked by: nothing',
      '- [ ] S4-02 model — owner: backend — blocked by: nothing',
      '- [ ] S4-03 routes — owner: backend — blocked by: S4-01',
      '- [ ] S4-04 gate — owner: qa — blocked by: S4-01, S4-02, S4-03',
      '- [ ] S4-20 scaffold — owner: designer — blocked by: nothing',
      '- [ ] S4-21 page one — owner: designer — blocked by: S4-20',
      '- [ ] S4-22 page two — owner: designer — blocked by: S4-20',
      '- [ ] S4-23 page three — owner: designer — blocked by: S4-20',
      '- [ ] S4-24 page four — owner: designer — blocked by: S4-20',
      '- [ ] S4-30 tests — owner: qa — blocked by: S4-21..S4-24',
      '- [ ] S4-31 more tests — owner: qa — blocked by: S4-21 to S4-23',
      '- [ ] S4-32 and more — owner: qa — blocked by: S4-21..23, S4-99',
      '- [ ] S4-33 en dash — owner: qa — blocked by: S4-21–S4-22',
      '- [ ] S4-40 across — owner: qa — blocked by: S3-01 and the missing one',
      '- [ ] T3 Legacy — owner: qa — blocked by: T9',
      '- [ ] BE-3 Mail — owner: backend — blocked by: T3',
      '- [ ] S4-50 zero — owner: qa — blocked by: Sprint 3',
    ].join('\n'),
  );
  assert.deepEqual(ids(tasks, 's4-04'), ['s4-01', 's4-02', 's4-03']);
  assert.deepEqual(ids(tasks, 's4-30'), ['s4-21', 's4-22', 's4-23', 's4-24']);
  assert.deepEqual(ids(tasks, 's4-31'), ['s4-21', 's4-22', 's4-23']);
  assert.deepEqual(ids(tasks, 's4-32'), ['s4-21', 's4-22', 's4-23']);
  assert.deepEqual(ids(tasks, 's4-33'), ['s4-21', 's4-22']);
  // Another group, one task with that label on the board: linked.
  assert.deepEqual(ids(tasks, 's4-40'), ['s3-01']);
  // A label nobody has, or a sprint name: no arc, still blocked.
  assert.deepEqual(ids(tasks, 't3'), []);
  assert.deepEqual(ids(tasks, 's4-50'), []);
  assert.equal(tasks.find(t => t.label === 's4-50').status, 'blocked');
  assert.deepEqual(ids(tasks, 'be-3'), ['t3']);
});

test('a label that two groups share links in its own group first, and never across when it is ambiguous', async () => {
  const { parse } = await load();
  const { tasks } = parse(
    '## Sprint 1: A\n- [ ] T1 First — owner: backend\n- [ ] T2 Second — owner: qa — blocked by: T1\n## Sprint 2: B\n- [ ] T1 Other — owner: qa\n- [ ] T3 Third — owner: qa — blocked by: T1\n- [ ] T4 Fourth — owner: qa — blocked by: T2\n## Sprint 3: C\n- [ ] T5 Fifth — owner: qa — blocked by: T1\n',
  );
  assert.deepEqual(tasks[1].deps, [1]); // T2 -> the T1 of its own group
  assert.deepEqual(tasks[3].deps, [3]); // T3 -> Sprint 2's T1, not Sprint 1's
  assert.deepEqual(tasks[4].deps, [2]); // T4 -> T2, found across groups (unique)
  assert.deepEqual(tasks[5].deps, []); // T5 -> T1 exists twice, in neither is its own: no guess
});

// ---------- Status follows what a task is blocked by ----------

const board = async text => {
  const { parse } = await load();
  return Object.fromEntries(parse(text).tasks.map(t => [t.label || t.title, t.status]));
};

test('a task whose linked blockers are all done is ready', async () => {
  const s = await board(
    '## Sprint 4: X\n- [x] S4-01 One — owner: backend\n- [ ] S4-02 Two — owner: backend\n' +
      '- [ ] S4-03 Three — owner: qa — blocked by: S4-01\n- [ ] S4-04 Four — owner: qa — blocked by: S4-01, S4-02\n' +
      '- [x] S4-05 Five — owner: qa — blocked by: S4-02\n',
  );
  assert.equal(s['s4-03'], 'ready');
  assert.equal(s['s4-04'], 'blocked'); // S4-02 is open
  assert.equal(s['s4-05'], 'done'); // done stays done, whatever it was blocked by
  assert.equal(s['s4-02'], 'ready');
});

test('a blocker that is not done blocks, a phrase and a range count', async () => {
  const s = await board(
    '- [x] A1 Write the clean install test — owner: qa\n- [ ] A2 Ship — owner: release — blocked by: the clean install test\n' +
      '- [x] B1 x\n- [x] B2 y\n- [ ] B3 z\n- [ ] B4 w — blocked by: B1..B2\n- [ ] B5 v — blocked by: B1 to B3\n',
  );
  assert.equal(s.a2, 'ready');
  assert.equal(s.b4, 'ready');
  assert.equal(s.b5, 'blocked');
});

test('free text that links to nothing stays blocked', async () => {
  const s = await board('- [ ] T1 Pay — owner: ceo — blocked by: the client sign-off\n- [ ] T2 Go — owner: qa — blocked by: nothing\n- [ ] T3 Idle — owner: qa\n');
  assert.equal(s.t1, 'blocked');
  assert.equal(s.t2, 'ready');
  assert.equal(s.t3, 'ready');
});

test('partly linked text: an unlinked part counts as open', async () => {
  const { parse } = await load();
  const text =
    '- [x] T1 One\n- [x] T2 Two\n' +
    '- [ ] T3 a — blocked by: T1 and T9\n' + // T9 is on no task
    '- [ ] T4 b — blocked by: T1, legal sign-off\n' + // free text next to a label
    '- [ ] T5 c — blocked by: T1 and T2\n' + // all linked
    '- [ ] T6 d — blocked by: T1, T2.\n' +
    '- [ ] T7 e — blocked by: T1 plus T2\n' +
    '- [ ] T8 f — blocked by: T1 (waiting on the vendor)\n';
  const t = Object.fromEntries(parse(text).tasks.map(x => [x.label, x]));
  assert.equal(t.t3.status, 'blocked');
  assert.deepEqual(t.t3.deps, [1]);
  assert.equal(t.t3.unlinked, true);
  assert.equal(t.t4.status, 'blocked');
  assert.equal(t.t5.status, 'ready');
  assert.equal(t.t5.unlinked, false);
  assert.equal(t.t6.status, 'ready');
  assert.equal(t.t7.status, 'ready');
  assert.equal(t.t8.status, 'blocked');
});

test('an open task that waits on itself or in a cycle stays blocked', async () => {
  const s = await board('- [ ] T1 a — blocked by: T2\n- [ ] T2 b — blocked by: T1\n- [ ] T3 c — blocked by: T3\n');
  assert.deepEqual([s.t1, s.t2, s.t3], ['blocked', 'blocked', 'blocked']);
});

test('[~] is an open task in progress: doing, with its status computed as before', async () => {
  const { parse } = await load();
  const { tasks, groups } = parse(
    '## Sprint 1: Go\n- [x] S1-01 One — owner: backend — blocked by: nothing\n- [~] S1-02 Two — owner: backend — blocked by: S1-01\n- [ ] S1-03 Three — owner: qa — blocked by: S1-02\n- [~] S1-04 Four — owner: qa — blocked by: legal\n',
  );
  assert.deepEqual(tasks.map(t => t.doing), [false, true, false, true]);
  assert.deepEqual(tasks.map(t => t.status), ['done', 'ready', 'blocked', 'blocked']);
  assert.equal(groups[0].tasks.length, 4);
  assert.equal(tasks[1].title, 'S1-02 Two');
});

test('a [~] task is not done: it keeps its dependents blocked, and ticking it frees them', async () => {
  const { parse } = await load();
  const board = '- [~] A1 First — owner: backend — blocked by: nothing\n- [ ] A2 Second — owner: qa — blocked by: A1\n';
  assert.equal(parse(board).tasks[1].status, 'blocked');
  assert.equal(parse(board.replace('[~]', '[x]')).tasks[1].status, 'ready');
});

test('[~] reads with CRLF line endings and under a BOM', async () => {
  const { parse } = await load();
  const { tasks } = parse('\uFEFF## Sprint 1: Go\r\n- [~] S1-01 One — owner: backend — blocked by: nothing\r\n- [ ] S1-02 Two — owner: qa — blocked by: nothing\r\n');
  assert.deepEqual(tasks.map(t => [t.doing, t.status, t.owner]), [[true, 'ready', 'backend'], [false, 'ready', 'qa']]);
});

test('diffBoard: flipping [ ] to [~] and back raises no event; [~] to [x] unblocks the dependent', async () => {
  const { parse, diffBoard } = await load();
  const mk = m => parse(`## Sprint 1: Go\n- [${m}] S1-01 One — owner: qa — blocked by: nothing\n- [ ] S1-02 Two — owner: qa — blocked by: S1-01\n`);
  assert.deepEqual(diffBoard(mk(' '), mk('~')), []);
  assert.deepEqual(diffBoard(mk('~'), mk(' ')), []);
  assert.deepEqual(diffBoard(mk('~'), mk('x')).map(e => e.kind), ['ready']);
});

test('[~] with no label or a label range is doing; [~ ] and [ ~] are not tasks', async () => {
  const { parse } = await load();
  const { tasks } = parse('## Sprint 1: Go\n- [~] plain — owner: qa\n- [~] S1-01..S1-03 Range — owner: qa\n- [~ ] bad\n- [ ~] bad\n');
  assert.deepEqual(tasks.map(t => [t.doing, t.status]), [[true, 'ready'], [true, 'ready']]);
});

test('a sprint named by a code ("Sprint RC: goal") is a sprint; its next label follows the code', async () => {
  const { parse, nextLabel } = await import(require('url').pathToFileURL(require('path').join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'board-model.js')).href);
  const b = parse('## Sprint RC: Aiva real conversation\n- [x] RC-01 a — owner: backend\n- [ ] RC-04 b — owner: qa\n## Sprint RD\n## Sprint planning notes\n## Sprint 4 — goal\n');
  assert.deepStrictEqual(b.groups.map(g => [g.name, g.kind, g.goal]), [
    ['Sprint RC', 'sprint', 'Aiva real conversation'], ['Sprint RD', 'sprint', ''], ['Sprint planning notes', 'other', ''], ['Sprint 4', 'sprint', 'goal'],
  ]);
  assert.strictEqual(nextLabel('Sprint RC', b.tasks), 'RC-05');
  assert.strictEqual(nextLabel('Sprint RD', []), 'RD-01');
});
