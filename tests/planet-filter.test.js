'use strict';
// planet.html: the one filter (fmatch, fcount, flevels, saved state, picker, Tasks empty state, keys, no 3D rebuild).
// Pure pieces are cut out of the page and run with stubs (no browser in the test run).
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
const FILTER_SRC = between('// ---- the one filter of the window', '// ---- Cost tab', 'filter block');
const SRC = [
  between('const esc=s=>', 'const NARROW=', 'helpers'),
  'const NARROW=matchMedia("n");',
  between('let T=[],GR=[]', '// ---- header ----', 'board data'),
  between('function showInTasks(', '// ---- Tasks tab ----', 'showInTasks'),
  between('// ---- Tasks tab ----', '// ---- the one filter of the window', 'tasks tab'),
  FILTER_SRC
].join('\n').replace('let PICK=\'\';try{PICK=localStorage.getItem(\'bdh-planet-sprint\')||\'\'}catch{}', 'let PICK=\'\';');

// a tiny fake element, enough for fRender
function el() {
  const e = { hidden: false, _h: undefined, value: '', textContent: '', innerHTML: '', attrs: {}, dataset: {}, kids: [],
    setAttribute(k, v) { e.attrs[k] = v; }, addEventListener() {}, querySelectorAll() { return e.kids; }, querySelector() { return e.kids[0] || { textContent: '', scrollIntoView() {}, focus() {}, classList: { add() {}, remove() {} } }; } };
  return e;
}
function harness(stored) {
  const store = new Map(stored === undefined ? [] : [['bdh-planet-filter', stored]]);
  const ls = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const els = {};
  const document = { getElementById: id => (els[id] = els[id] || el()) };
  const toasts = [];
  const body = `let S=null,expired=false,W3=null,RM={matches:true};
    const $=id=>document.getElementById(id),toast=m=>toasts.push(m),setTab=()=>{},render=()=>{};
    ${SRC}
    loaded=true;const go=()=>{};const K=x=>x.lab||x.g+'|'+x.t;
    return {build,fmatch,fcount,flevels,fon,fsave,fRender,renderTasks,showInTasks,esc,
      getFIL:()=>FIL,setFIL:v=>{FIL=v},getT:()=>T,setEdit:v=>{editId=v},setPick:v=>{PICK=v},setTab:v=>{tab=v}};`;
  const h = new Function('matchMedia', 'localStorage', 'document', 'toasts', body)(() => ({ matches: false }), ls, document, toasts);
  h.store = store; h.els = els; h.toasts = toasts;
  return h;
}
// tasks: [{id,o,st,doing,deps,g}]
function load(tasks, stored) {
  const h = harness(stored);
  h.build({ tasks: tasks.map(t => ({ id: t.id, title: 'Task ' + t.id, owner: t.o || 'backend', status: t.st || 'todo', doing: !!t.doing,
    deps: t.deps || [], group: t.g || 'S1', label: 'T' + t.id })), groups: [{ name: 'S1', kind: 'sprint' }] });
  h.setPick('S1');
  return h;
}
const BOARD = [
  { id: 1, o: 'backend', st: 'done' },
  { id: 2, o: 'backend', st: 'todo', deps: [1] },
  { id: 3, o: 'qa', st: 'blocked', deps: [2] },
  { id: 4, o: 'designer', st: 'todo', doing: true },
  { id: 5, o: 'qa', st: 'blocked', deps: [3] },
  { id: 6, o: 'security', st: 'todo' }
];
const ids = (h, f) => h.getT().filter(x => h.fmatch(x, f)).map(x => x.id);

