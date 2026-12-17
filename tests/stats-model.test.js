'use strict';
// The planet's statistics: scripts/stats-model.js (pure) and the token-guarded
// POST /stats, GET /stats.json of scripts/planet.js.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const model = () => import(pathToFileURL(path.join(SCRIPTS, 'stats-model.js')).href);
const planet = () => import(pathToFileURL(path.join(SCRIPTS, 'planet.js')).href);

const TASKS = [
  { id: 1, label: 't1', title: 'T1 Write the clean install test', status: 'ready' },
  { id: 2, label: 't2', title: 'T2 Build the stats endpoint', status: 'ready' },
  { id: 3, label: 't1', title: 'T1 Polish the planet window', status: 'done' },
  { id: 4, label: 't7', title: 'T7 Ship the release', status: 'ready' },
  { id: 5, label: 't7', title: 'T7 Announce the release', status: 'ready' },
];

const usage = (input, output, cacheRead, cacheWrite, model = 'claude-sonnet-5-5') => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: cacheRead,
  cache_creation_input_tokens: cacheWrite,
  model,
});

const info = (over = {}) => ({
  id: 'a1',
  type: 'bdh-stack:backend',
  description: 'Build the stats endpoint',
  status: 'running',
  taskStatus: 'running',
  startTime: 1000,
  model: 'claude-sonnet-5-5',
  tokenCount: 50,
  usage: [usage(10, 5, 100, 20)],
  cost: { usd: 0.25 },
  ...over,
});

test('tokens: four counts and a total, tokenCount only when no usage exists', async () => {
  const { tokensOfUsage, addTokens, emptyTokens } = await model();
  assert.deepEqual(tokensOfUsage([usage(10, 5, 100, 20), usage(1, 2, 3, 4)]), { input: 11, output: 7, cacheRead: 103, cacheWrite: 24, total: 145 });
  assert.deepEqual(tokensOfUsage(undefined, 42), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 42 });
  assert.deepEqual(tokensOfUsage([{ input_tokens: 'x', output_tokens: -3 }]), emptyTokens());
  assert.equal(addTokens(null, { input: 1, output: 1, cacheRead: 1, cacheWrite: 1, total: 4 }).total, 4);
});

test('role drops the bdh-stack prefix and keeps other types', async () => {
  const { roleOf } = await model();
  assert.equal(roleOf('bdh-stack:designer'), 'designer');
  assert.equal(roleOf('general-purpose'), 'general-purpose');
  assert.equal(roleOf('other:backend'), 'other:backend');
  assert.equal(roleOf('bdh-stack:'), 'bdh-stack:');
});

test('task matching: a T-label, a title phrase, and never a guess', async () => {
  const { matchTask } = await model();
  // A label that two tasks share picks the one still open.
  assert.equal(matchTask('T1: install test', TASKS)?.id, 1);
  assert.equal(matchTask('Do T2 now', TASKS)?.id, 2);
  // Two open tasks share the label: ambiguous, so none.
  assert.equal(matchTask('T7 work', TASKS), null);
  // Two labels named: none. A label no task has: none (no fall-through to guessing).
  assert.equal(matchTask('T1 and T2', TASKS), null);
  assert.equal(matchTask('T9 something', TASKS), null);
  // A title phrase inside the description, and a description inside the title.
  assert.equal(matchTask('Build the stats endpoint for the planet', TASKS)?.id, 2);
  assert.equal(matchTask('clean install test', TASKS)?.id, 1);
  // Too little to go on, or nothing in common.
  assert.equal(matchTask('Fix it', TASKS), null);
  assert.equal(matchTask('Review the plugin docs', TASKS), null);
  assert.equal(matchTask('', TASKS), null);
  assert.equal(matchTask('T1', []), null);
  // "T10" is not "T1".
  assert.equal(matchTask('T10 things', TASKS), null);
});

test('tasksOf reads the board text', async () => {
  const { tasksOf } = await model();
  const t = tasksOf('## Sprint 1: Go\n- [x] T1 One — owner: backend\n- [ ] T2 Two — owner: qa\n');
  assert.deepEqual(t.map(x => [x.id, x.label, x.status]), [[1, 't1', 'done'], [2, 't2', 'ready']]);
  assert.deepEqual(tasksOf(''), []);
});

