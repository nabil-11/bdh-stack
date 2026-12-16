'use strict';
// Search and recent changes: changes-model.js, the /changes.json route, and the page's palette.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const html = fs.readFileSync(path.join(SCRIPTS, 'planet.html'), 'utf8').replace(/\r\n/g, '\n');
const model = () => import(pathToFileURL(path.join(SCRIPTS, 'changes-model.js')).href);
const KEY = 'k'.repeat(20);
const BOARD = '# B\n\n## Sprint 1: One\n- [ ] S1-01 Write the API — owner: backend — blocked by: nothing\n- [ ] S1-02 Test it — owner: qa — blocked by: S1-01\n- [ ] Plain task — owner: designer — blocked by: nothing\n';

test('taskChanges: status by mark, owner, rename, added, removed; matched by label, then title', async () => {
  const { taskChanges } = await model();
  const { parse } = await import(pathToFileURL(path.join(SCRIPTS, 'board-model.js')).href);
  const a = parse(BOARD).tasks;
  const b = parse(BOARD.replace('[ ] S1-01 Write the API', '[x] S1-01 Write the whole API').replace('owner: qa', 'owner: security').replace('- [ ] Plain task — owner: designer — blocked by: nothing\n', '- [~] S1-03 New — owner: qa — blocked by: nothing\n')).tasks;
  const c = taskChanges(a, b, { at: 5, source: 'live', groups: true });
  const kinds = c.map(x => `${x.kind}:${x.label || x.title}:${x.from ?? ''}>${x.to ?? ''}`);
  assert.deepEqual(kinds.sort(), ['added:S1-03:>doing', 'owner:S1-02:qa>security', 'removed:Plain task:todo>', 'renamed:S1-01:S1-01 Write the API>', 'status:S1-01:todo>done'].sort());
  assert.ok(c.every(x => x.at === 5 && x.source === 'live' && x.group === 'Sprint 1'));
  // only the blocked state of a dependant changing (its blocker done) is not an event
  assert.deepEqual(taskChanges(a, a, { at: 1, source: 'live' }), []);
});

test('taskChanges: an unlabelled task renamed is one rename; a whole sprint archived is one event', async () => {
  const { taskChanges, COLLAPSE } = await model();
  const { parse } = await import(pathToFileURL(path.join(SCRIPTS, 'board-model.js')).href);
  const r = taskChanges(parse('- [ ] Old words — owner: qa').tasks, parse('- [ ] New words — owner: qa').tasks, { at: 1, source: 'git' });
  assert.deepEqual(r.map(x => x.kind), ['renamed']);
  const many = Array.from({ length: COLLAPSE + 3 }, (_, i) => `- [x] S9-0${i + 1} Done thing ${i} — owner: qa`).join('\n');
  const gone = taskChanges(parse(many).tasks, [], { at: 1, source: 'uncommitted' });
  assert.equal(gone.length, 1);
  assert.equal(gone[0].kind, 'removed');
  assert.equal(gone[0].count, COLLAPSE + 3);
  assert.match(gone[0].title, /^S9-01, S9-02, S9-03 and 4 more$/);
});

test('gitChanges and uncommittedChanges read -U0 diffs; mergeChanges is newest first and drops live repeats', async () => {
  const { gitChanges, uncommittedChanges, mergeChanges } = await model();
  const log = '\x1eabc1234\t1700000000\n\ndiff --git a/.bdh-stack/tasks.md b/.bdh-stack/tasks.md\n--- a/.bdh-stack/tasks.md\n+++ b/.bdh-stack/tasks.md\n@@ -4 +4 @@\n-- [ ] S1-01 Write the API — owner: backend\n+- [x] S1-01 Write the API — owner: backend\n@@ -9,0 +10 @@\n+Updated: 2026-12-16\n' +
    '\x1edef5678\t1600000000\n\ndiff --git a/x b/x\n@@ -0,0 +1 @@\n+- [ ] S1-01 Write the API — owner: backend\n';
  const g = gitChanges(log);
  assert.deepEqual(g.map(x => [x.commit, x.kind, x.to, x.at]), [['abc1234', 'status', 'done', 1700000000000], ['def5678', 'added', 'todo', 1600000000000]]);
  const u = uncommittedChanges('@@ -5 +5 @@\n-- [ ] S1-02 Test it — owner: qa\n+- [~] S1-02 Test it — owner: qa\n', 1800000000000);
  assert.deepEqual(u.map(x => [x.source, x.kind, x.from, x.to]), [['uncommitted', 'status', 'todo', 'doing']]);
  const live = [{ ...u[0], source: 'live', at: 1800000000500 }];
  const m = mergeChanges(live, u, g);
  assert.deepEqual(m.map(x => x.source), ['live', 'git', 'git']);
  assert.deepEqual(gitChanges('garbage'), []);
});

