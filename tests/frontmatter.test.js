'use strict';
// Frontmatter check: `claude plugin validate` does not parse YAML, so a bad
// description (e.g. an unquoted ": ") silently makes an agent fall back to defaults.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PLUGIN = path.join(ROOT, 'plugins', 'bdh-stack');
const MODELS = ['sonnet', 'opus', 'haiku', 'fable', 'inherit'];
const INDICATORS = '[{&*!|>\'"%@`';

// Returns { keys: {name: {value, line}}, errors: [{line, msg}] }. Lines are 1-based.
function checkFrontmatter(text) {
  const errors = [];
  const keys = {};
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  if (lines[0] !== '---') {
    errors.push({ line: 1, msg: 'file must start with a --- frontmatter line' });
    return { keys, errors };
  }
  let end = -1;
  for (let i = 1; i < lines.length; i++) if (lines[i] === '---') { end = i; break; }
  if (end < 0) {
    errors.push({ line: 1, msg: 'frontmatter has no closing ---' });
    return { keys, errors };
  }
  for (let i = 1; i < end; i++) {
    const raw = lines[i];
    const n = i + 1;
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (/^\s/.test(raw)) continue; // continuation of a multi-line value
    const m = /^([A-Za-z_][\w-]*):(?:[ \t]+(.*?))?[ \t]*$/.exec(raw);
    if (!m) { errors.push({ line: n, msg: `not a "key: value" line: ${raw.slice(0, 60)}` }); continue; }
    const [, key, value = ''] = m;
    if (key in keys) errors.push({ line: n, msg: `duplicate key "${key}"` });
    keys[key] = { value, line: n };
    if (value === '') continue;
    const q = value[0];
    if (q === '"' || q === "'") {
      let j = 1, closed = false;
      for (; j < value.length; j++) {
        if (q === '"' && value[j] === '\\') { j++; continue; }
        if (value[j] === q) {
          if (q === "'" && value[j + 1] === "'") { j++; continue; }
          closed = true; break;
        }
      }
      if (!closed) errors.push({ line: n, msg: `${key}: unbalanced ${q} quote` });
      else {
        const rest = value.slice(j + 1);
        if (rest.trim() && !/^\s+#/.test(rest)) errors.push({ line: n, msg: `${key}: text after closing quote: ${rest.trim().slice(0, 30)}` });
      }
      continue;
    }
    if (INDICATORS.includes(q)) {
      errors.push({ line: n, msg: `${key}: plain value starts with YAML indicator "${q}"; quote it` });
      continue;
    }
    if (value.includes(': ')) errors.push({ line: n, msg: `${key}: unquoted value contains ": " (invalid YAML); quote it` });
    if (value.endsWith(':')) errors.push({ line: n, msg: `${key}: unquoted value ends with ":"; quote it` });
    if (value.includes(' #')) errors.push({ line: n, msg: `${key}: unquoted value contains " #" (starts a comment); quote it` });
  }
  return { keys, errors };
}

const fmt = (file, errs) => errs.map((e) => `${path.relative(ROOT, file).replace(/\\/g, '/')}:${e.line} ${e.msg}`);

// ---------- unit: the checker itself ----------
test('checker rejects unquoted ": " in a value', () => {
  const r = checkFrontmatter('---\nname: x\ndescription: a: b\n---\n');
  assert.strictEqual(r.errors.length, 1);
  assert.strictEqual(r.errors[0].line, 3);
});
test('checker accepts the same value when quoted', () => {
  assert.deepStrictEqual(checkFrontmatter('---\nname: x\ndescription: "a: b"\n---\n').errors, []);
  assert.deepStrictEqual(checkFrontmatter("---\ndescription: 'a: b'\n---\n").errors, []);
});
test('checker rejects " #", leading indicators, unbalanced quotes, missing frontmatter', () => {
  assert.strictEqual(checkFrontmatter('---\ndescription: a #b\n---\n').errors.length, 1);
  assert.strictEqual(checkFrontmatter('---\ndescription: [a\n---\n').errors.length, 1);
  assert.strictEqual(checkFrontmatter('---\ndescription: *a\n---\n').errors.length, 1);
  assert.strictEqual(checkFrontmatter('---\ndescription: "a\n---\n').errors.length, 1);
  assert.strictEqual(checkFrontmatter('no frontmatter\n').errors.length, 1);
  assert.strictEqual(checkFrontmatter('---\ndescription: a\n').errors.length, 1);
});
test('checker accepts plain values with colons not followed by space', () => {
  assert.deepStrictEqual(checkFrontmatter('---\ndescription: see http://x.y and a:b, c#d\n---\n').errors, []);
});

// ---------- real files ----------
const agentsDir = path.join(PLUGIN, 'agents');
const agents = fs.readdirSync(agentsDir).filter((f) => f.endsWith('.md')).map((f) => path.join(agentsDir, f));
const skillsDir = path.join(PLUGIN, 'skills');
const skills = fs.readdirSync(skillsDir)
  .map((d) => path.join(skillsDir, d, 'SKILL.md')).filter((f) => fs.existsSync(f));

test('found agents and skills to check', () => {
  assert.ok(agents.length > 0, 'no agents found');
  assert.ok(skills.length > 0, 'no skills found');
});

for (const file of agents) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  test(`agent frontmatter: ${rel}`, () => {
    const { keys, errors } = checkFrontmatter(fs.readFileSync(file, 'utf8'));
    const out = fmt(file, errors);
    const need = (k) => { if (!keys[k]) out.push(`${rel}:1 missing required key "${k}"`); };
    need('name'); need('description');
    if (keys.name && keys.name.value.replace(/^["']|["']$/g, '') !== path.basename(file, '.md')) {
      out.push(`${rel}:${keys.name.line} name "${keys.name.value}" does not match filename`);
    }
    if (keys.model) {
      const v = keys.model.value.replace(/^["']|["']$/g, '');
      if (!MODELS.includes(v) && !/^claude-[\w.-]+$/.test(v)) out.push(`${rel}:${keys.model.line} unknown model "${v}"`);
    }
    if (keys.tools && !/^[A-Za-z_][\w:.*-]*(\s*,\s*[A-Za-z_][\w:.*()-]*)*$/.test(keys.tools.value)) {
      out.push(`${rel}:${keys.tools.line} tools must be a comma-separated list`);
    }
    if (!keys.maxTurns) out.push(`${rel}:1 missing "maxTurns": every agent needs a turn cap`);
    else if (!/^[1-9]\d*$/.test(keys.maxTurns.value)) out.push(`${rel}:${keys.maxTurns.line} maxTurns must be a positive integer`);
    assert.deepStrictEqual(out, []);
  });
}

for (const file of skills) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  test(`skill frontmatter: ${rel}`, () => {
    const { keys, errors } = checkFrontmatter(fs.readFileSync(file, 'utf8'));
    const out = fmt(file, errors);
    if (!keys.description) out.push(`${rel}:1 missing required key "description"`);
    assert.deepStrictEqual(out, []);
  });
}

// ---------- JSON manifests ----------
const jsons = [
  path.join(ROOT, '.claude-plugin', 'marketplace.json'),
  path.join(PLUGIN, '.claude-plugin', 'plugin.json'),
  path.join(PLUGIN, 'hooks', 'hooks.json'),
];
for (const file of jsons) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  test(`valid JSON: ${rel}`, () => {
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(file, 'utf8')), `${rel} is not valid JSON`);
  });
}
test('plugin.json has a semver version', () => {
  const p = JSON.parse(fs.readFileSync(jsons[1], 'utf8'));
  assert.match(String(p.version), /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/);
});
