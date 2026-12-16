'use strict';
// One planet window per project: POST /window, POST /bye, x-planet-focus on /board.json, focusCommand, windowTitle, askWindow.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const KEY = 'k'.repeat(20), TOKEN = 't'.repeat(20);
const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const BOARD = '# B\n\n## Sprint 1: Now\n- [ ] S1-01 One — owner: qa — blocked by: nothing\n';
const mod = () => import(pathToFileURL(path.join(SCRIPTS, 'planet.js')).href);

async function setup(opts = {}) {
  const m = await mod();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-w-'));
  fs.mkdirSync(path.join(dir, '.bdh-stack'));
  fs.writeFileSync(path.join(dir, '.bdh-stack', 'tasks.md'), BOARD);
  let now = 1_000_000;
  const server = m.makeServer(dir, { readKey: KEY, token: TOKEN, clock: () => now, ...opts });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const win = (headers = { 'x-planet-token': TOKEN }, method = 'POST') => fetch(base + '/window', { method, headers });
  const board = (extra = {}) => fetch(base + '/board.json', { headers: { 'x-planet-key': KEY, ...extra } });
  const bye = (headers) => fetch(base + '/bye', { method: 'POST', headers });
  const goodBye = { 'x-planet-key': KEY, 'x-planet-write': '1', 'content-type': 'application/json' };
  return { m, base, win, board, bye, goodBye, tick: ms => { now += ms; }, done: () => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('/window: 403 without or with a wrong token, 405 for GET, closed before any board read', async () => {
  const s = await setup();
  try {
    assert.equal((await s.win({})).status, 403);
    assert.equal((await s.win({ 'x-planet-token': 'x'.repeat(20) })).status, 403);
    assert.equal((await s.win({ 'x-planet-token': '' })).status, 403);
    assert.equal((await s.win({ 'x-planet-key': KEY })).status, 403, 'the read key is not the token');
    assert.equal((await s.win({ 'x-planet-token': TOKEN }, 'GET')).status, 405);
    assert.equal((await s.win({ 'x-planet-token': TOKEN }, 'PUT')).status, 405);
    const r = await s.win();
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { open: false });
  } finally { s.done(); }
});

test('/window: a server with no token never answers (403), even with an empty header', async () => {
  const s = await setup({ token: '' });
  try {
    assert.equal((await s.win({})).status, 403);
    assert.equal((await s.win({ 'x-planet-token': '' })).status, 403);
  } finally { s.done(); }
});

test('/window: open after an authorized board read, and each ask raises x-planet-focus on the next 200 and 304', async () => {
  const s = await setup();
  try {
    const bad = await fetch(s.base + '/board.json');
    assert.equal(bad.status, 401);
    assert.deepEqual(await (await s.win()).json(), { open: false }, 'an unauthorized read does not count as a page');
    const first = await s.board();
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('x-planet-focus'), '0');
    const etag = first.headers.get('etag');
    assert.deepEqual(await (await s.win()).json(), { open: true });
    const second = await s.board({ 'if-none-match': etag });
    assert.equal(second.status, 304);
    assert.equal(second.headers.get('x-planet-focus'), '1');
    await s.win(); await s.win();
    const third = await s.board();
    assert.equal(third.status, 200);
    assert.equal(third.headers.get('x-planet-focus'), '3');
    const fourth = await s.board({ 'if-none-match': third.headers.get('etag') });
    assert.equal(fourth.headers.get('x-planet-focus'), '3', 'it only moves when asked');
  } finally { s.done(); }
});

test('/window: a closed window does not raise the counter', async () => {
  const s = await setup();
  try {
    await s.win(); await s.win();
    assert.equal((await s.board()).headers.get('x-planet-focus'), '0');
  } finally { s.done(); }
});

