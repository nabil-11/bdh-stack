'use strict';
// Sprint 5 edges on the planet routes: [~] tasks, CRLF boards, empty sprint groups.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const KEY = 'k'.repeat(20);
const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const BOARD = '# B\r\n\r\n## Sprint 4: Old\r\n- [x] S4-07 Old — owner: qa — blocked by: nothing\r\n\r\n## Sprint 5: Now\r\n- [~] S5-01 Busy — owner: qa — blocked by: nothing\r\n- [ ] S5-02 Next — owner: qa — blocked by: S5-01\r\n\r\n## Sprint 6: Empty\r\n\r\n## Backlog\r\n';

async function setup() {
  const { makeServer } = await import(pathToFileURL(path.join(SCRIPTS, 'planet.js')).href);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-e-'));
  fs.mkdirSync(path.join(dir, '.bdh-stack'));
  const file = path.join(dir, '.bdh-stack', 'tasks.md');
  fs.writeFileSync(file, BOARD);
  const server = makeServer(dir, { readKey: KEY, token: 't'.repeat(20) });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'x-planet-key': KEY, 'x-planet-write': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const board = async () => (await fetch(base + '/board.json', { headers: { 'x-planet-key': KEY } })).json();
  return { post, board, file, done: () => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('/task/status on a [~] task: done, todo and doing again; CRLF kept', async () => {
  const s = await setup();
  try {
    let b = await s.board();
    let t = b.tasks.find(x => x.label === 's5-01');
    assert.equal(t.doing, true);
    let r = await s.post('/task/status', { line: t.line, rev: t.rev, status: 'done' });
    assert.equal(r.status, 200);
    assert.equal(fs.readFileSync(s.file, 'utf8'), BOARD.replace('[~] S5-01', '[x] S5-01'));
    t = (await r.json()).task;
    r = await s.post('/task/status', { line: t.line, rev: t.rev, status: 'todo' });
    assert.equal(fs.readFileSync(s.file, 'utf8'), BOARD.replace('[~] S5-01', '[ ] S5-01'));
    t = (await r.json()).task;
    r = await s.post('/task/status', { line: t.line, rev: t.rev, status: 'doing' });
    assert.equal(fs.readFileSync(s.file, 'utf8'), BOARD);
    // doing -> doing is a harmless no-op
    t = (await r.json()).task;
    assert.equal((await s.post('/task/status', { line: t.line, rev: t.rev, status: 'doing' })).status, 200);
    assert.equal(fs.readFileSync(s.file, 'utf8'), BOARD);
  } finally { s.done(); }
});

test('/task/add numbers per sprint on a CRLF board, including an empty sprint', async () => {
  const s = await setup();
  try {
    let r = await s.post('/task/add', { group: 'Sprint 5', title: 'Three', owner: 'qa' });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).task.label, 's5-03');
    r = await s.post('/task/add', { group: 'Sprint 6', title: 'First', owner: 'qa' });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).task.label, 's6-01');
    r = await s.post('/task/add', { group: 'Sprint 6', title: 'Second', owner: 'qa' });
    assert.equal((await r.json()).task.label, 's6-02');
    const text = fs.readFileSync(s.file, 'utf8');
    assert.equal(text.replace(/\r\n/g, '').includes('\n'), false, 'no bare LF added');
    assert.equal((text.match(/\r\n/g) || []).length, BOARD.split('\r\n').length - 1 + 3);
    const b = await s.board();
    assert.deepEqual(b.tasks.filter(x => x.group === 'Sprint 6').map(x => x.label), ['s6-01', 's6-02']);
    assert.ok(b.groups.some(g => g.name === 'Sprint 6'));
  } finally { s.done(); }
});
