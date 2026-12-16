'use strict';
// Sprint 5: set a task's status, add a task, ETag/304, and the one-time link codes:
// the pure functions of board-model.js and the routes of planet.js on a temporary board.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const model = () => import(pathToFileURL(path.join(SCRIPTS, 'board-model.js')).href);
const planet = () => import(pathToFileURL(path.join(SCRIPTS, 'planet.js')).href);

const KEY = 'k'.repeat(20);
const TOKEN = 't'.repeat(20);
const BOARD =
  '# Board\r\nUpdated: today\r\n\r\n## Sprint 1: Go\r\n- [x] S1-01 One — owner: backend — blocked by: nothing\r\n- [ ] S1-09 Nine — owner: qa — blocked by: S1-01\r\n\r\n## Sprint 2: Next\r\n\r\n## Backlog\r\n- [ ] A loose idea — owner: ceo — blocked by: nothing\r\n- [ ] Another — owner: ceo — blocked by: nothing\r\n\r\n## Notes\r\nSome words.\r\n';

test('setTaskStatus: todo, doing and done change only the mark', async () => {
  const { parse, setTaskStatus } = await model();
  const t = parse(BOARD).tasks[1];
  const doing = setTaskStatus(BOARD, t.line, t.rev, 'doing');
  assert.equal(doing.ok, true);
  assert.equal(doing.text, BOARD.replace('[ ] S1-09', '[~] S1-09'));
  const done = setTaskStatus(doing.text, t.line, parse(doing.text).tasks[1].rev, 'done');
  assert.equal(done.text, BOARD.replace('[ ] S1-09', '[x] S1-09'));
  const back = setTaskStatus(done.text, t.line, parse(done.text).tasks[1].rev, 'todo');
  assert.equal(back.text, BOARD);
});

test('setTaskStatus: same mark is no change, [X] stays for done, bad input is refused', async () => {
  const { parse, setTaskStatus } = await model();
  const text = '## S\n- [X] T1 a — owner: qa — blocked by: nothing\n';
  const t = parse(text).tasks[0];
  assert.equal(setTaskStatus(text, 2, t.rev, 'done').text, text);
  assert.equal(setTaskStatus(text, 2, t.rev, 'todo').text, text.replace('[X]', '[ ]'));
  for (const s of ['finished', '', 'toString', 1, null, undefined]) assert.deepEqual(setTaskStatus(text, 2, t.rev, s), { ok: false, error: 'bad-status' });
  assert.equal(setTaskStatus(text, 2, '00000000', 'doing').error, 'changed');
  assert.equal(setTaskStatus(text, 9, t.rev, 'doing').error, 'no-task');
  assert.equal(setTaskStatus(text, 1, t.rev, 'doing').error, 'no-task');
  assert.equal(setTaskStatus(text, 'x', t.rev, 'doing').error, 'bad-body');
});

test('nextLabel: the highest SN label plus one, two digits; none outside a sprint', async () => {
  const { nextLabel } = await model();
  assert.equal(nextLabel('Sprint 5', [{ label: 's5-04' }, { label: 's5-10' }, { label: 's4-99' }, { label: '' }]), 'S5-11');
  assert.equal(nextLabel('Sprint 5', []), 'S5-01');
  assert.equal(nextLabel('Sprint 3', [{ label: 's3-02b' }]), 'S3-03');
  assert.equal(nextLabel('Sprint 3', [{ label: 's3-99' }]), 'S3-100');
  assert.equal(nextLabel('Backlog', [{ label: 's1-01' }]), '');
  assert.equal(nextLabel('Notes', []), '');
});

