'use strict';
// Notifications: what changed between two reads of the board and of the agent list.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const dir = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const load = () => Promise.all([import(pathToFileURL(path.join(dir, 'board-model.js')).href), import(pathToFileURL(path.join(dir, 'stats-model.js')).href)]);

const board = (...lines) => '## Sprint 1: Go\n' + lines.join('\n') + '\n';
const run = (id, status, extra = {}) => ({
  id, type: 'backend', role: 'backend', description: 'S3-01 build it', model: null, effort: null, status,
  startTime: 1000, endTime: status === 'running' ? null : 371000, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 67000 },
  costUsd: null, taskId: null, lastSeen: 371000, source: 'live', ...extra,
});

test('first load is silent', async () => {
  const [b] = await load();
  assert.deepEqual(b.diffBoard(null, b.parse(board('- [ ] S1-01 A — owner: backend — blocked by: nothing'))), []);
});

test('an auto-unblocked task is ready; the done one is not an event', async () => {
  const [b] = await load();
  const t = '- [ ] S1-01 A — owner: backend — blocked by: nothing';
  const u = '- [ ] S1-02 B — owner: backend — blocked by: S1-01';
  const ev = b.diffBoard(b.parse(board(t, u)), b.parse(board(t.replace('[ ]', '[x]'), u)));
  assert.deepEqual(ev.map(e => [e.kind, e.label]), [['ready', 'S1-02']]);
  assert.equal(ev[0].group, 'Sprint 1');
});

test('a new ready task counts, a new done task does not', async () => {
  const [b] = await load();
  const a = '- [x] S1-01 A — owner: backend — blocked by: nothing';
  const ev = b.diffBoard(b.parse(board(a)), b.parse(board(a, '- [ ] S1-02 B — owner: backend — blocked by: nothing', '- [x] S1-03 C — owner: backend — blocked by: nothing')));
  assert.deepEqual(ev.map(e => [e.kind, e.label]), [['ready', 'S1-02']]);
});

test('a task that becomes blocked is blocked', async () => {
  const [b] = await load();
  const a = '- [ ] S1-01 A — owner: backend — blocked by: nothing';
  const c = '- [ ] S1-02 B — owner: backend — blocked by: nothing';
  const ev = b.diffBoard(b.parse(board(a, c)), b.parse(board(a, c.replace('nothing', 'S1-01'))));
  assert.deepEqual(ev.map(e => [e.kind, e.label]), [['blocked', 'S1-02']]);
});

test('sprint done fires once, with the total', async () => {
  const [b] = await load();
  const a = '- [x] S1-01 A — owner: backend — blocked by: nothing';
  const c = '- [ ] S1-02 B — owner: backend — blocked by: nothing';
  const p = b.parse(board(a, c));
  const n = b.parse(board(a, c.replace('[ ]', '[x]')));
  assert.deepEqual(b.diffBoard(p, n), [{ kind: 'sprint-done', group: 'Sprint 1', total: 2 }]);
  assert.deepEqual(b.diffBoard(n, n), []);
});

test('a title edit gives no event', async () => {
  const [b] = await load();
  const ev = b.diffBoard(
    b.parse(board('- [ ] S1-01 A — owner: backend — blocked by: nothing')),
    b.parse(board('- [ ] S1-01 A, reworded — owner: backend — blocked by: nothing')),
  );
  assert.deepEqual(ev, []);
});

test('a run going running to completed is finished; absent counts; history does not', async () => {
  const [, s] = await load();
  assert.deepEqual(s.finishedRuns(null, { a: run('a', 'completed') }), []);
  const out = s.finishedRuns({ a: run('a', 'running') }, { a: run('a', 'completed'), b: run('b', 'failed'), h: run('h', 'completed', { source: 'history' }) });
  assert.deepEqual(out.map(r => [r.id, r.status]), [['a', 'completed'], ['b', 'failed']]);
  assert.deepEqual(out[0], { id: 'a', label: 'S3-01', description: 'S3-01 build it', role: 'backend', durationMs: 370000, tokens: 67000, status: 'completed' });
  assert.deepEqual(s.finishedRuns({ a: run('a', 'completed') }, { a: run('a', 'completed') }), []);
});