test('a run keeps its readings: never down, model/effort/task once known, end time once seen', async () => {
  const { agentRun } = await model();
  const first = agentRun(info({ effort: 'high' }), 2000, undefined, TASKS);
  assert.equal(first.role, 'backend');
  assert.equal(first.taskId, 2);
  assert.equal(first.effort, 'high');
  assert.equal(first.endTime, null);
  assert.equal(first.tokens.total, 135);
  assert.equal(first.costUsd, 0.25);
  // The request's effort and model win over the agent's setting.
  const asked = agentRun(info({ effort: 'low', lastRequest: { at: 1, model: 'claude-opus-5', effort: 'max' } }), 2000, undefined, TASKS);
  assert.deepEqual([asked.model, asked.effort], ['claude-opus-5', 'max']);
  // It finishes; the counter restarts lower, a description change does not unlink it.
  const done = agentRun(info({ status: 'completed', taskStatus: 'completed', usage: [usage(1, 1, 0, 0)], cost: { usd: 0.1 }, description: 'Other words' }), 3000, first, TASKS);
  assert.equal(done.endTime, 3000);
  assert.equal(done.tokens.total, 135);
  assert.equal(done.costUsd, 0.25);
  assert.equal(done.taskId, 2);
  // The end time stays the first moment it was seen finished.
  assert.equal(agentRun(info({ status: 'completed', taskStatus: 'completed' }), 9000, done, TASKS).endTime, 3000);
  // No effort anywhere: null, not a guess.
  assert.equal(agentRun(info(), 2000, undefined, TASKS).effort, null);
});

test('runs that drop off the list stay, ended at the last time they were seen', async () => {
  const { updateRuns, MAX_RUNS } = await model();
  let runs = updateRuns({}, [info(), info({ id: 'a2', type: 'bdh-stack:designer', description: 'Look' })], 2000, TASKS);
  runs = updateRuns(runs, [info({ id: 'a2', type: 'bdh-stack:designer', description: 'Look' })], 7000, TASKS);
  assert.equal(runs.a1.endTime, 2000);
  assert.equal(runs.a1.status, 'completed');
  assert.equal(runs.a2.endTime, null);
  assert.equal(runs.a1.tokens.total, 135);
  const many = Array.from({ length: MAX_RUNS + 10 }, (_, i) => info({ id: `x${i}`, startTime: i }));
  const kept = updateRuns({}, many, 1, []);
  assert.equal(Object.keys(kept).length, MAX_RUNS);
  assert.ok(kept[`x${MAX_RUNS + 9}`] && !kept.x0);
});

test('aggregation by role and by task', async () => {
  const { updateRuns, aggregate } = await model();
  const runs = updateRuns(
    {},
    [
      info({ id: 'a1' }),
      info({ id: 'a2', description: 'T2 again', usage: [usage(0, 10, 0, 0)], cost: { usd: 0.5 } }),
      info({ id: 'a3', type: 'bdh-stack:designer', description: 'Something else', cost: undefined, usage: [usage(2, 2, 0, 0)] }),
    ],
    1,
    TASKS,
  );
  const { byRole, byTask } = aggregate(Object.values(runs), TASKS);
  assert.equal(byRole.backend.runs, 2);
  assert.equal(byRole.backend.tokens.total, 145);
  assert.equal(byRole.backend.costUsd, 0.75);
  assert.equal(byRole.designer.costUsd, null);
  assert.deepEqual(Object.keys(byTask), ['2']);
  assert.equal(byTask['2'].runs, 2);
  assert.equal(byTask['2'].title, 'T2 Build the stats endpoint');
});

test('all-time totals add the sessions once, and a session never goes back', async () => {
  const { allTimeOf, mergeSessionRecord, emptyTokens } = await model();
  const tok = total => ({ ...emptyTokens(), output: total, total });
  const rec = (sessionId, costUsd, total, runs) => ({ sessionId, at: 1, costUsd, tokens: tok(total), runs });
  const all = allTimeOf([rec('s1', 1.5, 100, 2), rec('s2', null, 50, 1), rec('s3', 0.5, 10, 0)]);
  assert.deepEqual([all.sessions, all.costUsd, all.tokens.total, all.runs], [3, 2, 160, 3]);
  assert.equal(allTimeOf([]).costUsd, null);
  assert.equal(allTimeOf([]).sessions, 0);
  // Same session: the larger reading stands (a resumed counter starts again from 0).
  const merged = mergeSessionRecord(rec('s1', 3, 500, 4), rec('s1', 1, 20, 1));
  assert.deepEqual([merged.costUsd, merged.tokens.total, merged.runs], [3, 500, 4]);
  // Another session id: the new one replaces.
  assert.equal(mergeSessionRecord(rec('s1', 3, 500, 4), rec('s9', 1, 20, 1)).sessionId, 's9');
  assert.equal(mergeSessionRecord(rec('s1', null, 5, 0), rec('s1', null, 6, 0)).costUsd, null);
});

