'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const BOARD = path.join(SCRIPTS, 'board.js');
const { parse, rootFromHookInput } = require(BOARD);
const { render } = require(path.join(SCRIPTS, 'board-view.js'));
// Snapshot of the real board, so counts do not drift with the live file.
const REAL = fs.readFileSync(path.join(__dirname, 'fixtures', 'real-tasks.md'), 'utf8');

const tasksOf = (m) => m.groups.flatMap((g) => g.tasks);
const mkdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'board-test-'));
function project(text) {
  const root = mkdir();
  fs.mkdirSync(path.join(root, '.bdh-stack'));
  if (text !== null) fs.writeFileSync(path.join(root, '.bdh-stack', 'tasks.md'), text);
  return root;
}
const run = (args, input) => spawnSync(process.execPath, [BOARD, ...args], { input: input || '', encoding: 'utf8' });
const boardPath = (root) => path.join(root, '.bdh-stack', 'board.html');

// ---------- parse ----------
test('parse: missing owner becomes unassigned, missing blocked-by is ready', () => {
  const m = parse('## Backlog\n- [ ] Just a title\n');
  const [t] = tasksOf(m);
  assert.strictEqual(t.title, 'Just a title');
  assert.strictEqual(t.owner, 'unassigned');
  assert.strictEqual(t.status, 'ready');
  assert.deepStrictEqual(m.owners, ['unassigned']);
});

test('parse: unknown section kept as kind other', () => {
  const m = parse('## Ideas\n- [ ] A \u2014 owner: qa \u2014 blocked by: nothing\n');
  assert.strictEqual(m.groups[0].kind, 'other');
  assert.strictEqual(m.groups[0].name, 'Ideas');
  assert.strictEqual(m.groups[0].tasks.length, 1);
});

test('parse: tasks before any heading land in an implicit group', () => {
  const m = parse('- [ ] Lonely \u2014 owner: qa\n');
  assert.strictEqual(m.counts.total, 1);
});

test('parse: [X], [x], * bullets and indented lines', () => {
  const m = parse('## Backlog\n- [X] one \u2014 owner: a\n* [x] two \u2014 owner: b\n   - [ ] three \u2014 owner: c\n\t* [ ] four\n');
  const t = tasksOf(m);
  assert.strictEqual(t.length, 4);
  assert.deepStrictEqual(t.map((x) => x.done), [true, true, false, false]);
  assert.deepStrictEqual(t.map((x) => x.status), ['done', 'done', 'ready', 'ready']);
});

test('parse: non-task lines are ignored', () => {
  const m = parse('## Backlog\n- plain bullet\n- [] nope\n-[ ] nospace\nsome text\n');
  assert.strictEqual(m.counts.total, 0);
});

test('parse: dashes inside title or evidence do not split fields', () => {
  const m = parse('## Backlog\n- [ ] Fix a - b and c \u2014 d thing \u2014 owner: qa \u2014 evidence: x.js:1 - see y \u2014 z \u2014 blocked by: nothing\n');
  const [t] = tasksOf(m);
  assert.strictEqual(t.title, 'Fix a - b and c \u2014 d thing');
  assert.strictEqual(t.owner, 'qa');
  assert.strictEqual(t.evidence, 'x.js:1 - see y \u2014 z');
  assert.strictEqual(t.status, 'ready');
});

test('parse: hyphenated field values and "--" inside evidence', () => {
  const m = parse('## Backlog\n- [ ] T \u2014 owner: front-end \u2014 evidence: run `npm test --silent` \u2014 blocked by: nothing\n');
  const [t] = tasksOf(m);
  assert.strictEqual(t.owner, 'front-end');
  assert.strictEqual(t.evidence, 'run `npm test --silent`');
});

test('parse: --, en dash and em dash separators', () => {
  for (const sep of ['--', '\u2013', '\u2014']) {
    const m = parse(`## Backlog\n- [ ] T ${sep} owner: qa ${sep} evidence: e ${sep} blocked by: T9\n`);
    const [t] = tasksOf(m);
    assert.strictEqual(t.title, 'T', sep);
    assert.strictEqual(t.owner, 'qa', sep);
    assert.strictEqual(t.evidence, 'e', sep);
    assert.strictEqual(t.blockedBy, 'T9', sep);
    assert.strictEqual(t.status, 'blocked', sep);
  }
});

