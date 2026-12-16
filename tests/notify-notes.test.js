'use strict';
// Notifications: the off switch and its reason, the last-5 list, and the /team-notify text.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'stats-model.js')).href);

test('notificationsOffLine gives the line number, and ignores fenced blocks', async () => {
  const m = await load();
  assert.strictEqual(m.notificationsOffLine('# P\n\n- notifications: OFF\n'), 3);
  assert.strictEqual(m.notificationsOffLine('```\nNotifications: off\n```\n'), 0);
  assert.strictEqual(m.notificationsOffLine('\uFEFFNotifications: off'), 1);
  assert.strictEqual(m.notificationsOffLine(null), 0);
  assert.strictEqual(m.notificationsOffLine('a\r\nNotifications: off\r\n') > 0, true);
});

test('notifyState: the project line wins, then the variable, else on', async () => {
  const m = await load();
  assert.deepStrictEqual(m.notifyState('x\nNotifications: off', '0'), { on: false, why: 'project', line: 2, env: '0' });
  assert.deepStrictEqual(m.notifyState('', ' Off '), { on: false, why: 'env', line: 0, env: 'Off' });
  assert.strictEqual(m.notifyState('', 'no').on, false);
  assert.deepStrictEqual(m.notifyState('', undefined), { on: true, why: 'default', line: 0, env: '' });
  assert.strictEqual(m.notifyState('', '1').on, true);
});

test('clockHm is the local HH:MM and survives a bad time', async () => {
  const m = await load();
  assert.strictEqual(m.clockHm(new Date(2026, 0, 2, 9, 5).getTime()), '09:05');
  assert.strictEqual(m.clockHm(new Date(2026, 0, 2, 23, 59).getTime()), '23:59');
  for (const bad of [NaN, Infinity, 'x', null, 8.64e15 + 1]) assert.strictEqual(m.clockHm(bad), '--:--');
});

test('addNote keeps the newest 5, newest first, one line each', async () => {
  const m = await load();
  let list = [];
  for (let i = 1; i <= 7; i++) list = m.addNote(list, i, `Ready: S${i}`);
  assert.strictEqual(list.length, 5);
  assert.deepStrictEqual(list.map(n => n.text), ['Ready: S7', 'Ready: S6', 'Ready: S5', 'Ready: S4', 'Ready: S3']);
  assert.strictEqual(m.addNote(list, 9, '  ').length, 5);
  assert.strictEqual(m.addNote(list, NaN, 'x')[0].text, 'Ready: S7');
  assert.strictEqual(m.addNote(undefined, 1, 'a\nb')[0].text, 'a b');
  assert.strictEqual(m.addNote([], 1, 'x'.repeat(1000))[0].text.length, 300);
});

test('cleanNotes drops junk from the store', async () => {
  const m = await load();
  assert.deepStrictEqual(m.cleanNotes('x'), []);
  assert.deepStrictEqual(m.cleanNotes([null, 1, { at: 'a', text: 'x' }, { at: 1, text: '' }, { at: 2, text: 'ok' }]), [{ at: 2, text: 'ok' }]);
  assert.strictEqual(m.cleanNotes(Array.from({ length: 9 }, (_, i) => ({ at: i, text: 't' }))).length, 5);
});

test('noteLines: HH:MM then the text', async () => {
  const m = await load();
  const at = new Date(2026, 0, 2, 14, 7).getTime();
  assert.deepStrictEqual(m.noteLines([{ at, text: 'Ready: S1-02' }]), ['14:07 Ready: S1-02']);
  assert.deepStrictEqual(m.noteLines(undefined), []);
});

test('notifyReport says on/off and why, the notes, and the test results', async () => {
  const m = await load();
  const at = new Date(2026, 0, 2, 14, 7).getTime();
  const base = { notes: [{ at, text: 'Ready: S1-02' }], collector: 'running, last look 3 s ago', toast: 'requested' };
  const on = m.notifyReport({ ...base, state: m.notifyState('', '') });
  assert.match(on, /^Notifications: on/);
  assert.match(on, /14:07 Ready: S1-02/);
  assert.match(on, /Collector: running/);
  const off = m.notifyReport({ ...base, state: m.notifyState('a\nNotifications: off', '') });
  assert.match(off, /Notifications: off \(.bdh-stack\/project.md line 2/);
  assert.match(m.notifyReport({ ...base, notes: [], state: m.notifyState('', '0') }), /BDH_NOTIFY=0[\s\S]*none yet/);
});