test('the stats JSON: session, agents, groups and all-time in one shape', async () => {
  const { buildStats, updateRuns, emptyTokens } = await model();
  const runs = updateRuns({}, [info()], 5000, TASKS);
  const sessionUsage = {
    startedAt: 100,
    context: { tokens: 50000, window: 200000, percent: 25 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 23.5, resetsAt: '2026-12-11T20:00:00Z' }, { kind: 'seven_day', percentUsed: 7 }],
    cost: { usd: 1.25 },
  };
  const s = buildStats({
    now: 6000,
    project: 'demo',
    usage: sessionUsage,
    model: 'claude-opus-5',
    effort: 'xhigh',
    main: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4, total: 10 },
    runs,
    tasks: TASKS,
    records: [{ sessionId: 's', at: 1, costUsd: 1.25, tokens: emptyTokens(), runs: 1 }],
  });
  assert.equal(s.available, true);
  assert.equal(s.updatedAt, 6000);
  assert.deepEqual(s.session.context, { usedTokens: 50000, windowSize: 200000, percent: 25 });
  assert.deepEqual(s.session.rateLimits, [
    { name: 'five_hour', usedPercent: 23.5, resetsAt: '2026-12-11T20:00:00Z' },
    { name: 'seven_day', usedPercent: 7, resetsAt: null },
  ]);
  assert.equal(s.session.costUsd, 1.25);
  assert.equal(s.session.effort, 'xhigh');
  assert.equal(s.totals.tokens.total, 145);
  assert.equal(s.agents.length, 1);
  assert.ok(!('lastSeen' in s.agents[0]));
  assert.equal(s.agents[0].taskId, 2);
  assert.equal(s.byRole.backend.runs, 1);
  assert.equal(s.allTime.sessions, 1);
  // Nothing known stays null, never zero.
  const bare = buildStats({ now: 1, project: 'p', usage: null, model: null, effort: null, main: null, runs: {}, tasks: [], records: [] });
  assert.deepEqual([bare.session.costUsd, bare.session.context, bare.session.tokens, bare.session.effort, bare.session.startedAt], [null, null, null, null, null]);
  assert.deepEqual(bare.session.rateLimits, []);
  // A window without a reading yet: the window is known, the fill is not.
  const fresh = buildStats({ ...{ now: 1, project: 'p', model: null, effort: null, main: null, runs: {}, tasks: [], records: [] }, usage: { context: { window: 1000 } } });
  assert.deepEqual(fresh.session.context, { usedTokens: null, windowSize: 1000, percent: null });
});

test('the token check: exact, and closed while the run has no real token', async () => {
  const { checkToken, parsePosted } = await model();
  const token = 'a'.repeat(32);
  assert.ok(checkToken(token, token));
  assert.ok(!checkToken(`${'a'.repeat(31)}b`, token));
  assert.ok(!checkToken(token.slice(1), token));
  assert.ok(!checkToken(undefined, token));
  assert.ok(!checkToken(['x'], token));
  assert.ok(!checkToken('', ''));
  assert.ok(!checkToken('short', 'short'));
  assert.ok(!checkToken(token, undefined));
  assert.equal(parsePosted('not json'), null);
  assert.equal(parsePosted('[1]'), null);
  assert.equal(parsePosted('{"a":1}'), null);
  assert.equal(parsePosted('{"available":true,"x":1}').x, 1);
});

