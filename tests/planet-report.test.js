'use strict';
// planet.html Report tab: reportModel, renderReport, rpTaskHtml, reportMarkdown; and the Bus hover class that once moved the board.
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
  'const NARROW={matches:false};',
  between('let T=[],GR=[]', '// ---- header ----', 'board data'),
  lineOf('const num=v=>', 'num'),
  lineOf('const fmtUsd=v=>', 'fmtUsd'),
  lineOf('const dur=ms=>', 'dur'),
  between('// ---- Report tab', '// ---- 3D Team view', 'report')
].join('\n').replace('let PICK=\'\';try{PICK=localStorage.getItem(\'bdh-planet-sprint\')||\'\'}catch{}', 'let PICK=\'\';');

function harness() {
  const el = { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
  const body = `let S=null,CHG=null;const RM={matches:true},$=()=>(${JSON.stringify(null)},EL),put=()=>true,markSel=()=>{},openDrawer=()=>{},setTab=()=>{},toast=()=>{},select=()=>{};
    ${SRC}
    return {build,reportModel,renderReport,rpTaskHtml,reportMarkdown,setS:v=>{S=v},setPick:v=>{PICK=v},setRPG:v=>{RPG=v},getT:()=>T};`;
  return new Function('EL', 'document', 'navigator', body)(el, { createElement() { return {}; }, body: { append() {} } }, {});
}
function load(tasks, groups) {
  const h = harness();
  h.build({ project: 'demo', tasks: tasks.map(t => ({ id: t.id, title: 'Task ' + t.id + (t.pipe ? ' a|b' : ''), owner: t.o || 'backend', status: t.st || 'todo', doing: !!t.doing,
    deps: t.deps || [], group: t.g || 'S1', label: 'T' + t.id, evidence: t.ev || '' })), groups: groups || [{ name: 'S1', goal: 'First', kind: 'sprint' }, { name: 'S2', goal: 'Second', kind: 'sprint' }, { name: 'Backlog', kind: 'backlog' }] });
  return h;
}
const BOARD = [
  { id: 1, o: 'backend', st: 'done', g: 'S1' },
  { id: 2, o: 'backend', st: 'done', g: 'S1' },
  { id: 3, o: 'qa', st: 'done', g: 'S1' },
  { id: 4, o: 'backend', st: 'todo', doing: true, g: 'S2', ev: 'planet.js routes' },
  { id: 5, o: 'qa', st: 'blocked', deps: [4], g: 'S2' },
  { id: 6, o: 'designer', st: 'todo', g: 'S2', deps: [7] },
  { id: 7, o: 'release', st: 'todo', g: 'Backlog' },
];

test('model: counts, percent, sprints closed, current sprint, states per sprint', () => {
  const m = load(BOARD).reportModel();
  assert.deepStrictEqual(m.all, { all: 7, done: 3, doing: 1, todo: 2, blocked: 1 });
  assert.strictEqual(m.pct, 43);
  assert.strictEqual(m.sprints, 2);
  assert.strictEqual(m.closed, 1);
  assert.strictEqual(m.cur, 'S2');
  assert.deepStrictEqual(m.groups.map(g => [g.name, g.state, g.pct]), [['S1', 'done', 100], ['S2', 'doing', 0], ['Backlog', 'todo', 0]]);
  assert.deepStrictEqual(m.blocked.map(x => x.id), [5]);
  assert.deepStrictEqual(m.cross.map(x => x.id), [6], 'a task waiting on an open task of another group');
  assert.strictEqual(m.cost, null, 'no stats: no cost');
});

test('model: costs and runs come from stats.json by group, role and task', () => {
  const h = load(BOARD);
  h.setS({ available: true, allTime: { costUsd: 12.5, runs: 9 }, byGroup: { S1: { costUsd: 4, runs: 3 } }, byRole: { backend: { runs: 5, costUsd: 7, durationMs: 120000 } },
    byTask: { 4: { runs: 2, costUsd: 1.25, durationMs: 65000, tokens: { total: 2500000 }, lastRunAt: 1 }, 1: { runs: 1, costUsd: 3, tokens: { total: 900 } } } });
  const m = h.reportModel();
  assert.strictEqual(m.cost, 12.5);
  assert.strictEqual(m.runs, 9);
  assert.strictEqual(m.groups[0].cost, 4);
  assert.strictEqual(m.roles.find(r => r.o === 'backend').runs, 5);
  assert.deepStrictEqual(m.spend.map(r => r.x.id), [1, 4], 'most expensive first');
  const page = h.renderReport();
  assert.match(page, /\$12\.50/);
  assert.match(page, /2\.50M/);
  assert.match(page, /1m 05s/);
  const d = h.rpTaskHtml(h.getT().find(x => x.id === 4));
  assert.match(d, /<b>2<\/b>runs/);
  assert.match(d, /\$1\.25/);
  assert.match(d, /planet\.js routes/);
});

test('page: one row per task of the picked sprint, clickable, with sprint rows to switch', () => {
  const h = load(BOARD);
  let page = h.renderReport();
  assert.match(page, /Tasks in S2/);
  for (const id of [4, 5, 6]) assert.match(page, new RegExp(`<tr data-id="${id}"[^>]*role="button"`));
  assert.ok(!/<tr data-id="1"/.test(page), 'tasks of other sprints are not listed');
  assert.match(page, /data-rg="S1"/);
  h.setRPG('S1');
  page = h.renderReport();
  assert.match(page, /Tasks in S1/);
  assert.match(page, /<tr data-id="1"/);
  h.setRPG('gone');
  assert.match(h.renderReport(), /Tasks in S2/, 'an unknown pick falls back to the current sprint');
  assert.match(page, /data-rcopy/);
  assert.match(page, /data-rdown/);
});

test('page: titles are escaped', () => {
  const h = load([{ id: 1, st: 'todo' }]);
  h.getT()[0].t = 'T1 <img src=x onerror=alert(1)>';
  const page = h.renderReport();
  assert.ok(!page.includes('<img'), 'no raw markup from a title');
});

test('markdown: headings, tables with pipes escaped, needs attention', () => {
  const md = load(BOARD.map(t => t.id === 6 ? { ...t, pipe: true } : t)).reportMarkdown();
  assert.match(md, /^# demo: project report/);
  for (const h of ['## Sprints', '## Needs attention', '## Roles', '## Tasks in S2']) assert.ok(md.includes(h), h);
  assert.match(md, /\| S1 \| First \| 3\/3 \(100%\) \| 0 \| — \| Done \|/);
  assert.match(md, /- T5 Task 5: waits on T4/);
  assert.match(md, /a\\\|b/, 'a pipe in a title does not break the table');
  assert.match(md, /- Done: 43% \(3 of 7 tasks\)/);
});

test('Report is the seventh tab, after the CEO and Project tabs', () => {
  assert.match(html, /id="t-report"[^>]*aria-keyshortcuts="7"/);
  assert.match(html, /TABS=\['ceo','project','flow','bus','tasks','cost','report','timeline'\]/);
  assert.match(html, /DRAWER_TABS=\['flow','bus','report','timeline'\]/);
});

test('Bus hover classes do not reuse a class the page styles elsewhere (it once moved the whole board)', () => {
  const css = between('<style>', '</style>', 'style');
  const hl = between('function busHl(', '\n$(', 'busHl');
  const toggled = [...hl.matchAll(/sv\.classList\.toggle\('([\w-]+)'/g)].map(m => m[1]);
  assert.deepStrictEqual(toggled.sort(), ['hcp', 'hl']);
  for (const c of toggled) {
    // the class may only be styled compounded with another (.bus.hl, .flow.hl), never alone, where it would also style the bus svg
    const alone = css.match(new RegExp(`(^|[\\s,>{}])\\.${c}(?![\\w-])`, 'm'));
    assert.strictEqual(alone, null, `.${c} is styled on its own: ${alone && alone[0]}`);
  }
  assert.match(css, /header \.hc\{/, 'the header actions class is scoped to the header');
});

test('Show in Tasks and Report offer the way back', () => {
  assert.match(html, /'Back to '\+back/);
  assert.match(html, /'Back to '\+TNAME\[from\]/);
  assert.match(html, /function toast\(msg,undo,ms,word\)/);
});
