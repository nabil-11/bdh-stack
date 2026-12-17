'use strict';
// A labelled task belongs to the sprint its label names, wherever it is written:
// "PS-09" under "## Sprint RC" is a task of "Sprint PS" for display, runs and the next label.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const model = () => import(pathToFileURL(path.join(SCRIPTS, 'board-model.js')).href);

const L = (label, mark = ' ') => `- [${mark}] ${label} Do it — owner: backend — evidence: x — blocked by: nothing`;
const BOARD = [
  '# Board',
  '',
  '## Sprint RC: Real talk',
  L('RC-01', 'x'),
  L('PS-09', 'x'),
  L('S5-03'),
  '',
  '## Sprint PS: Path',
  L('PS-01', 'x'),
  L('PS-08', 'x'),
  '',
  '## Sprint 5: Five',
  L('S5-01', 'x'),
  '',
  '## Backlog',
  L('PS-10', 'x'),
  '- [ ] A loose idea — owner: ceo — blocked by: nothing',
  '',
].join('\n');

test('a letter-code label moves to its sprint, from another sprint and from the backlog', async () => {
  const { parse } = await model();
  const b = parse(BOARD);
  const by = l => b.tasks.find(t => t.label === l);
  assert.equal(by('ps-09').group, 'Sprint PS');
  assert.equal(by('ps-10').group, 'Sprint PS');
  assert.equal(by('rc-01').group, 'Sprint RC');
  const ps = b.groups.find(g => g.name === 'Sprint PS');
  assert.deepEqual(ps.tasks.map(t => t.label), ['ps-09', 'ps-01', 'ps-08', 'ps-10']);
  assert.equal(ps.tasks.every(t => t.status === 'done'), true);
  assert.deepEqual(b.groups.find(g => g.name === 'Sprint RC').tasks.map(t => t.label), ['rc-01']);
  assert.equal(b.groups.find(g => g.name === 'Backlog').tasks.length, 1);
  // The group lists and the flat list hold the same task objects, and lines stay physical.
  assert.equal(b.tasks.length, 8);
  assert.equal(by('ps-09').line, 5);
});

test('a numeric sprint label moves to "Sprint N"', async () => {
  const { parse } = await model();
  const b = parse(BOARD);
  assert.equal(b.tasks.find(t => t.label === 's5-03').group, 'Sprint 5');
  assert.deepEqual(b.groups.find(g => g.name === 'Sprint 5').tasks.map(t => t.label), ['s5-03', 's5-01']);
});

test('no matching sprint on the board: the task stays where it is', async () => {
  const { parse } = await model();
  const text = ['## Sprint RC: x', L('PS-09'), L('S7-01'), L('T4'), '', '## Backlog', L('XX-01')].join('\n');
  const b = parse(text);
  assert.deepEqual(b.tasks.map(t => t.group), ['Sprint RC', 'Sprint RC', 'Sprint RC', 'Backlog']);
  // A task that already sits in its own sprint does not move either.
  assert.deepEqual(parse(BOARD).tasks.filter(t => t.group === 'Sprint RC').map(t => t.label), ['rc-01']);
});

test('addTaskLine inserts after the last task line physically under the heading', async () => {
  const { addTaskLine, parse } = await model();
  // Into Sprint RC: PS-09 is regrouped away, S5-03 too; the last RC-labelled line is not the last line there.
  const rc = addTaskLine(BOARD, { group: 'Sprint RC', title: 'Next thing', owner: 'qa' });
  assert.equal(rc.ok, true);
  assert.equal(rc.line, 7);
  assert.match(rc.raw, /^- \[ \] RC-02 Next thing/);
  assert.equal(parse(rc.text).tasks.find(t => t.line === 7).group, 'Sprint RC');
  // Into Sprint PS: after PS-08 (line 10), not after the PS tasks that live under other headings.
  const ps = addTaskLine(BOARD, { group: 'Sprint PS', title: 'Later', owner: 'qa' });
  assert.equal(ps.ok, true);
  assert.equal(ps.line, 11);
  assert.match(ps.raw, /^- \[ \] PS-11 Later/);
  assert.equal(parse(ps.text).tasks.find(t => t.line === 11).group, 'Sprint PS');
  // Only the one line was added.
  assert.equal(ps.text.split('\n').length, BOARD.split('\n').length + 1);
  // A sprint whose only tasks live elsewhere gets the line under its own heading.
  const text = ['## Sprint RC: x', L('PS-09'), '', '## Sprint PS: y', '', '## Backlog', L('B-1')].join('\n');
  const only = addTaskLine(text, { group: 'Sprint PS', title: 'First', owner: 'qa' });
  assert.equal(only.ok, true);
  assert.equal(only.line, 6);
  assert.match(only.raw, /^- \[ \] PS-10 First/);
});

test('nextLabel counts a task moved into the group', async () => {
  const { parse, nextLabel } = await model();
  const ps = parse(BOARD).groups.find(g => g.name === 'Sprint PS');
  assert.equal(nextLabel(ps.name, ps.tasks), 'PS-11');
  const five = parse(BOARD).groups.find(g => g.name === 'Sprint 5');
  assert.equal(nextLabel(five.name, five.tasks), 'S5-04');
});

test('edit, mark and delete use the task own line, and the board diff follows the regroup', async () => {
  const { parse, setTaskStatus, deleteTaskLine, diffBoard } = await model();
  const t = parse(BOARD).tasks.find(x => x.label === 's5-03');
  const done = setTaskStatus(BOARD, t.line, t.rev, 'done');
  assert.equal(done.ok, true);
  assert.equal(done.text, BOARD.replace(L('S5-03'), L('S5-03', 'x')));
  const gone = deleteTaskLine(BOARD, t.line, t.rev);
  assert.equal(gone.ok, true);
  assert.equal(parse(gone.text).tasks.length, 7);
  // Finishing the last open task of Sprint 5 (where S5-03 now counts) ends that sprint, once.
  const ev = diffBoard(parse(BOARD), parse(done.text));
  assert.deepEqual(ev.filter(e => e.kind === 'sprint-done').map(e => e.group), ['Sprint 5']);
  assert.equal(ev.find(e => e.kind === 'sprint-done').total, 2);
});