async function serve(token) {
  const { makeServer } = await planet();
  const server = makeServer(__dirname, token === undefined ? {} : { token });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

test('the server: /stats.json is empty until a post with the token arrives', async () => {
  const token = 'f'.repeat(32);
  const { server, base } = await serve(token);
  try {
    const empty = await (await fetch(`${base}/stats.json`)).json();
    assert.equal(empty.available, false);
    assert.ok(empty.reason);
    const body = JSON.stringify({ available: true, updatedAt: 1, session: { model: 'm' } });
    const post = (headers, text = body) => fetch(`${base}/stats`, { method: 'POST', headers, body: text });
    assert.equal((await post({})).status, 403);
    assert.equal((await post({ 'x-planet-token': 'e'.repeat(32) })).status, 403);
    assert.equal((await post({ 'x-planet-token': token }, 'nope')).status, 400);
    assert.equal((await post({ 'x-planet-token': token }, JSON.stringify({ available: false }))).status, 400);
    assert.equal((await fetch(`${base}/stats.json`)).status, 200);
    assert.equal((await (await fetch(`${base}/stats.json`)).json()).available, false);
    assert.equal((await post({ 'x-planet-token': token })).status, 204);
    const got = await (await fetch(`${base}/stats.json`)).json();
    assert.equal(got.available, true);
    assert.equal(got.session.model, 'm');
    assert.equal(got.project, require('path').basename(__dirname));
    assert.ok(got.receivedAt > 0);
    // Other methods and paths on /stats stay closed.
    assert.equal((await fetch(`${base}/stats`, { method: 'PUT', headers: { 'x-planet-token': token }, body })).status, 405);
    assert.equal((await fetch(`${base}/board.json`, { method: 'POST', headers: { 'x-planet-token': token }, body })).status, 405);
    // A foreign Host is refused before anything else.
    const http = require('http');
    const status = await new Promise(done => {
      const req = http.request({ host: '127.0.0.1', port: server.address().port, path: '/stats', method: 'POST', headers: { host: 'evil.example', 'x-planet-token': token } }, res => {
        res.resume();
        done(res.statusCode);
      });
      req.end(body);
    });
    assert.equal(status, 403);
  } finally {
    server.close();
  }
});

test('the server without a token takes no statistics, and --push needs a local address and a token', async () => {
  const { server, base } = await serve(undefined);
  const { push } = await planet();
  try {
    const body = JSON.stringify({ available: true });
    assert.equal((await fetch(`${base}/stats`, { method: 'POST', headers: { 'x-planet-token': '' }, body })).status, 403);
    assert.equal((await fetch(`${base}/stats`, { method: 'POST', body })).status, 403);
    assert.match((await (await fetch(`${base}/stats.json`)).json()).reason, /off/);
    assert.equal(await push(`${base}/`, 'z'.repeat(32), body), false);
    assert.equal(await push('https://example.com/', 'z'.repeat(32), body), false);
    assert.equal(await push(`${base}/`, '', body), false);
  } finally {
    server.close();
  }
  const token = 'q'.repeat(32);
  const live = await serve(token);
  try {
    assert.equal(await push(`${live.base}/`, token, JSON.stringify({ available: true, updatedAt: 7 })), true);
    assert.equal((await (await fetch(`${live.base}/stats.json`)).json()).updatedAt, 7);
    assert.equal(await push(`${live.base}/`, 'w'.repeat(32), JSON.stringify({ available: true })), false);
  } finally {
    live.server.close();
  }
});

test('the read key: /board.json and /stats.json need it, / does not, and the page allows its script by hash', async () => {
  const { makeServer, pageCsp } = await planet();
  const key = 'k'.repeat(32);
  const server = makeServer(__dirname, { token: 'f'.repeat(32), readKey: key });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const p of ['/board.json', '/stats.json']) {
      assert.equal((await fetch(base + p)).status, 401);
      assert.equal((await fetch(base + p, { headers: { 'x-planet-key': 'x'.repeat(32) } })).status, 401);
      assert.equal((await fetch(base + p, { headers: { 'x-planet-key': 'k'.repeat(31) } })).status, 401);
      assert.equal((await fetch(base + p, { headers: { 'x-planet-token': 'f'.repeat(32) } })).status, 401, 'the push token is not the read key');
      assert.equal((await fetch(base + p, { headers: { 'x-planet-key': key } })).status, 200);
    }
    const page = await fetch(base + '/');
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(!html.includes(key));
    const csp = page.headers.get('content-security-policy');
    assert.equal(csp, pageCsp(html));
    assert.match(csp, /script-src 'self' 'sha256-[A-Za-z0-9+/=]+'/, 'the inline scripts by hash; self only for three.js from /vendor');
    // three.js is served from the plugin, with no key, as JavaScript; nothing else under /vendor
    for (const p of ['/vendor/three.module.js', '/vendor/three.core.js', '/vendor/three-bloom.js']) {
      const r = await fetch(base + p);
      assert.equal(r.status, 200, p);
      assert.match(r.headers.get('content-type'), /^text\/javascript/);
      assert.match(await r.text(), /three\.js authors/i);
    }
    // the fonts (OFL), as woff2, and the page may load them
    for (const p of ['/vendor/inter.woff2', '/vendor/space-grotesk-500.woff2', '/vendor/space-grotesk-600.woff2', '/vendor/jetbrains-mono-500.woff2']) {
      const r = await fetch(base + p);
      assert.equal(r.status, 200, p);
      assert.equal(r.headers.get('content-type'), 'font/woff2', p);
      assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 4).toString('latin1'), 'wOF2', p);
    }
    assert.match(csp, /font-src 'self'/);
    // the bloom file imports three only from the file next to it
    const bloomSrc = await (await fetch(base + '/vendor/three-bloom.js')).text();
    assert.deepEqual([...bloomSrc.matchAll(/^import[^;]*from\s*'([^']+)'/gm)].map(m => m[1]), ['./three.module.js']);
    for (const p of ['/vendor/three.LICENSE', '/vendor/../planet.js', '/vendor/']) assert.equal((await fetch(base + p)).status, 404, p);
    assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
    for (const d of ["frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"]) assert.ok(csp.includes(d), d);
    // Every inline script is hashed in the CSP, and the page has no inline handler.
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    assert.ok(inline.length >= 1);
    assert.equal((html.match(/<script/g) || []).length, inline.length, 'every script is inline');
    for (const script of inline) assert.ok(csp.includes(`sha256-${require('crypto').createHash('sha256').update(script, 'utf8').digest('base64')}`));
    // A Windows checkout gives planet.html CRLF endings, and the browser hashes the
    // script with LF: the page must be served with LF so the hash matches.
    assert.ok(!html.includes('\r'), 'the page is served with LF endings');
    assert.ok(!/\son[a-z]+\s*=/i.test(html.replace(/<script>[\s\S]*?<\/script>/g, '')), 'inline event handler');
    // The push token still works, and localhost is not a Host the server answers to.
    assert.equal((await fetch(`${base}/stats`, { method: 'POST', headers: { 'x-planet-token': 'f'.repeat(32) }, body: JSON.stringify({ available: true }) })).status, 204);
    const http = require('http');
    const status = await new Promise(done => {
      http.request({ host: '127.0.0.1', port: server.address().port, path: '/', headers: { host: 'localhost:' + server.address().port } }, res => (res.resume(), done(res.statusCode))).end();
    });
    assert.equal(status, 403);
  } finally {
    server.close();
  }
  // A key that is too short locks the data instead of opening it.
  const short = makeServer(__dirname, { readKey: 'short' });
  await new Promise(r => short.listen(0, '127.0.0.1', r));
  try {
    assert.equal((await fetch(`http://127.0.0.1:${short.address().port}/board.json`, { headers: { 'x-planet-key': 'short' } })).status, 401);
  } finally {
    short.close();
  }
});

