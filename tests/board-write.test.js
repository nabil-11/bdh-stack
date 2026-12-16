'use strict';
// The /task/* routes of planet.js against a temporary project (never a real board).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');

const planet = () => import(pathToFileURL(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'planet.js')).href);
const KEY = 'k'.repeat(20);
const BOARD = '## Sprint 1: Go\r\n- [~] S1-01 Build it — owner: backend — evidence: `a.js:1` — blocked by: nothing\r\n- [ ] S1-02 Test it — owner: qa — blocked by: S1-01\r\n';

async function setup(text = '﻿' + BOARD, opts = { readKey: KEY }) {
  const { makeServer } = await planet();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-w-'));
  fs.mkdirSync(path.join(dir, '.bdh-stack'));
  const file = path.join(dir, '.bdh-stack', 'tasks.md');
  fs.writeFileSync(file, text);
  const server = makeServer(dir, opts);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const post = (p, body, headers = {}, raw) =>
    fetch(base + p, {
      method: 'POST',
      headers: { 'x-planet-key': KEY, 'x-planet-write': '1', 'content-type': 'application/json', ...headers },
      body: raw ?? JSON.stringify(body),
    });
  const tasks = async () => (await (await fetch(base + '/board.json', { headers: { 'x-planet-key': KEY } })).json()).tasks;
  const read = () => fs.readFileSync(file, 'utf8');
  const archive = path.join(dir, '.bdh-stack', 'archive.md');
  const done = () => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  return { dir, file, archive, base, port, post, tasks, read, done };
}

test('edit keeps CRLF, BOM, label, mark, evidence and blocked-by', async () => {
  const s = await setup();
  try {
    const [a, b] = await s.tasks();
    const r = await s.post('/task/edit', { line: a.line, rev: a.rev, title: 'Build it well', owner: 'designer' });
    assert.equal(r.status, 200);
    const text = s.read();
    assert.ok(text.startsWith('﻿'));
    assert.equal(text, ('﻿' + BOARD).replace('Build it — owner: backend', 'Build it well — owner: designer'));
    assert.ok(!/[^\r]\n/.test(text.replace(/\r\n/g, '')) && text.split('\n').every((l, i, arr) => i === arr.length - 1 || l.endsWith('\r')));
    const [a2, b2] = await s.tasks();
    assert.equal(a2.label, 's1-01');
    assert.equal(a2.evidence, '`a.js:1`');
    assert.deepEqual(b2, b, 'the other task is untouched');
  } finally { s.done(); }
});

test('stale rev is 409, unknown line is 404', async () => {
  const s = await setup();
  try {
    const [a] = await s.tasks();
    assert.equal((await s.post('/task/edit', { line: a.line, rev: '00000000', title: 'x' })).status, 409);
    assert.equal((await s.post('/task/delete', { line: a.line, rev: '00000000' })).status, 409);
    assert.equal((await s.post('/task/edit', { line: 99, rev: a.rev, title: 'x' })).status, 404);
    assert.equal(s.read(), '﻿' + BOARD);
    assert.ok(!fs.existsSync(s.archive));
  } finally { s.done(); }
});

test('bad title and bad owner are 400 and change nothing', async () => {
  const s = await setup();
  try {
    const [a] = await s.tasks();
    const bad = [
      [{ title: 'two\nlines' }, 'bad-title'], [{ title: 'two\rlines' }, 'bad-title'],
      [{ title: 'x — owner: ceo' }, 'bad-title'], [{ title: 'x'.repeat(201) }, 'bad-title'],
      [{ title: '' }, 'bad-title'], [{ title: '   ' }, 'bad-title'], [{ title: 5 }, 'bad-title'],
      [{ owner: 'Bad Owner' }, 'bad-owner'], [{ owner: 'a\nb' }, 'bad-owner'], [{ owner: 'x'.repeat(200) }, 'bad-owner'],
      [{}, 'bad-body'],
    ];
    for (const [c, error] of bad) {
      const r = await s.post('/task/edit', { line: a.line, rev: a.rev, ...c });
      assert.equal(r.status, 400, JSON.stringify(c));
      assert.equal((await r.json()).error, error, JSON.stringify(c));
    }
    assert.equal((await s.post('/task/edit', null, {}, 'not json')).status, 400);
    assert.equal((await s.post('/task/edit', null, {}, '[1]')).status, 400);
    assert.equal((await s.post('/task/edit', { title: 'x' })).status >= 400, true);
    assert.equal(s.read(), '﻿' + BOARD);
    // 200 characters is the limit and is allowed.
    assert.equal((await s.post('/task/edit', { line: a.line, rev: a.rev, title: 'x'.repeat(200) })).status, 200);
  } finally { s.done(); }
});

