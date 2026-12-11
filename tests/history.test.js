'use strict';
// Past agent runs from Claude Code's history (scripts/history.js, read-only), their
// merge with the live runs, and the totals that follow: overhead, byGroup, coverage.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const model = () => import(pathToFileURL(path.join(SCRIPTS, 'stats-model.js')).href);
const history = () => import(pathToFileURL(path.join(SCRIPTS, 'history.js')).href);
const planet = () => import(pathToFileURL(path.join(SCRIPTS, 'planet.js')).href);
const board = () => import(pathToFileURL(path.join(SCRIPTS, 'board-model.js')).href);

// A fake Claude Code config folder with one project (folder name in lower case, to
// prove the match ignores case) and four agents: see the files for what they hold.
const CONFIG = path.join(__dirname, 'fixtures', 'history', 'claude');
const ROOT = 'C:\\Fake\\Proj';

const BOARD_TEXT = [
  '## Sprint 1: Base',
  '- [x] S1-01 Setup — owner: backend — blocked by: nothing',
  '- [ ] S1-02 Login endpoint — owner: backend — blocked by: S1-01',
  '- [ ] S1-03 Login page — owner: designer — blocked by: S1-02',
  '## Sprint 2: Next',
  '- [ ] S2-01 Reset — owner: backend — blocked by: nothing',
  '',
].join('\n');

const tasksOfBoard = async () => (await model()).tasksOf(BOARD_TEXT);

test('the project folder name: every non-alphanumeric becomes "-", matched without case', async () => {
  const { encodeProject, findProjectDir } = await history();
  assert.equal(encodeProject('C:\\Users\\bdhna\\Desktop\\DEV\\apex-laravel'), 'C--Users-bdhna-Desktop-DEV-apex-laravel');
  assert.equal(encodeProject('c:/laragon/www/bdh-stack/'), 'c--laragon-www-bdh-stack');
  assert.equal(encodeProject('/home/me/my app.v2'), '-home-me-my-app-v2');
  const dir = await findProjectDir(ROOT, CONFIG);
  assert.ok(dir && dir.endsWith('c--fake-proj'));
  assert.equal(await findProjectDir('C:\\Other', CONFIG), null);
  assert.equal(await findProjectDir(ROOT, path.join(CONFIG, 'nope')), null);
});

test('a transcript line is counted once per message, and only assistant messages count', async () => {
  const { newScan, scanLine, tokensOfUsage } = await model();
  const scan = newScan();
  const a = (id, out) => JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T00:00:01.000Z', message: { id, model: 'm1', usage: { input_tokens: 1, output_tokens: out, cache_read_input_tokens: 2, cache_creation_input_tokens: 3 } } });
  for (const l of [a('x', 5), a('x', 9), a('x', 9), a('y', 1), JSON.stringify({ type: 'user', timestamp: '2026-01-01T00:00:09.000Z', message: { usage: { input_tokens: 99 } } }), '', 'garbage "usage" "assistant"']) scanLine(scan, l);
  assert.equal(scan.usage.size, 2);
  const t = tokensOfUsage([...scan.usage.values()]);
  assert.deepEqual([t.input, t.output, t.cacheRead, t.cacheWrite, t.total], [2, 10, 4, 6, 22]);
  assert.equal(scan.model, 'm1');
  assert.equal(scan.last - scan.first, 8000);
});

