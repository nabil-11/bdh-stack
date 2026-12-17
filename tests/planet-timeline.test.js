'use strict';
// planet.html Timeline tab: timelineModel (steps, critical path, edges, cycles), run text, tlList, tlGantt, ids and class prefixes.
// The page source is read as text and the pure pieces run with stubs (there is no browser in the test run).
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
const lineOf = (from, what) => { const a = html.indexOf(from); assert.ok(a >= 0, what); return html.slice(a, html.indexOf('\n', a)); };

const SRC = [
  between('const esc=s=>', 'const NARROW=', 'helpers'),
  'const NARROW=matchMedia("n");',
  between('let T=[],GR=[]', '// ---- header ----', 'board data'),
  lineOf('const num=v=>', 'num'),
  lineOf('const dur=ms=>', 'dur'),
  lineOf('const rpObj=', 'rpObj'),
  lineOf('const rpGroups=', 'rpGroups'),
  between('const tlOpen=new Map()', '// hover or focus a task', 'timeline')
].join('\n').replace('let PICK=\'\';try{PICK=localStorage.getItem(\'bdh-planet-sprint\')||\'\'}catch{}', 'let PICK=\'\';');

function harness() {
  const mm = { matches: false }, RM = { matches: true };
  const body = `let S=null;
    ${SRC}
    return {build,timelineModel,tlRuns,tlRunKey,tlRunText,renderTimeline,tlList,tlGantt,tlOpen,getT:()=>T,setS:v=>{S=v},setPick:v=>{PICK=v}};`;
  const h = new Function('matchMedia', 'RM', 'document', body)(() => mm, RM, {});
  h.narrow = v => { mm.matches = v; };
  return h;
}
function load(tasks, groups) {
  const h = harness();
  const gs = groups || [...new Set(tasks.map(t => t.g || 'S1').concat(['S1']))].map(name => ({ name, kind: 'sprint' }));
  h.build({ project: 'demo', tasks: tasks.map(t => ({ id: t.id, title: t.title || ('Task ' + t.id), owner: t.o || 'backend', status: t.st || 'todo', doing: !!t.doing,
    deps: t.deps || [], group: t.g || 'S1', label: t.label === undefined ? 'T' + t.id : t.label })), groups: gs });
  h.setPick('S1');
  return h;
}
const step = (h, id) => h.timelineModel().step.get(id);
const idsOf = s => [...s.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);

test('steps: a chain deepens, parallel tasks share a step, done deps do not count', () => {
  const h = load([
    { id: 1, st: 'done' },
    { id: 2, deps: [1] },
    { id: 3, deps: [2] },
    { id: 4, deps: [3] },
    { id: 5, deps: [1] },
    { id: 6 },
  ]);
  const m = h.timelineModel();
  assert.deepStrictEqual([1, 2, 3, 4, 5, 6].map(i => m.step.get(i)), [0, 1, 2, 3, 1, 1]);
  assert.strictEqual(m.nSteps, 3);
  assert.strictEqual(m.nPast, 1);
  assert.strictEqual(m.open, 5);
});

test('steps: a dependency in another sprint counts, a missing one is ignored', () => {
  const h = load([{ id: 1, g: 'S1' }, { id: 2, g: 'S2', deps: [1] }, { id: 3, g: 'S2', deps: [2, 99] }]);
  assert.deepStrictEqual([1, 2, 3].map(i => step(h, i)), [1, 2, 3]);
});

test('steps: a cycle does not hang, its members are marked, and tasks past it still get a step', () => {
  const h = load([{ id: 1, deps: [2] }, { id: 2, deps: [3] }, { id: 3, deps: [1] }, { id: 4, deps: [3] }, { id: 5, deps: [5] }]); // 5 waits on itself: the page drops a self dependency
  const m = h.timelineModel();
  assert.deepStrictEqual([...m.cyc].sort(), [1, 2, 3]);
  assert.ok(!m.cyc.has(4));
  for (const x of m.rows) assert.ok(Number.isInteger(x.step) && x.step >= 1, 'task ' + x.x.id);
  assert.ok(m.step.get(4) > Math.min(m.step.get(1), m.step.get(2), m.step.get(3)));
  assert.match(h.renderTimeline(), /class="tl-b [^"]*tl-cy/);
  assert.match(h.renderTimeline(), /3 in a cycle/);
});

test('steps: a long chain of 400 tasks is fine (no recursion blowup or hang)', () => {
  const t = []; for (let i = 1; i <= 400; i++) t.push({ id: i, deps: i > 1 ? [i - 1] : [] });
  const m = load(t).timelineModel();
  assert.strictEqual(m.nSteps, 400);
});

test('empty board: no rows, an empty message and no crash', () => {
  const h = load([], [{ name: 'S1', kind: 'sprint' }]);
  const m = h.timelineModel();
  assert.deepStrictEqual([m.rows.length, m.nSteps, m.crit.length, m.edges.length], [0, 0, 0, 0]);
  assert.match(h.renderTimeline(), /No tasks yet/);
});

