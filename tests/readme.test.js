'use strict'
// README facts that must match the code: version badge, command names, role/model table.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
const plugin = path.join(root, 'plugins', 'bdh-stack')
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8')

test('README version badge equals plugin.json version', () => {
  const pj = JSON.parse(fs.readFileSync(path.join(plugin, '.claude-plugin', 'plugin.json'), 'utf8'))
  const m = readme.match(/badge\/version-(\d+\.\d+\.\d+)-/)
  assert.ok(m, 'version badge not found in README')
  assert.strictEqual(m[1], pj.version)
  const alt = readme.match(/\[Version (\d+\.\d+\.\d+)\]/)
  assert.ok(alt && alt[1] === pj.version, 'badge alt text version differs')
})

test('every /bdh-stack:<name> command in README has a skill folder', () => {
  const names = new Set([...readme.matchAll(/\/bdh-stack:([a-z][a-z0-9-]*)/g)].map(m => m[1]))
  assert.ok(names.size > 0)
  for (const n of names) {
    assert.ok(fs.existsSync(path.join(plugin, 'skills', n, 'SKILL.md')), `missing skill for /bdh-stack:${n}`)
  }
})

test('every /team-<name> command in README is registered in register.tsx', () => {
  const reg = fs.readFileSync(path.join(plugin, 'hooks', 'register.tsx'), 'utf8')
  const registered = new Set([...reg.matchAll(/name:\s*'(team-[a-z-]+)'/g)].map(m => m[1]))
  const used = new Set([...readme.matchAll(/`\/(team-[a-z]+)\b/g)].map(m => m[1]))
  assert.ok(used.size > 0)
  for (const n of used) assert.ok(registered.has(n), `/${n} is not registered`)
})

test('README role table models match agents/*.md model frontmatter', () => {
  const rows = [...readme.matchAll(/^\| `([a-z-]+)` \|.*\| (Sonnet|Opus|Haiku) \| [^|]+ \|$/gm)]
  assert.ok(rows.length >= 11, 'role table not found')
  for (const [, role, model] of rows) {
    const src = fs.readFileSync(path.join(plugin, 'agents', `${role}.md`), 'utf8')
    const fm = src.match(/^---\r?\n([\s\S]*?)\r?\n---/)[1]
    const got = fm.match(/^model:\s*(\S+)/m)[1]
    assert.strictEqual(got.toLowerCase(), model.toLowerCase(), `${role} model`)
  }
  const agents = fs.readdirSync(path.join(plugin, 'agents')).filter(f => f.endsWith('.md'))
  assert.strictEqual(rows.length, agents.length, 'role table and agents/ differ in count')
})
