'use strict';
// planet.html design pass: wrap2, critical and cycle markers, one DONE column, edge/text contrast per theme, handoffs match deps.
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
  lineOf('const num=v=>', 'num'), lineOf('const dur=ms=>', 'dur'), lineOf('const rpObj=', 'rpObj'), lineOf('const rpGroups=', 'rpGroups'),
  between('function busModel()', '// hover or focus a chip', 'bus'),
  between('const tlOpen=new Map()', '// hover or focus a task', 'timeline')
].join('\n').replace('let PICK=\'\';try{PICK=localStorage.getItem(\'bdh-planet-sprint\')||\'\'}catch{}', 'let PICK=\'\';');

function load(tasks, narrow = false) {
  const mm = { matches: narrow }, RM = { matches: true };
  const h = new Function('matchMedia', 'RM', 'document', `let S=null;${SRC}
    return {build,busModel,busBoard,timelineModel,tlGantt,tlList,wrap2,setPick:v=>{PICK=v}};`)(() => mm, RM, {});
  h.build({ project: 'demo', tasks: tasks.map(t => ({ id: t.id, title: t.title || ('Task ' + t.id), owner: t.o || 'backend', status: t.st || 'todo', doing: false,
    deps: t.deps || [], group: 'S1', label: 'T' + t.id })), groups: [{ name: 'S1', kind: 'sprint' }] });
  h.setPick('S1');
  return h;
}
const count = (s, re) => (s.match(re) || []).length;
const tagFor = (s, id, re) => [...s.matchAll(re)].map(m => m[0]).find(t => t.includes(`data-id="${id}"`));

test('wrap2: short text stays on one line', () => {
  const { wrap2 } = load([{ id: 1 }]);
  assert.deepStrictEqual(wrap2('Short title', 26), ['Short title', '']);
  assert.deepStrictEqual(wrap2('', 26), ['', '']);
  assert.deepStrictEqual(wrap2('   ', 26), ['', '']);
});
test('wrap2: breaks at a word boundary, no ellipsis on line one, ellipsis only at the very end', () => {
  const { wrap2 } = load([{ id: 1 }]);
  const [a, b] = wrap2('Build the login form and wire it to the session', 20);
  assert.ok(a.length <= 20 && !a.includes('…'));
  assert.ok(!/\s$/.test(a) && !/^\s/.test(b));
  assert.ok(!b.includes('…') || b.endsWith('…'));
  assert.strictEqual(a, 'Build the login form');
  const [, c] = wrap2('word '.repeat(30), 20);
  assert.ok(c.endsWith('…') && c.indexOf('…') === c.length - 1);
  const [x, y] = wrap2('one two three four', 12);
  assert.strictEqual(x + ' ' + y, 'one two three four');
});
test('wrap2: one very long word is cut at n, the rest continues and ends with an ellipsis', () => {
  const { wrap2 } = load([{ id: 1 }]);
  const w = 'x'.repeat(100);
  const [a, b] = wrap2(w, 26);
  assert.strictEqual(a, 'x'.repeat(26));
  assert.ok(b.endsWith('…') && b.length <= 27 && b.startsWith('x'));
});

const GRAPH = [{ id: 1, st: 'done' }, { id: 2, deps: [1] }, { id: 3, deps: [2] }, { id: 4, deps: [1] }, { id: 5, st: 'done' }, { id: 6, deps: [5] }];

