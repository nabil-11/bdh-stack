'use strict';
// planet.html Bus tab: busModel (waves, critical path, cycles, external deps, waits, rel), busRuns/busRunKey, busBoard, busCards, renderBus.
// The page source is read as text, the pure pieces are cut out and run with stubs (there is no browser in the test run).
// Markup checks parse tags and attributes instead of matching whole strings, so extra classes or attributes do not break them.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'planet.html'), 'utf8').replace(/\r\n/g, '\n');
const between = (from, to, what) => {
  const a = html.indexOf(from); assert.ok(a >= 0, 'not found in planet.html: ' + what);
  const b = html.indexOf(to, a); assert.ok(b > a, 'end not found in planet.html: ' + what);
  return html.slice(a, b);
};
const lineEnd = (from, what) => { const a = html.indexOf(from); assert.ok(a >= 0, what); return html.slice(a, html.indexOf('\n', a)); };

const SRC = [
  between('const esc=s=>', 'const NARROW=', 'helpers'),
  'const NARROW=matchMedia("n");',
  between('let T=[],GR=[]', '// ---- header ----', 'board data'),
  between('function busModel()', '// hover or focus a chip', 'bus functions'),
  lineEnd('const dur=ms=>', 'dur')
].join('\n').replace('let PICK=\'\';try{PICK=localStorage.getItem(\'bdh-planet-sprint\')||\'\'}catch{}', 'let PICK=\'\';');

function harness() {
  const mm = { matches: false }, RM = { matches: false };
  const body = `let S=null;
    ${SRC}
    return {build,busModel,busRuns,busRunKey,busBoard,busCards,renderBus,
      getT:()=>T,setS:v=>{S=v},setPick:v=>{PICK=v}};`;
  const h = new Function('matchMedia', 'RM', 'document', body)(() => mm, RM, {});
  h.narrow = v => { mm.matches = v; };
  h.rm = v => { RM.matches = v; };
  return h;
}

// mk([{id, o, st, doing, deps, g, title, label}]) loads a sprint through the page's own build()
function load(tasks, pick = 'S1') {
  const h = harness();
  const gs = [...new Set(tasks.map(t => t.g || 'S1').concat(['S1']))];
  h.build({ tasks: tasks.map(t => ({ id: t.id, title: t.title || ('Task ' + t.id), owner: t.o || 'backend', status: t.st || 'todo', doing: !!t.doing,
    deps: t.deps || [], group: t.g || 'S1', label: t.label === undefined ? 'T' + t.id : t.label })), groups: gs.map(name => ({ name, kind: 'sprint' })) });
  h.setPick(pick);
  return h;
}
const at = (h, id) => h.getT().find(x => x.id === id);

// ---- markup parsing ----
const tagsOf = (s, re) => [...s.matchAll(re)].map(m => m[0]);
const attr = (tag, name) => { const m = tag.match(new RegExp('\\s' + name + '="([^"]*)"')); return m ? m[1] : null; };
const chipTag = (markup, id) => tagsOf(markup, /<g\s[^>]*>/g).find(t => /class="[^"]*\bchipg\b/.test(t) && attr(t, 'data-id') === String(id));
const liTag = (markup, id) => tagsOf(markup, /<li\s[^>]*>/g).find(t => attr(t, 'data-id') === String(id));
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

test('waves: done is 0, a chain deepens, parallel tasks share a wave, done deps do not count', () => {
  const h = load([
    { id: 1, st: 'done' },
    { id: 2, deps: [1] },          // only waits on done work: wave 1
    { id: 3, deps: [2] },
    { id: 4, deps: [3] },
    { id: 5 }, { id: 6 },          // parallel to 2
    { id: 7, deps: [5, 6, 4] }
  ]);
  const m = h.busModel();
  assert.equal(m.wave.get(1), 0);
  assert.deepEqual([2, 3, 4].map(i => m.wave.get(i)), [1, 2, 3]);
  assert.equal(m.wave.get(5), 1); assert.equal(m.wave.get(6), 1);
  assert.equal(m.wave.get(7), 4, 'one more than its deepest open dependency');
  assert.equal(m.nWaves, 4);
});

