'use strict';
// Notifications: edge cases around the notifier, the toast text and the off switch.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const dir = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const load = () => Promise.all([import(pathToFileURL(path.join(dir, 'board-model.js')).href), import(pathToFileURL(path.join(dir, 'stats-model.js')).href)]);

const board = (...lines) => '## Sprint 1: Go\n' + lines.join('\n') + '\n';
const T = (n, mark, by = 'nothing', title = 'T') => `- [${mark}] S1-${String(n).padStart(2, '0')} ${title}${n} — owner: backend — blocked by: ${by}`;
const run = (id, status, extra = {}) => ({
  id, type: 'backend', role: 'backend', description: 'S3-01 build it', model: null, effort: null, status,
  startTime: 1000, endTime: status === 'running' ? null : 371000, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 67000 },
  costUsd: null, taskId: null, lastSeen: 371000, source: 'live', ...extra,
});
const C = n => String.fromCharCode(n);
const BAD = new RegExp('NaN|undefined|null|Infinity|[' + C(0) + '-' + C(31) + C(127) + C(0x2028) + C(0x2029) + ']');

test('three tasks ready in one tick give one toast', async () => {
  const [, s] = await load();
  const n = s.createNotifier();
  const blocked = [T(1, ' '), T(2, ' ', 'S1-01'), T(3, ' ', 'S1-01'), T(4, ' ', 'S1-01')];
  n.tick({ board: board(...blocked), runs: {}, on: true, at: 0 });
  const t = n.tick({ board: board(T(1, 'x'), T(2, ' '), T(3, ' '), T(4, ' ')), runs: {}, on: true, at: 1000 });
  assert.equal(t, 'Ready: S1-02, S1-03 +1 more');
});

test('reload (new notifier, same state) is silent', async () => {
  const [, s] = await load();
  const b = board(T(1, 'x'), T(2, ' '));
  const n = s.createNotifier();
  assert.equal(n.tick({ board: b, runs: { a: run('a', 'completed') }, on: true, at: 0 }), null);
});

test('dedupe: ready, blocked, ready within 60 s tells ready once; after 60 s again', async () => {
  const [, s] = await load();
  const n = s.createNotifier();
  const rdy = board(T(1, ' '));
  const blk = board(T(1, ' ', 'S1-09'), T(9, ' ', 'S1-01'));
  n.tick({ board: blk, runs: {}, on: true, at: 0 });
  assert.match(n.tick({ board: rdy + T(9, ' ', 'S1-09') + '\n', runs: {}, on: true, at: 1000 }) ?? '', /Ready: S1-01/);
  // blocked, 11 s later
  assert.equal(n.tick({ board: blk, runs: {}, on: true, at: 12000 }), 'Blocked: S1-01');
  // ready again at 23 s: inside 60 s of the first ready, so dropped
  assert.equal(n.tick({ board: rdy + T(9, ' ', 'S1-09') + '\n', runs: {}, on: true, at: 23000 }), null);
  assert.equal(n.tick({ board: blk, runs: {}, on: true, at: 40000 }), null); // blocked seen 28 s ago
  assert.match(n.tick({ board: rdy + T(9, ' ', 'S1-09') + '\n', runs: {}, on: true, at: 70000 }) ?? '', /Ready: S1-01/);
});

test('pending is capped at 20 and one toast still comes out', async () => {
  const [, s] = await load();
  const n = s.createNotifier();
  const mk = mark => board(T(0, 'x', 'nothing'), ...Array.from({ length: 30 }, (_, i) => T(i + 1, ' ', mark ? 'nothing' : 'S1-00')));
  const open = board(T(0, ' '), ...Array.from({ length: 30 }, (_, i) => T(i + 1, ' ', 'S1-00')));
  n.tick({ board: open, runs: {}, on: true, at: 0 });
  n.tick({ board: open.replace('[ ] S1-00', '[x] S1-00'), runs: {}, on: true, at: 100 });
  const t = n.tick({ board: open.replace('[ ] S1-00', '[x] S1-00'), runs: {}, on: true, at: 20000 });
  assert.equal(t, null); // the first change was already shown at 100 ms
});

test('pending cap: events during the cooldown keep at most 20', async () => {
  const [, s] = await load();
  const n = s.createNotifier();
  const rows = (mark, k) => [T(0, mark), ...Array.from({ length: 30 }, (_, i) => T(i + 1, ' ', i < k ? 'nothing' : 'S1-00'))];
  // t0 first look; t1 one ready (toast); then 30 ready inside the cooldown
  n.tick({ board: board(...rows(' ', 0)), runs: {}, on: true, at: 0 });
  assert.match(n.tick({ board: board(...rows(' ', 1)), runs: {}, on: true, at: 1000 }) ?? '', /Ready: S1-01/);
  assert.equal(n.tick({ board: board(...rows(' ', 30)), runs: {}, on: true, at: 2000 }), null);
  const t = n.tick({ board: board(...rows(' ', 30)), runs: {}, on: true, at: 20000 });
  assert.match(t, /^Ready: S1-\d+, S1-\d+ \+\d+ more$/);
  const more = Number(/\+(\d+) more/.exec(t)[1]);
  assert.ok(more + 2 <= 20, 'at most 20 kept: ' + t);
});