test('guards: no read key, missing header, wrong origin, wrong content-type, wrong key, methods', async () => {
  const none = await setup(BOARD, {});
  try {
    const r = await none.post('/task/edit', { line: 2, rev: 'x', title: 'x' });
    assert.equal(r.status, 403);
    assert.deepEqual(await r.json(), { error: 'read-only' });
    assert.equal((await (await fetch(none.base + '/board.json')).json()).writable, false);
  } finally { none.done(); }
  const short = await setup(BOARD, { readKey: 'short' });
  try { assert.equal((await short.post('/task/edit', { line: 2, rev: 'x', title: 'x' }, { 'x-planet-key': 'short' })).status, 403); } finally { short.done(); }

  const s = await setup();
  try {
    const [a] = await s.tasks();
    const body = { line: a.line, rev: a.rev, title: 'x' };
    const forbid = async (h) => assert.equal((await s.post('/task/edit', body, h)).status, 403, JSON.stringify(h));
    await forbid({ 'x-planet-write': '0' });
    await forbid({ 'x-planet-write': '' });
    await forbid({ 'x-planet-key': 'z'.repeat(20) });
    await forbid({ 'x-planet-key': KEY.slice(1) });
    await forbid({ 'content-type': 'text/plain' });
    await forbid({ 'content-type': 'application/x-www-form-urlencoded' });
    await forbid({ origin: 'http://evil.example' });
    await forbid({ origin: 'https://127.0.0.1:' + s.port });
    await forbid({ origin: 'null' });
    // raw requests: header absent entirely, and a matching Origin is fine
    const raw = (headers) => new Promise((ok, no) => {
      const q = http.request({ host: '127.0.0.1', port: s.port, path: '/task/edit', method: 'POST', headers }, res => { res.resume(); ok(res.statusCode); });
      q.on('error', no); q.end(JSON.stringify(body));
    });
    assert.equal(await raw({ 'x-planet-key': KEY, 'content-type': 'application/json' }), 403, 'no write header');
    assert.equal(await raw({ 'x-planet-write': '1', 'content-type': 'application/json' }), 403, 'no key');
    assert.equal(await raw({ 'x-planet-key': KEY, 'x-planet-write': '1' }), 403, 'no content-type');
    assert.equal(s.read(), '﻿' + BOARD, 'nothing changed by refused requests');
    assert.equal(await raw({ 'x-planet-key': KEY, 'x-planet-write': '1', 'content-type': 'application/json; charset=utf-8', origin: `http://127.0.0.1:${s.port}` }), 200);
    for (const m of ['GET', 'PUT', 'DELETE', 'OPTIONS', 'PATCH']) {
      const r = await fetch(s.base + '/task/edit', { method: m, headers: { 'x-planet-key': KEY } });
      assert.equal(r.status, 405, m);
      assert.equal(r.headers.get('access-control-allow-origin'), null);
    }
  } finally { s.done(); }
});

test('body over 16 KB is 413 and the board is unchanged', async () => {
  const s = await setup();
  try {
    const [a] = await s.tasks();
    const r = await s.post('/task/edit', { line: a.line, rev: a.rev, title: 'x'.repeat(17 * 1024) });
    assert.equal(r.status, 413);
    // chunked, no content-length
    const status = await new Promise((ok) => {
      const q = http.request({ host: '127.0.0.1', port: s.port, path: '/task/edit', method: 'POST', headers: { 'x-planet-key': KEY, 'x-planet-write': '1', 'content-type': 'application/json', 'transfer-encoding': 'chunked' } }, res => { res.resume(); ok(res.statusCode); });
      q.on('error', () => ok('error'));
      q.write('{"line":2,"rev":"x","title":"' + 'y'.repeat(20000)); q.end('"}');
    });
    assert.ok(status === 413 || status === 'error', String(status));
    assert.equal(s.read(), '﻿' + BOARD);
  } finally { s.done(); }
});