test('the fixture history becomes runs: tokens, times, model, status, list-price cost', async () => {
  const { createHistory } = await history();
  const h = createHistory(ROOT, { configDir: CONFIG });
  assert.equal(h.count, 0);
  await h.refresh();
  const runs = h.runs(await tasksOfBoard());
  assert.equal(runs.length, 4);
  const by = Object.fromEntries(runs.map(r => [r.id, r]));
  // a1: one message in three lines counted once, the largest reading of each count
  const a1 = by.a1;
  assert.equal(a1.source, 'history');
  assert.equal(a1.role, 'backend');
  assert.equal(a1.type, 'bdh-stack:backend');
  assert.equal(a1.description, 'Build S1-02 login endpoint');
  assert.deepEqual([a1.tokens.input, a1.tokens.output, a1.tokens.cacheRead, a1.tokens.cacheWrite, a1.tokens.total], [11, 60, 300, 50, 421]);
  assert.equal(a1.model, 'claude-opus-5'); // the last message's, not the meta's
  assert.equal(a1.effort, null);
  assert.equal(a1.startTime, Date.parse('2026-01-01T10:00:00.000Z'));
  assert.equal(a1.endTime, Date.parse('2026-01-01T10:01:00.000Z'));
  assert.equal(a1.status, 'completed');
  assert.equal(a1.costUsd, null); // claude-opus-5 has no list price here
  assert.equal(a1.costUnpriced, true);
  assert.equal('costEstimated' in a1, false);
  assert.equal(a1.taskId, 2); // S1-02
  // a2: the team lead's sprint planning
  assert.equal(by.a2.effort, 'high');
  assert.equal(by.a2.role, 'team-lead');
  assert.equal(by.a2.tokens.total, 2310);
  // 10 in, 300 out, 1000 read, 1000 written at claude-sonnet-5-5's list prices
  assert.equal(by.a2.costUsd, (10 * 2 + 300 * 10 + 1000 * 0.1 + 1000 * 2.5) / 1e6);
  assert.equal(by.a2.costEstimated, true);
  assert.equal(by.a2.taskId, null);
  // a3: never finished, nothing counted, the meta's model
  assert.equal(by.a3.status, 'unfinished');
  assert.equal(by.a3.tokens.total, 0);
  assert.equal(by.a3.model, 'claude-haiku-5');
  assert.equal(by.a3.endTime - by.a3.startTime, 30000);
  // a4: no transcript file; stopped by the user; its time is the file's
  assert.equal(by.a4.status, 'killed');
  assert.equal(by.a4.tokens.total, 0);
  assert.equal(by.a4.taskId, 1);
  assert.ok(by.a4.startTime > 0);
  // newest first
  assert.ok(runs[0].startTime >= runs[1].startTime);
  // The run keeps no extra fields but the contract's (and `full` only when long).
  assert.equal('full' in a1, false);
});

