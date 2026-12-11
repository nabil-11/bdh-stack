'use strict';
// List-price estimates for past (history) runs: the price table, a model with no
// price, the 5-minute/1-hour cache write split, Haiku 5.5's long-prompt tier, and
// the totals that include these costs.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const model = () => import(pathToFileURL(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'stats-model.js')).href);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

const MILLION = { input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 1e6 };

test('the price table: per-million rates of the page, checked on a date', async () => {
  const { PRICES, PRICES_CHECKED, PRICES_SOURCE } = await model();
  assert.match(PRICES_CHECKED, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(PRICES_SOURCE, /^https:\/\/platform\.claude\.com\/docs\/en\/about-claude\/pricing$/);
  assert.deepEqual(PRICES['claude-sonnet-5-5'], { input: 2, output: 10, write5m: 2.5, write1h: 4, read: 0.1 });
  assert.deepEqual(PRICES['claude-opus-5-5'], { input: 4, output: 20, write5m: 5, write1h: 8, read: 0.2 });
  assert.equal(PRICES['claude-haiku-5-5'].input, 0.1);
  assert.equal(PRICES['claude-haiku-5-5'].long.over, 100000);
});

test('one request is priced per model from its four counts', async () => {
  const { priceRequest } = await model();
  close(priceRequest('claude-sonnet-5-5', MILLION), 2 + 10 + 0.1 + 2.5);
  close(priceRequest('claude-opus-5-5', MILLION), 4 + 20 + 0.2 + 5);
  close(priceRequest('claude-haiku-5-5', { input: 1000, output: 1000, cacheRead: 1000, cacheWrite: 1000 }), (0.1 + 0.5 + 0.01 + 0.125) / 1000);
  // A date suffix, "-latest" and a context tag do not change the model.
  close(priceRequest('claude-sonnet-5-5-20260301', MILLION), 14.6);
  close(priceRequest('Claude-Sonnet-5-5[1m]', MILLION), 14.6);
  // Nothing used costs nothing; bad numbers count as zero.
  assert.equal(priceRequest('claude-opus-5-5', {}), 0);
  assert.equal(priceRequest('claude-opus-5-5', { input: NaN, output: -5 }), 0);
});

test('a model with no price gives null: older, unknown, missing, or named like an Object member', async () => {
  const { priceRequest, priceOf } = await model();
  for (const m of ['claude-opus-4-1', 'claude-sonnet-4-6', 'claude-haiku-4-5-20251001', 'claude-opus-5', 'gpt-x', '', null, undefined, '__proto__', 'constructor', '<synthetic>']) {
    assert.equal(priceOf(m), null, String(m));
    assert.equal(priceRequest(m, MILLION), null, String(m));
  }
});

test('cache writes split 5m/1h are priced each; without the split all are 5-minute', async () => {
  const { priceRequest, newScan, scanLine, priceScan } = await model();
  const t = { cacheWrite: 1e6 };
  close(priceRequest('claude-sonnet-5-5', t), 2.5);
  close(priceRequest('claude-sonnet-5-5', { ...t, write1h: 1e6 }), 4);
  close(priceRequest('claude-sonnet-5-5', { ...t, write1h: 4e5 }), 0.6 * 2.5 + 0.4 * 4);
  close(priceRequest('claude-sonnet-5-5', { ...t, write1h: 9e9 }), 4); // never more than the writes
  // From a transcript line's cache_creation object.
  const line = (id, cc) => JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T00:00:01.000Z', message: { id, model: 'claude-sonnet-5-5', usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1e6, ...(cc ? { cache_creation: cc } : {}) } } });
  const split = newScan();
  scanLine(split, line('a', { ephemeral_5m_input_tokens: 6e5, ephemeral_1h_input_tokens: 4e5 }));
  close(priceScan(split).costUsd, 0.6 * 2.5 + 0.4 * 4);
  const plain = newScan();
  scanLine(plain, line('a'));
  close(priceScan(plain).costUsd, 2.5);
});

test('Haiku 5.5 is priced per request: a prompt over 100k tokens (input + cache) pays the higher rates', async () => {
  const { priceRequest, newScan, scanLine, priceScan, priceTotals, tokensOfUsage } = await model();
  const small = { input: 50000, output: 1000, cacheRead: 50000 }; // 100,000: not over
  const big = { input: 50000, output: 1000, cacheRead: 50001 };
  close(priceRequest('claude-haiku-5-5', small), (50000 * 0.1 + 1000 * 0.5 + 50000 * 0.01) / 1e6);
  close(priceRequest('claude-haiku-5-5', big), (50000 * 0.5 + 1000 * 2.5 + 50001 * 0.05) / 1e6);
  const line = (id, u) => JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T00:00:01.000Z', message: { id, model: 'claude-haiku-5-5', usage: u } });
  const scan = newScan();
  scanLine(scan, line('m1', { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0 }));
  scanLine(scan, line('m2', { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 150000, cache_creation_input_tokens: 0 }));
  close(priceScan(scan).costUsd, (10 * 0.1 + 10 * 0.5 + 1000 * 0.01) / 1e6 + (10 * 0.5 + 10 * 2.5 + 150000 * 0.05) / 1e6);
  // From totals alone the tier is unknowable, so it is not guessed.
  assert.deepEqual(priceTotals('claude-haiku-5-5', tokensOfUsage([{ input_tokens: 5 }])), { costUsd: null, unpriced: true });
});

test('a scan is priced request by request, with each message its own model', async () => {
  const { newScan, scanLine, priceScan } = await model();
  const line = (id, m, u) => JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T00:00:01.000Z', message: { id, model: m, usage: u } });
  const scan = newScan();
  scanLine(scan, line('a', 'claude-sonnet-5-5', { input_tokens: 1e6 }));
  scanLine(scan, line('a', 'claude-sonnet-5-5', { input_tokens: 1e6 })); // the same message again
  scanLine(scan, line('b', 'claude-opus-5-5', { output_tokens: 1e6 }));
  assert.deepEqual([priceScan(scan).costUsd, priceScan(scan).unpriced], [22, false]);
  // One request on an unpriced model: the whole run is unpriced, not partly.
  scanLine(scan, line('c', 'claude-opus-4-1', { output_tokens: 10 }));
  assert.deepEqual(priceScan(scan), { costUsd: null, unpriced: true });
  // No usage at all: no cost, and not "unpriced".
  assert.deepEqual(priceScan(newScan()), { costUsd: null, unpriced: false });
});

test('a history run carries its estimate, flagged; an unpriced model has null and a flag; live runs keep /cost', async () => {
  const { historyRun, tokensOfUsage, agentRun, mergeRuns } = await model();
  const usage = [{ input_tokens: 1e6, output_tokens: 1e5, cache_read_input_tokens: 2e6, cache_creation_input_tokens: 1e5 }];
  const scan = model => ({ first: 1, last: 2, model, tokens: tokensOfUsage(usage) });
  const priced = historyRun('p', { agentType: 'bdh-stack:backend', finished: true }, scan('claude-sonnet-5-5'), [], 0);
  close(priced.costUsd, 2 + 1 + 0.2 + 0.25);
  assert.equal(priced.costEstimated, true);
  assert.equal('costUnpriced' in priced, false);
  const old = historyRun('o', {}, scan('claude-opus-4-1'), [], 0);
  assert.equal(old.costUsd, null);
  assert.equal(old.costUnpriced, true);
  assert.equal('costEstimated' in old, false);
  // The meta's model is used when the transcript shows none.
  assert.equal(historyRun('m', { model: 'claude-opus-5-5' }, scan(null), [], 0).costEstimated, true);
  // A run with no tokens: no cost, no flag.
  const empty = historyRun('e', {}, { first: null, last: null, model: null, tokens: tokensOfUsage([]) }, [], 5);
  assert.equal(empty.costUsd, null);
  assert.equal('costUnpriced' in empty, false);
  assert.equal('costEstimated' in empty, false);
  // A reader may hand over its own pricing of the scan.
  assert.equal(historyRun('r', {}, { ...scan('claude-opus-4-1'), cost: { costUsd: 1.25, unpriced: false } }, [], 0).costUsd, 1.25);
  // The same agent live and in history: the live /cost figure stays, with no estimate flag.
  const live = { p: agentRun({ id: 'p', startTime: 1, cost: { usd: 9 } }, 5, undefined, []) };
  const merged = mergeRuns(live, [priced]);
  assert.equal(merged.p.costUsd, 9);
  assert.equal('costEstimated' in merged.p, false);
});

test('the totals include history costs: byTask, byRole, byGroup, overhead; unpriced runs add nothing', async () => {
  const { historyRun, tokensOfUsage, withHistory, tasksOf } = await model();
  const tasks = tasksOf(['## Sprint 1: Base', '- [ ] S1-01 Setup — owner: backend — blocked by: nothing', '- [ ] S1-02 Login — owner: backend — blocked by: nothing', '## Sprint 2: Next', '- [ ] S2-01 Reset — owner: backend — blocked by: nothing', ''].join('\n'));
  const tok = n => tokensOfUsage([{ output_tokens: n }]); // n million output tokens
  const run = (id, desc, m, n) => historyRun(id, { agentType: 'bdh-stack:backend', description: desc, finished: true }, { first: 1000, last: 2000, model: m, tokens: tok(n) }, tasks, 0);
  const past = [
    run('h1', 'Build S1-01', 'claude-sonnet-5-5', 1e6), // $10, task S1-01
    run('h2', 'Build S1-01 again', 'claude-opus-5-5', 1e6), // $20, task S1-01
    run('h3', 'Review Sprint 1', 'claude-sonnet-5-5', 5e5), // $5, Sprint 1 overhead
    run('h4', 'Something else entirely', 'claude-sonnet-5-5', 1e5), // $1, unmatched
    run('h5', 'Build S1-02', 'claude-opus-4-1', 1e6), // no price: adds nothing
  ];
  const stats = { available: true, updatedAt: 5000, session: { tokens: null, costUsd: null }, totals: { tokens: null, costUsd: null }, agents: [] };
  const s = withHistory(stats, past, tasks);
  close(s.byTask['1'].costUsd, 30);
  assert.equal(s.byTask['2'].costUsd, null); // its only run is unpriced
  assert.equal(s.byTask['2'].runs, 1);
  close(s.byRole.backend.costUsd, 36);
  close(s.byGroup['Sprint 1'].costUsd, 35); // the tasks' runs and the sprint's overhead
  assert.equal(s.byGroup['Sprint 2'].costUsd, null);
  close(s.overhead.bySprint['Sprint 1'].costUsd, 5);
  close(s.overhead.unmatched.costUsd, 1);
  // The estimate flag reaches the page's run list; the unpriced flag too.
  const by = Object.fromEntries(s.agents.map(a => [a.id, a]));
  assert.equal(by.h1.costEstimated, true);
  assert.equal(by.h5.costUnpriced, true);
  // The session's own figures do not take history costs.
  assert.equal(s.overhead.mainChat.costUsd, null);
  // Doing it again over its own output changes nothing.
  assert.deepEqual(withHistory(s, past, tasks), s);
});

test('Haiku 5.5 tier boundary: exactly 100000 prompt tokens is the low tier, one more is the high tier', async () => {
  const { priceRequest } = await model();
  close(priceRequest('claude-haiku-5-5', { input: 100000 }), 0.01);
  close(priceRequest('claude-haiku-5-5', { input: 50000, cacheRead: 50000 }), 0.0055);
  close(priceRequest('claude-haiku-5-5', { input: 100001 }), 100001 * 0.5 / 1e6);
  close(priceRequest('claude-haiku-5-5', { input: 50000, cacheRead: 50001 }), (50000 * 0.5 + 50001 * 0.05) / 1e6);
});

test('prices never turn into NaN or Infinity, and a scan with no usage has no cost', async () => {
  const { priceRequest, priceScan, newScan } = await model();
  const c = priceRequest('claude-haiku-5-5', { input: Infinity, output: 1 });
  assert.ok(Number.isFinite(c));
  assert.equal(priceRequest('claude-haiku-5-5', { input: '5', output: NaN }), 0);
  assert.equal(priceRequest('claude-haiku-5-5', {}), 0);
  assert.deepEqual(priceScan(newScan()), { costUsd: null, unpriced: false });
});