test('critical marker: only critical items carry it (Timeline bars, list rows, Bus chips)', () => {
  const h = load(GRAPH);
  const m = h.timelineModel();
  assert.deepStrictEqual([...m.critIds].sort(), [2, 3]);
  const g = h.tlGantt(m);
  assert.strictEqual(count(g, /tl-cpm/g), 2);
  for (const id of [1, 2, 3, 4, 5, 6]) {
    const bar = g.split('<g class="tl-b ').slice(1).find(s => s.includes(`data-id="${id}"`)) || '';
    const body = bar.split('</g>')[0];
    assert.ok(bar, "bar found " + id);
    assert.strictEqual(body.includes('tl-cpm'), m.critIds.has(id), 'bar ' + id);
  }
  h.timelineModel(); const list = h.tlList(h.timelineModel());
  for (const id of [2, 3, 4]) assert.strictEqual(/tl-cp/.test(tagFor(list, id, /<li\s[^>]*>/g) || ''), m.critIds.has(id), 'row ' + id);
  const bus = h.busBoard(h.busModel());
  assert.strictEqual(count(bus, /class="tl-cpm"/g), h.busModel().critIds.size);
  assert.ok(h.busModel().critIds.size > 0);
});
test('cycle marker: only members of a cycle get the arrow', () => {
  const h = load([{ id: 1, deps: [2] }, { id: 2, deps: [1] }, { id: 3 }]);
  const m = h.timelineModel();
  assert.deepStrictEqual([...m.cyc].sort(), [1, 2]);
  assert.strictEqual(count(h.tlGantt(m), /tl-cym/g), 2);
  assert.strictEqual(count(h.busBoard(h.busModel()), /↻ cycle/g), 2);
  assert.strictEqual(count(h.tlGantt(load([{ id: 1 }, { id: 2, deps: [1] }]).timelineModel()), /tl-cym/g), 0);
});
test('done bars share one column: same x and width, no step position', () => {
  const h = load([{ id: 1, st: 'done' }, { id: 2, st: 'done' }, { id: 3, st: 'done', deps: [1] }, { id: 4, deps: [3] }, { id: 5, deps: [4] }]);
  const g = h.tlGantt(h.timelineModel());
  const bars = [...g.matchAll(/<g class="tl-b s-done[^"]*" data-id="(\d)"[\s\S]*?<rect class="tl-body" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)];
  assert.strictEqual(bars.length, 3);
  assert.strictEqual(new Set(bars.map(b => b[2])).size, 1, 'one x');
  assert.strictEqual(new Set(bars.map(b => b[3])).size, 1, 'one width');
  const open = [...g.matchAll(/<g class="tl-b s-(?!done)[^"]*" data-id="(\d)"[\s\S]*?<rect class="tl-body" x="([\d.]+)"/g)];
  assert.ok(open.every(b => Number(b[2]) > Number(bars[0][2])));
  assert.strictEqual(count(g, />DONE</g), 1);
});
test('step header tooltip says steps show order, not dates', () => {
  const g = load(GRAPH).tlGantt(load(GRAPH).timelineModel());
  assert.match(g, /<title>Steps show order, not dates<\/title>/);
});
test('Bus chips are 168x46 and a long title wraps to two lines', () => {
  assert.match(html, /CHW=168/); assert.match(html, /CHH=46/);
  const h = load([{ id: 1, title: 'A rather long task title that cannot fit on one single chip line at all' }]);
  const out = h.busBoard(h.busModel());
  assert.strictEqual(count(out, /class="ctt"/g), 2);
});
test('Bus handoff edges match task deps: every hand a->b has a in b.deps', () => {
  const h = load([{ id: 1, o: 'backend' }, { id: 2, o: 'frontend', deps: [1] }, { id: 3, o: 'qa', deps: [2, 1] }, { id: 4, o: 'qa', deps: [3] }, { id: 5, o: 'backend', deps: [4] }]);
  const m = h.busModel();
  assert.ok(m.hand.length >= 3);
  for (const e of m.hand) {
    assert.ok(e.b.deps.includes(e.a.id), `hand ${e.a.id}->${e.b.id}`);
    assert.notStrictEqual(e.a.o, e.b.o);
  }
});

// ---- contrast ----
const theme = (re, what) => { const m = html.match(re); assert.ok(m, what); const o = {}; for (const [, k, v] of m[1].matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})\b/g)) o[k] = v; return o; };
const DARK = theme(/:root\{([\s\S]*?)\n\}/, 'dark theme');
const LIGHT = theme(/:root\[data-theme=light\]\{([\s\S]*?)\n\}/, 'light theme');
const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [p, q] = [lum(a), lum(b)].sort((x, y) => y - x); return (p + 0.05) / (q + 0.05); };
for (const [name, t] of [['dark', DARK], ['light', LIGHT]]) {
  test(`contrast ${name}: --dep, --depok, --mute, --done are at least 3:1 and --ink2 at least 4.5:1 on --bg`, () => {
    for (const k of ['bg', 'dep', 'depok', 'mute', 'done', 'ink2']) assert.ok(t[k], `--${k} is a solid hex in the ${name} theme`);
    for (const k of ['dep', 'depok', 'mute', 'done']) assert.ok(ratio(t[k], t.bg) >= 3, `--${k} ${t[k]} on ${t.bg}: ${ratio(t[k], t.bg).toFixed(2)}`);
    assert.ok(ratio(t.ink2, t.bg) >= 4.5, `--ink2: ${ratio(t.ink2, t.bg).toFixed(2)}`);
  });
}
test('contrast: the prefers-color-scheme light block uses the same tokens as the light theme', () => {
  const m = html.match(/@media \(prefers-color-scheme:light\)\{:root:not\(\[data-theme=dark\]\)\{([\s\S]*?)\n\}/);
  assert.ok(m);
  for (const k of ['bg', 'dep', 'depok', 'mute', 'done', 'ink2']) assert.ok(m[1].includes(`--${k}:${LIGHT[k]}`), k);
});
test('Bus .tr/.rail/.via use --mute', () => {
  for (const sel of ['.tr', '.rail', '.via']) {
    const r = html.match(new RegExp('\\.bus ' + sel.replace('.', '\\.') + '\\{[^}]*\\}'));
    assert.ok(r && /var\(--mute\)/.test(r[0]), sel + ' ' + (r && r[0]));
  }
});
