'use strict';
// Changing the board file: the pure edit, delete and restore of board-model.js, and
// a short pass through the /task/* routes of planet.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const model = () => import(pathToFileURL(path.join(SCRIPTS, 'board-model.js')).href);
const planet = () => import(pathToFileURL(path.join(SCRIPTS, 'planet.js')).href);

const BOARD = '## Sprint 1: Go\r\n- [~] S1-01 Build it — owner: backend — evidence: `a.js:1` — blocked by: nothing\r\n- [ ] S1-02 Test it — owner: qa — blocked by: S1-01\r\n';

test('tasks carry line, rev and evidence', async () => {
  const { parse, lineRev } = await model();
  const [a, b] = parse('\uFEFF' + BOARD).tasks;
  assert.deepEqual([a.line, b.line], [2, 3]);
  assert.equal(a.evidence, '`a.js:1`');
  assert.equal(b.evidence, '');
  assert.equal(a.rev, lineRev(BOARD.split('\r\n')[1]));
  assert.match(a.rev, /^[0-9a-f]{8}$/);
});

test('edit changes the title and owner only, and keeps CRLF and the BOM', async () => {
  const { parse, editTaskLine } = await model();
  const text = '\uFEFF' + BOARD;
  const t = parse(text).tasks[0];
  const r = editTaskLine(text, t.line, t.rev, { title: 'Build it well', owner: 'designer' });
  assert.equal(r.ok, true);
  assert.equal(r.text, text.replace('Build it — owner: backend', 'Build it well — owner: designer'));
  const again = parse(r.text).tasks[0];
  assert.deepEqual([again.title, again.owner, again.evidence, again.doing], ['S1-01 Build it well', 'designer', '`a.js:1`', true]);
});

test('edit adds a missing owner and refuses bad input', async () => {
  const { parse, editTaskLine } = await model();
  const t = parse('- [ ] Plain task\n').tasks[0];
  assert.equal(editTaskLine('- [ ] Plain task\n', t.line, t.rev, { owner: 'qa' }).text, '- [ ] Plain task — owner: qa\n');
  const e = (c, text = BOARD, n = 0) => editTaskLine(text, parse(text).tasks[n].line, parse(text).tasks[n].rev, c);
  assert.equal(e({ title: 'x — owner: ceo' }).error, 'bad-title');
  assert.equal(e({ title: 'two\nlines' }).error, 'bad-title');
  assert.equal(e({ title: '' }).error, 'bad-title');
  assert.equal(e({ title: 'x'.repeat(201) }).error, 'bad-title');
  assert.equal(e({ owner: 'Bad Owner' }).error, 'bad-owner');
  assert.equal(e({}).error, 'bad-body');
  assert.equal(editTaskLine(BOARD, 2, '00000000', { title: 'x' }).error, 'changed');
  assert.equal(editTaskLine(BOARD, 1, '00000000', { title: 'x' }).error, 'no-task');
  assert.equal(editTaskLine(BOARD, 99, '00000000', { title: 'x' }).error, 'no-task');
});

test('delete, then restore, gives the file back byte for byte', async () => {
  const { parse, deleteTaskLine, restoreTaskLine } = await model();
  for (const text of [BOARD, BOARD.slice(0, -2), '\uFEFF' + BOARD.replace(/\r\n/g, '\n')]) {
    for (const t of parse(text).tasks) {
      const d = deleteTaskLine(text, t.line, t.rev);
      assert.equal(d.ok, true);
      assert.equal(parse(d.text).tasks.length, 1);
      assert.equal(restoreTaskLine(d.text, t.line, d.raw).text, text);
    }
  }
  const d = deleteTaskLine(BOARD, 2, parse(BOARD).tasks[0].rev);
  assert.deepEqual(d.removed, { label: 's1-01', title: 'S1-01 Build it' });
  assert.deepEqual(d.dangling, ['s1-02']);
  assert.equal(restoreTaskLine(BOARD, 1, '- not a task').error, 'bad-body');
  assert.equal(restoreTaskLine(BOARD, 1, '- [ ] a\nb').error, 'bad-body');
});