test('without a read key (a dev run) the data stays open, and planet.js warns', async () => {
  const { server, base } = await serve(undefined);
  try {
    assert.equal((await fetch(`${base}/board.json`)).status, 200);
    assert.equal((await fetch(`${base}/stats.json`)).status, 200);
  } finally {
    server.close();
  }
  const { spawn } = require('child_process');
  const child = spawn(process.execPath, [path.join(SCRIPTS, 'planet.js'), __dirname, '--no-open'], { env: { ...process.env, PLANET_READ_KEY: '' } });
  try {
    const err = await new Promise(done => {
      let text = '';
      child.stderr.on('data', d => ((text += d), /PLANET_READ_KEY/.test(text) && done(text)));
      setTimeout(() => done(text), 3000);
    });
    assert.match(err, /no PLANET_READ_KEY/);
  } finally {
    child.kill();
  }
});

// ---- edge cases ----

test('stats with nulls everywhere still build, with unknown effort and huge numbers', async () => {
  const m = await model();
  const s = m.buildStats({ now: 1, project: 'p', usage: null, model: null, effort: null, main: null, runs: {}, tasks: [], records: [] });
  assert.equal(s.available, true);
  assert.equal(s.session.context, null);
  assert.deepEqual(s.session.rateLimits, []);
  assert.equal(s.totals.costUsd, null);
  assert.equal(s.allTime.sessions, 0);
  JSON.stringify(s);
  assert.equal(m.agentRun({ id: 1, lastRequest: { effort: 'weird' } }, 5, undefined, []).effort, 'weird');
  assert.equal(m.agentRun({ id: 1 }, 5, undefined, []).effort, null);
  assert.deepEqual(m.updateRuns({}, [null, {}, { id: null }, { id: 7 }], 5, []).hasOwnProperty('7'), true);
  assert.equal(m.matchTask(null, [{ id: 1, label: 't1', title: 'x', status: 'ready' }]), null);
  assert.equal(m.parsePosted('null'), null);
  assert.equal(m.parsePosted('[]'), null);
  const huge = m.updateRuns({}, [{ id: 1, usage: [{ input_tokens: 1e308 }, { input_tokens: 1e308 }], cost: { usd: 1e308 } }], 5, []);
  assert.doesNotThrow(() => JSON.stringify(m.buildStats({ now: 1, project: 'p', usage: null, model: null, effort: null, main: null, runs: huge, tasks: [], records: [] })));
});