test('waves: a sprint with no done tasks and one with only done tasks', () => {
  const h = load([{ id: 1 }, { id: 2, deps: [1] }]);
  const m = h.busModel();
  assert.equal(m.nWaves, 2); assert.deepEqual(m.crit.map(x => x.id), [1, 2]);
  const board = h.busBoard(m);
  assert.doesNotMatch(board, />done</, 'no done column when nothing is done');
  assert.match(board, />wave 1</); assert.match(board, />wave 2</);
  const d = load([{ id: 1, st: 'done' }, { id: 2, st: 'done', deps: [1] }]);
  const dm = d.busModel();
  assert.equal(dm.nWaves, 0); assert.deepEqual(dm.crit, []); assert.equal(dm.bottleneck, null); assert.equal(dm.critIds.size, 0);
  assert.doesNotThrow(() => d.busBoard(dm)); assert.doesNotThrow(() => d.busCards(dm)); assert.doesNotThrow(() => d.renderBus());
  assert.doesNotMatch(d.renderBus(), /Critical path/, 'no callout without open work');
});

test('critical path: the longest open chain, ending at the deepest task, one task per wave', () => {
  const h = load([{ id: 1 }, { id: 2, deps: [1] }, { id: 3, deps: [2] }, { id: 4 }, { id: 5, deps: [4] }]);
  const m = h.busModel();
  assert.deepEqual(m.crit.map(x => x.id), [1, 2, 3]);
  assert.equal(m.bottleneck.id, 1, 'bottleneck is the first step');
  assert.deepEqual([...m.critIds].sort(), [1, 2, 3]);
});

test('critical path ties: blocked first, then the lowest id', () => {
  // two equal chains: 1>2 and 3>4; 4 is blocked so its chain wins
  let h = load([{ id: 1 }, { id: 2, deps: [1] }, { id: 3 }, { id: 4, deps: [3], st: 'blocked' }]);
  assert.deepEqual(h.busModel().crit.map(x => x.id), [3, 4]);
  assert.equal(h.busModel().bottleneck.id, 3);
  // no blocked: lowest id
  h = load([{ id: 1 }, { id: 2, deps: [1] }, { id: 3 }, { id: 4, deps: [3] }]);
  assert.deepEqual(h.busModel().crit.map(x => x.id), [1, 2]);
  // tie in the middle: task 5 waits on 2 (blocked) and 3, both wave 1; the blocked one is picked
  h = load([{ id: 2, st: 'blocked' }, { id: 3 }, { id: 5, deps: [3, 2] }]);
  assert.deepEqual(h.busModel().crit.map(x => x.id), [2, 5]);
  // a working task is not "blocked": lowest id wins
  h = load([{ id: 2, doing: true }, { id: 3 }, { id: 5, deps: [3, 2] }]);
  assert.deepEqual(h.busModel().crit.map(x => x.id), [2, 5]);
  h = load([{ id: 3, doing: true }, { id: 2 }, { id: 5, deps: [3, 2] }]);
  assert.deepEqual(h.busModel().crit.map(x => x.id), [2, 5]);
});

test('critical path: a single open task is its own bottleneck', () => {
  const h = load([{ id: 9 }]);
  const m = h.busModel();
  assert.deepEqual(m.crit.map(x => x.id), [9]); assert.equal(m.bottleneck.id, 9);
  assert.match(h.renderBus(), /Critical path: 1 step ·/, 'singular');
});