test('everything done: no steps left, no critical path, a gantt still renders', () => {
  const h = load([{ id: 1, st: 'done' }, { id: 2, st: 'done', deps: [1] }]);
  const m = h.timelineModel();
  assert.deepStrictEqual([m.nSteps, m.crit.length, m.edges.length, m.nPast], [0, 0, 0, 2]);
  assert.match(h.renderTimeline(), /NOTHING LEFT/);
});

test('critical path: the longest chain of open tasks, ties to the lowest id, blocked first', () => {
  let h = load([{ id: 1 }, { id: 2, deps: [1] }, { id: 3, deps: [2] }, { id: 4 }, { id: 5, deps: [4] }, { id: 6, deps: [5] }]);
  assert.deepStrictEqual(h.timelineModel().crit.map(x => x.id), [1, 2, 3], 'lowest id wins a tie');
  h = load([{ id: 1 }, { id: 2, deps: [1] }, { id: 3, deps: [2] }, { id: 4 }, { id: 5, deps: [4] }, { id: 6, deps: [5], st: 'blocked' }]);
  assert.deepStrictEqual(h.timelineModel().crit.map(x => x.id), [4, 5, 6], 'the blocked end of a tie wins');
  h = load([{ id: 1, st: 'done' }, { id: 2, deps: [1] }]);
  assert.deepStrictEqual(h.timelineModel().crit.map(x => x.id), [2], 'a done dependency is not on the path');
  assert.deepStrictEqual([...h.timelineModel().critIds], [2]);
});

