'use strict';
// hooks/register.tsx run with a fake `$`: readCapped's fallback and the session.start guards.
// Node strips the types of a .mts file, so the source is copied (with the scripts it imports) to a temp folder under that name.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const PLUGIN = path.join(__dirname, '..', 'plugins', 'bdh-stack');
let loaded;
async function mod() {
  if (loaded) return loaded;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bdh-reg-'));
  fs.cpSync(path.join(PLUGIN, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'hooks'));
  let src = fs.readFileSync(path.join(PLUGIN, 'hooks', 'register.tsx'), 'utf8');
  src = src.replace("import type { Register } from 'claude-code'\n", "type Register = any\n").replace(/\r\n/g, '\n');
  // The pane's JSX is not what is tested here: it is cut out of the copy.
  src = src.replace(/return \(\n\s*<Box[\s\S]*?\n    \)\n/, 'return null\n');
  src += '\nexport { readCapped }\n';
  fs.writeFileSync(path.join(dir, 'hooks', 'register.mts'), src);
  loaded = await import(pathToFileURL(path.join(dir, 'hooks', 'register.mts')).href);
  return loaded;
}

test('readCapped: the capped read is used and cut to max', async () => {
  const { readCapped } = await mod();
  assert.equal(await readCapped({ fs: { read: async () => 'abcdef' } }, 'p', 3), 'abc');
  assert.equal(await readCapped({ fs: { read: async () => 'ab' } }, 'p', 3), 'ab');
});

test('readCapped: falls back to a plain read cut to max when the capped read throws or is not text', async () => {
  const { readCapped } = await mod();
  const calls = [];
  const throws = { fs: { read: async (p, o) => { calls.push(o); if (o) throw new Error('no options'); return '0123456789'; } } };
  assert.equal(await readCapped(throws, 'p', 4), '0123');
  assert.equal(calls.length, 2);
  const notText = { fs: { read: async (p, o) => (o ? { bytes: 1 } : 'hello world') } };
  assert.equal(await readCapped(notText, 'p', 5), 'hello');
});

test('readCapped: throws only when the plain read fails too, or is not text', async () => {
  const { readCapped } = await mod();
  await assert.rejects(readCapped({ fs: { read: async () => { throw new Error('gone'); } } }, 'p', 5), /gone/);
  await assert.rejects(readCapped({ fs: { read: async () => 42 } }, 'p', 5), /text/);
});

function fakeDollar(over = {}) {
  const log = { every: [], registered: [], opened: 0 };
  const $ = {
    command: { register: async c => { log.registered.push(c.name); } },
    session: { root: async () => path.join(os.tmpdir(), 'bdh-no-such-root'), id: async () => 's' },
    store: { get: async () => undefined, set: async () => {}, keys: async () => [], delete: async () => {} },
    fs: { read: async () => { throw new Error('nothing'); } },
    clock: { every: (ms, f) => { log.every.push(ms); }, now: async () => Date.now() },
    ui: { open: async () => { log.opened++; }, invalidate: () => {}, toast: () => {} },
    env: { get: async () => undefined },
    ...over,
  };
  return { $, log };
}
async function startHandler() {
  const { register } = await mod();
  let h;
  register((name, ...rest) => { if (name === 'session.start') h = rest[rest.length - 1]; });
  assert.ok(h, 'session.start handler registered');
  return h;
}

test('session.start: next() runs and both timers start when command.register throws', async () => {
  const h = await startHandler();
  const { $, log } = fakeDollar({ command: { register: async () => { throw new Error('boom'); } } });
  let nextArg = 'unset';
  const r = await h($, { id: 'E' }, async e => { nextArg = e; return 'next-result'; });
  assert.equal(r, 'next-result');
  assert.deepStrictEqual(nextArg, { id: 'E' });
  assert.equal(log.every.length, 2);
});

test('session.start: one command that fails does not stop the others', async () => {
  const h = await startHandler();
  const names = [];
  const { $ } = fakeDollar({ command: { register: async c => { if (names.length === 0) { names.push('x'); throw new Error('first'); } names.push(c.name); } } });
  await h($, {}, async () => 1);
  assert.equal(names.length, 4, 'all four were tried');
});

test('session.start: a throwing session.root, store and ui still reach next() and the timers', async () => {
  const h = await startHandler();
  const bad = async () => { throw new Error('x'); };
  const { $, log } = fakeDollar({ session: { root: bad, id: bad }, store: { get: bad, set: bad, keys: bad, delete: bad }, ui: { open: bad, invalidate: bad, toast: bad } });
  assert.equal(await h($, {}, async () => 'ok'), 'ok');
  assert.equal(log.every.length, 2);
});

test('session.start: a clock.every that throws does not stop the second one or next()', async () => {
  const h = await startHandler();
  let n = 0;
  const { $ } = fakeDollar({ clock: { every: () => { n++; throw new Error('no clock'); }, now: async () => 0 } });
  assert.equal(await h($, {}, async () => 'ok'), 'ok');
  assert.equal(n, 2);
});
