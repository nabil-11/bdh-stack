'use strict';
// /team-status: the board as text with no model call. The layout is in
// scripts/status-model.js (pure); scripts/status.js is the program the command runs.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const SCRIPTS = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const model = () => import(pathToFileURL(path.join(SCRIPTS, 'status-model.js')).href);

const BOARD = [
  '# Team board',
  'Updated: 2026-12-11',
  '## Sprint 1: Base',
  '- [x] S1-01 Setup — owner: backend — blocked by: nothing',
  '- [x] S1-02 Login endpoint — owner: backend — blocked by: S1-01',
  '## Sprint 2: Next steps',
  '- [x] S2-01 Reset — owner: backend — blocked by: nothing',
  '- [ ] S2-02 Reset page — owner: designer — blocked by: nothing',
  '- [ ] S2-03 Reset tests — owner: qa — blocked by: S2-02',
  '- [ ] S2-04 Launch — owner: release — blocked by: the repo going public',
  '## Backlog',
  '- [ ] B-1 Later — owner: backend — blocked by: nothing',
  '',
].join('\n');

const GIT = '## main...origin/main [ahead 1]\n M a.js\n?? b.js\n';
const STATS = {
  available: true,
  byGroup: { 'Sprint 2': { tasks: 4, tasksWithUsage: 2, runs: 3, tokens: { total: 3400000 }, costUsd: 1.234, durationMs: 3900000 } },
};

test('formats tokens and durations', async () => {
  const { formatTokens, formatDuration } = await model();
  assert.equal(formatTokens(0), '0');
  assert.equal(formatTokens(950), '950');
  assert.equal(formatTokens(1234), '1.2k');
  assert.equal(formatTokens(35400000), '35.4M');
  assert.equal(formatDuration(12000), '12s');
  assert.equal(formatDuration(250000), '4m 10s');
  assert.equal(formatDuration(3900000), '1h 05m');
  assert.equal(formatDuration(-5), '0s');
});

test('the git line: branch, uncommitted files, ahead, and git missing', async () => {
  const { gitLine } = await model();
  assert.equal(gitLine(GIT), 'Git: main · 2 uncommitted files · ahead 1');
  assert.equal(gitLine('## main...origin/main\n'), 'Git: main · clean');
  assert.equal(gitLine('## main\n M a.js\n'), 'Git: main · 1 uncommitted file');
  assert.match(gitLine('## No commits yet on main\n?? a\n'), /^Git: main \(no commits yet\) · 1 uncommitted file$/);
  assert.match(gitLine('## HEAD (no branch)\n'), /detached HEAD · clean/);
  assert.match(gitLine(null), /not available/);
  assert.match(gitLine(''), /not available/);
});

test('the report: current sprint, progress, next task, blocked, cost and git', async () => {
  const { formatStatus } = await model();
  const out = formatStatus({ board: BOARD, stats: STATS, git: GIT, project: 'demo' });
  const lines = out.split('\n');
  assert.ok(lines.length <= 25);
  assert.match(lines[0], /^bdh-stack status · demo · board updated 2026-12-11$/);
  assert.equal(lines[2], 'Sprint 2: Next steps');
  assert.match(out, /Progress: 1\/4 done \(25%\) · 1 ready · 2 blocked · whole board 3\/7 \(43%\)/);
  assert.match(out, /Next: S2-02 Reset page \(designer\)/);
  assert.match(out, /run: \/bdh-stack:next S2-02/);
  assert.match(out, /Blocked \(2\):/);
  assert.match(out, /S2-03 Reset tests \(qa\) waits on S2-02/);
  assert.match(out, /S2-04 Launch \(release\) waits on the repo going public/);
  assert.match(out, /Sprint 2 cost: \$1\.23 · 3\.4M tokens · agent time 1h 05m · 3 runs · 2\/4 tasks with usage/);
  assert.match(lines[lines.length - 1], /^Git: main · 2 uncommitted files · ahead 1$/);
});

test('a done task is not blocked any more: S2-03 becomes next once S2-02 is ticked', async () => {
  const { formatStatus } = await model();
  const out = formatStatus({ board: BOARD.replace('- [ ] S2-02', '- [x] S2-02'), git: GIT });
  assert.match(out, /Next: S2-03 Reset tests \(qa\)/);
  assert.match(out, /Blocked \(1\):/);
});

test('no statistics, no cost: said plainly; a sprint with no runs says so', async () => {
  const { formatStatus } = await model();
  assert.match(formatStatus({ board: BOARD, git: GIT }), /Sprint 2 cost: no usage statistics yet/);
  assert.match(formatStatus({ board: BOARD, stats: { available: true, byGroup: {} }, git: GIT }), /Sprint 2 cost: no agent runs recorded for it yet/);
  const unpriced = { available: true, byGroup: { 'Sprint 2': { runs: 1, tokens: { total: 10 }, costUsd: null, durationMs: 1000 } } };
  assert.match(formatStatus({ board: BOARD, stats: unpriced }), /Sprint 2 cost: cost not priced · 10 tokens · agent time 1s · 1 run$/m);
});

test('git missing does not hide the board', async () => {
  const { formatStatus } = await model();
  const out = formatStatus({ board: BOARD, git: null });
  assert.match(out, /Progress: 1\/4/);
  assert.match(out, /Git: not available/);
});

test('no board, an empty board', async () => {
  const { formatStatus } = await model();
  const none = formatStatus({ board: null, git: GIT });
  assert.match(none, /No board here yet: run \/bdh-stack:start/);
  assert.match(none, /Git: main/);
  const empty = formatStatus({ board: '# Team board\n\nUpdated: 2026-12-11\n', git: GIT });
  assert.match(empty, /The board has no tasks yet/);
});