test('/bye: 403 without key, write header, json type or with a foreign Origin; 204 with them; then closed', async () => {
  const s = await setup();
  try {
    await s.board();
    assert.deepEqual(await (await s.win()).json(), { open: true });
    const g = s.goodBye;
    assert.equal((await s.bye({ 'x-planet-write': '1', 'content-type': 'application/json' })).status, 403, 'no key');
    assert.equal((await s.bye({ ...g, 'x-planet-key': 'z'.repeat(20) })).status, 403, 'wrong key');
    assert.equal((await s.bye({ 'x-planet-key': KEY, 'content-type': 'application/json' })).status, 403, 'no write header');
    assert.equal((await s.bye({ 'x-planet-key': KEY, 'x-planet-write': '1' })).status, 403, 'no json type');
    assert.equal((await s.bye({ ...g, 'content-type': 'text/plain' })).status, 403, 'wrong type');
    assert.equal((await s.bye({ ...g, origin: 'http://evil.example' })).status, 403, 'foreign origin');
    assert.equal((await fetch(s.base + '/bye')).status, 405, 'GET');
    assert.deepEqual(await (await s.win()).json(), { open: true }, 'every refused bye left the window open');
    const r = await s.bye(g);
    assert.equal(r.status, 204);
    assert.equal(await r.text(), '');
    assert.deepEqual(await (await s.win()).json(), { open: false });
    // a new board read opens it again
    await s.board();
    assert.deepEqual(await (await s.win()).json(), { open: true });
  } finally { s.done(); }
});

test('/bye: an own Origin passes, a huge body is refused or ignored without hanging', async () => {
  const s = await setup();
  try {
    await s.board();
    const host = new URL(s.base).host;
    assert.equal((await s.bye({ ...s.goodBye, origin: 'http://' + host })).status, 204);
    await s.board();
    const big = await fetch(s.base + '/bye', { method: 'POST', headers: s.goodBye, body: 'x'.repeat(100000) }).then(r => r.status, () => 'reset');
    assert.ok([204, 400, 413, 'reset'].includes(big), 'got ' + big);
  } finally { s.done(); }
});

test('lastView expires after WINDOW_OPEN_MS (inclusive at the limit) and a board read renews it', async () => {
  const s = await setup();
  try {
    assert.equal(s.m.WINDOW_OPEN_MS, 150000);
    await s.board();
    s.tick(s.m.WINDOW_OPEN_MS);
    assert.deepEqual(await (await s.win()).json(), { open: true }, 'exactly at the limit');
    s.tick(1);
    assert.deepEqual(await (await s.win()).json(), { open: false }, 'one ms later');
    const before = (await s.board()).headers.get('x-planet-focus');
    assert.equal(before, '1', 'the earlier open ask counted once');
    s.tick(s.m.WINDOW_OPEN_MS - 1000);
    await s.board();
    s.tick(s.m.WINDOW_OPEN_MS - 1000);
    assert.deepEqual(await (await s.win()).json(), { open: true }, 'a read in between renewed it');
  } finally { s.done(); }
});

test('windowTitle: control characters out, 120 characters at most, junk becomes empty', async () => {
  const { windowTitle } = await mod();
  assert.equal(windowTitle('demo · Team planet'), 'demo · Team planet');
  assert.equal(windowTitle('a\nb\r\tc\u0000d\u007fe\u009ff'), 'abcdef');
  assert.equal(windowTitle('x'.repeat(5000)).length, 120);
  assert.equal(windowTitle('  padded  '), 'padded');
  for (const junk of ['', '   ', '\n\r\t', null, undefined, 5, {}, ['a']]) assert.equal(windowTitle(junk), '', String(junk));
  assert.equal([...windowTitle('😀'.repeat(300))].length, 120, 'counts characters, not UTF-16 halves');
  assert.ok(!/[\ud800-\udbff]$/.test(windowTitle('😀'.repeat(300))), 'no lone surrogate at the cut');
});

test('focusCommand win32: powershell, the title only in PLANET_WINDOW_TITLE, never in argv', async () => {
  const { focusCommand } = await mod();
  const evil = ['a"b', "it's", '$(calc)', '`whoami`', 'x"; Start-Process calc; "', 'line1\nline2', '$env:USERNAME', '%PATH%', '& del *', 'tab\there\u0007bell'];
  for (const t of evil) {
    const [cmd, args, opt] = focusCommand(t, 'win32', { PATH: 'p' });
    assert.equal(cmd, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'full path, not a PATH lookup');
    assert.equal(opt.cwd, require('os').tmpdir(), 'not run from the project');
    assert.ok(args.includes('-NoProfile') && args.includes('-NonInteractive'));
    const clean = t.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim();
    assert.equal(opt.env.PLANET_WINDOW_TITLE, clean);
    assert.equal(opt.env.PATH, 'p', 'the rest of the env is kept');
    assert.ok(!/[\u0000-\u001f]/.test(opt.env.PLANET_WINDOW_TITLE));
    for (const a of args) for (const piece of [clean, clean.slice(0, 6)]) if (piece.length >= 3) assert.ok(!a.includes(piece), `title leaked into argv: ${JSON.stringify(a)}`);
    assert.ok(args.at(-1).includes('$env:PLANET_WINDOW_TITLE'));
  }
});