test('parse: field names are case-insensitive', () => {
  const [t] = tasksOf(parse('## Backlog\n- [ ] T \u2014 Owner: qa \u2014 Blocked By: X\n'));
  assert.strictEqual(t.owner, 'qa');
  assert.strictEqual(t.status, 'blocked');
});

test('parse: ready vs blocked values', () => {
  const ready = ['nothing', 'Nothing', 'None.', 'none', 'n/a', 'N/A', 'NA', 'nothing.'];
  for (const v of ready) {
    const [t] = tasksOf(parse(`## Backlog\n- [ ] T \u2014 owner: qa \u2014 blocked by: ${v}\n`));
    assert.strictEqual(t.status, 'ready', `"${v}" should be ready`);
  }
  for (const v of ['T1', 'the decision to go public', 'nothing yet', 'T1 and T2']) {
    const [t] = tasksOf(parse(`## Backlog\n- [ ] T \u2014 owner: qa \u2014 blocked by: ${v}\n`));
    assert.strictEqual(t.status, 'blocked', `"${v}" should be blocked`);
  }
});

test('parse: empty blocked-by value is ready', () => {
  const [t] = tasksOf(parse('## Backlog\n- [ ] T \u2014 owner: qa \u2014 blocked by:\n'));
  assert.strictEqual(t.status, 'ready');
});

test('parse: a done task is done even if blocked by something', () => {
  const [t] = tasksOf(parse('## Backlog\n- [x] T \u2014 owner: qa \u2014 blocked by: T9\n'));
  assert.strictEqual(t.status, 'done');
});

test('parse: empty and nullish input', () => {
  for (const input of ['', '\n\n', undefined, null]) {
    const m = parse(input);
    assert.deepStrictEqual(m.groups, []);
    assert.deepStrictEqual(m.counts, { total: 0, ready: 0, blocked: 0, done: 0, percent: 0 });
    assert.deepStrictEqual(m.owners, []);
  }
});

test('parse: CRLF, lone CR and BOM give the same result as LF', () => {
  const lf = parse(REAL);
  assert.deepStrictEqual(parse(REAL.replace(/\n/g, '\r\n')), lf);
  assert.deepStrictEqual(parse(REAL.replace(/\n/g, '\r')), lf);
  assert.deepStrictEqual(parse('\uFEFF' + REAL), lf);
});

test('parse: Sprint heading variants', () => {
  const cases = [
    ['## Sprint 1: Goal here', 1, 'Goal here'],
    ['## Sprint 2 - Goal here', 2, 'Goal here'],
    ['## Sprint 3 \u2014 Goal here', 3, 'Goal here'],
    ['## Sprint 4 \u2013 Goal here', 4, 'Goal here'],
    ['## Sprint 5', 5, ''],
    ['## sprint 6:Goal', 6, 'Goal'],
    ['##   Sprint 7:   Padded   ', 7, 'Padded'],
  ];
  for (const [h, n, goal] of cases) {
    const g = parse(h + '\n').groups[0];
    assert.strictEqual(g.kind, 'sprint', h);
    assert.strictEqual(g.n, n, h);
    assert.strictEqual(g.name, `Sprint ${n}`, h);
    assert.strictEqual(g.goal, goal, h);
  }
});

test('parse: "Sprint" without a number is other, Backlog variants are backlog', () => {
  assert.strictEqual(parse('## Sprint planning\n').groups[0].kind, 'other');
  assert.strictEqual(parse('## Backlog\n').groups[0].kind, 'backlog');
  assert.strictEqual(parse('## Backlog (later)\n').groups[0].kind, 'backlog');
  assert.strictEqual(parse('## Backlogs of doom\n').groups[0].kind, 'other');
});

test('parse: Updated and Ships', () => {
  const m = parse('# Team board\n\nUpdated: 2026-01-02\n\n## Sprint 1: G\nShips: a `b` thing\n- [ ] T\n');
  assert.strictEqual(m.updated, '2026-01-02');
  assert.strictEqual(m.groups[0].ships, 'a `b` thing');
});

test('parse: very long title and many tasks', () => {
  const long = 'x'.repeat(100000);
  const m = parse(`## Backlog\n- [ ] ${long} \u2014 owner: qa\n`);
  assert.strictEqual(tasksOf(m)[0].title.length, 100000);
  const many = '## Backlog\n' + Array.from({ length: 5000 }, (_, i) => `- [ ] t${i} \u2014 owner: o${i % 3}`).join('\n');
  const m2 = parse(many);
  assert.strictEqual(m2.counts.total, 5000);
  assert.strictEqual(m2.owners.length, 3);
});