test('every task done: nothing open, say what to run', async () => {
  const { formatStatus } = await model();
  const done = '## Sprint 1: Base\n- [x] S1-01 One — owner: backend — blocked by: nothing\n- [x] S1-02 Two — owner: qa — blocked by: S1-01\n';
  const out = formatStatus({ board: done, git: GIT });
  assert.match(out, /Progress: 2\/2 done \(100%\) · 0 ready · 0 blocked/);
  assert.match(out, /Next: nothing open here/);
  assert.doesNotMatch(out, /Blocked/);
});

test('only blocked tasks left: no next, and at most 5 blocked are listed', async () => {
  const { formatStatus } = await model();
  const rows = Array.from({ length: 8 }, (_, i) => `- [ ] S1-${String(i + 1).padStart(2, '0')} Task ${i + 1} — owner: qa — blocked by: legal sign-off`);
  const out = formatStatus({ board: ['## Sprint 1: Base', ...rows, ''].join('\n'), git: GIT });
  assert.match(out, /Next: nothing is ready/);
  assert.match(out, /Blocked \(8\):/);
  assert.equal(out.split('\n').filter(l => /waits on legal sign-off/.test(l)).length, 5);
  assert.match(out, /…and 3 more/);
  assert.ok(out.split('\n').length <= 25);
});

test('a board with no sprint heading and no labels still reports', async () => {
  const { formatStatus } = await model();
  const out = formatStatus({ board: '- [x] Ship it — owner: release — blocked by: nothing\n- [ ] Write docs — owner: designer — blocked by: nothing\n', git: GIT });
  assert.match(out, /^Tasks$/m);
  assert.match(out, /Progress: 1\/2 done \(50%\)/);
  assert.match(out, /Next: Write docs \(designer\)/);
  assert.match(out, /run: \/bdh-stack:next Write docs/);
});

test('with no ready task in the sprint, the next one comes from the rest of the board', async () => {
  const { formatStatus } = await model();
  const board = '## Sprint 1: A\n- [ ] S1-01 One — owner: qa — blocked by: legal\n## Backlog\n- [ ] B-1 Later — owner: backend — blocked by: nothing\n';
  assert.match(formatStatus({ board, git: GIT }), /Next: B-1 Later \(backend\) \[Backlog\]/);
});

// ---------- the program ----------

const run = (root, input, extra = []) =>
  execFileSync(process.execPath, [path.join(SCRIPTS, 'status.js'), root, '--stdin', '--no-cache', ...extra], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_CONFIG_DIR: path.join(os.tmpdir(), 'bdh-no-such-claude-dir') },
  });

test('the program: reads the board, takes git and live statistics from stdin', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bdh-status-'));
  try {
    fs.mkdirSync(path.join(root, '.bdh-stack'));
    fs.writeFileSync(path.join(root, '.bdh-stack', 'tasks.md'), BOARD);
    const out = run(root, { git: GIT, stats: STATS });
    assert.match(out, /Next: S2-02 Reset page \(designer\)/);
    assert.match(out, /Sprint 2 cost: \$1\.23/);
    assert.match(out, /Git: main · 2 uncommitted files · ahead 1/);
    // no live statistics and no history: no usage, not a failure
    assert.match(run(root, { git: null }), /Sprint 2 cost: no usage statistics yet[\s\S]*Git: not available/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the program: a folder with no board', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bdh-status-'));
  try {
    assert.match(run(root, { git: null }), /No board here yet/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the program: a board with a BOM and CRLF, in a folder with spaces, with bad stdin', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'bdh-status-'));
  const root = path.join(base, 'a b');
  try {
    fs.mkdirSync(path.join(root, '.bdh-stack'), { recursive: true });
    fs.writeFileSync(path.join(root, '.bdh-stack', 'tasks.md'), '﻿' + BOARD.replace(/\n/g, '\r\n'));
    const out = run(root, { git: null });
    assert.match(out, /Next: S2-02 Reset page \(designer\)/);
    for (const bad of ['{bad', '[1,2]', '"x"', '']) {
      const o = execFileSync('node', [path.join(SCRIPTS, 'status.js'), root, '--stdin', '--no-cache'], { input: bad, encoding: 'utf8' });
      assert.match(o, /Progress:/);
    }
    const o = execFileSync('node', [path.join(SCRIPTS, 'status.js'), root, '--stdin', '--no-cache'], { input: JSON.stringify({ git: { x: 1 }, stats: 'zz' }), encoding: 'utf8' });
    assert.match(o, /Progress:/);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('Working on: the [~] task right after the header, else nothing and the next label', async () => {
  const { formatStatus } = await model();
  const doing = formatStatus({ board: BOARD.replace('- [ ] S2-02', '- [~] S2-02'), git: GIT }).split('\n');
  assert.equal(doing[1], 'Working on: S2-02 Reset page (designer)');
  assert.equal(doing[2], 'Sprint 2: Next steps');
  const none = formatStatus({ board: BOARD, git: GIT }).split('\n');
  assert.equal(none[1], 'Working on: nothing · next: S2-02');
  assert.doesNotMatch(none.join('\n'), /once it exists/);
});

test('a lone [~] task: status does not claim every open task is blocked', async () => {
  const { formatStatus } = await model();
  const out = formatStatus({ board: '## Sprint 1: Go\n- [~] S1-01 One — owner: qa — blocked by: nothing\n', git: null });
  assert.match(out, /Working on: S1-01 One \(qa\)/);
  assert.doesNotMatch(out, /every open task is blocked/);
});