test('focusCommand: capped at 120, empty is null, does not touch the caller env, linux wmctrl, darwin none', async () => {
  const { focusCommand } = await mod();
  const env = { A: '1' };
  const [, , opt] = focusCommand('y'.repeat(10000), 'win32', env);
  assert.equal(opt.env.PLANET_WINDOW_TITLE.length, 120);
  assert.deepEqual(env, { A: '1' });
  for (const empty of ['', '  ', '\n', undefined, null, 7]) for (const p of ['win32', 'linux', 'darwin']) assert.equal(focusCommand(empty, p, {}), null, `${p} ${String(empty)}`);
  assert.deepEqual(focusCommand('demo · Team planet', 'linux', {}), ['wmctrl', ['-F', '-a', 'demo · Team planet'], { cwd: require('os').tmpdir() }]);
  const [, largs] = focusCommand('-x evil\n$(id)', 'linux', {});
  assert.deepEqual(largs, ['-F', '-a', '-x evil$(id)'], 'one argument after -a, no shell');
  assert.equal(focusCommand('demo', 'darwin', {}), null);
  assert.equal(focusCommand('demo', 'freebsd', {})[0], 'wmctrl');
});

test('focusWindow: false (not a crash) with no title, on darwin, and when the program is missing', async () => {
  const { focusWindow } = await mod();
  assert.equal(await focusWindow('', 'win32', {}), false);
  assert.equal(await focusWindow('demo', 'darwin', {}), false);
  assert.equal(await focusWindow('demo', 'linux', { PATH: '' }, 2000), false);
});

test('askWindow: true or false from a running planet, null for a bad address, no token or a refusal', async () => {
  const s = await setup();
  try {
    assert.equal(await s.m.askWindow(s.base + '/', TOKEN), false);
    await s.board();
    assert.equal(await s.m.askWindow(s.base + '/', TOKEN), true);
    assert.equal(await s.m.askWindow(s.base + '/', 'w'.repeat(20)), null);
    assert.equal(await s.m.askWindow(s.base + '/', ''), null);
    assert.equal(await s.m.askWindow('http://example.com/', TOKEN), null, 'only our own address');
    assert.equal(await s.m.askWindow('', TOKEN), null);
    assert.equal(await s.m.askWindow('http://127.0.0.1:1/', TOKEN), null);
  } finally { s.done(); }
});

test('register.tsx: reuse of an open window and /team-planet new are wired', () => {
  const src = fs.readFileSync(path.join(SCRIPTS, '..', 'hooks', 'register.tsx'), 'utf8');
  assert.match(src, /reusePlanetWindow/);
  assert.match(src, /--window/);
  assert.match(src, /--focus-window/);
});

test('focusCommand win32: SystemRoot decides the powershell path, and a foreign PATH or cwd file cannot shadow it', async () => {
  const { focusCommand } = await mod();
  assert.equal(focusCommand('demo', 'win32', { SystemRoot: 'D:\\Win' })[0], 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(focusCommand('demo', 'win32', {})[0], 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(focusCommand('demo', 'linux', {})[2].cwd, require('os').tmpdir());
});

test('dev mode (no read key): a board read never counts as an open window', async () => {
  const s = await setup({ readKey: '' });
  try {
    assert.equal((await fetch(s.base + '/board.json')).status, 200);
    assert.deepEqual(await (await s.win()).json(), { open: false });
    assert.equal((await fetch(s.base + '/board.json')).headers.get('x-planet-focus'), '0');
  } finally { s.done(); }
});

test('--focus-window: the title comes only from PLANET_WINDOW_TITLE; none (or only argv) exits 1', async () => {
  const { spawnSync } = require('child_process');
  const run = (args, env) => spawnSync(process.execPath, [path.join(SCRIPTS, 'planet.js'), ...args], { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env }, timeout: 15000 });
  assert.equal(run(['--focus-window'], {}).status, 1, 'no env');
  assert.equal(run(['--focus-window', 'some title'], {}).status, 1, 'argv title is ignored');
  assert.equal(run(['--focus-window'], { PLANET_WINDOW_TITLE: 'no such window ${zz} qa-' + process.pid }).status, 1, 'no such window');
});