test('/changes.json: read key, live changes with groups, git history and uncommitted work', async t => {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
  } catch {
    return t.skip('no git');
  }
  const { makeServer } = await import(pathToFileURL(path.join(SCRIPTS, 'planet.js')).href);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-c-'));
  const file = path.join(dir, '.bdh-stack', 'tasks.md');
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, BOARD);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, stdio: 'ignore' });
  git('init', '-q');
  git('add', '.');
  git('commit', '-q', '-m', 'one');
  fs.writeFileSync(file, BOARD.replace('[ ] S1-01', '[x] S1-01'));
  git('commit', '-q', '-am', 'two');
  const server = makeServer(dir, { readKey: KEY });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = p => fetch(base + p, { headers: { 'x-planet-key': KEY } });
  try {
    assert.equal((await fetch(base + '/changes.json')).status, 401);
    let r = await get('/changes.json');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /application\/json/);
    let j = await r.json();
    assert.equal(j.history, true);
    assert.ok(j.changes.some(c => c.source === 'git' && c.kind === 'status' && c.label === 'S1-01' && c.to === 'done' && /^[0-9a-f]{4,}$/.test(c.commit)));
    assert.ok(j.changes.some(c => c.source === 'git' && c.kind === 'added' && c.count === undefined));
    // a change made while the server runs: live (with its sprint) and not also listed as uncommitted
    fs.writeFileSync(file, BOARD.replace('[ ] S1-01', '[x] S1-01').replace('[ ] S1-02', '[~] S1-02'));
    j = await (await get('/changes.json')).json();
    const s2 = j.changes.filter(c => c.label === 'S1-02' && c.kind === 'status');
    assert.deepEqual(s2.map(c => [c.source, c.from, c.to, c.group]), [['live', 'todo', 'doing', 'Sprint 1']]);
    assert.ok(j.changes[0].at >= j.changes[j.changes.length - 1].at);
    const etag = r.headers.get('etag');
    assert.ok(etag);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('page: Search button, / and Ctrl K, a labelled listbox palette, and Enter or click opens the task', () => {
  assert.match(html, /<button class="seek" id="seek" type="button" aria-label="Search tasks and recent changes" aria-keyshortcuts="\/ Control\+K"/);
  assert.match(html, /<dialog id="sdlg"[^>]*aria-label="[^"]+">/);
  assert.match(html, /<input id="sq" type="search"[^>]*role="combobox"[^>]*aria-controls="sres"/);
  assert.match(html, /<ul id="sres" role="listbox"/);
  assert.match(html, /if\(e\.key==='\/'\)\{e\.preventDefault\(\);openSeek\(\);return\}/);
  assert.match(html, /\(e\.ctrlKey\|\|e\.metaKey\)&&!e\.altKey&&!e\.shiftKey&&\(e\.key==='k'\|\|e\.key==='K'\)/);
  // '/' comes after the field check, so it types a slash in a field
  const k = html.slice(html.indexOf("document.addEventListener('keydown',e=>{\n  if(e.metaKey"));
  assert.ok(k.indexOf('INPUT|SELECT|TEXTAREA') < k.indexOf("e.key==='/'"));
  assert.match(html, /api\('\/changes\.json',chgTag\)/);
  assert.match(html, /function skGo\(i\)\{const x=byId\.get\(skIt\[i\]\);if\(!x\)return;\$\('sdlg'\)\.close\(\);if\(x\.g===curGroup\(\)\)\{select\(x\.id\);setTab\('flow'\)\}else showInTasks\(x\.id\)\}/);
  // search text is escaped: marks are built on the raw text one character at a time
  assert.match(html, /h\+=esc\(s\[i\]\)/);
});