test('parse: duplicate titles are kept as separate tasks with unique ids', () => {
  const t = tasksOf(parse('## Backlog\n- [ ] same\n- [ ] same\n'));
  assert.strictEqual(t.length, 2);
  assert.notStrictEqual(t[0].id, t[1].id);
});

test('parse: real board counts are consistent and match a manual recount', () => {
  const m = parse(REAL);
  const c = m.counts;
  assert.strictEqual(c.total, c.ready + c.blocked + c.done);
  assert.strictEqual(c.percent, Math.round((c.done / c.total) * 100));
  const lines = REAL.split(/\r?\n/).filter((l) => /^\s*[-*]\s+\[[ xX]\]/.test(l));
  assert.strictEqual(c.total, lines.length);
  const isDone = (l) => /^\s*[-*]\s+\[[xX]\]/.test(l);
  assert.strictEqual(c.done, lines.filter(isDone).length);
  const open = lines.filter((l) => !isDone(l));
  const isReady = (l) => /blocked by: nothing\s*$/i.test(l);
  assert.strictEqual(c.ready, open.filter(isReady).length);
  assert.strictEqual(c.blocked, open.filter((l) => !isReady(l)).length);
  assert.deepStrictEqual(m.groups.map((g) => g.kind), ['sprint', 'backlog']);
  assert.ok(tasksOf(m).every((t) => t.owner !== 'unassigned' && t.title && t.evidence));
});

// ---------- rootFromHookInput ----------
const hook = (p) => rootFromHookInput(JSON.stringify({ tool_input: { file_path: p } }));

test('rootFromHookInput: POSIX, Windows and worktree paths', () => {
  assert.strictEqual(hook('/home/u/proj/.bdh-stack/tasks.md'), '/home/u/proj');
  assert.strictEqual(hook('C:\\work\\www\\proj\\.bdh-stack\\tasks.md'), 'C:/work/www/proj');
  assert.strictEqual(hook('C:/work/www/proj/.bdh-stack/tasks.md'), 'C:/work/www/proj');
  assert.strictEqual(hook('/home/u/proj/.claude/worktrees/feat-x/.bdh-stack/tasks.md'), '/home/u/proj/.claude/worktrees/feat-x');
  assert.strictEqual(hook('C:\\p\\.claude\\worktrees\\a b\\.bdh-stack\\tasks.md'), 'C:/p/.claude/worktrees/a b');
  assert.strictEqual(hook('.bdh-stack/tasks.md'), '.');
  assert.strictEqual(hook('/.bdh-stack/tasks.md'), '/');
});

test('rootFromHookInput: lookalikes and wrong files return null', () => {
  for (const p of [
    '/x/foo.bdh-stack/tasks.md',
    'C:\\x\\foo.bdh-stack\\tasks.md',
    '/x/.bdh-stack/tasks.md.bak',
    '/x/.bdh-stack/board.html',
    '/x/.bdh-stack/notes/tasks.md',
    '/x/bdh-stack/tasks.md',
    '/x/.bdh-stack/TASKS.md',
    '',
  ]) assert.strictEqual(hook(p), null, p);
});

test('rootFromHookInput: garbage input returns null and never throws', () => {
  for (const input of ['', 'not json', '{', 'null', '[]', '{}', '{"tool_input":null}', '{"tool_input":{"file_path":42}}', undefined, null, 5]) {
    assert.strictEqual(rootFromHookInput(input), null, String(input));
  }
  assert.strictEqual(rootFromHookInput({ tool_input: { file_path: '/a/.bdh-stack/tasks.md' } }), '/a');
});

// ---------- CLI ----------
test('CLI: success prints the summary line and writes board.html', () => {
  const root = project(REAL);
  const r = run([root]);
  const c = parse(REAL).counts;
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout.trim(), `board: ${boardPath(root)} | total ${c.total} | ready ${c.ready} | blocked ${c.blocked} | done ${c.done} | ${c.percent}% done`);
  const html = fs.readFileSync(boardPath(root), 'utf8');
  assert.match(html, /^<!doctype html>/i);
  assert.ok(!fs.existsSync(boardPath(root) + '.tmp'), 'temp file left behind');
});

test('CLI: overwrites an existing board.html', () => {
  const root = project(REAL);
  fs.writeFileSync(boardPath(root), 'stale');
  assert.strictEqual(run([root]).status, 0);
  assert.notStrictEqual(fs.readFileSync(boardPath(root), 'utf8'), 'stale');
});

