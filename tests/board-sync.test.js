'use strict';
// Board sync: boardMoves / applyBoardMoves / boardSyncOn in scripts/stats-model.js.
// A task's mark follows its agent: started → [~], completed → [x].
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const model = () => import(pathToFileURL(path.join(SCRIPTS, 'stats-model.js')).href);

const BOARD = [
  '# Team board',
  '',
  '## Sprint RC: real conversation',
  '- [~] RC-01 Backend move pick — owner: backend — evidence: a.php:1 — blocked by: nothing',
  '- [~] RC-02 Talk layout and mobile fixes — owner: designer — evidence: b.tsx:2 — blocked by: nothing',
  '- [ ] RC-03 Talk UX chips — owner: designer — evidence: c.tsx:3 — blocked by: RC-02',
  '- [ ] RC-04 QA review — owner: qa — evidence: d.ts:4 — blocked by: RC-03',
  '- [x] RC-00 Audit — owner: designer — evidence: e.md:5 — blocked by: nothing',
  '',
].join('\r\n');

const run = (id, type, description, status) => ({
  id, type: `bdh-stack:${type}`, role: type, description, model: null, effort: null, status,
  startTime: 1, endTime: status === 'running' ? null : 2, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  costUsd: null, taskId: null, lastSeen: 2,
});
const by = list => Object.fromEntries(list.map(r => [r.id, r]));
const marks = text => text.split(/\r\n/).filter(l => /^- \[/.test(l)).map(l => l.slice(3, 4) + l.slice(6, 11));

test('a completed run ticks its working task done, and nothing else changes', async () => {
  const { boardMoves, applyBoardMoves } = await model();
  const prev = by([run('a', 'designer', 'RC-02 Talk layout fixes', 'running')]);
  const next = by([run('a', 'designer', 'RC-02 Talk layout fixes', 'completed')]);
  const moves = boardMoves(prev, next, BOARD);
  assert.deepStrictEqual(moves.map(m => [m.label, m.status]), [['rc-02', 'done']]);
  const r = applyBoardMoves(BOARD, moves);
  assert.deepStrictEqual(marks(r.text), ['~RC-01', 'xRC-02', ' RC-03', ' RC-04', 'xRC-00']);
  // every other byte stays: CRLF endings, the other lines
  assert.strictEqual(r.text, BOARD.replace('- [~] RC-02', '- [x] RC-02'));
});

test('a run that starts marks a ready task working', async () => {
  const { boardMoves, applyBoardMoves } = await model();
  const next = by([run('b', 'designer', 'RC-03 Talk UX chips', 'running')]);
  const r = applyBoardMoves(BOARD, boardMoves({}, next, BOARD));
  assert.deepStrictEqual(marks(r.text).slice(2, 3), ['~RC-03']);
});

test('only a change moves a mark: an old completed run never reticks a reopened task', async () => {
  const { boardMoves } = await model();
  const done = by([run('a', 'designer', 'RC-02 Talk layout fixes', 'completed')]);
  assert.deepStrictEqual(boardMoves(done, done, BOARD), []);
});

test('a failed or stopped run moves nothing', async () => {
  const { boardMoves } = await model();
  const prev = by([run('a', 'designer', 'RC-02 layout', 'running')]);
  for (const st of ['failed', 'killed']) assert.deepStrictEqual(boardMoves(prev, by([run('a', 'designer', 'RC-02 layout', st)]), BOARD), []);
});

test("a reviewer's run does not tick another owner's task", async () => {
  const { boardMoves } = await model();
  const prev = by([run('q', 'qa', 'RC-02 review', 'running')]);
  assert.deepStrictEqual(boardMoves(prev, by([run('q', 'qa', 'RC-02 review', 'completed')]), BOARD), []);
  // a specialist (maker) may do any role's task
  const m = by([run('m', 'maker', 'RC-02 layout', 'completed')]);
  assert.strictEqual(boardMoves(by([run('m', 'maker', 'RC-02 layout', 'running')]), m, BOARD).length, 1);
});

test('another run still going on the task keeps it working', async () => {
  const { boardMoves } = await model();
  const prev = by([run('a', 'designer', 'RC-02 layout', 'running'), run('b', 'designer', 'RC-02 mobile', 'running')]);
  const next = by([run('a', 'designer', 'RC-02 layout', 'completed'), run('b', 'designer', 'RC-02 mobile', 'running')]);
  assert.deepStrictEqual(boardMoves(prev, next, BOARD), []);
});

test('a shared run ticks every task it names, a range included', async () => {
  const { boardMoves } = await model();
  const prev = by([run('s', 'general-purpose', 'RC-01..RC-02 server and layout', 'running')]);
  const next = by([run('s', 'general-purpose', 'RC-01..RC-02 server and layout', 'completed')]);
  assert.deepStrictEqual(boardMoves(prev, next, BOARD).map(m => m.label), ['rc-01', 'rc-02']);
});

test('sprint runs, unnamed runs, done tasks and history runs are left alone', async () => {
  const { boardMoves } = await model();
  const cases = [
    ['team-lead', 'RC plan: split sprint into tasks'],
    ['designer', 'something unrelated'],
    ['designer', 'RC-00 audit again'],
  ];
  for (const [t, d] of cases) assert.deepStrictEqual(boardMoves(by([run('x', t, d, 'running')]), by([run('x', t, d, 'completed')]), BOARD), [], d);
  const h = { ...run('h', 'designer', 'RC-02 layout', 'completed'), source: 'history' };
  assert.deepStrictEqual(boardMoves({}, by([h]), BOARD), []);
});

test('a line edited since it was read is not overwritten', async () => {
  const { boardMoves, applyBoardMoves } = await model();
  const moves = boardMoves(by([run('a', 'designer', 'RC-02 x', 'running')]), by([run('a', 'designer', 'RC-02 x', 'completed')]), BOARD);
  const edited = BOARD.replace('RC-02 Talk layout', 'RC-02 Talk layout v2');
  const r = applyBoardMoves(edited, moves);
  assert.strictEqual(r.text, edited);
  assert.deepStrictEqual(r.moves, []);
});

test('bad input never throws', async () => {
  const { boardMoves } = await model();
  assert.deepStrictEqual(boardMoves(null, null, ''), []);
  assert.deepStrictEqual(boardMoves({}, { a: run('a', 'designer', 'RC-02', 'completed') }, null), []);
});

test('Board sync: off in project.md, or BDH_BOARD_SYNC=0, turns it off', async () => {
  const { boardSyncOn, boardSyncOffLine } = await model();
  assert.strictEqual(boardSyncOn('# P\nConcept: x', undefined), true);
  assert.strictEqual(boardSyncOffLine('# P\n- Board sync: off\n'), 2);
  assert.strictEqual(boardSyncOn('```\nBoard sync: off\n```', ''), true);
  assert.strictEqual(boardSyncOn('', '0'), false);
  assert.strictEqual(boardSyncOn('', 'off'), false);
});