test('delete writes the archive entry, restore puts the line back and takes it out, twice is safe', async () => {
  const s = await setup();
  try {
    const [, b] = await s.tasks();
    const d = await (await s.post('/task/delete', { line: b.line, rev: b.rev })).json();
    assert.equal(d.ok, true);
    assert.equal(d.removed.label, 's1-02');
    assert.equal(d.raw, '- [ ] S1-02 Test it — owner: qa — blocked by: S1-01');
    assert.equal(s.read(), '﻿' + BOARD.split('\r\n').slice(0, 2).join('\r\n') + '\r\n');
    const arch = fs.readFileSync(s.archive, 'utf8');
    assert.match(arch, /## Deleted\n[\s\S]*S1-02 Test it — owner: qa — blocked by: S1-01 — deleted: \d{4}-\d\d-\d\d\n/);
    for (let i = 0; i < 2; i++) assert.equal((await s.post('/task/restore', { line: b.line, raw: d.raw })).status, 200);
    assert.equal(s.read(), '﻿' + BOARD, 'restored once, not twice');
    assert.doesNotMatch(fs.readFileSync(s.archive, 'utf8'), /S1-02/);
    // delete the first task: the second is reported as dangling
    const [a] = await s.tasks();
    const d2 = await (await s.post('/task/delete', { line: a.line, rev: a.rev })).json();
    assert.deepEqual(d2.dangling, ['s1-02']);
    // restore with junk
    assert.equal((await s.post('/task/restore', { line: 2, raw: 'not a task' })).status, 400);
    assert.equal((await s.post('/task/restore', { line: 2, raw: '- [ ] a\n- [ ] b' })).status, 400);
    assert.equal((await s.post('/task/restore', { line: 2, raw: 5 })).status, 400);
  } finally { s.done(); }
});

test('a failed write leaves tasks.md intact and no temp file behind', async () => {
  const s = await setup();
  try {
    const [a] = await s.tasks();
    // archive.md is a directory: the archive entry cannot be written, so the delete must not happen.
    fs.mkdirSync(s.archive);
    const r = await s.post('/task/delete', { line: a.line, rev: a.rev });
    assert.ok(r.status >= 400, 'status ' + r.status);
    assert.equal(s.read(), '﻿' + BOARD);
    assert.deepEqual(fs.readdirSync(path.join(s.dir, '.bdh-stack')).sort(), ['archive.md', 'tasks.md']);
    fs.rmdirSync(s.archive);
    // the file changed between the read and the write (a stale rev) leaves the archive without the entry
    assert.equal((await s.post('/task/delete', { line: a.line, rev: '00000000' })).status, 409);
    assert.ok(!fs.existsSync(s.archive) || !/S1-01/.test(fs.readFileSync(s.archive, 'utf8')));
  } finally { s.done(); }
});

test('concurrent edits: one wins, the rest are 409, the file stays whole', async () => {
  const s = await setup();
  try {
    const [a] = await s.tasks();
    const rs = await Promise.all([1, 2, 3, 4, 5].map(i => s.post('/task/edit', { line: a.line, rev: a.rev, title: 'T' + i })));
    const codes = rs.map(r => r.status).sort();
    assert.deepEqual(codes, [200, 409, 409, 409, 409]);
    assert.equal(s.read().split('\r\n').length, 4);
  } finally { s.done(); }
});

test('an LF file with no final newline and no BOM keeps its shape', async () => {
  const s = await setup('## S\n- [ ] one — owner: qa\n- [ ] two');
  try {
    const [a, b] = await s.tasks();
    assert.equal((await s.post('/task/edit', { line: b.line, rev: b.rev, title: 'second' })).status, 200);
    assert.equal(s.read(), '## S\n- [ ] one — owner: qa\n- [ ] second');
    const d = await (await s.post('/task/delete', { line: b.line, rev: (await s.tasks())[1].rev })).json();
    await s.post('/task/restore', { line: b.line, raw: d.raw });
    assert.equal(s.read(), '## S\n- [ ] one — owner: qa\n- [ ] second');
  } finally { s.done(); }
});