test('a null rate limit entry does not break the stats', async () => {
  const m = await model();
  assert.doesNotThrow(() => m.buildStats({ now: 1, project: 'p', usage: { rateLimits: [null] }, model: null, effort: null, main: null, runs: {}, tasks: [], records: [] }));
});

test('a null entry in an agent usage list does not break the run', async () => {
  const m = await model();
  assert.doesNotThrow(() => m.updateRuns({}, [{ id: 2, usage: [null] }], 5, []));
});

test('a huge token sum overflows to a non-finite number that JSON turns into null', async () => {
  const m = await model();
  const t = m.addTokens({ ...m.emptyTokens(), input: 1e308 }, { ...m.emptyTokens(), input: 1e308 });
  assert.ok(Number.isFinite(t.input));
  // Costs and totals stay finite too, so the page never sees null for a number.
  const huge = m.updateRuns({}, [{ id: 1, usage: [{ input_tokens: 1e308 }, { input_tokens: 1e308 }], cost: { usd: 1e308 } }, { id: 2, cost: { usd: 1e308 } }], 5, []);
  const s = m.buildStats({ now: 1, project: 'p', usage: { cost: { usd: 1e308 } }, model: null, effort: null, main: null, runs: huge, tasks: [], records: [{ sessionId: 'a', at: 1, costUsd: 1e308, tokens: m.emptyTokens(), runs: 1 }, { sessionId: 'b', at: 1, costUsd: 1e308, tokens: m.emptyTokens(), runs: 1 }] });
  assert.ok(Number.isFinite(s.totals.tokens.total) && Number.isFinite(s.allTime.costUsd) && Number.isFinite(s.byRole.unknown.costUsd) && Number.isFinite(s.byRole.unknown.tokens.total));
});

test('rate limits: a null entry is skipped, a missing kind is "limit", a bad percent is null', async () => {
  const m = await model();
  const rl = [null, 5, { kind: 'five_hour', percentUsed: 42, resetsAt: '2030-01-01T00:00:00Z' }, { percentUsed: 7 }, { kind: 'seven_day', percentUsed: 'abc' }, { kind: 'x', percentUsed: Infinity }];
  const s = m.buildStats({ now: 1, project: 'p', usage: { rateLimits: rl }, model: null, effort: null, main: null, runs: {}, tasks: [], records: [] });
  assert.deepEqual(s.session.rateLimits.map(r => [r.name, r.usedPercent]), [['five_hour', 42], ['limit', 7], ['seven_day', null], ['x', null]]);
});

test('a usage list of only nulls falls back to the agent token count', async () => {
  const m = await model();
  assert.equal(m.tokensOfUsage([null, undefined], 9).total, 9);
  assert.equal(m.tokensOfUsage([null, { input_tokens: 3 }], 9).total, 3);
});

test('agent descriptions are cut to 120 characters and lose control characters', async () => {
  const m = await model();
  const r = m.agentRun({ id: 1, type: 'bdh-stack:qa', description: 'T3 check\u0000\u001b[31m\nthe thing' + 'z'.repeat(300) }, 5, undefined, [{ id: 3, label: 't3', title: 'T3 x', status: 'ready' }]);
  assert.ok(r.description.length <= 120);
  assert.ok(!/[\u0000-\u001f\u007f-\u009f]/.test(r.description));
  assert.equal(r.taskId, 3);
});