test('toast: batching, overflow, order and the length cap', async () => {
  const [, s] = await load();
  const ev = (kind, label) => ({ kind, id: 1, label, title: label, group: 'Sprint 1' });
  assert.equal(s.toastText([], []), null);
  assert.equal(s.toastText([ev('ready', 'S3-02'), ev('ready', 'S3-04'), ev('ready', 'S3-05')], []), 'Ready: S3-02, S3-04 +1 more');
  assert.equal(s.toastText([ev('blocked', 'S3-07')], []), 'Blocked: S3-07');
  const full = s.toastText(
    [ev('ready', 'S3-02'), ev('ready', 'S3-04'), ev('ready', 'S3-05'), { kind: 'sprint-done', group: 'Sprint 2', total: 4 }],
    s.finishedRuns({ a: run('a', 'running') }, { a: run('a', 'completed') }),
  );
  assert.equal(full, 'Sprint 2 finished · Done: S3-01 backend · 6m 10s · 67k tokens · Ready: S3-02, S3-04 +1 more');
  const long = s.toastText(Array.from({ length: 5 }, (_, i) => ev('ready', 'T-' + 'x'.repeat(30) + i)).concat([{ kind: 'blocked', id: 2, label: '', title: 'y'.repeat(60), group: 'g' }]), []);
  assert.ok(long.length <= 120);
});

test('notifier: first look silent, batch, 10 s cooldown with pending kept, 60 s dedupe, off switch', async () => {
  const [b, s] = await load();
  const n = s.createNotifier();
  const open = board('- [ ] S1-01 A — owner: backend — blocked by: nothing', '- [ ] S1-02 B — owner: backend — blocked by: S1-01');
  const ready2 = board('- [x] S1-01 A — owner: backend — blocked by: nothing', '- [ ] S1-02 B — owner: backend — blocked by: S1-01');
  const runs0 = { a: run('a', 'running') };
  assert.equal(n.tick({ board: open, runs: runs0, on: true, at: 0 }), null); // first look: store only
  assert.equal(n.tick({ board: open, runs: runs0, on: true, at: 5000 }), null); // nothing changed
  const text = n.tick({ board: ready2, runs: { a: run('a', 'completed') }, on: true, at: 10000 });
  assert.match(text, /Done: .*Ready: S1-02/);
  // a change inside the cooldown waits and comes out at the next allowed tick
  const open3 = board('- [x] S1-01 A — owner: backend — blocked by: nothing', '- [x] S1-02 B — owner: backend — blocked by: S1-01', '- [ ] S1-03 C — owner: backend — blocked by: S1-02');
  assert.equal(n.tick({ board: open3, runs: { a: run('a', 'completed'), b: run('b', 'running') }, on: true, at: 12000 }), null);
  const runs4 = { a: run('a', 'completed'), b: run('b', 'completed', { description: 'S1-02 B' }) };
  const t4 = n.tick({ board: open3, runs: runs4, on: true, at: 15000 });
  assert.equal(t4, null); // still inside 10 s of the last toast
  const t5 = n.tick({ board: open3, runs: runs4, on: true, at: 21000 });
  assert.match(t5, /Done: S1-02/);
  assert.equal(n.tick({ board: open3, runs: runs4, on: true, at: 40000 }), null);
  // a bad board read changes nothing and does not throw
  assert.equal(n.tick({ board: '', runs: null, on: true, at: 50000 }), null);
});

test('notifier: nothing shown or kept while off; notificationsOff reads project.md', async () => {
  const [, s] = await load();
  assert.equal(s.notificationsOffLine('# P\nnotifications: OFF\n') > 0, true);
  assert.equal(s.notificationsOffLine('- Notifications:  off \r\nx') > 0, true);
  assert.equal(s.notificationsOffLine('Notifications: on\nnotifications off in prose') > 0, false);
  assert.equal(s.notificationsOffLine(undefined) > 0, false);
  const n = s.createNotifier();
  const a = board('- [ ] S1-01 A — owner: backend — blocked by: nothing');
  const b2 = board('- [x] S1-01 A — owner: backend — blocked by: nothing');
  n.tick({ board: a, runs: {}, on: false, at: 0 });
  assert.equal(n.tick({ board: b2, runs: { a: run('a', 'completed') }, on: false, at: 20000 }), null);
  assert.equal(n.tick({ board: b2, runs: { a: run('a', 'completed') }, on: true, at: 40000 }), null); // nothing was kept
});