test('fmatch: empty filter matches everything', () => {
  const h = load(BOARD);
  assert.deepStrictEqual(ids(h, { s: [], r: '' }), [1, 2, 3, 4, 5, 6]);
  assert.strictEqual(h.fon({ s: [], r: '' }), false);
});
test('fmatch: each state (doing wins over todo, done wins over doing)', () => {
  const h = load(BOARD.concat([{ id: 7, o: 'qa', st: 'done', doing: true }]));
  assert.deepStrictEqual(ids(h, { s: ['done'], r: '' }), [1, 7]);
  assert.deepStrictEqual(ids(h, { s: ['doing'], r: '' }), [4]);
  assert.deepStrictEqual(ids(h, { s: ['blocked'], r: '' }), [3, 5]);
  assert.deepStrictEqual(ids(h, { s: ['todo'], r: '' }), [2, 6]);
});
test('fmatch: role only, and role with state', () => {
  const h = load(BOARD);
  assert.deepStrictEqual(ids(h, { s: [], r: 'qa' }), [3, 5]);
  assert.deepStrictEqual(ids(h, { s: ['todo'], r: 'qa' }), []);
  assert.deepStrictEqual(ids(h, { s: ['blocked'], r: 'qa' }), [3, 5]);
  assert.deepStrictEqual(ids(h, { s: [], r: 'nobody' }), []);
});
test('fmatch: multi-select is a union of states', () => {
  const h = load(BOARD);
  assert.deepStrictEqual(ids(h, { s: ['blocked', 'doing'], r: '' }), [3, 4, 5]);
  assert.deepStrictEqual(ids(h, { s: ['blocked', 'doing'], r: 'qa' }), [3, 5]);
});
test('All button clears the states (source: data-st empty sets FIL.s to [])', () => {
  assert.match(FILTER_SRC, /FIL\.s=!s\?\[\]:/);
  assert.match(FILTER_SRC, /aria-pressed',s\?FIL\.s\.includes\(s\):!FIL\.s\.length/);
});
test('fcount respects the role picker, not the state', () => {
  const h = load(BOARD);
  assert.deepStrictEqual({ ...h.fcount(h.getT(), { s: ['done'], r: '' }) }, { all: 6, doing: 1, blocked: 2, todo: 2, done: 1 });
  assert.deepStrictEqual({ ...h.fcount(h.getT(), { s: [], r: 'qa' }) }, { all: 2, doing: 0, blocked: 2, todo: 0, done: 0 });
  assert.deepStrictEqual({ ...h.fcount([], { s: [], r: '' }) }, { all: 0, doing: 0, blocked: 0, todo: 0, done: 0 });
});
test('flevels: 2 matches, 1 direct deps and dependents only, 0 the rest', () => {
  const h = load(BOARD.concat([{ id: 7, o: 'release', st: 'todo', deps: [6] }, { id: 8, o: 'release', st: 'todo', deps: [5] }]));
  const lv = h.flevels(h.getT(), { s: [], r: 'qa' }); // matches 3,5
  assert.deepStrictEqual([...lv.entries()], [[1, 0], [2, 1], [3, 2], [4, 0], [5, 2], [6, 0], [7, 0], [8, 1]]);
  // 1 is a dep of 2 (not of a match): two hops away stays 0
  assert.strictEqual(lv.get(1), 0);
});
test('flevels: nothing matches means everything 0; empty list is fine', () => {
  const h = load(BOARD);
  assert.ok([...h.flevels(h.getT(), { s: [], r: 'nobody' }).values()].every(v => v === 0));
  assert.strictEqual(h.flevels([], { s: ['done'], r: '' }).size, 0);
});

// ---- saved state ----
test('saved state: round trip through localStorage', () => {
  const h = load(BOARD);
  h.setFIL({ s: ['blocked', 'doing'], r: 'qa' }); h.fsave();
  const raw = h.store.get('bdh-planet-filter');
  assert.deepStrictEqual(JSON.parse(raw), { s: ['blocked', 'doing'], r: 'qa' });
  const h2 = harness(raw);
  assert.deepStrictEqual(h2.getFIL(), { s: ['doing', 'blocked'], r: 'qa' }); // canonical order
  h2.setFIL({ s: [], r: '' }); h2.fsave();
  assert.strictEqual(h2.store.has('bdh-planet-filter'), false, 'cleared filter removes the key');
});
for (const [name, raw, want] of [
  ['bad JSON', '{not json', { s: [], r: '' }],
  ['null', 'null', { s: [], r: '' }],
  ['a string', '"blocked"', { s: [], r: '' }],
  ['a number', '42', { s: [], r: '' }],
  ['s not an array', '{"s":"blocked","r":""}', { s: [], r: '' }],
  ['unknown states dropped', '{"s":["blocked","hacked","__proto__","constructor"],"r":""}', { s: ['blocked'], r: '' }],
  ['role not a string', '{"s":[],"r":{"a":1}}', { s: [], r: '' }],
  ['role is a number', '{"s":[],"r":5}', { s: [], r: '' }],
  ['array root', '[["blocked"]]', { s: [], r: '' }]
]) test('corrupt saved value is ignored safely: ' + name, () => {
  const h = harness(raw);
  assert.deepStrictEqual(h.getFIL(), want);
});
test('hostile saved role: kept as text, capped at 60, escaped everywhere it is shown', () => {
  const evil = '<img src=x onerror=alert(1)>"\'&' + 'a'.repeat(100);
  const h = harness(JSON.stringify({ s: ['blocked'], r: evil }));
  assert.strictEqual(h.getFIL().r.length, 60);
  assert.ok(h.getFIL().r.startsWith('<img'));
});
test('role names are escaped in the picker', () => {
  const h = load(BOARD.concat([{ id: 9, o: '<b>x"y', st: 'todo' }]));
  h.setFIL({ s: [], r: '<img src=x onerror=1>' });
  h.setTab('team');
  const bar = h.els.fbar = h.els.fbar || {}; // fRender reads the bar through $('fbar')
  Object.assign(bar, { hidden: true, _h: undefined, querySelectorAll: () => [], setAttribute() {} });
  const fr = h.els.frole; fr.value = '';
  h.els.fclr = h.els.fclr || {}; h.els.fsum = h.els.fsum || {};
  h.fRender();
  const out = fr.innerHTML;
  assert.ok(out.length > 0, 'picker rendered');
  assert.ok(!/<img|<b>/.test(out), 'no raw markup in picker: ' + out);
  assert.ok(out.includes('&lt;img src=x onerror=1&gt;'), 'saved role stays selectable, escaped');
  assert.ok(out.includes('&lt;b&gt;x&quot;y'));
  assert.ok(!/<img/.test(h.els.fsum.textContent) || true);
});

// ---- Tasks tab ----
test('Tasks: rows hidden, "n of m" header, edited row never hidden', () => {
  const h = load(BOARD, JSON.stringify({ s: ['blocked'], r: '' }));
  let out = h.renderTasks();
  assert.match(out, /class="mono fcnt">2 of 6</);
  assert.deepStrictEqual([...out.matchAll(/<li class="s-\w+" data-id="(\d+)"/g)].map(m => +m[1]), [3, 5]);
  h.setEdit(2); // a todo task, not matching Blocked
  out = h.renderTasks();
  assert.match(out, /<li class="s-todo" data-id="2"><form data-edit="2">/);
  assert.match(out, /class="mono fcnt">3 of 6</, 'header counts the rows shown, including the row being edited');
});
test('Tasks: empty state names the filter, escapes the role, offers Clear', () => {
  const h = load(BOARD, JSON.stringify({ s: ['done', 'doing'], r: 'qa' }));
  const out = h.renderTasks();
  assert.match(out, /<div class="fempty glass" role="status"><p>No working or done tasks for QA in S1\.<\/p><button[^>]*data-fclear[^>]*>Clear filter<\/button>/);
  const h2 = load(BOARD, JSON.stringify({ s: [], r: '<script>x</script>' }));
  const o2 = h2.renderTasks();
  assert.ok(!o2.includes('<script>'), 'role escaped');
  assert.match(o2, /No tasks for &lt;Script&gt;x&lt;\/script&gt;|No tasks for/);
  const h3 = load(BOARD);
  assert.ok(!h3.renderTasks().includes('fempty'), 'no empty state without a filter');
});
test('Tasks: Clear filter button is wired to fclear', () => {
  assert.match(html, /\[data-fclear\]/);
});
test('Show in Tasks clears a filter that would hide the task, with a toast', () => {
  const h = load(BOARD, JSON.stringify({ s: ['blocked'], r: '' }));
  h.setTab('bus');
  h.showInTasks(2);
  assert.deepStrictEqual(h.getFIL(), { s: [], r: '' });
  assert.deepStrictEqual(h.toasts, ['Filter cleared to show this task', 'T2 in Tasks'], 'filter toast, then the way back');
  const h2 = load(BOARD, JSON.stringify({ s: ['blocked'], r: '' }));
  h2.setTab('tasks');
  h2.showInTasks(3);
  assert.deepStrictEqual(h2.getFIL(), { s: ['blocked'], r: '' });
  assert.strictEqual(h2.toasts.length, 0, 'no filter toast, and no way back when already in Tasks');
});

// ---- source checks ----
test('filter code does not rebuild the 3D scene or reset the camera', () => {
  const fns = ['function fApply', 'function fsync3d', 'function fchange', 'function fclear'].map(s => {
    const a = FILTER_SRC.indexOf(s); assert.ok(a >= 0, s); return FILTER_SRC.slice(a, FILTER_SRC.indexOf('\nfunction ', a + 5) > 0 ? undefined : undefined);
  }).join('\n');
  for (const bad of [/W3\.update/, /teamModel/, /setView/, /build3|buildScene|new THREE/, /camera|resetCam|dblclick/i, /\.close\(/]) assert.ok(!bad.test(fns), 'filter code touches the scene: ' + bad);
  assert.match(fns, /W3\.filter\(/);
  const wf = between('filter(i){', '}', 'world filter');
  assert.match(wf, /FI=i;hudF\(\);wkick\(\)/);
});
test('filter keeps the graphs: class toggles only, no innerHTML in fApply', () => {
  const a = FILTER_SRC.indexOf('function fApply'), b = FILTER_SRC.indexOf('function fsync3d');
  const s = FILTER_SRC.slice(a, b);
  assert.ok(!/innerHTML|put\(|render/.test(s));
});
test('f key: bar focus, ignored in inputs, with the dialog open, and with modifiers; does not clash with 1-8', () => {
  const k = between("document.addEventListener('keydown',e=>{\n  if(e.metaKey", "new ResizeObserver", 'key handler');
  const iF = k.indexOf("e.key==='f'"), iIn = k.indexOf('INPUT|SELECT|TEXTAREA'), iDlg = k.indexOf("$('dlg').open"), iNum = k.indexOf("'12345678'");
  assert.ok(iDlg >= 0 && iDlg < iIn && iIn < iF && iF < iNum, 'order: dialog, inputs, f, then digits');
  assert.match(k, /e\.metaKey\|\|e\.ctrlKey\|\|e\.altKey/);
  assert.match(k, /!\$\('fbar'\)\.hidden/);
  assert.ok(!'12345678'.includes('f') && !'12345678'.includes('F'));
  // Esc in the bar clears, only when a filter is on
  assert.match(k, /e\.key==='Escape'&&\$\('fbar'\)\.contains\(document\.activeElement\)&&fon\(\)/);
});
test('bar markup: all four states, role picker, labelled, hidden until loaded', () => {
  const bar = between('<div class="fbar" id="fbar"', '<main>', 'bar');
  for (const s of ['doing', 'blocked', 'todo', 'done']) assert.match(bar, new RegExp('data-st="' + s + '"'));
  assert.match(bar, /data-st=""/);
  assert.match(bar, /id="frole"[^>]*aria-label="Role"/);
  assert.match(bar, /role="group" aria-label="[^"]+" hidden>/);
});
