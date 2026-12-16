'use strict';
// plugins/bdh-stack/scripts/restore-handoff.js against temporary folders: it prints the
// handoff once and never fails, whatever it finds.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'restore-handoff.js');
const project = () => fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-'));
const run = dir => spawnSync(process.execPath, [SCRIPT], { env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: 'utf8' });

test('a handoff is printed once and kept as handoff.last.md', () => {
  const dir = project();
  try {
    fs.mkdirSync(path.join(dir, '.bdh-stack'));
    fs.writeFileSync(path.join(dir, '.bdh-stack', 'handoff.md'), 'Next: S5-04\n');
    const first = run(dir);
    assert.strictEqual(first.status, 0);
    assert.match(first.stdout, /saved before \/clear:\n\nNext: S5-04/);
    assert.ok(!fs.existsSync(path.join(dir, '.bdh-stack', 'handoff.md')));
    assert.strictEqual(fs.readFileSync(path.join(dir, '.bdh-stack', 'handoff.last.md'), 'utf8'), 'Next: S5-04\n');
    const second = run(dir);
    assert.strictEqual(second.status, 0);
    assert.strictEqual(second.stdout, '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('no .bdh-stack folder, or no handoff: silent and exit 0', () => {
  const dir = project();
  try {
    for (const r of [run(dir), run(path.join(dir, 'nope'))]) {
      assert.strictEqual(r.status, 0);
      assert.strictEqual(r.stdout, '');
      assert.strictEqual(r.stderr, '');
    }
    fs.mkdirSync(path.join(dir, '.bdh-stack'));
    assert.strictEqual(run(dir).status, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a handoff that cannot be read or moved does not fail the hook', () => {
  const dir = project();
  try {
    // A folder where the file should be: reading it throws.
    fs.mkdirSync(path.join(dir, '.bdh-stack', 'handoff.md'), { recursive: true });
    const r = run(dir);
    assert.strictEqual(r.status, 0);
    assert.strictEqual(r.stdout, '');
    assert.strictEqual(r.stderr, '');
    // A folder where the kept copy should go: the text is printed, the rename fails quietly.
    fs.rmSync(path.join(dir, '.bdh-stack', 'handoff.md'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.bdh-stack', 'handoff.md'), 'keep\n');
    fs.mkdirSync(path.join(dir, '.bdh-stack', 'handoff.last.md'));
    fs.writeFileSync(path.join(dir, '.bdh-stack', 'handoff.last.md', 'x'), 'x');
    const r2 = run(dir);
    assert.strictEqual(r2.status, 0);
    assert.match(r2.stdout, /keep/);
    assert.strictEqual(r2.stderr, '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