test('cycle: two members and a self dependency do not hang and are marked', () => {
  const h = load([{ id: 1, deps: [2] }, { id: 2, deps: [1] }, { id: 3, deps: [1] }, { id: 4 }]);
  const m = h.busModel();
  assert.deepEqual([...m.cyc].sort(), [1, 2], 'only the members, not the task hanging off the cycle');
  assert.ok(m.wave.get(3) > m.wave.get(1));
  assert.ok(m.crit.length >= 1 && m.crit.length <= 4);
  const board = h.busBoard(m);
  assert.match(attr(chipTag(board, 1), 'aria-label'), /In a dependency cycle\./);
  assert.doesNotMatch(attr(chipTag(board, 4), 'aria-label'), /cycle/);
  assert.match(attr(chipTag(board, 3), 'aria-label'), /Waits on T1\./);
  assert.match(h.renderBus(), /2 in a cycle/);
  assert.doesNotThrow(() => h.busCards(m));
  assert.doesNotMatch(load([{ id: 1 }]).renderBus(), /in a cycle/);

  const s = load([{ id: 1 }, { id: 2 }]);
  at(s, 1).deps.push(1); // build() drops self deps, so inject one after
  const sm = s.busModel();
  assert.deepEqual([...sm.cyc], [1]);
  assert.equal(sm.wave.get(1), 1);
  assert.doesNotThrow(() => s.busBoard(sm));
  assert.ok(sm.rel.get(1) instanceof Set && !sm.rel.get(1).has(1), 'a task is not related to itself');
});

test('cycle: three members, and a cycle plus a long tail terminate', () => {
  const h = load([{ id: 1, deps: [3] }, { id: 2, deps: [1] }, { id: 3, deps: [2] }, { id: 4, deps: [3] }, { id: 5, deps: [4] }]);
  const m = h.busModel();
  assert.deepEqual([...m.cyc].sort(), [1, 2, 3]);
  assert.equal(m.crit[m.crit.length - 1].id, 5);
  assert.doesNotThrow(() => { h.busBoard(m); h.busCards(m); });
  // every task in a cycle
  const all = load([{ id: 1, deps: [2] }, { id: 2, deps: [3] }, { id: 3, deps: [1] }]);
  assert.equal(all.busModel().cyc.size, 3);
  assert.doesNotThrow(() => all.renderBus());
});