test('addTaskLine: after the last task of a sprint, with the next label and CRLF kept', async () => {
  const { parse, addTaskLine } = await model();
  const r = addTaskLine(BOARD, { group: 'Sprint 1', title: 'Ten', owner: 'backend', blockedBy: 'S1-09' });
  assert.equal(r.ok, true);
  const line = '- [ ] S1-10 Ten — owner: backend — evidence: added in the planet window — blocked by: S1-09';
  assert.equal(r.raw, line);
  assert.equal(r.text, BOARD.replace('\r\n\r\n## Sprint 2', `\r\n${line}\r\n\r\n## Sprint 2`));
  const t = parse(r.text).tasks.find(x => x.line === r.line);
  assert.deepEqual([t.label, t.title, t.owner, t.group, t.status, t.evidence, t.blockedBy], ['s1-10', 'S1-10 Ten', 'backend', 'Sprint 1', 'blocked', 'added in the planet window', 'S1-09']);
});

test('addTaskLine: an empty sprint, the backlog (no label), and a last group with prose', async () => {
  const { parse, addTaskLine } = await model();
  const empty = addTaskLine(BOARD, { group: 'Sprint 2', title: 'First', owner: 'qa' });
  assert.equal(empty.ok, true);
  const first = parse(empty.text).tasks.find(x => x.line === empty.line);
  assert.deepEqual([first.label, first.group, first.blockedBy, first.status], ['s2-01', 'Sprint 2', 'nothing', 'ready']);
  assert.ok(empty.text.includes('## Sprint 2: Next\r\n\r\n- [ ] S2-01 First'), 'after the blank line under the heading');
  const back = addTaskLine(BOARD, { group: 'Backlog', title: 'Later', owner: 'ceo', blockedBy: '  ' });
  assert.equal(back.raw, '- [ ] Later — owner: ceo — evidence: added in the planet window — blocked by: nothing');
  const lines = back.text.split('\r\n');
  assert.equal(lines[back.line - 1], back.raw);
  assert.equal(lines[back.line - 2].startsWith('- [ ] Another'), true);
  assert.equal(parse(back.text).tasks.find(x => x.line === back.line).group, 'Backlog');
  assert.equal(addTaskLine(BOARD, { group: 'Notes', title: 'In notes', owner: 'qa' }).ok, true);
});

test('addTaskLine: a file without a final line ending, and LF files', async () => {
  const { addTaskLine } = await model();
  const bare = '## Backlog\n- [ ] a — owner: qa — blocked by: nothing';
  const r = addTaskLine(bare, { group: 'Backlog', title: 'b', owner: 'qa' });
  assert.equal(r.text, `${bare}\n${r.raw}`);
});

test('addTaskLine: refuses what edit refuses, and an unknown group', async () => {
  const { addTaskLine } = await model();
  const ok = { group: 'Backlog', title: 'x', owner: 'qa' };
  const cases = [
    [{ title: 'two\nlines' }, 'bad-title'], [{ title: 'x — owner: ceo' }, 'bad-title'], [{ title: 'x'.repeat(201) }, 'bad-title'], [{ title: ' ' }, 'bad-title'], [{ title: 3 }, 'bad-title'],
    [{ title: 'S5-01 dup' }, 'bad-title'], [{ title: ' S12-3 dup' }, 'bad-title'], [{ group: 'Sprint 1', title: 'S1-01 dup' }, 'bad-title'], [{ group: 'Sprint 1', title: 'S9-01 other' }, 'bad-title'],
    [{ owner: 'Bad Owner' }, 'bad-owner'], [{ owner: '' }, 'bad-owner'], [{ owner: undefined }, 'bad-owner'],
    [{ blockedBy: 'a\nb' }, 'bad-blocked'], [{ blockedBy: 'x'.repeat(121) }, 'bad-blocked'], [{ blockedBy: 'y — evidence: z' }, 'bad-blocked'], [{ blockedBy: 5 }, 'bad-blocked'],
    [{ group: 'Nope' }, 'no-group'], [{ group: 'sprint 1' }, 'no-group'], [{ group: 7 }, 'bad-body'], [{ group: undefined }, 'bad-body'],
  ];
  for (const [c, error] of cases) assert.deepEqual(addTaskLine(BOARD, { ...ok, ...c }), { ok: false, error }, JSON.stringify(c));
  assert.equal(addTaskLine(BOARD, { ...ok, blockedBy: 'x'.repeat(120) }).ok, true);
  // Ordinary titles that start like a label are fine, unless the board already has that label.
  for (const title of ['MP3 player', 'Q4 plan', 'T2 fix', '#5 bug']) assert.equal(addTaskLine(BOARD, { ...ok, title }).ok, true, title);
  const withT = '## Backlog\n- [ ] T2 first — owner: qa — blocked by: nothing\n';
  assert.deepEqual(addTaskLine(withT, { ...ok, title: 'T2 again' }), { ok: false, error: 'bad-title' });
  assert.deepEqual(addTaskLine(withT, { ...ok, title: 't2 again' }), { ok: false, error: 'bad-title' });
  assert.equal(addTaskLine(withT, { ...ok, title: 'T3 new' }).ok, true);
  assert.equal(addTaskLine(BOARD, null).ok, false);
});