test('CLI: empty tasks.md still succeeds with zeros', () => {
  const root = project('');
  const r = run([root]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /total 0 \| ready 0 \| blocked 0 \| done 0 \| 0% done/);
});

test('CLI: missing tasks.md exits 1 with message and writes nothing', () => {
  const root = project(null);
  const r = run([root]);
  assert.strictEqual(r.status, 1);
  assert.strictEqual(r.stdout.trim(), `no .bdh-stack/tasks.md in ${path.resolve(root)}`);
  assert.ok(!fs.existsSync(boardPath(root)));
});

test('CLI: missing .bdh-stack dir entirely exits 1', () => {
  assert.strictEqual(run([mkdir()]).status, 1);
});

test('CLI: uses CLAUDE_PROJECT_DIR when no dir given', () => {
  const root = project(REAL);
  const r = spawnSync(process.execPath, [BOARD], { encoding: 'utf8', cwd: os.tmpdir(), env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(boardPath(root)));
});

test('CLI --hook: matching path with existing board.html regenerates silently', () => {
  const root = project(REAL);
  fs.writeFileSync(boardPath(root), 'stale');
  const r = run(['--hook'], JSON.stringify({ tool_input: { file_path: path.join(root, '.bdh-stack', 'tasks.md') } }));
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout, '');
  assert.strictEqual(r.stderr, '');
  assert.notStrictEqual(fs.readFileSync(boardPath(root), 'utf8'), 'stale');
});

test('CLI --hook: Windows-style backslashes in the path are accepted', () => {
  const root = project(REAL);
  fs.writeFileSync(boardPath(root), 'stale');
  const p = path.join(root, '.bdh-stack', 'tasks.md').replace(/\//g, '\\');
  const r = run(['--hook'], JSON.stringify({ tool_input: { file_path: p } }));
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout, '');
  if (process.platform === 'win32') assert.notStrictEqual(fs.readFileSync(boardPath(root), 'utf8'), 'stale');
});

test('CLI --hook: non-matching path leaves board.html alone', () => {
  const root = project(REAL);
  fs.writeFileSync(boardPath(root), 'stale');
  for (const p of [path.join(root, 'README.md'), path.join(root, '.bdh-stack', 'board.html'), path.join(root, 'x.bdh-stack', 'tasks.md')]) {
    const r = run(['--hook'], JSON.stringify({ tool_input: { file_path: p } }));
    assert.strictEqual(r.status, 0);
    assert.strictEqual(r.stdout, '');
    assert.strictEqual(r.stderr, '');
  }
  assert.strictEqual(fs.readFileSync(boardPath(root), 'utf8'), 'stale');
});

test('CLI --hook: garbage or empty stdin is silent exit 0', () => {
  for (const input of ['', 'garbage', '{"tool_input":', '[1,2]', '{"tool_input":{"file_path":null}}']) {
    const r = run(['--hook'], input);
    assert.strictEqual(r.status, 0, input);
    assert.strictEqual(r.stdout, '', input);
    assert.strictEqual(r.stderr, '', input);
  }
});

test('CLI --hook: no existing board.html means none is created', () => {
  const root = project(REAL);
  const r = run(['--hook'], JSON.stringify({ tool_input: { file_path: path.join(root, '.bdh-stack', 'tasks.md') } }));
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout, '');
  assert.ok(!fs.existsSync(boardPath(root)));
});

test('CLI --hook: board.html exists but tasks.md deleted is silent exit 0', () => {
  const root = project(null);
  fs.writeFileSync(boardPath(root), 'stale');
  const r = run(['--hook'], JSON.stringify({ tool_input: { file_path: path.join(root, '.bdh-stack', 'tasks.md') } }));
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout, '');
  assert.strictEqual(r.stderr, '');
});

// ---------- render ----------
const SEP = 'line\u2028sep\u2029para';
const NASTY = [
  '<img src=x onerror=alert(1)>',
  '</script><script>alert(2)</script>',
  '"quoted" & \'single\' <b>',
];