test('clock going backwards does not throw, flood or lock the notifier', async () => {
  const [, s] = await load();
  const n = s.createNotifier();
  const a = board(T(1, ' '), T(2, ' ', 'S1-01'), T(3, ' ', 'S1-02'));
  n.tick({ board: a, runs: {}, on: true, at: 100000 });
  const b = board(T(1, 'x'), T(2, ' ', 'S1-01'), T(3, ' ', 'S1-02'));
  assert.match(n.tick({ board: b, runs: {}, on: true, at: 100500 }), /Ready: S1-02/);
  const c = board(T(1, 'x'), T(2, 'x'), T(3, ' ', 'S1-02'));
  // the clock jumps back an hour: the cooldown (now - last < 10 s) would hold forever
  assert.equal(n.tick({ board: c, runs: {}, on: true, at: 100500 - 3600000 }), null);
  // time recovers: pending is delivered
  assert.match(n.tick({ board: c, runs: {}, on: true, at: 100500 + 20000 }) ?? '', /Ready: S1-03/);
});

test('clock going backwards: a toast is not held for the hour it went back', async () => {
  const [, s] = await load();
  const n = s.createNotifier();
  n.tick({ board: board(T(1, ' '), T(2, ' ', 'S1-01'), T(3, ' ', 'S1-02')), runs: {}, on: true, at: 3600000 });
  n.tick({ board: board(T(1, 'x'), T(2, ' ', 'S1-01'), T(3, ' ', 'S1-02')), runs: {}, on: true, at: 3601000 });
  // clock now 1 h earlier (NTP, DST is not an issue for epoch ms, but a manual change is)
  const t = n.tick({ board: board(T(1, 'x'), T(2, 'x'), T(3, ' ', 'S1-02')), runs: {}, on: true, at: 1000 });
  assert.match(t ?? '', /Ready: S1-03/, 'toast after the clock went back stays silent');
});

test('1000 tasks: a diff and a toast take well under a second', async () => {
  const [, s] = await load();
  const n = s.createNotifier();
  const rows = k => [T(0, k ? 'x' : ' '), ...Array.from({ length: 1000 }, (_, i) => T(i + 1, ' ', i < k ? 'nothing' : 'S1-00'))];
  n.tick({ board: board(...rows(0)), runs: {}, on: true, at: 0 });
  const t0 = Date.now();
  const t = n.tick({ board: board(...rows(1000)), runs: {}, on: true, at: 20000 });
  const ms = Date.now() - t0;
  assert.ok(ms < 1000, 'took ' + ms + ' ms');
  assert.match(t, /^Ready: S1-\d+, S1-\d+ \+\d+ more$/);
  assert.ok(t.length <= 120);
});

test('same label on two tasks (copy-paste) does not throw and gives text', async () => {
  const [, s] = await load();
  const n = s.createNotifier();
  const dup = (mark, by) => board(`- [${mark}] S1-01 A — owner: backend — blocked by: nothing`, `- [ ] S1-02 B — owner: backend — blocked by: ${by}`, `- [ ] S1-02 B again — owner: backend — blocked by: ${by}`);
  n.tick({ board: dup(' ', 'S1-01'), runs: {}, on: true, at: 0 });
  const t = n.tick({ board: dup('x', 'S1-01'), runs: {}, on: true, at: 1000 });
  assert.match(t ?? '', /Ready: S1-02/);
});

test('tasks without a label use a short title; renaming gives no event', async () => {
  const [b, s] = await load();
  const a = '- [ ] Write the docs — owner: docs — blocked by: nothing';
  const blocked = '- [ ] Ship it — owner: docs — blocked by: Write the docs';
  const p = b.parse(board(a, blocked));
  const n = b.parse(board(a.replace('[ ]', '[x]'), blocked));
  const ev = b.diffBoard(p, n);
  const text = s.toastText(ev, []);
  assert.ok(text === null || !BAD.test(text), String(text));
  assert.deepEqual(b.diffBoard(p, b.parse(board(a.replace('Write', 'Rewrite'), blocked))), []);
});