async function setup(opts = { readKey: KEY, token: TOKEN }, text = BOARD) {
  const { makeServer } = await planet();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-a-'));
  fs.mkdirSync(path.join(dir, '.bdh-stack'));
  const file = path.join(dir, '.bdh-stack', 'tasks.md');
  fs.writeFileSync(file, text);
  const server = makeServer(dir, opts);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, body, headers = {}) =>
    fetch(base + p, { method: 'POST', headers: { 'x-planet-key': KEY, 'x-planet-write': '1', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const get = (p, headers = {}) => fetch(base + p, { headers: { 'x-planet-key': KEY, ...headers } });
  const board = async () => (await get('/board.json')).json();
  return { server, dir, file, base, post, get, board, read: () => fs.readFileSync(file, 'utf8'), done: () => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('POST /task/status changes the mark and answers the task', async () => {
  const s = await setup();
  try {
    const t = (await s.board()).tasks[1];
    const r = await s.post('/task/status', { line: t.line, rev: t.rev, status: 'doing' });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.ok, true);
    assert.equal(body.task.doing, true);
    assert.equal(s.read(), BOARD.replace('[ ] S1-09', '[~] S1-09'));
    assert.equal((await s.post('/task/status', { line: t.line, rev: t.rev, status: 'done' })).status, 409, 'old rev');
    assert.equal((await s.post('/task/status', { line: t.line, rev: body.task.rev, status: 'finished' })).status, 400);
    assert.deepEqual(await (await s.post('/task/status', { line: t.line, rev: body.task.rev, status: 'finished' })).json(), { error: 'bad-status' });
    assert.equal((await s.post('/task/status', { line: 99, rev: t.rev, status: 'done' })).status, 404);
    assert.equal((await s.post('/task/status', { line: t.line, rev: body.task.rev, status: 'done' }, { 'x-planet-key': 'z'.repeat(20) })).status, 403);
    assert.equal((await s.post('/task/status', { line: t.line, rev: body.task.rev, status: 'done' }, { 'x-planet-write': '' })).status, 403);
  } finally { s.done(); }
});

test('POST /task/add appends to a group and board.json lists the groups', async () => {
  const s = await setup();
  try {
    const b = await s.board();
    assert.deepEqual(b.groups.map(g => [g.name, g.kind, g.next]), [['Sprint 1', 'sprint', 'S1-10'], ['Sprint 2', 'sprint', 'S2-01'], ['Backlog', 'backlog', ''], ['Notes', 'other', '']]);
    assert.ok(b.groups.every(g => !('tasks' in g)));
    const r = await s.post('/task/add', { group: 'Sprint 1', title: 'Ten', owner: 'backend' });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.task.label, 's1-10');
    assert.equal(body.task.group, 'Sprint 1');
    assert.ok(s.read().includes('- [ ] S1-10 Ten — owner: backend — evidence: added in the planet window — blocked by: nothing\r\n\r\n## Sprint 2'));
    assert.equal((await s.board()).groups[0].next, 'S1-11');
    const miss = await s.post('/task/add', { group: 'Sprint 9', title: 'x', owner: 'qa' });
    assert.deepEqual([miss.status, await miss.json()], [404, { error: 'no-group' }]);
    assert.equal((await s.post('/task/add', { group: 'Backlog', title: 'x', owner: 'Q A' })).status, 400);
    assert.equal((await s.post('/task/add', { group: 'Backlog', title: 'x', owner: 'qa', blockedBy: 'a\nb' })).status, 400);
    assert.equal((await s.post('/task/add', { group: 'Backlog', title: 'x', owner: 'qa' }, { 'x-planet-key': 'z'.repeat(20) })).status, 403);
  } finally { s.done(); }
});

test('/task/add on a project with no board is 404 no-group', async () => {
  const s = await setup();
  try {
    fs.rmSync(s.file);
    const r = await s.post('/task/add', { group: 'Backlog', title: 'x', owner: 'qa' });
    assert.deepEqual([r.status, await r.json()], [404, { error: 'no-group' }]);
  } finally { s.done(); }
});

test('board.json and stats.json: ETag, 304 on a match, key checked first', async () => {
  const s = await setup();
  try {
    for (const p of ['/board.json', '/stats.json']) {
      const a = await s.get(p);
      assert.equal(a.status, 200);
      const etag = a.headers.get('etag');
      assert.match(etag, /^"[0-9a-f]{20}"$/);
      assert.equal(a.headers.get('cache-control'), 'no-store');
      await a.text();
      const b = await s.get(p, { 'if-none-match': etag });
      assert.equal(b.status, 304);
      assert.equal(await b.text(), '');
      assert.equal(b.headers.get('etag'), etag);
      assert.equal((await s.get(p, { 'if-none-match': `W/${etag}` })).status, 304);
      assert.equal((await s.get(p, { 'if-none-match': `"other", ${etag}` })).status, 304);
      assert.equal((await s.get(p, { 'if-none-match': '"other"' })).status, 200);
      // A wrong key gets 401 even with a matching tag.
      assert.equal((await s.get(p, { 'if-none-match': etag, 'x-planet-key': 'z'.repeat(20) })).status, 401);
    }
    const t = (await s.board()).tasks[1];
    const before = (await s.get('/board.json')).headers.get('etag');
    await s.post('/task/status', { line: t.line, rev: t.rev, status: 'doing' });
    const after = await s.get('/board.json', { 'if-none-match': before });
    assert.equal(after.status, 200, 'a changed board has a new tag');
    assert.notEqual(after.headers.get('etag'), before);
  } finally { s.done(); }
});

const code = async s => (await (await fetch(`${s.base}/code`, { method: 'POST', headers: { 'x-planet-token': TOKEN } })).json()).code;
const pair = (s, body, headers = {}) =>
  fetch(`${s.base}/pair`, { method: 'POST', headers: { 'x-planet-write': '1', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('/code needs the run token; /pair trades a code for the key once', async () => {
  const s = await setup();
  try {
    assert.equal((await fetch(`${s.base}/code`, { method: 'POST' })).status, 403);
    assert.equal((await fetch(`${s.base}/code`, { method: 'POST', headers: { 'x-planet-token': 'z'.repeat(20) } })).status, 403);
    assert.equal((await fetch(`${s.base}/code`, { headers: { 'x-planet-token': TOKEN } })).status, 405);
    const c = await code(s);
    assert.match(c, /^[0-9a-f]{32}$/);
    assert.notEqual(c, await code(s));
    const ok = await pair(s, { code: c });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { key: KEY });
    assert.equal(ok.headers.get('cache-control'), 'no-store');
    const again = await pair(s, { code: c });
    assert.deepEqual([again.status, await again.json()], [401, { error: 'bad-code' }]);
  } finally { s.done(); }
});

test('/pair guards: headers, origin, body, method', async () => {
  const s = await setup();
  try {
    const c = await code(s);
    assert.equal((await pair(s, { code: c }, { 'x-planet-write': '0' })).status, 403);
    assert.equal((await pair(s, { code: c }, { 'content-type': 'text/plain' })).status, 403);
    assert.equal((await pair(s, { code: c }, { origin: 'http://evil.example' })).status, 403);
    assert.equal((await fetch(`${s.base}/pair`, { method: 'POST', headers: { 'x-planet-write': '1', 'content-type': 'application/json' }, body: 'nope' })).status, 400);
    assert.equal((await pair(s, ['x'])).status, 400);
    assert.equal((await fetch(`${s.base}/pair`)).status, 405);
    assert.equal((await pair(s, { code: c }, { origin: s.base })).status, 200, 'the page itself may send its Origin');
    for (const bad of [{}, { code: 5 }, { code: null }, { code: ['x'] }, { code: '' }]) assert.equal((await pair(s, bad)).status, 401, JSON.stringify(bad));
  } finally { s.done(); }
});

test('codes expire after 60 s, only 5 wait at once, and wrong guesses are rate limited', async () => {
  let now = 1_000_000;
  const s = await setup({ readKey: KEY, token: TOKEN, clock: () => now });
  try {
    const old = await code(s);
    now += 59_000;
    const fresh = await code(s);
    now += 2_000;
    assert.equal((await pair(s, { code: old })).status, 401, 'expired');
    assert.equal((await pair(s, { code: fresh })).status, 200, 'still good at 2 s old');
    const many = [];
    for (let i = 0; i < 7; i++) many.push(await code(s));
    assert.equal((await pair(s, { code: many[0] })).status, 401, 'pushed out by newer ones');
    assert.equal((await pair(s, { code: many[6] })).status, 200);
    // 10 misses within a minute: more wrong codes get 429, but a good code still pairs.
    const good = await code(s);
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await pair(s, { code: 'f'.repeat(32) })).status;
    assert.equal(last, 429);
    const shut = await pair(s, { code: 'e'.repeat(32) });
    assert.equal(shut.status, 429);
    assert.ok(shut.headers.get('retry-after'));
    assert.equal((await pair(s, { code: good })).status, 200, 'a guess flood cannot lock the page out');
    // Many wrong guesses sent at once are counted too, not only those sent one by one.
    now += 61_000;
    const burst = await Promise.all(Array.from({ length: 30 }, () => pair(s, { code: 'd'.repeat(32) })));
    assert.ok(burst.filter(r => r.status === 401).length <= 10 && burst.some(r => r.status === 429));
    now += 61_000;
    assert.equal((await pair(s, { code: await code(s) })).status, 200, 'open again after a minute');
  } finally { s.done(); }
});

test('without a key or a token there are no codes and no pairing', async () => {
  const s = await setup({ token: TOKEN });
  try {
    assert.equal((await fetch(`${s.base}/code`, { method: 'POST', headers: { 'x-planet-token': TOKEN } })).status, 403);
    assert.equal((await pair(s, { code: 'f'.repeat(32) })).status, 403);
    assert.equal(s.server.issueCode(), '');
  } finally { s.done(); }
  const t = await setup({ readKey: KEY });
  try {
    assert.equal((await fetch(`${t.base}/code`, { method: 'POST' })).status, 403);
    assert.equal((await fetch(`${t.base}/code`, { method: 'POST', headers: { 'x-planet-token': '' } })).status, 403);
  } finally { t.done(); }
});

test('fetchCode asks a running planet for a code; refuses other addresses', async () => {
  const { fetchCode } = await planet();
  const s = await setup();
  try {
    const c = await fetchCode(`${s.base}/`, TOKEN);
    assert.match(c, /^[0-9a-f]{32}$/);
    assert.equal((await pair(s, { code: c })).status, 200);
    assert.equal(await fetchCode(`${s.base}/`, 'wrong-token-wrong-token'), '');
    assert.equal(await fetchCode('http://example.com/', TOKEN), '');
    assert.equal(await fetchCode(`${s.base}/`, ''), '');
  } finally { s.done(); }
});
