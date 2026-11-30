// Turns .bdh-stack/tasks.md into .bdh-stack/board.html.
// Usage: node board.js [dir] [--open] [--hook]
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const NONE = new Set(['nothing', 'none', 'n/a', 'na', '-', '—', '–', '']);
const FIELD_SPLIT = /\s(?:—|–|--)\s(?=(?:owner|evidence|blocked by):)/i;

function parse(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r\n|\r|\n/);
  const model = { updated: null, groups: [], counts: {}, owners: [] };
  let group = null;
  let id = 0;

  const newGroup = (kind, n, name, goal) => {
    group = { kind, n, name, goal: goal || '', ships: '', tasks: [] };
    model.groups.push(group);
    return group;
  };

  for (const line of lines) {
    const heading = /^##\s+([^\r\n]+?)\s*$/.exec(line);
    if (heading) {
      const h = heading[1];
      const sprint = /^Sprint\s+(\d+)\s*(?:[:\-—–]\s*([^\r\n]*))?$/i.exec(h);
      if (sprint) newGroup('sprint', Number(sprint[1]), `Sprint ${sprint[1]}`, (sprint[2] || '').trim());
      else if (/^Backlog\b/i.test(h)) newGroup('backlog', null, 'Backlog', '');
      else newGroup('other', null, h, '');
      continue;
    }

    const updated = /^Updated:\s*([^\r\n]*?)\s*$/i.exec(line);
    if (updated && model.updated === null && !group) {
      model.updated = updated[1] || null;
      continue;
    }

    const ships = /^\s*Ships:\s*([^\r\n]*?)\s*$/i.exec(line);
    if (ships && group) {
      group.ships = ships[1];
      continue;
    }

    const task = /^\s*[-*]\s+\[([ xX])\]\s*([^\r\n]*?)\s*$/.exec(line);
    if (!task) continue;

    const done = task[1] !== ' ';
    const parts = task[2].split(FIELD_SPLIT);
    const t = { title: parts[0].trim(), owner: '', evidence: '', blockedBy: '' };
    for (const part of parts.slice(1)) {
      const f = /^(owner|evidence|blocked by):\s*([\s\S]*)$/i.exec(part);
      if (f) t[f[1].toLowerCase() === 'blocked by' ? 'blockedBy' : f[1].toLowerCase()] = f[2].trim();
    }
    if (!group) newGroup('other', null, 'Tasks', '');
    const blocker = t.blockedBy.replace(/[\s.,;:!]+$/, '').toLowerCase();
    const status = done ? 'done' : NONE.has(blocker) ? 'ready' : 'blocked';
    group.tasks.push({
      id: ++id,
      group: group.name,
      title: t.title,
      done,
      owner: t.owner || 'unassigned',
      evidence: t.evidence,
      blockedBy: t.blockedBy,
      status,
    });
  }

  const all = model.groups.flatMap((g) => g.tasks);
  const count = (s) => all.filter((x) => x.status === s).length;
  model.counts = {
    total: all.length,
    ready: count('ready'),
    blocked: count('blocked'),
    done: count('done'),
    percent: all.length ? Math.round((count('done') / all.length) * 100) : 0,
  };
  model.owners = [...new Set(all.map((x) => x.owner))].sort();
  return model;
}

function rootFromHookInput(input) {
  try {
    const data = typeof input === 'string' ? JSON.parse(input) : input;
    const p = data && data.tool_input && data.tool_input.file_path;
    if (typeof p !== 'string') return null;
    const norm = p.replace(/\\/g, '/');
    const tail = '.bdh-stack/tasks.md';
    if (!norm.endsWith(tail)) return null;
    const before = norm.slice(0, -tail.length);
    if (before && !before.endsWith('/')) return null;
    return before.replace(/\/+$/, '') || (before ? '/' : '.');
  } catch (e) {
    return null;
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fallbackRender(model) {
  const c = model.counts;
  const body = model.groups
    .map((g) => `<h2>${esc(g.name)}${g.goal ? ': ' + esc(g.goal) : ''}</h2>` +
      (g.ships ? `<p>Ships: ${esc(g.ships)}</p>` : '') +
      `<ul>${g.tasks.map((t) => `<li>[${esc(t.status)}] ${esc(t.title)} (${esc(t.owner)})</li>`).join('')}</ul>`)
    .join('');
  return `<!doctype html><meta charset="utf-8"><title>Team board</title><h1>Team board</h1>` +
    `<p>${c.total} tasks, ${c.done} done (${c.percent}%)</p>${body}`;
}

function loadRender() {
  try {
    return require('./board-view').render;
  } catch (e) {
    return fallbackRender;
  }
}

function build(root) {
  const tasks = path.join(root, '.bdh-stack', 'tasks.md');
  if (!fs.existsSync(tasks)) return null;
  const model = parse(fs.readFileSync(tasks, 'utf8'));
  const out = path.join(root, '.bdh-stack', 'board.html');
  const tmp = out + '.tmp';
  fs.writeFileSync(tmp, loadRender()(model));
  fs.renameSync(tmp, out);
  return { out, model };
}

function openFile(file) {
  try {
    let child;
    if (process.platform === 'win32') {
      child = spawn('cmd', ['/c', 'start', '""', file], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' });
    } else {
      child = spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [file], { detached: true, stdio: 'ignore' });
    }
    child.on('error', () => {});
    child.unref();
  } catch (e) {
    // The path is printed anyway.
  }
}

function main() {
  const args = process.argv.slice(2);

  if (args.includes('--hook')) {
    try {
      const root = rootFromHookInput(fs.readFileSync(0, 'utf8'));
      if (root && fs.existsSync(path.join(root, '.bdh-stack', 'board.html'))) build(root);
    } catch (e) {
      // Always silent.
    }
    process.exit(0);
  }

  const dir = args.find((a) => !a.startsWith('--'));
  const root = path.resolve(dir || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const result = build(root);
  if (!result) {
    console.log(`no .bdh-stack/tasks.md in ${root}`);
    process.exit(1);
  }
  const c = result.model.counts;
  console.log(`board: ${result.out} | total ${c.total} | ready ${c.ready} | blocked ${c.blocked} | done ${c.done} | ${c.percent}% done`);
  if (args.includes('--open')) openFile(result.out);
}

module.exports = { parse, rootFromHookInput };

if (require.main === module) main();