test('external dependencies: other sprint and missing id become ext stubs, not waves', () => {
  const h = load([{ id: 1, g: 'S2' }, { id: 2, deps: [1] }, { id: 3, g: 'S2', st: 'done' }, { id: 4, deps: [3, 2] }]);
  at(h, 2).deps.push(99); // a missing id (build() would have dropped it)
  const m = h.busModel();
  assert.equal(m.wave.get(2), 1, 'external work does not deepen the wave');
  const e2 = m.extOf.get(2);
  assert.equal(e2.length, 2);
  const cross = e2.find(s => s.id === 1), miss = e2.find(s => s.id === 99);
  assert.equal(cross.group, 'S2'); assert.equal(cross.label, 'T1'); assert.equal(cross.done, false);
  assert.equal(miss.label, '#99'); assert.equal(miss.dep, null); assert.equal(miss.done, false);
  assert.equal(m.ext.length, 3, 'one entry per outside dependency in the sprint');
  assert.equal(m.extOf.get(4).length, 1);
  assert.equal(m.extOf.get(4)[0].done, true);
  assert.equal(m.extOf.get(1), undefined, 'tasks of another sprint are not in this one');
  const board = h.busBoard(m);
  assert.match(board, /class="xs\b/, 'stub drawn'); assert.match(board, /class="xs ok"/, 'the done external stub is marked ok');
  assert.match(attr(chipTag(board, 2), 'aria-label'), /Waits on .*T1 \(S2\).*#99 \(other sprint\)/);
  assert.doesNotThrow(() => h.busCards(m));
});

test('waits: unfinished dependencies only, in sprint or not; done tasks wait on nothing', () => {
  const h = load([{ id: 1, st: 'done' }, { id: 2 }, { id: 3, g: 'S2' }, { id: 4, deps: [1, 2, 3] }, { id: 5, st: 'done', deps: [2] }]);
  const m = h.busModel();
  const w = m.waits.get(4);
  assert.deepEqual(w.map(x => x.id), [2, 3], 'the done dependency is not waited on');
  assert.equal(w[0].ext, false); assert.equal(w[1].ext, true); assert.equal(w[1].group, 'S2');
  assert.deepEqual(m.waits.get(5), []);
  assert.deepEqual(m.waits.get(1), []);
  assert.deepEqual(m.waits.get(2), []);
  const cards = h.busCards(m);
  assert.match(attr(liTag(cards, 4), 'aria-label'), /Waits on T2, T3 \(S2\)\./);
  assert.match(cards, /waits on T2, T3 \(S2\)/);
  assert.doesNotMatch(attr(liTag(cards, 5), 'aria-label'), /Waits on/);
});

test('rel: everything upstream and downstream inside the sprint, never itself', () => {
  const h = load([{ id: 1 }, { id: 2, deps: [1] }, { id: 3, deps: [2] }, { id: 4 }, { id: 5, g: 'S2' }, { id: 6, deps: [5] }]);
  const m = h.busModel();
  assert.deepEqual([...m.rel.get(2)].sort(), [1, 3]);
  assert.deepEqual([...m.rel.get(1)].sort(), [2, 3], 'downstream is transitive');
  assert.deepEqual([...m.rel.get(3)].sort(), [1, 2], 'upstream is transitive');
  assert.deepEqual([...m.rel.get(4)], []);
  assert.deepEqual([...m.rel.get(6)], [], 'a cross-sprint dependency is not related');
  const board = h.busBoard(m);
  assert.equal(attr(chipTag(board, 2), 'data-rel').split(',').sort().join(','), '1,3');
  assert.equal(attr(chipTag(board, 4), 'data-rel'), '');
});

test('rel: a cycle does not loop forever', () => {
  const h = load([{ id: 1, deps: [2] }, { id: 2, deps: [1] }]);
  const m = h.busModel();
  assert.deepEqual([...m.rel.get(1)], [2]); assert.deepEqual([...m.rel.get(2)], [1]);
});

test('empty sprint and no tasks at all', () => {
  const h = harness();
  h.build({ tasks: [], groups: [] });
  const m = h.busModel();
  assert.equal(m.L.length, 0); assert.equal(m.nWaves, 0); assert.equal(m.bottleneck, null); assert.deepEqual(m.crit, []);
  assert.match(h.renderBus(), /No tasks in this sprint yet/);
  const e = load([{ id: 1, g: 'S2' }], 'S1'); // S1 is picked but holds nothing
  assert.equal(e.busModel().L.length, 0);
  assert.match(e.renderBus(), /No tasks in this sprint yet/);
});

test('busRunKey changes only when the running set changes', () => {
  const h = harness();
  assert.equal(h.busRunKey(), '', 'no stats yet');
  h.setS({ agents: 'nope' }); assert.equal(h.busRunKey(), '');
  h.setS({ agents: [null, 5, { id: 'a', role: 'qa', status: 'completed' }] }); assert.doesNotThrow(() => h.busRunKey());
  const run = (id, role, extra) => Object.assign({ id, role, status: 'running', startTime: 1 }, extra);
  h.setS({ agents: [run('a', 'qa'), run('b', 'backend')] });
  const k = h.busRunKey();
  h.setS({ agents: [run('b', 'backend', { startTime: 99, description: 'x' }), run('a', 'qa', { tokens: 7 })] });
  assert.equal(h.busRunKey(), k, 'order, times and other fields do not matter');
  h.setS({ agents: [run('a', 'qa'), run('b', 'backend'), { id: 'c', role: 'qa', status: 'completed' }, { id: 'd', role: 'qa', status: 'failed' }] });
  assert.equal(h.busRunKey(), k, 'finished runs are not in the set');
  h.setS({ agents: [run('a', 'qa')] }); assert.notEqual(h.busRunKey(), k, 'a run ended');
  h.setS({ agents: [run('a', 'qa'), run('b', 'backend'), run('c', 'qa')] }); assert.notEqual(h.busRunKey(), k, 'a run started');
  h.setS({ agents: [run('a', 'qa'), run('b', 'designer')] }); assert.notEqual(h.busRunKey(), k, 'same id, other role');
  h.setS({ agents: [{ id: 'a', type: 'bdh-stack:qa', status: 'running' }] });
  assert.doesNotThrow(() => h.busRunKey());
});

test('busRuns: by role, then by type without bdh-stack:, case-insensitive; only running', () => {
  const h = harness();
  const owners = ['backend', 'qa'];
  h.setS({ agents: [
    { id: 1, role: 'QA', status: 'running' }, { id: 2, type: 'bdh-stack:backend', status: 'running' },
    { id: 3, role: 'nobody', type: 'bdh-stack:qa', status: 'running' }, { id: 4, role: 'qa', status: 'completed' },
    { id: 5, role: 'zzz', status: 'running' }, null, { id: 6, status: 'running' }] });
  const r = h.busRuns(owners);
  assert.deepEqual(r.get('qa').map(x => x.id), [1, 3]);
  assert.deepEqual(r.get('backend').map(x => x.id), [2]);
  h.setS(null); assert.equal(h.busRuns(owners).size, 0);
  h.setS({ agents: 7 }); assert.equal(h.busRuns(owners).size, 0);
});

test('board: running agents show a ring and a run count; the board is a pure function of the model and the run set', () => {
  const h = load([{ id: 1, o: 'qa' }, { id: 2, o: 'backend' }]);
  h.setS({ agents: [{ id: 'a', role: 'qa', status: 'running', startTime: Date.now() - 5000 }] });
  const out = h.busBoard(h.busModel());
  assert.match(out, /class="ring"/); assert.match(out, /1 run ·/);
  h.setS({ agents: [] });
  assert.doesNotMatch(h.busBoard(h.busModel()), /class="ring"/);
  assert.match(h.renderBus(), /<h2/);
});

test('chip aria-label: critical, cycle and waits text', () => {
  const h = load([{ id: 1 }, { id: 2, deps: [1], o: 'qa' }, { id: 3, deps: [4] }, { id: 4, deps: [3] }, { id: 5, g: 'S2' }, { id: 6, deps: [5] }]);
  const m = h.busModel();
  const board = h.busBoard(m), cards = h.busCards(m);
  const l2 = attr(chipTag(board, 2), 'aria-label');
  assert.match(l2, /^T2 Task 2\. /); assert.match(l2, /On the critical path\./); assert.match(l2, /Waits on T1\./); assert.match(l2, /Wave 2\./);
  assert.doesNotMatch(l2, /cycle/);
  const l1 = attr(chipTag(board, 1), 'aria-label');
  assert.match(l1, /On the critical path\./); assert.doesNotMatch(l1, /Waits on/);
  assert.match(attr(chipTag(board, 3), 'aria-label'), /In a dependency cycle\. Waits on T4\./);
  assert.match(attr(chipTag(board, 6), 'aria-label'), /Waits on T5 \(S2\)\./);
  assert.match(attr(liTag(cards, 2), 'aria-label'), /On the critical path\..*Waits on T1\./);
  assert.match(attr(liTag(cards, 1), 'aria-label'), /Wave 1\./);
  assert.equal(attr(chipTag(board, 2), 'role'), 'button'); assert.equal(attr(chipTag(board, 2), 'tabindex'), '0');
  // done tasks
  const d = load([{ id: 1, st: 'done' }, { id: 2, deps: [1] }]);
  assert.match(attr(chipTag(d.busBoard(d.busModel()), 1), 'aria-label'), /\. Done\. .*Backend\. Done\./);
});

test('header callout: critical path length, bottleneck role and id', () => {
  const h = load([{ id: 1, o: 'qa' }, { id: 2, deps: [1] }, { id: 3, deps: [2] }]);
  assert.match(h.renderBus(), /Critical path: 3 steps · bottleneck: QA \(T1\)/);
});

const PAY = ['<img src=x onerror=alert(1)>', '"><script>alert(2)</script>', "'><svg onload=alert(3)>", '&amp;<b>x</b>'];
test('escaping: HTML in titles, labels, owners and sprint names never reaches the markup', () => {
  PAY.forEach((p, i) => {
    const tasks = [
      { id: 1, title: p + ' title', label: '', o: 'backend' },
      { id: 2, title: 'x', label: p, deps: [1], o: 'qa' },
      { id: 3, title: 'y', o: p.replace(/\W+$/, '') + 'own' + i, deps: [2] },
      { id: 4, title: 'z', g: 'G' + p, st: 'todo' },
      { id: 5, title: 'w', deps: [4, 3] }
    ];
    const h = load(tasks);
    const m = h.busModel();
    for (const narrow of [false, true]) {
      h.narrow(narrow);
      const out = h.renderBus() + (narrow ? h.busCards(m) : h.busBoard(m));
      assert.doesNotMatch(out, /<(img|script|svg onload)\b|<b>x<\/b>/i, 'raw tag from ' + JSON.stringify(p) + (narrow ? ' (cards)' : ' (board)'));
      // no attribute breakout: every tag opened by the page has an even number of quotes
      for (const t of tagsOf(out, /<[a-zA-Z][^>]*>/g)) assert.equal((t.match(/"/g) || []).length % 2, 0, 'unbalanced quotes in ' + t);
    }
    h.narrow(false);
    const board = h.busBoard(m);
    assert.ok(unesc(attr(chipTag(board, 1), 'aria-label')).includes(p), 'the label keeps the text, escaped');
  });
});

test('reduced motion: no packets or animation in the markup; with motion there are some', () => {
  const tasks = [{ id: 1, o: 'qa', doing: true }, { id: 2, deps: [1] }, { id: 3, deps: [2], o: 'qa' }];
  const h = load(tasks);
  h.setS({ agents: [{ id: 'a', role: 'qa', status: 'running', startTime: 1 }] });
  h.rm(false);
  const live = h.busBoard(h.busModel());
  assert.match(live, /class="pk\b/); assert.match(live, /<animateMotion/);
  h.rm(true);
  const still = h.busBoard(h.busModel());
  assert.doesNotMatch(still, /class="pk\b|animateMotion|<animate/);
  assert.match(still, /class="crit"/, 'the critical trace itself is still drawn');
  assert.doesNotMatch(h.busCards(h.busModel()), /animate/);
});

// ---- fuzz: generated boards ----
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const ROLES = ['ceo', 'team-lead', 'designer', 'backend', 'qa', 'security', 'release', 'maker'];
function gen(seed, { cycles = false } = {}) {
  const r = rng(seed), n = 1 + Math.floor(r() * 22), tasks = [];
  for (let id = 1; id <= n; id++) {
    const deps = [];
    const k = Math.floor(r() * 4);
    for (let j = 0; j < k; j++) { const d = cycles ? 1 + Math.floor(r() * (n + 2)) : 1 + Math.floor(r() * id); if (d !== id && !deps.includes(d)) deps.push(d); }
    const x = r();
    tasks.push({ id, o: ROLES[Math.floor(r() * ROLES.length)], deps, st: x < 0.25 ? 'done' : x < 0.4 ? 'blocked' : 'todo', doing: x >= 0.4 && x < 0.5, g: r() < 0.12 ? 'S2' : 'S1' });
  }
  return tasks;
}
const viaPoints = out => tagsOf(out, /<circle\s[^>]*>/g).filter(t => /class="[^"]*\bvia\b/.test(t)).map(t => attr(t, 'cx') + ',' + attr(t, 'cy'));

test('fuzz: model invariants on acyclic generated sprints', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const h = load(gen(seed)), m = h.busModel();
    const open = m.L.filter(x => !x.d);
    assert.equal(m.cyc.size, 0, 'seed ' + seed);
    for (const x of open) for (const d of x.deps) { const a = h.getT().find(y => y.id === d); if (a && a.g === m.g && !a.d) assert.ok(m.wave.get(x.id) > m.wave.get(d), 'wave order, seed ' + seed); }
    assert.equal(m.crit.length, m.nWaves, 'critical path has one step per wave, seed ' + seed);
    m.crit.forEach((x, i) => { assert.equal(m.wave.get(x.id), i + 1); if (i) assert.ok(x.deps.includes(m.crit[i - 1].id), 'each step waits on the previous, seed ' + seed); });
    assert.equal(m.bottleneck, m.crit[0] || null);
    for (const x of m.L) assert.ok(!m.rel.get(x.id).has(x.id));
  }
});

test('fuzz: no two vias share a position, boards and cards render, with and without cycles', () => {
  for (const cycles of [false, true]) for (let seed = 1; seed <= 200; seed++) {
    const h = load(gen(seed * 7 + (cycles ? 1000 : 0), { cycles }));
    // generated deps may point outside the id set; build() drops them, so also reinject a few missing ids
    if (seed % 5 === 0 && h.getT().length) h.getT()[0].deps.push(9999);
    const m = h.busModel();
    if (!m.L.length) continue;
    const board = h.busBoard(m);
    const pts = viaPoints(board);
    assert.equal(new Set(pts).size, pts.length, 'duplicate via position, seed ' + seed + (cycles ? ' (cycles)' : '') + ': ' + pts.filter((p, i) => pts.indexOf(p) !== i).join(' '));
    assert.equal(tagsOf(board, /<g\s[^>]*>/g).filter(t => /\bchipg\b/.test(t)).length, m.L.length, 'one chip per task, seed ' + seed);
    for (const t of tagsOf(board, /<(?:path|circle|rect|text)\s[^>]*>/g)) assert.doesNotMatch(t, /NaN|undefined|Infinity/, 'bad number in ' + t + ' seed ' + seed);
    const cards = h.busCards(m);
    assert.equal(tagsOf(cards, /<li\s[^>]*>/g).length, m.L.length);
    assert.doesNotMatch(cards + board, /NaN|undefined|Infinity/, 'seed ' + seed);
  }
});

test('fuzz: a dense board with one role and many cross-row handoffs keeps vias apart', () => {
  const tasks = [];
  for (let id = 1; id <= 30; id++) tasks.push({ id, o: id % 3 ? 'backend' : 'qa', deps: id > 1 ? [id - 1, Math.max(1, id - 3), Math.max(1, id - 5)].filter((d, i, a) => d !== id && a.indexOf(d) === i) : [], st: id % 7 === 0 ? 'done' : 'todo' });
  const h = load(tasks);
  const pts = viaPoints(h.busBoard(h.busModel()));
  assert.equal(new Set(pts).size, pts.length);
});

test('source: the bus handlers are wired and never re-render on hover', () => {
  assert.match(html, /\$\('p-bus'\)\.addEventListener\('pointerover'/);
  assert.match(html, /\$\('p-bus'\)\.addEventListener\('focusin'/);
  assert.match(html, /\$\('p-bus'\)\.addEventListener\('keydown'/);
  const hl = between('function busHl(', '$(\'p-bus\').addEventListener(\'pointerover\'', 'busHl');
  assert.doesNotMatch(hl, /innerHTML|render\(/, 'hover is class toggles only');
});