test('keys named like Object members do not touch the prototype', async () => {
  const m = await model();
  const runs = m.updateRuns({}, [{ id: '__proto__', type: '__proto__' }, { id: 'constructor', type: 'constructor' }, { id: 'toString', type: 'bdh-stack:hasOwnProperty' }], 5, []);
  assert.deepEqual(Object.keys(runs).sort(), ['__proto__', 'constructor', 'toString']);
  // Again, over what is kept: "constructor" must not be read as an earlier record.
  const again = m.updateRuns(runs, [{ id: 'constructor', type: 'constructor' }], 6, []);
  assert.equal(Object.getOwnPropertyDescriptor(again, 'constructor').value.id, 'constructor');
  const s = m.buildStats({ now: 1, project: 'p', usage: null, model: null, effort: null, main: null, runs: again, tasks: [], records: [] });
  assert.equal(Object.getPrototypeOf(s.byRole), Object.prototype);
  assert.equal(Object.getOwnPropertyDescriptor(s.byRole, 'hasOwnProperty').value.runs, 1);
  assert.equal(({}).polluted, undefined);
});

const SPRINT = [
  { id: 1, label: 's4-01', title: 'S4-01 schema', status: 'ready' },
  { id: 2, label: 's4-20', title: 'S4-20 frontend scaffold', status: 'ready' },
  { id: 3, label: 's4-21', title: 'S4-21 login page', status: 'ready' },
  { id: 4, label: 'be-3', title: 'BE-3 mail jobs', status: 'ready' },
  { id: 5, label: 't3', title: 'T3 old', status: 'done' },
  { id: 6, label: 't3', title: 'T3 newer', status: 'ready' },
  { id: 7, label: 't4', title: 'T4 once', status: 'done' },
  { id: 8, label: 't4', title: 'T4 twice', status: 'done' },
];

test('task matching: S4-20 style labels, case-insensitive, at word bounds', async () => {
  const { matchTask } = await model();
  assert.equal(matchTask('S4-20 frontend scaffold', SPRINT)?.id, 2);
  assert.equal(matchTask('s4-01 Schema work', SPRINT)?.id, 1);
  assert.equal(matchTask('Finish the S4-21: login', SPRINT)?.id, 3);
  assert.equal(matchTask('BE-3 mail', SPRINT)?.id, 4);
  // Not a part of a longer token.
  assert.equal(matchTask('S4-200 big', SPRINT), null);
  assert.equal(matchTask('xS4-20', SPRINT), null);
  // Two labels: none. A sprint name, or a label nobody has: none (no label, no phrase).
  assert.equal(matchTask('S4-20 and S4-21', SPRINT), null);
  assert.equal(matchTask('Plan Sprint 4: tests + curriculum', SPRINT), null);
  assert.equal(matchTask('S4-99 mystery', SPRINT), null);
  // Shared label: the only open task takes it; all done, or all open: none.
  assert.equal(matchTask('T3 do it', SPRINT)?.id, 6);
  assert.equal(matchTask('T4 do it', SPRINT), null);
  // The title phrase still works when no label is named.
  assert.equal(matchTask('Build the frontend scaffold now', SPRINT)?.id, 2);
});

test('durations: each run, summed by task and role, and the last run time', async () => {
  const { updateRuns, aggregate, buildStats, durationOf } = await model();
  let runs = updateRuns(
    {},
    [
      info({ id: 'a1', description: 'S4-20 frontend scaffold', startTime: 1000 }),
      info({ id: 'a2', description: 'S4-20 second pass', startTime: 5000 }),
      info({ id: 'a3', type: 'bdh-stack:qa', description: 'Plan Sprint 4: tests', startTime: 2000 }),
    ],
    2000,
    SPRINT,
  );
  // a1 and a2 end (dropped off the list) at their last sighting; a3 keeps running.
  runs = updateRuns(runs, [info({ id: 'a3', type: 'bdh-stack:qa', description: 'Plan Sprint 4: tests', startTime: 2000 })], 8000, SPRINT);
  assert.equal(runs.a1.endTime, 2000);
  assert.equal(durationOf(runs.a1, 9999), 1000);
  assert.equal(durationOf(runs.a3, 9000), 7000);
  // Never negative, even for a start in the future or junk.
  assert.equal(durationOf({ startTime: 5000, endTime: null }, 1000), 0);
  assert.equal(durationOf({ startTime: 'x', endTime: null }, 1000), 0);
  const { byTask, byRole } = aggregate(Object.values(runs), SPRINT, 9000);
  // a1: 1000 -> 2000 = 1000; a2: 5000 -> 2000 is negative, so 0.
  assert.deepEqual(Object.keys(byTask), ['2']);
  assert.equal(byTask['2'].runs, 2);
  assert.equal(byTask['2'].durationMs, 1000);
  assert.equal(byTask['2'].lastRunAt, 2000);
  assert.equal(byTask['2'].label, 's4-20');
  assert.equal(byTask['2'].tokens.total, 270);
  assert.equal(byRole.backend.durationMs, 1000);
  assert.equal(byRole.qa.durationMs, 7000);
  assert.equal(byRole.qa.lastRunAt, 9000);

  const s = buildStats({ now: 9000, project: 'p', usage: null, model: null, effort: null, main: null, runs, tasks: SPRINT, records: [] });
  assert.deepEqual(s.agents.map(a => [a.id, a.durationMs]), [['a1', 1000], ['a3', 7000], ['a2', 0]]);
  assert.ok(s.agents.every(a => !('lastSeen' in a)));
  assert.deepEqual(Object.keys(s.byTask['2']).sort(), ['costUsd', 'durationMs', 'label', 'lastRunAt', 'runs', 'title', 'tokens']);
  assert.equal(s.byTask['2'].durationMs, 1000);
});