test('edges: one per dependency of an open task; done tasks own dependencies are history', () => {
  const h = load([{ id: 1, st: 'done' }, { id: 2, st: 'done', deps: [1] }, { id: 3, deps: [2] }, { id: 4, deps: [3, 1, 77], st: 'blocked' }]);
  const m = h.timelineModel();
  assert.deepStrictEqual(m.edges.map(e => [e.a, e.b, e.done, e.blk, e.crit]), [[2, 3, true, false, false], [3, 4, false, true, true], [1, 4, true, true, false]]);
  assert.ok(!m.edges.some(e => e.b === 2), 'no edge into a done task');
  const g = h.renderTimeline();
  assert.strictEqual([...g.matchAll(/<path class="tl-e[^"]*" data-a=/g)].length, 3);
});

test('run text: from byTask, "ran 2x · 7m 12s · Dec 14"', () => {
  const h = load([{ id: 1 }, { id: 2 }]);
  const last = new Date(2026, 11, 14, 12).getTime();
  h.setS({ available: true, byTask: { 1: { runs: 2, durationMs: 432000, lastRunAt: last } }, agents: [] });
  const r = h.tlRuns();
  assert.strictEqual(h.tlRunText(r.get(1)), 'ran 2× · 7m 12s · Dec 14');
  assert.ok(!r.has(2));
  assert.strictEqual(h.tlRunText(undefined), '');
  assert.match(h.renderTimeline(), /ran 2× · 7m 12s · Dec 14/);
});

test('run text: from agents that carry the task id, when byTask has none', () => {
  const h = load([{ id: 1 }, { id: 2 }]);
  const a = new Date(2026, 11, 14, 9).getTime();
  h.setS({ available: true, agents: [{ taskId: 1, startTime: a, endTime: a + 60000 }, { taskId: '1', startTime: a, endTime: a + 30000 }, { taskId: 2 }, null, { taskId: 7, startTime: 1, endTime: 5 }] });
  const r = h.tlRuns();
  assert.deepStrictEqual([r.get(1).runs, r.get(1).ms], [2, 90000]);
  assert.strictEqual(h.tlRunText(r.get(1)), 'ran 2× · 1m 30s · Dec 14');
  assert.strictEqual(r.get(2).runs, 1);
  assert.strictEqual(r.get(2).ms, null);
  assert.strictEqual(h.tlRunText(r.get(2)), 'ran 1×');
  assert.notStrictEqual(h.tlRunKey(), '');
});

test('run text: none without stats, with stats off, or with junk', () => {
  const h = load([{ id: 1 }]);
  for (const s of [null, { available: false }, { available: true }, { available: true, byTask: 'x', agents: 'y' }, { available: true, byTask: { 1: { runs: 0 } } }, { available: true, byTask: { 1: { runs: 'many' } } }]) {
    h.setS(s);
    assert.strictEqual(h.tlRuns().size, 0, JSON.stringify(s));
    assert.ok(!/ran \d/.test(h.renderTimeline()));
    assert.strictEqual(h.tlRunKey(), '');
  }
});

test('titles and labels are escaped in both the list and the chart', () => {
  const h = load([{ id: 1, title: 'T1 <img src=x onerror=alert(1)> "q" & \'s\'', label: '' }, { id: 2, title: '<script>x</script>', label: 'T2' }]);
  for (const narrow of [false, true]) {
    h.narrow(narrow);
    const page = h.renderTimeline();
    assert.ok(!page.includes('<img') && !page.includes('<script'), 'narrow=' + narrow);
    assert.ok(page.includes('&lt;img') || page.includes('&lt;script'));
    assert.ok(!/aria-label="[^"]*"[^>]*"[^>]*onerror/.test(page));
  }
});

test('narrow: a list of sections with a fold button, one li per task, data-id, tabindex and role', () => {
  const h = load([{ id: 1, st: 'done' }, { id: 2, deps: [1, 3] }, { id: 3, doing: true }, { id: 4, g: 'S2', st: 'blocked' }]);
  h.narrow(true);
  const page = h.renderTimeline();
  assert.ok(!page.includes('<svg class="tlsv"'));
  assert.match(page, /<button type="button" class="tl-lg" data-tg="0" aria-expanded="true"/);
  for (const id of [1, 2, 3]) assert.match(page, new RegExp(`<li class="tl-n [^"]*" data-id="${id}" tabindex="0" role="button" aria-label="[^"]+"`));
  assert.match(page, /<li[^>]*data-id="4"/, 'S2 has open work, so it starts unfolded');
});

test('narrow: a closed sprint hides its tasks and a fold keeps the choice', () => {
  const h = load([{ id: 1, st: 'done' }, { id: 2, g: 'S2' }], [{ name: 'S1', kind: 'sprint' }, { name: 'S2', kind: 'sprint' }]);
  h.narrow(true);
  h.tlOpen.set('S1', false);
  assert.ok(!/data-id="1"/.test(h.renderTimeline()));
  h.tlOpen.set('S1', true);
  assert.match(h.renderTimeline(), /data-id="1"/);
  h.tlOpen.clear();
});

test('wide: data-id on every task bar and row, a bar is focusable, done tasks sit in the past strip', () => {
  const h = load([{ id: 1, st: 'done' }, { id: 2, deps: [1] }, { id: 3, st: 'blocked', deps: [2] }]);
  const page = h.renderTimeline();
  for (const id of [1, 2, 3]) {
    assert.match(page, new RegExp(`<g class="tl-b [^"]*" data-id="${id}" tabindex="0" role="button" aria-label="[^"]+"`));
    assert.match(page, new RegExp(`<div class="tl-lr [^"]*" data-id="${id}"`));
  }
  assert.match(page, /class="tl-b s-done[^"]*" data-id="1"/);
  assert.match(page, /class="tl-b s-blocked[^"]*" data-id="3"/);
  assert.match(page, /1 step left|2 steps left/);
});

test('page: ids made by the timeline are unique, and the page has no duplicate ids at all', () => {
  const page = load([{ id: 1 }, { id: 2, deps: [1] }]).renderTimeline();
  const ids = idsOf(page);
  assert.ok(ids.length > 0);
  assert.strictEqual(new Set(ids).size, ids.length, ids.join());
  const body = html.slice(html.indexOf('<body'), html.indexOf('<script'));
  const all = idsOf(body);
  assert.deepStrictEqual(all.filter((x, i) => all.indexOf(x) !== i), []);
  for (const i of ids) assert.ok(!all.includes(i), 'collides with a static id: ' + i);
});

test('classes: everything the timeline adds or styles is tl- prefixed or panel scoped, and no page class is reused', () => {
  const css = between('<style>', '</style>', 'style');
  const a = css.indexOf('/* Timeline:');
  assert.ok(a > 0);
  const own = css.slice(a, css.indexOf('.tl-aft{', a)); // the Timeline block ends with .tl-aft
  // every selector of the block starts with a tl class, #tl-st or #p-timeline: a generic name (.ico, .sel, .ok, .cp) is only ever compounded after one
  const rules=[...own.matchAll(/(^|\})\s*([^{}\/][^{}]*)\{/g)].map(m=>m[2].trim()).filter(Boolean);
  assert.ok(rules.length > 30);
  for (const r of rules) for (const sel of r.split(',')) assert.match(sel.trim(), /^(\.tl|#tl-|#p-timeline)/, 'Timeline selector not tl- scoped: ' + sel.trim());
  const before = css.slice(0, a);
  for (const c of ['tlw', 'tll', 'tlg', 'tlv', 'tlsv']) {
    assert.ok(!new RegExp(`\\.${c}(?![\\w-])`).test(before), `.${c} already styled before the Timeline block`);
  }
  // the classes the hover toggles are the tl- ones
  const hl = between('function tlHl(', '\n$(', 'tlHl');
  const toggled = [...hl.matchAll(/classList\.toggle\('([\w-]+)'/g)].map(m => m[1]);
  assert.deepStrictEqual([...new Set(toggled)].sort(), ['tl-hl', 'tl-on']);
  for (const c of toggled) assert.ok(!new RegExp(`(^|[\\s,>{}])\\.${c}\\b(?!-)`, 'm').test(before), c + ' is used by the page elsewhere');
});

test('Timeline is the eighth tab, key 8, in the tab list, name table and drawer tabs', () => {
  assert.match(html, /id="t-timeline"[^>]*aria-keyshortcuts="8"/);
  assert.match(html, /id="p-timeline"/);
  assert.match(html, /TABS=\['ceo','project','flow','bus','tasks','cost','report','timeline'\]/);
  assert.match(html, /timeline:'Timeline'/);
  assert.match(html, /DRAWER_TABS=\['flow','bus','report','timeline'\]/);
  assert.match(html, /'12345678'/);
});