test('a missing folder, an empty one and bad files are skipped silently', async () => {
  const { createHistory } = await history();
  const none = createHistory('C:\\Nothing\\Here', { configDir: CONFIG });
  await none.refresh();
  assert.deepEqual(none.runs([]), []);
  const missing = createHistory(ROOT, { configDir: path.join(os.tmpdir(), 'bdh-no-such-config') });
  await missing.refresh();
  assert.equal(missing.count, 0);
  // A meta that is not JSON and a transcript with only bad lines: one run left out, no error.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bdh-hist-'));
  try {
    const sub = path.join(tmp, 'projects', 'c--fake-proj', 's1', 'subagents');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, 'agent-bad.meta.json'), '{nope');
    fs.writeFileSync(path.join(sub, 'agent-ok.meta.json'), JSON.stringify({ agentType: 'qa', description: 'x', finished: true }));
    fs.writeFileSync(path.join(sub, 'agent-ok.jsonl'), 'junk\n\u0000\n"usage" "assistant"\n');
    fs.writeFileSync(path.join(sub, 'notes.txt'), 'x');
    const h = createHistory(ROOT, { configDir: tmp });
    await h.refresh();
    assert.deepEqual(h.runs([]).map(r => r.id), ['ok']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('a transcript over the size cap is skipped, and so is the rest of the history kept', async () => {
  const { createHistory } = await history();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bdh-hist-'));
  try {
    const sub = path.join(tmp, 'projects', 'c--fake-proj', 's1', 'subagents');
    fs.mkdirSync(sub, { recursive: true });
    for (const id of ['small', 'huge']) fs.writeFileSync(path.join(sub, `agent-${id}.meta.json`), JSON.stringify({ agentType: 'qa', description: id, finished: true }));
    fs.writeFileSync(path.join(sub, 'agent-small.jsonl'), '{"type":"user","timestamp":"2026-01-01T00:00:00.000Z"}\n');
    fs.writeFileSync(path.join(sub, 'agent-huge.jsonl'), ('{"type":"user","timestamp":"2026-01-01T00:00:00.000Z","pad":"' + 'x'.repeat(2000) + '"}\n').repeat(3));
    const h = createHistory(ROOT, { configDir: tmp, maxBytes: 1000 });
    await h.refresh();
    assert.deepEqual(h.runs([]).map(r => r.id), ['small']);
    // With the default cap (50 MB) both are read.
    const all = createHistory(ROOT, { configDir: tmp });
    await all.refresh();
    assert.equal(all.runs([]).length, 2);
    assert.ok((await history()).MAX_TRANSCRIPT_BYTES >= 50 * 1024 * 1024);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the newest maxRuns are kept, and a refresh reads only what changed', async () => {
  const { createHistory } = await history();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bdh-hist-'));
  try {
    const sub = path.join(tmp, 'projects', 'c--fake-proj', 's1', 'subagents');
    fs.mkdirSync(sub, { recursive: true });
    for (let i = 0; i < 5; i++) {
      fs.writeFileSync(path.join(sub, `agent-r${i}.meta.json`), JSON.stringify({ agentType: 'qa', description: `r${i}`, finished: true }));
      const line = (ts) => JSON.stringify({ type: 'user', timestamp: ts }) + '\n';
      fs.writeFileSync(path.join(sub, `agent-r${i}.jsonl`), line(`2026-01-0${i + 1}T00:00:00.000Z`));
      const t = new Date(`2026-01-0${i + 1}T00:00:00.000Z`);
      fs.utimesSync(path.join(sub, `agent-r${i}.jsonl`), t, t);
    }
    const h = createHistory(ROOT, { configDir: tmp, maxRuns: 3 });
    await h.refresh();
    assert.deepEqual(h.runs([]).map(r => r.id), ['r4', 'r3', 'r2']);
    const v = h.version;
    await Promise.all([h.refresh(), h.refresh()]);
    assert.equal(h.version, v + 1); // overlapping refreshes share one read
    assert.equal(h.runs([]).length, 3);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('merging history into live runs is by agent id, prefers the live reading, and is idempotent', async () => {
  const { createHistory } = await history();
  const { mergeRuns, agentRun } = await model();
  const tasks = await tasksOfBoard();
  const h = createHistory(ROOT, { configDir: CONFIG });
  await h.refresh();
  const past = h.runs(tasks);
  const live = {
    a1: agentRun({ id: 'a1', type: 'bdh-stack:backend', description: 'Build S1-02 login endpoint', status: 'running', startTime: 5, tokenCount: 7, cost: { usd: 0.5 } }, 10, undefined, tasks),
    z9: agentRun({ id: 'z9', description: 'only live', startTime: 6 }, 10, undefined, tasks),
  };
  const once = mergeRuns(live, past);
  assert.equal(Object.keys(once).length, 5); // 4 past + z9; a1 once
  assert.equal(once.a1.source, 'live');
  assert.equal(once.a1.tokens.total, 7); // the live reading
  assert.equal(once.a1.costUsd, 0.5);
  assert.equal(once.a1.startTime, 5);
  assert.equal(once.a2.source, 'history');
  assert.equal(once.z9.source, 'live');
  // Merging again, in any shape, changes nothing.
  assert.deepEqual(mergeRuns(live, past), once);
  // ... also when the live side is the merged result's own live runs.
  assert.deepEqual(mergeRuns(Object.fromEntries(Object.entries(once).filter(([, r]) => r.source === 'live')), past), once);
  assert.deepEqual(mergeRuns({}, []), {});
  assert.deepEqual(mergeRuns(null, null), {});
});

test('overhead: a sprint named without a task label goes to that sprint, the rest to unmatched', async () => {
  const { sprintOf, classifyRun } = await model();
  const tasks = await tasksOfBoard();
  assert.equal(sprintOf('Plan Sprint 2: contracts', tasks), 'Sprint 2');
  assert.equal(sprintOf('Sprint 1 review', tasks), 'Sprint 1');
  assert.equal(sprintOf('S2 planning', tasks), 'Sprint 2');
  assert.equal(sprintOf('sprint #2 retro', tasks), 'Sprint 2');
  assert.equal(sprintOf('Plan Sprint 9', tasks), null); // no such group on the board
  assert.equal(sprintOf('Review S1-02 for Sprint 1', tasks), null); // names a task label
  assert.equal(sprintOf('Review S1-99 in sprint 1', tasks), 'Sprint 1'); // a label no task has is not a task
  assert.equal(sprintOf('Look around', tasks), null);
  assert.equal(sprintOf('S12 planning', tasks), null);
  const run = (over) => ({ id: 'r', taskId: null, description: '', ...over });
  assert.equal(classifyRun(run({ taskId: 2 }), tasks).kind, 'task');
  assert.equal(classifyRun(run({ taskId: 99, description: 'Sprint 1 plan' }), tasks).kind, 'sprint');
  assert.equal(classifyRun(run({ description: 'Sprint 1 plan' }), tasks).group, 'Sprint 1');
  assert.equal(classifyRun(run({ description: 'hello' }), tasks).kind, 'unmatched');
  // The long text is used when a run carries it.
  assert.equal(classifyRun(run({ description: 'x', full: 'S2 planning' }), tasks).kind, 'sprint');
});

async function fullStats() {
  const { createHistory } = await history();
  const { buildStats, agentRun, withHistory, addTokens, emptyTokens } = await model();
  const tasks = await tasksOfBoard();
  const h = createHistory(ROOT, { configDir: CONFIG });
  await h.refresh();
  const live = {
    l1: agentRun({ id: 'l1', type: 'bdh-stack:qa', description: 'Check S1-03 page', status: 'completed', taskStatus: 'completed', startTime: 100, tokenCount: 1000, cost: { usd: 0.4 } }, 600, undefined, tasks),
    l2: agentRun({ id: 'l2', type: 'bdh-stack:team-lead', description: 'Sprint 1 review', status: 'completed', taskStatus: 'completed', startTime: 200, tokenCount: 500, cost: { usd: 0.1 } }, 700, undefined, tasks),
  };
  const main = { input: 10, output: 20, cacheRead: 30, cacheWrite: 40, total: 100 };
  const stats = buildStats({ now: 1000, project: 'p', usage: { cost: { usd: 2 } }, model: 'm', effort: null, main, runs: live, tasks, records: [] });
  return { stats, tasks, past: h.runs(tasks), withHistory, main, addTokens, emptyTokens };
}

test('stats: byGroup, coverage, overhead and source from the live runs alone', async () => {
  const { stats } = await fullStats();
  assert.deepEqual(stats.coverage, { tasks: 4, tasksWithUsage: 1 });
  assert.deepEqual(Object.keys(stats.byGroup), ['Sprint 1', 'Sprint 2']);
  assert.deepEqual(stats.byGroup['Sprint 1'].tasks, 3);
  assert.equal(stats.byGroup['Sprint 1'].tasksWithUsage, 1);
  assert.equal(stats.byGroup['Sprint 1'].runs, 2); // the task's run and the sprint's review
  assert.equal(stats.byGroup['Sprint 1'].tokens.total, 1500);
  assert.equal(stats.byGroup['Sprint 1'].costUsd, 0.5);
  assert.equal(stats.byGroup['Sprint 2'].runs, 0);
  assert.equal(stats.byGroup['Sprint 2'].costUsd, null);
  assert.equal(stats.byGroup['Sprint 2'].durationMs, 0);
  assert.deepEqual(Object.keys(stats.overhead.bySprint), ['Sprint 1']);
  assert.equal(stats.overhead.bySprint['Sprint 1'].runs, 1);
  assert.equal(stats.overhead.bySprint['Sprint 1'].tokens.total, 500);
  assert.equal(stats.overhead.bySprint['Sprint 1'].durationMs, 500);
  assert.deepEqual(stats.overhead.unmatched.runs, 0);
  // The main conversation: the session's tokens without its agents; cost without theirs.
  assert.equal(stats.overhead.mainChat.tokens.total, 100);
  assert.ok(Math.abs(stats.overhead.mainChat.costUsd - 1.5) < 1e-9);
  assert.equal(stats.overhead.mainChat.allTime, null);
  assert.ok(stats.agents.every(a => a.source === 'live'));
});

test('stats with history: more runs, sections worked out again, session parts kept', async () => {
  const { stats, tasks, past, withHistory } = await fullStats();
  const s = withHistory(stats, past, tasks);
  assert.equal(s.agents.length, 2 + 4);
  assert.equal(s.agents.filter(a => a.source === 'history').length, 4);
  assert.ok(s.agents.every(a => 'durationMs' in a && !('lastSeen' in a)));
  // S1-02 (a1) and S1-01 (a4) from history, S1-03 from live.
  assert.deepEqual(s.coverage, { tasks: 4, tasksWithUsage: 3 });
  assert.equal(s.byGroup['Sprint 1'].tasksWithUsage, 3);
  assert.equal(s.byGroup['Sprint 1'].runs, 4); // l1, a1, a4 on tasks, and l2 as the sprint's overhead
  assert.equal(s.overhead.bySprint['Sprint 1'].runs, 1);
  assert.equal(s.overhead.bySprint['Sprint 2'].runs, 1); // a2, Plan Sprint 2
  assert.equal(s.overhead.bySprint['Sprint 2'].tokens.total, 2310);
  assert.equal(s.overhead.bySprint['Sprint 2'].costUsd, 0.00562); // a2's list-price estimate
  assert.equal(s.byGroup['Sprint 2'].costUsd, 0.00562);
  assert.equal(s.agents.find(a => a.id === 'a2').costEstimated, true);
  assert.equal(s.overhead.unmatched.runs, 1); // a3
  assert.equal(s.byGroup['Sprint 2'].runs, 1);
  assert.equal(s.byGroup['Sprint 2'].tasksWithUsage, 0);
  assert.equal(s.byTask['2'].runs, 1);
  assert.equal(s.byTask['2'].tokens.total, 421);
  assert.equal(s.byRole['team-lead'].runs, 2);
  // Every run lands in exactly one place.
  const placed = Object.values(s.byGroup).reduce((n, g) => n + g.runs, 0) + s.overhead.unmatched.runs;
  assert.equal(placed, s.agents.length);
  // What is about the session did not move: history is other sessions' work.
  assert.deepEqual(s.session, stats.session);
  assert.deepEqual(s.totals, stats.totals);
  assert.deepEqual(s.overhead.mainChat, stats.overhead.mainChat);
  // Doing it again over its own output (live runs only are read from it) gives the same.
  assert.deepEqual(withHistory(s, past, tasks), s);
  assert.deepEqual(withHistory(stats, past, tasks), s);
  // No history: the same numbers as without.
  assert.deepEqual(withHistory(stats, [], tasks).byGroup, stats.byGroup);
  // Not available stays as it is.
  assert.deepEqual(withHistory({ available: false }, past, tasks), { available: false });
});

test('the main conversation line is never negative and carries the all-time part', async () => {
  const { buildStats, emptyTokens } = await model();
  const rec = (id, main) => ({ sessionId: id, at: 1, costUsd: 1, tokens: { ...emptyTokens(), total: 500 }, runs: 0, ...(main ? { mainTokens: { ...emptyTokens(), total: main } } : {}) });
  const s = buildStats({ now: 1, project: 'p', usage: { cost: { usd: 0.1 } }, model: null, effort: null, main: null, runs: {}, tasks: [], records: [rec('a', 40), rec('b', 60), rec('old')] });
  assert.equal(s.overhead.mainChat.tokens.total, 0);
  assert.equal(s.overhead.mainChat.costUsd, 0.1);
  assert.equal(s.overhead.mainChat.allTime.tokens.total, 100);
  assert.equal(s.overhead.mainChat.allTime.sessions, 2);
  assert.equal(s.overhead.mainChat.allTime.costUsd, null);
  const noCost = buildStats({ now: 1, project: 'p', usage: null, model: null, effort: null, main: null, runs: {}, tasks: [], records: [] });
  assert.equal(noCost.overhead.mainChat.costUsd, null);
  assert.deepEqual(noCost.coverage, { tasks: 0, tasksWithUsage: 0 });
  assert.deepEqual(noCost.byGroup, {});
  assert.deepEqual(noCost.overhead.bySprint, {});
  // A live run dearer than the session (a different estimate) does not make it negative.
  const { agentRun } = await model();
  const over = buildStats({ now: 1, project: 'p', usage: { cost: { usd: 0.1 } }, model: null, effort: null, main: { ...emptyTokens(), total: 5 }, runs: { x: agentRun({ id: 'x', tokenCount: 50, cost: { usd: 3 } }, 1, undefined, []) }, tasks: [], records: [] });
  assert.equal(over.overhead.mainChat.costUsd, 0);
  assert.equal(over.overhead.mainChat.tokens.total, 5);
});

test('group names that look like object keys are safe', async () => {
  const { buildStats } = await model();
  const s = buildStats({
    now: 1, project: 'p', usage: null, model: null, effort: null, main: null, runs: {},
    tasks: [{ id: 1, label: 't1', title: 'T1 a', status: 'ready', group: '__proto__' }, { id: 2, label: 't2', title: 'T2 b', status: 'ready', group: 'constructor' }],
    records: [],
  });
  assert.deepEqual(Object.keys(s.byGroup).sort(), ['__proto__', 'constructor'].sort());
  assert.equal(JSON.parse(JSON.stringify(s)).coverage.tasks, 2);
});

test('the planet serves history in /stats.json, read-only, and without it serves the module\'s own', async () => {
  const { makeServer } = await planet();
  const { createHistory } = await history();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bdh-root-'));
  fs.mkdirSync(path.join(tmp, '.bdh-stack'));
  fs.writeFileSync(path.join(tmp, '.bdh-stack', 'tasks.md'), BOARD_TEXT);
  const token = 'f'.repeat(32);
  const h = createHistory(ROOT, { configDir: CONFIG });
  const run = async (history) => {
    const server = makeServer(tmp, { token, history });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const body = JSON.stringify({ available: true, updatedAt: 1000, session: { tokens: null, costUsd: null }, totals: { tokens: null }, agents: [] });
      assert.equal((await fetch(`${base}/stats`, { method: 'POST', headers: { 'x-planet-token': token }, body })).status, 204);
      return await (await fetch(`${base}/stats.json`)).json();
    } finally {
      await new Promise(r => server.close(r));
    }
  };
  try {
    const plain = await run(null);
    assert.equal(plain.agents.length, 0);
    const got = await run(h);
    assert.equal(got.agents.length, 4);
    assert.ok(got.agents.every(a => a.source === 'history'));
    assert.deepEqual(got.coverage, { tasks: 4, tasksWithUsage: 2 });
    assert.equal(got.overhead.bySprint['Sprint 2'].runs, 1);
    assert.equal(got.overhead.unmatched.runs, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('a board task is linked to its group so the stats can group it', async () => {
  const { parse } = await board();
  const { tasks } = parse(BOARD_TEXT);
  assert.deepEqual([...new Set(tasks.map(t => t.group))], ['Sprint 1', 'Sprint 2']);
  assert.equal(tasks[1].status, 'ready'); // S1-02 waits on S1-01, which is done
  assert.equal(tasks[2].status, 'blocked'); // S1-03 waits on S1-02, which is not
});

test('labels named in one group: the run is that group\'s overhead, never split between tasks', async () => {
  const { classifyRun, buildStats, agentRun, withHistory } = await model();
  const { labelsNamed } = await board();
  const text = [
    '## Sprint 1: A',
    '- [x] S1-01 One — owner: backend',
    '- [ ] S1-02 Two — owner: backend',
    '- [ ] S1-03 Three — owner: qa',
    '- [ ] S1-04 Four — owner: qa',
    '## Sprint 2: B',
    '- [ ] S2-01 Five — owner: backend',
    '- [ ] S2-02 Six — owner: backend',
    '## Backlog',
    '- [ ] S1-02 Again — owner: backend',
    '',
  ].join('\n');
  const { tasksOf } = await model();
  const tasks = tasksOf(text);
  const run = (description, extra = {}) => ({ id: 'r', taskId: null, description, ...extra });
  const c = d => classifyRun(run(d), tasks);
  // Several labels of one group, written out, as a list, with "+" or as a range.
  for (const d of ['Build S2-01, S2-02', 'Designer S2-01 + S2-02', 'S2-01 and S2-02 together', 'Build S2-01..S2-02']) {
    const r = c(d);
    assert.deepEqual([r.kind, r.group, r.scope], ['sprint', 'Sprint 2', 'sprint'], d);
    assert.deepEqual(r.labels, ['S2-01', 'S2-02'], d);
  }
  // A range counts every board label inside it, and one end that is not on the board counts for nothing.
  assert.deepEqual(labelsNamed('Build S1-01..S1-04 now', ['s1-01', 's1-02', 's1-03', 's1-04', 's2-01']), ['s1-01', 's1-02', 's1-03', 's1-04']);
  assert.deepEqual(labelsNamed('S1-01 to S1-03', ['s1-01', 's1-03']), ['s1-01', 's1-03']);
  assert.deepEqual(labelsNamed('S1-01..S1-09', ['s1-01', 's1-02']), ['s1-01', 's1-02']);
  assert.deepEqual(labelsNamed('nothing here', ['s1-01']), []);
  const range = c('Build S1-01..S1-03 foundations');
  assert.deepEqual([range.kind, range.group, range.labels], ['sprint', 'Sprint 1', ['S1-01', 'S1-02', 'S1-03']]);
  // Labels across groups stay unmatched, but keep what they named.
  const span = c('Build S1-03 and S2-01');
  assert.equal(span.kind, 'unmatched');
  assert.equal(span.scope, 'unmatched');
  assert.deepEqual(span.labels, ['S1-03', 'S2-01']);
  assert.equal(c('Build S1-01..S2-02').kind, 'unmatched'); // different prefixes: its ends only
  // A label two groups share, with a label only one has, narrows to that group; alone it stays open.
  assert.deepEqual([c('S1-02 and S1-03').kind, c('S1-02 and S1-03').group], ['sprint', 'Sprint 1']);
  assert.equal(c('S1-02 alone, then S2-01').kind, 'unmatched');
  // A label no task has is ignored; a sprint name still works; labels beat the sprint name.
  assert.equal(c('Build S9-01 and S2-01 for Sprint 1').group, 'Sprint 2');
  assert.equal(c('Plan Sprint 2').scope, 'sprint');
  assert.deepEqual(c('Plan Sprint 2').labels, []);
  // A single matched task: scope 'task', and the label it named.
  const one = classifyRun(run('S1-01 setup', { taskId: 1 }), tasks);
  assert.deepEqual([one.kind, one.scope, one.labels], ['task', 'task', ['S1-01']]);
  assert.deepEqual(classifyRun(run('Write the clean install test', { taskId: 1 }), tasks).labels, []);
  // At most 10 labels are shown.
  const many = tasksOf(['## Sprint 1: A', ...Array.from({ length: 14 }, (_, i) => `- [ ] S1-${String(i + 1).padStart(2, '0')} T — owner: qa`), ''].join('\n'));
  const wide = classifyRun(run('Build S1-01..S1-14'), many);
  assert.equal(wide.scope, 'sprint');
  assert.equal(wide.labels.length, 10);

  // In the stats: the overhead and the group count them, coverage does not, and the run says so.
  const live = {
    m1: agentRun({ id: 'm1', description: 'Build S2-01 and S2-02', status: 'completed', taskStatus: 'completed', startTime: 100, tokenCount: 700, cost: { usd: 0.7 } }, 900, undefined, tasks),
    m2: agentRun({ id: 'm2', description: 'S1-03 + S2-01', status: 'completed', taskStatus: 'completed', startTime: 100, tokenCount: 50 }, 900, undefined, tasks),
    m3: agentRun({ id: 'm3', description: 'S1-04 fix', status: 'completed', taskStatus: 'completed', startTime: 100, tokenCount: 10 }, 900, undefined, tasks),
  };
  const stats = buildStats({ now: 1000, project: 'p', usage: null, model: null, effort: null, main: null, runs: live, tasks, records: [] });
  assert.equal(stats.overhead.bySprint['Sprint 2'].runs, 1);
  assert.equal(stats.overhead.bySprint['Sprint 2'].tokens.total, 700);
  assert.equal(stats.overhead.bySprint['Sprint 2'].costUsd, 0.7);
  assert.equal(stats.byGroup['Sprint 2'].runs, 1);
  assert.equal(stats.byGroup['Sprint 2'].tasksWithUsage, 0);
  assert.equal(stats.overhead.unmatched.runs, 1); // S1-03 + S2-01 spans two groups
  assert.deepEqual(stats.coverage, { tasks: 7, tasksWithUsage: 1 }); // only S1-04
  const by = Object.fromEntries(stats.agents.map(a => [a.id, a]));
  assert.deepEqual([by.m1.scope, by.m1.labels], ['sprint', ['S2-01', 'S2-02']]);
  assert.deepEqual([by.m2.scope, by.m2.labels], ['unmatched', ['S1-03', 'S2-01']]);
  assert.deepEqual([by.m3.scope, by.m3.labels], ['task', ['S1-04']]);
  assert.equal(Object.keys(by.m1).includes('full'), false);
  // History merge keeps it, and a second pass gives the same.
  assert.deepEqual(withHistory(stats, [], tasks), stats);
});