function nastyModel() {
  const text = '## <img src=x onerror=alert(1)>\nShips: </script><b>x</b>\n' +
    NASTY.map((n, i) => `- [ ] ${n} — owner: ${n} — evidence: ${n} — blocked by: ${i % 2 ? 'nothing' : n}`).join('\n') + '\n' +
    '## Sprint 9: </script><img src=y onerror=1> `code`\n- [ ] ok\n';
  const m = parse(text);
  // U+2028/2029 go straight into the model, because parse drops such lines (see next test)
  m.groups[0].tasks.push({ id: 99, group: m.groups[0].name, title: SEP, done: false, owner: SEP, evidence: SEP, blockedBy: '', status: 'ready' });
  return m;
}

test('parse: a title containing U+2028 or U+2029 is kept (BUG: line is silently dropped)', () => {
  const t = tasksOf(parse('## Backlog\n- [ ] a\u2028b \u2014 owner: qa\n- [ ] c\u2029d\n'));
  assert.strictEqual(t.length, 2);
});

function modelJson(html) {
  const m = /<script type="application\/json" id="model">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'model script block not found');
  return JSON.parse(m[1]);
}

test('render: hostile text produces no raw tags, no extra script ends, valid JSON', () => {
  const html = render(nastyModel());
  assert.ok(!/<img/i.test(html), 'raw <img in output');
  assert.ok(!html.includes('\u2028') && !html.includes('\u2029'), 'raw line separator in output');
  assert.strictEqual((html.match(/<\/script>/gi) || []).length, 2);
  assert.strictEqual((html.match(/<script\b/gi) || []).length, 2);
  const data = modelJson(html);
  const all = data.groups.flatMap((g) => g.tasks);
  for (const n of NASTY.concat(SEP)) assert.ok(all.some((t) => t.title === n), `title round-trips: ${n}`);
  assert.ok(all.some((t) => t.owner === NASTY[0]));
});

test('render: group name, goal and ships are HTML-escaped', () => {
  const html = render(nastyModel());
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!/<b>x<\/b>/.test(html));
});

test('render: the embedded script parses as JavaScript', () => {
  const html = render(nastyModel());
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.strictEqual(scripts.length, 1);
  assert.doesNotThrow(() => new Function(scripts[0]));
});

test('render: no external URLs, src or href', () => {
  const nasty = render(nastyModel());
  for (const html of [nasty, render(parse(REAL)), render(parse(''))]) {
    assert.ok(!/https?:\/\//i.test(html), 'http(s) URL found');
    // hostile text is escaped into attribute values, so only check tags on the clean pages
    if (html !== nasty) assert.ok(!/<[a-z][^>]*\b(src|href|srcset|action|poster)\s*=/i.test(html), 'src/href attribute on a tag');
    assert.ok(!/<(img|link|iframe|object|embed|form)\b/i.test(html), 'resource tag');
    assert.ok(!/@import|url\(/i.test(html), 'css import or url()');
  }
});

test('render: backtick spans become <code> in server-rendered text, safely', () => {
  const html = render(parse('## Sprint 1: use `a<b>` here\nShips: `/x:y` page\n- [ ] T\n'));
  assert.ok(html.includes('<code>a&lt;b&gt;</code>'));
  assert.ok(html.includes('<code>/x:y</code>'));
});

test('render: unbalanced backticks are left alone', () => {
  const html = render(parse('## Sprint 1: a ` b\n- [ ] T\n'));
  assert.ok(!html.includes('<code>'));
});

test('render: real board model JSON agrees with counts', () => {
  const model = parse(REAL);
  const html = render(model);
  const data = modelJson(html);
  const all = data.groups.flatMap((g) => g.tasks);
  assert.strictEqual(all.length, model.counts.total);
  assert.strictEqual(all.filter((t) => t.status === 'done').length, model.counts.done);
  assert.ok(html.includes(`<b>${model.counts.total}</b>`));
  assert.ok(html.includes(`${model.counts.percent}% done`));
  assert.deepStrictEqual(data.owners, model.owners);
});

test('render: empty model and missing fields do not throw', () => {
  assert.doesNotThrow(() => render(parse('')));
  assert.doesNotThrow(() => render({}));
  assert.doesNotThrow(() => render(undefined));
  assert.doesNotThrow(() => render({ groups: [{ name: 'x' }] }));
  const html = render(parse(''));
  assert.match(html, /^<!doctype html>/i);
  assert.deepStrictEqual(modelJson(html).groups, []);
});

test('render: a very long title renders', () => {
  const html = render(parse(`## Backlog\n- [ ] ${'y'.repeat(200000)}\n`));
  assert.strictEqual(modelJson(html).groups[0].tasks[0].title.length, 200000);
});
