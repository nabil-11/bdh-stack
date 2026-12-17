'use strict';
// Edge cases of the label-to-sprint regroup: duplicates, odd labels, links, the real board.
// A lower-case "ps-03" is no label (labels start with capitals), so it stays put.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const model = () => import(pathToFileURL(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'board-model.js')).href);
const L = (label, mark = ' ', by = 'nothing') => `- [${mark}] ${label} Do — owner: backend — evidence: x — blocked by: ${by}`;

test('odd labels: duplicates, lowercase, T1, RC-00a, non-label word', async () => {
  const { parse } = await model();
  const t = ['## Sprint RC: a', L('PS-09', 'x'), L('ps-03'), L('RC-00a'), L('T1'), '', '## Sprint PS: b', L('PS-08'), L('RC-00a'), '', '## Backlog', L('PS-08')].join('\n');
  const b = parse(t);
  const g = n => b.groups.find(x => x.name === n).tasks.map(x => x.label);
  assert.deepEqual(g('Sprint PS'), ['ps-09', 'ps-08', 'ps-08']);
  assert.deepEqual(g('Sprint RC'), ['', 'rc-00a', 't1', 'rc-00a']);
  assert.equal(b.tasks.length, 7);
  assert.equal(new Set(b.groups.flatMap(x => x.tasks)).size, 7);
});

test('blocked by a moved task still resolves, single and range', async () => {
  const { parse } = await model();
  const t = ['## Sprint RC: a', L('PS-08'), L('RC-01', ' ', 'PS-08'), L('RC-02', ' ', 'PS-08..PS-09'), '', '## Sprint PS: b', L('PS-07', 'x'), L('PS-09', 'x')].join('\n');
  const b = parse(t);
  const by = l => b.tasks.find(x => x.label === l);
  assert.equal(by('rc-01').status, 'blocked');
  assert.equal(by('rc-02').status, 'blocked');
  const done = parse(t.replace(L('PS-08'), L('PS-08', 'x')));
  assert.equal(done.tasks.find(x => x.label === 'rc-01').status, 'ready');
  assert.equal(done.tasks.find(x => x.label === 'rc-02').status, 'ready');
});

test('"Sprint S5" is used when only it exists; "Sprint 5" wins when both do', async () => {
  const { parse } = await model();
  const only = parse(['## Sprint RC: a', L('S5-01'), '', '## Sprint S5: b', L('S5-02')].join('\n'));
  assert.equal(only.tasks[0].group, 'Sprint S5');
  const both = parse(['## Sprint RC: a', L('S5-01'), '', '## Sprint S5: b', '', '## Sprint 5: c'].join('\n'));
  assert.equal(both.tasks[0].group, 'Sprint 5');
});

test('addTaskLine into a sprint whose tasks were all moved out stays under its heading', async () => {
  const { addTaskLine, parse } = await model();
  const t = ['## Sprint RC: a', L('PS-01'), L('PS-02'), '', '## Sprint PS: b', L('RC-01'), '', '## Backlog', L('B-1')].join('\n');
  const r = addTaskLine(t, { group: 'Sprint RC', title: 'New', owner: 'qa' });
  assert.equal(r.ok, true);
  assert.equal(r.line, 4);
  assert.match(r.raw, /RC-02 New/);
  assert.equal(parse(r.text).tasks.find(x => x.line === 4).group, 'Sprint RC');
});

test('the real board puts PS-09 and PS-10 in Sprint PS', async () => {
  const file = 'C:/Users/bdhna/Desktop/DEV/apex-laravel/.bdh-stack/tasks.md';
  if (!fs.existsSync(file)) return;
  const { parse, nextLabel } = await model();
  const b = parse(fs.readFileSync(file, 'utf8'));
  const ps = b.groups.find(g => g.name === 'Sprint PS');
  const labels = ps.tasks.map(x => x.label);
  assert.ok(labels.includes('ps-09') && labels.includes('ps-10'));
  assert.equal(labels.length, new Set(labels).size);
  assert.equal(nextLabel(ps.name, ps.tasks), 'PS-11');
  assert.equal(b.tasks.length, new Set(b.groups.flatMap(g => g.tasks)).size);
});