test('archive entries are added under Deleted and taken out again', async () => {
  const { addDeleted, removeDeleted } = await model();
  const raw = '- [ ] S1-02 Test it — owner: qa';
  const made = addDeleted('', raw, '2026-12-16');
  assert.equal(made, `# Team board archive\n\n## Deleted\n\n${raw} — deleted: 2026-12-16\n`);
  const more = addDeleted('# A\n\n## Sprint 1\n- x\n\n## Deleted\n\n- [ ] old — deleted: 2026-01-01\n\n## Later\ntext\n', raw, '2026-12-16');
  assert.match(more, /old — deleted: 2026-01-01\n- \[ \] S1-02 Test it — owner: qa — deleted: 2026-12-16\n\n## Later/);
  assert.equal(removeDeleted(made, raw), '# Team board archive\n\n## Deleted\n\n');
  assert.equal(removeDeleted('# A\n', raw), null);
});

test('the /task routes guard, edit, delete and restore', async () => {
  const { makeServer } = await planet();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-'));
  fs.mkdirSync(path.join(dir, '.bdh-stack'));
  const file = path.join(dir, '.bdh-stack', 'tasks.md');
  fs.writeFileSync(file, BOARD);
  const key = 'k'.repeat(20);
  const server = makeServer(dir, { readKey: key });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, body, headers = { 'x-planet-key': key, 'x-planet-write': '1' }) =>
    fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  try {
    const board = await (await fetch(base + '/board.json', { headers: { 'x-planet-key': key } })).json();
    assert.equal(board.writable, true);
    const [a] = board.tasks;
    assert.equal((await post('/task/edit', { line: a.line, rev: a.rev, title: 'x' }, {})).status, 403);
    assert.equal((await post('/task/edit', { line: a.line, rev: a.rev, title: 'x' }, { 'x-planet-key': key })).status, 403);
    assert.equal((await fetch(base + '/task/edit', { method: 'OPTIONS' })).headers.get('access-control-allow-origin'), null);
    const big = await post('/task/edit', { line: 2, rev: a.rev, title: 'x'.repeat(20000) });
    assert.equal(big.status, 413);
    const ok = await post('/task/edit', { line: a.line, rev: a.rev, title: 'Build it well' });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).task.title, 'S1-01 Build it well');
    assert.equal(fs.readFileSync(file, 'utf8'), BOARD.replace('Build it —', 'Build it well —'));
    assert.equal((await post('/task/edit', { line: a.line, rev: a.rev, title: 'again' })).status, 409);
    assert.deepEqual(fs.readdirSync(path.join(dir, '.bdh-stack')), ['tasks.md']);
    const now = (await (await fetch(base + '/board.json', { headers: { 'x-planet-key': key } })).json()).tasks[1];
    const del = await (await post('/task/delete', { line: now.line, rev: now.rev })).json();
    assert.equal(del.ok, true);
    assert.match(fs.readFileSync(path.join(dir, '.bdh-stack', 'archive.md'), 'utf8'), /## Deleted[\s\S]*S1-02 Test it/);
    assert.equal((await post('/task/restore', { line: now.line, raw: del.raw })).status, 200);
    assert.equal(fs.readFileSync(file, 'utf8'), BOARD.replace('Build it —', 'Build it well —'));
    assert.doesNotMatch(fs.readFileSync(path.join(dir, '.bdh-stack', 'archive.md'), 'utf8'), /S1-02/);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('with no read key the routes say read-only', async () => {
  const { makeServer } = await planet();
  const server = makeServer(__dirname, {});
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/task/delete`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: 'read-only' });
  } finally {
    server.close();
  }
});

test('restore only brings back a line that archive.md holds under Deleted', async () => {
  const { makeServer } = await planet();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-'));
  fs.mkdirSync(path.join(dir, '.bdh-stack'));
  const file = path.join(dir, '.bdh-stack', 'tasks.md');
  fs.writeFileSync(file, BOARD);
  const key = 'k'.repeat(20);
  const server = makeServer(dir, { readKey: key });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const post = (p, body) =>
    fetch(`http://127.0.0.1:${server.address().port}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-planet-key': key, 'x-planet-write': '1' }, body: JSON.stringify(body) });
  try {
    assert.equal((await post('/task/restore', { line: 2, raw: '- [x] S9-99 Injected — owner: ceo' })).status, 404);
    fs.writeFileSync(path.join(dir, '.bdh-stack', 'archive.md'), '# A\r\n\r\n## Deleted\r\n\r\n- [ ] S9-98 Real — deleted: 2026-12-16\r\n');
    assert.equal((await post('/task/restore', { line: 2, raw: '- [x] S9-99 Injected' })).status, 404);
    assert.equal(fs.readFileSync(file, 'utf8'), BOARD);
    assert.equal((await post('/task/restore', { line: 2, raw: '- [ ] S9-98 Real' })).status, 200);
    assert.match(fs.readFileSync(file, 'utf8'), /\r\n- \[ \] S9-98 Real\r\n- \[~\] S1-01/);
    assert.equal(fs.readFileSync(path.join(dir, '.bdh-stack', 'archive.md'), 'utf8'), '# A\r\n\r\n## Deleted\r\n\r\n');
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