test('keepNewest holds the newest MAX_RUNS runs of a stored record', async () => {
  const { keepNewest, MAX_RUNS } = await model();
  const many = Object.fromEntries(Array.from({ length: MAX_RUNS + 5 }, (_, i) => [`r${i}`, { id: `r${i}`, startTime: i }]));
  const kept = keepNewest(many);
  assert.equal(Object.keys(kept).length, MAX_RUNS);
  assert.ok(kept[`r${MAX_RUNS + 4}`] && !kept.r0);
  assert.deepEqual(keepNewest(null), {});
});

test('planet.html has only inline scripts, no inline event handlers or javascript: links', () => {
  const html = require('fs').readFileSync(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'planet.html'), 'utf8');
  assert.ok((html.match(/<script[\s>]/gi) || []).length >= 1);
  assert.doesNotMatch(html, /<script\s[^>]*src=/i);
  assert.doesNotMatch(html, /<[a-z][^>]*\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /javascript:/i);
});

test('a run that names several tasks of a sprint shows on each, and its cost stays in the overhead', async () => {
  const { derive, sharedTasks } = await model();
  const tasks = [
    { id: 1, label: 'ax-01', title: 'AX-01 Phrases', status: 'done', group: 'Sprint 1' },
    { id: 2, label: 'ax-02', title: 'AX-02 Help translation', status: 'done', group: 'Sprint 1' },
    { id: 3, label: 'ax-03', title: 'AX-03 Goal tick', status: 'ready', group: 'Sprint 1' },
    { id: 4, label: 'ax-05', title: 'AX-05 Picker', status: 'ready', group: 'Sprint 1' },
  ];
  const tok = { input: 10, output: 5, cacheRead: 0, cacheWrite: 0, total: 15 };
  const run = (id, description) => ({ id, type: 'bdh-stack:backend', role: 'backend', description, model: null, effort: null, status: 'completed', startTime: 0, endTime: 1000, tokens: tok, costUsd: 1, taskId: null, lastSeen: 1000 });
  const list = [run('r1', 'AX-01..AX-03 server tasks'), run('r2', 'AX-01 alone')];
  list[1].taskId = 1;
  assert.deepEqual(sharedTasks(list[0], tasks, 'Sprint 1').map(t => t.id), [1, 2, 3]);
  const out = derive(list, tasks, 1000, { main: null, sessionTotal: null, sessionCostUsd: null, allTimeMain: null });
  assert.deepEqual(Object.keys(out.sharedByTask).sort(), ['1', '2', '3']);
  assert.equal(out.sharedByTask['2'].runs, 1);
  assert.deepEqual(out.sharedByTask['2'].labels, ['AX-01', 'AX-02', 'AX-03']);
  // never split: the task keeps only its own run, the shared one is the sprint's
  assert.equal(out.byTask['1'].runs, 1);
  assert.equal(out.byTask['2'], undefined);
  assert.equal(out.overhead.bySprint['Sprint 1'].costUsd, 1);
  assert.equal(out.sharedByTask['4'], undefined);
});

test('a run for a code-named sprint ("RD plan", "Sprint RD review") goes to that sprint', async () => {
  const { sprintOf } = await model();
  const T = [{ id: 1, label: 'rd-01', title: 'RD-01 Scenes', group: 'Sprint RD' }];
  assert.strictEqual(sprintOf('RD plan: split sprint RD into tasks', T), 'Sprint RD');
  assert.strictEqual(sprintOf('Sprint RD review', T), 'Sprint RD');
  assert.strictEqual(sprintOf('RD-01 scenes', T), null);
  assert.strictEqual(sprintOf('UX fixes plan', T), null);
});