test('BOM and CRLF board give the same events as a plain one', async () => {
  const [, s] = await load();
  const a = board(T(1, ' '), T(2, ' ', 'S1-01'));
  const b = board(T(1, 'x'), T(2, ' ', 'S1-01'));
  const fancy = x => '﻿' + x.replace(/\n/g, '\r\n');
  const n = s.createNotifier();
  n.tick({ board: fancy(a), runs: {}, on: true, at: 0 });
  assert.equal(n.tick({ board: fancy(b), runs: {}, on: true, at: 1000 }), 'Ready: S1-02');
  // switching line endings between two reads is not an event
  const m = s.createNotifier();
  m.tick({ board: a, runs: {}, on: true, at: 0 });
  assert.equal(m.tick({ board: fancy(a), runs: {}, on: true, at: 20000 }), null);
});

test('sprint done fires once through the notifier and not again', async () => {
  const [, s] = await load();
  const n = s.createNotifier();
  n.tick({ board: board(T(1, 'x'), T(2, ' ')), runs: {}, on: true, at: 0 });
  assert.match(n.tick({ board: board(T(1, 'x'), T(2, 'x')), runs: {}, on: true, at: 1000 }), /Sprint 1 finished/);
  for (const at of [12000, 30000, 100000]) assert.equal(n.tick({ board: board(T(1, 'x'), T(2, 'x')), runs: {}, on: true, at }), null);
});

test('history and killed runs are ignored; missing tokens and duration give no NaN', async () => {
  const [, s] = await load();
  const killed = run('k', 'killed');
  assert.deepEqual(s.finishedRuns({ k: run('k', 'running') }, { k: killed }), []);
  assert.deepEqual(s.finishedRuns({}, { h: run('h', 'completed', { source: 'history' }) }), []);
  const odd = [
    run('a', 'completed', { tokens: undefined }),
    run('a', 'completed', { tokens: {} }),
    run('a', 'completed', { endTime: null, startTime: null, lastSeen: undefined }),
    run('a', 'completed', { description: undefined, role: undefined }),
    run('a', 'completed', { description: '', role: '' }),
    run('a', 'failed', { tokens: null, endTime: NaN }),
  ];
  for (const r of odd) {
    const f = s.finishedRuns({ a: run('a', 'running') }, { a: r });
    const t = s.toastText([], f);
    assert.ok(t && !BAD.test(t), JSON.stringify(r) + ' -> ' + t);
  }
  const f = s.finishedRuns({}, { a: odd[2], b: odd[3] });
  assert.ok(!BAD.test(s.toastText([], f) ?? ''));
});

test('toast: titles with control characters, newlines and long text stay one clean short line', async () => {
  const [, s] = await load();
  const ev = (kind, title) => ({ kind, id: 1, label: '', title, group: 'Sprint\n1' });
  for (const title of ['line1\nline2', 'tab\there', 'esc\u001b[31mred', 'bell\u0007', 'a'.repeat(500), 'x y', 'cr\rlf']) {
    const t = s.toastText([ev('ready', title), ev('blocked', title), { kind: 'sprint-done', group: title, total: 1 }], [
      { id: 'a', label: '', description: title, role: title, durationMs: 5, tokens: 1, status: 'completed' },
    ]);
    assert.ok(t.length <= 120, 'len ' + t.length);
    assert.ok(!BAD.test(t.replace(/null/g, '')), JSON.stringify(t));
  }
});

test('notificationsOff variants', async () => {
  const [, s] = await load();
  const yes = [/*bom*/'Notifications: off', '- notifications: OFF', '> Notifications: off', '* Notifications : off', '  Notifications: off  ', 'x\r\nNotifications: off\r\ny'];
  const no = ['Notifications: offline', 'Notifications: on', 'Notifications: off, please', 'Notifications: of', 'No Notifications: off', '## Notifications: off', '1. Notifications: off', '- **Notifications**: off', 'Notifications: off # reason'];
  for (const t of yes) assert.equal(s.notificationsOffLine(t) > 0, true, JSON.stringify(t));
  for (const t of no) assert.equal(s.notificationsOffLine(t) > 0, false, JSON.stringify(t));
});

test('notificationsOff inside a fenced code block does not count', async () => {
  const [, s] = await load();
  const md = 'Example:\n```\nNotifications: off\n```\n';
  assert.equal(s.notificationsOffLine(md) > 0, false, 'a code block example switches notifications off');
});

test('notificationsOff with a BOM before the first line', async () => {
  const [, s] = await load();
  assert.equal(s.notificationsOffLine('\uFEFFNotifications: off\r\n') > 0, true);
});

test('a run without description and role still reads cleanly', async () => {
  const [, s] = await load();
  const f = s.finishedRuns({ a: run('a', 'running') }, { a: run('a', 'completed', { description: undefined, role: undefined }) });
  assert.ok(!BAD.test(s.toastText([], f)), s.toastText([], f));
});
