'use strict';
// planet.html CEO tab: the verdict and its reasons, the pace from the board's changes, the finish date, what needs a decision, the sprint cards.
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
  between('let T=[],GR=[]', '// ---- header ----', 'board data'),
  lineOf('const num=v=>', 'num'),
  lineOf('const rpRunsOf=', 'rpRunsOf'),
  between('const QUIET=', '\nfunction rpTaskHtml', 'staleOf'),
  between('// ---- CEO tab', 'function ceoDonut', 'ceo model'),
].join('\n').replace("let PICK='';try{PICK=localStorage.getItem('bdh-planet-sprint')||''}catch{}", "let PICK='';");

const NOW = new Date(2026, 11, 17, 15, 0).getTime(), DAY = 864e5;
function load({ tasks, groups, changes = null, agents = null }) {
  const h = new Function('NOW', `let S=null,CHG=null;${SRC}
    return {build,ceoModel,set:(c,a)=>{CHG=c;S=a}};`)(NOW);
  h.build({ project: 'demo', tasks: tasks.map((t, i) => ({ id: i + 1, title: `${t.l} ${t.t || 'Task'}`, owner: t.o || 'backend', status: t.st || (t.by ? 'blocked' : 'ready'), doing: !!t.doing,
    deps: t.deps || [], group: t.g || 'Sprint 1', label: t.l.toLowerCase(), blockedBy: t.by || '' })), groups: groups || [{ name: 'Sprint 1', kind: 'sprint' }] });
  h.set(changes && { changes, history: true }, agents && { available: true, agents, allTime: { costUsd: 12, runs: 6 } });
  return h.ceoModel(NOW);
}
const done = (label, daysAgo) => ({ at: NOW - daysAgo * DAY, kind: 'status', label, title: label, owner: 'backend', from: 'doing', to: 'done', source: 'git' });

test('on track: work in progress, little blocked; the pace gives a finish date', () => {
  const m = load({
    tasks: [{ l: 'A-1', st: 'done' }, { l: 'A-2', st: 'done' }, { l: 'A-3', doing: true }, { l: 'A-4' }, { l: 'A-5' }, { l: 'A-6' }],
    changes: [done('A-1', 0), done('A-1', 0), done('A-2', 2), done('A-9', 30), { ...done('A-3', 0.2), from: 'todo', to: 'doing' }],
  });
  assert.equal(m.v, 'ok');
  assert.equal(m.pct, 33);
  assert.deepEqual(m.days.map(d => d.n), [0, 0, 0, 0, 1, 0, 1], 'a task counts once a day; older changes stay out');
  assert.equal(m.week, 2);
  assert.equal(m.today, 1);
  assert.equal(m.eta, NOW + Math.ceil(4 / (2 / 7)) * DAY);
  assert.match(m.why[0], /1 task in progress, none blocked/);
});

test('stuck when every open task is blocked; at risk when a quarter is blocked or nothing finished this week', () => {
  const stuck = load({ tasks: [{ l: 'A-1', st: 'done' }, { l: 'A-2', by: 'legal sign-off' }, { l: 'A-3', by: 'A-2' }] });
  assert.equal(stuck.v, 'stuck');
  assert.match(stuck.why[0], /All 2 open tasks are blocked/);
  const risk = load({ tasks: [{ l: 'A-1', doing: true }, { l: 'A-2', by: 'budget' }, { l: 'A-3' }], changes: [done('A-0', 20)] });
  assert.equal(risk.v, 'risk');
  assert.ok(risk.why.some(w => /1 of 3 open tasks are blocked/.test(w)));
  assert.ok(risk.why.some(w => /Nothing was finished in the last 7 days/.test(w)));
  assert.equal(risk.eta, null, 'no pace, no finish date');
});

test('waiting to start when tasks are ready but nobody works; done when every task is', () => {
  const idle = load({ tasks: [{ l: 'A-1' }, { l: 'A-2' }], agents: [] });
  assert.equal(idle.v, 'idle');
  assert.match(idle.why.join(' '), /2 tasks are ready, but nobody is working/);
  const live = load({ tasks: [{ l: 'A-1' }], agents: [{ id: 'x', role: 'backend', description: 'A-1 build', startTime: NOW - 60000, endTime: null, source: 'live' }] });
  assert.equal(live.v, 'ok', 'a running agent counts as work');
  assert.equal(live.running.length, 1);
  const fin = load({ tasks: [{ l: 'A-1', st: 'done' }] });
  assert.equal(fin.v, 'done');
  assert.equal(load({ tasks: [] }).v, 'none');
});

test('needs a decision: the CEO\'s own tasks first, then blocked (outside blockers first), then tasks with no owner', () => {
  const m = load({ tasks: [
    { l: 'A-1', doing: true }, { l: 'A-2', by: 'A-1', deps: [1] }, { l: 'A-3', by: 'legal sign-off' }, { l: 'A-4', o: 'ceo' }, { l: 'A-5', o: 'unassigned' },
  ] });
  assert.deepEqual(m.dec.map(d => d.x.lab), ['a-4', 'a-3', 'a-2', 'a-5']);
  assert.equal(m.dec[0].why, 'yours to decide');
  assert.match(m.dec[1].why, /waits on legal sign-off/);
  assert.ok(m.why.some(w => /1 task waits on you/.test(w)));
  assert.ok(m.why.some(w => /1 open task has no owner/.test(w)));
  assert.equal(m.v, 'risk');
});

test('sprint cards: the one on the planet first, then open ones after it, then finished ones; four at most', () => {
  const groups = ['Sprint 1', 'Sprint 2', 'Sprint 3', 'Sprint 4', 'Sprint 5'].map(name => ({ name, kind: 'sprint' }));
  const m = load({ groups, tasks: [
    { l: 'S1-1', g: 'Sprint 1', st: 'done' }, { l: 'S2-1', g: 'Sprint 2', st: 'done' }, { l: 'S3-1', g: 'Sprint 3', doing: true },
    { l: 'S4-1', g: 'Sprint 4' }, { l: 'S5-1', g: 'Sprint 5' },
  ] });
  assert.deepEqual(m.cards.map(c => c.name), ['Sprint 3', 'Sprint 4', 'Sprint 5', 'Sprint 2']);
  assert.ok(m.cards[0].cur);
  assert.deepEqual(m.cards.map(c => c.st), ['doing', 'todo', 'todo', 'done']);
  assert.equal(m.perTask, null, 'no stats, no cost a task');
});

test('CEO is the first tab, key 1, and holds the 3D world; the Team tab is gone', () => {
  assert.match(html, /id="t-ceo"[^>]*aria-keyshortcuts="1"/);
  assert.match(html, /<section role="tabpanel" id="p-ceo"/);
  assert.match(html, /let tab='ceo'/);
  assert.match(html, /<div class="ccen" id="cc"[^>]*>\s*<div class="world" id="world"/);
  assert.match(html, /W3\.active\(show&&tab==='ceo'&&!document\.hidden\)/);
  assert.ok(!/id="t-team"|id="p-team"|renderTeam|id="wview"/.test(html));
});

test('Project is the second tab, key 2, read from /project.json', () => {
  assert.match(html, /id="t-project"[^>]*aria-keyshortcuts="2"/);
  assert.match(html, /<section role="tabpanel" id="p-project"[^>]*><div class="proj" id="pj"><\/div><\/section>/);
  assert.match(html, /api\('\/project\.json',pjTag\)/);
  assert.match(html, /if\(t==='project'\)pjLoad\(\)/);
  // text from the file is escaped before code and bold are marked up
  assert.match(html, /const pjMd=s=>esc\(String\(s\|\|''\)\)/);
});

test('a task marked working whose agents all finished is called out and put up for a decision', () => {
  const m = load({
    tasks: [{ l: 'A-1', doing: true }, { l: 'A-2', doing: true }, { l: 'A-3' }],
    agents: [
      { id: 'a', taskId: 1, endTime: NOW - DAY, source: 'live' },
      { id: 'b', taskId: 2, endTime: null, source: 'live' },
    ],
  });
  assert.ok(m.why.some(w => /1 task marked working, but nobody is on it/.test(w)), m.why.join(' | '));
  assert.ok(m.why.some(w => /^1 task in progress/.test(w)), 'the stale task is not counted as in progress: ' + m.why.join(' | '));
  assert.deepEqual(m.dec.map(d => d.x.lab), ['a-1']);
});

test('the sprint shown is where the agents running now work, not an old sprint with a stale working task', () => {
  const groups = [{ name: 'Sprint RC', kind: 'sprint' }, { name: 'Sprint PS', kind: 'sprint' }];
  const tasks = [
    { l: 'RC-05', doing: true, g: 'Sprint RC' },
    { l: 'PS-01', doing: true, g: 'Sprint PS' },
    { l: 'PS-02', doing: true, g: 'Sprint PS' },
    { l: 'PS-03', g: 'Sprint PS' },
  ];
  const live = [{ id: 'a', taskId: null, labels: ['PS-01', 'PS-02'], endTime: null, source: 'live' }, { id: 'b', taskId: 1, endTime: NOW - DAY, source: 'live' }];
  assert.equal(load({ tasks, groups, agents: live }).cur, 'Sprint PS');
  // no agent running: the first task marked working decides, as before
  assert.equal(load({ tasks, groups, agents: [] }).cur, 'Sprint RC');
});

test('with no agent running, the sprint the team last worked in wins over an old working mark', () => {
  const groups = [{ name: 'Sprint RC', kind: 'sprint' }, { name: 'Sprint PS', kind: 'sprint' }, { name: 'Sprint QX', kind: 'sprint' }];
  const tasks = [
    { l: 'RC-05', doing: true, g: 'Sprint RC' },
    { l: 'PS-01', st: 'done', g: 'Sprint PS' },
    { l: 'PS-03', g: 'Sprint PS' },
    { l: 'QX-01', g: 'Sprint QX' },
  ];
  const ran = [{ id: 'old', taskId: 1, endTime: NOW - 3 * DAY, source: 'history' }, { id: 'new', taskId: 2, endTime: NOW - 600e3, source: 'live' }];
  assert.equal(load({ tasks, groups, agents: ran }).cur, 'Sprint PS');
  // that sprint finished: the next open sprint after it
  const doneTasks = tasks.map(t => (t.l === 'PS-03' ? { ...t, st: 'done' } : t));
  assert.equal(load({ tasks: doneTasks, groups, agents: ran }).cur, 'Sprint QX');
  // a board change counts too, when it is the latest thing that happened
  const changes = [{ at: NOW - 60e3, kind: 'status', label: 'QX-01', title: 'QX-01', owner: 'backend', from: 'ready', to: 'doing', source: 'git' }];
  assert.equal(load({ tasks, groups, agents: ran, changes }).cur, 'Sprint QX');
});

test('a working task with no run whose line has not changed for days is idle; a fresh one is not', () => {
  const ch = (label, daysAgo) => ({ at: NOW - daysAgo * DAY, kind: 'status', label, title: label, owner: 'backend', from: 'ready', to: 'doing', source: 'git' });
  const m = load({
    tasks: [{ l: 'RD-01', doing: true }, { l: 'RD-02', doing: true }, { l: 'RD-03', doing: true }, { l: 'RD-04' }],
    changes: [ch('RD-01', 5), ch('RD-02', 0.5)],
    agents: [],
  });
  // RD-01: quiet for 5 days; RD-02: changed today; RD-03: no change in the git history at all
  assert.deepEqual(m.stale.map(x => x.lab), ['rd-01', 'rd-03']);
  assert.ok(m.why.some(w => /2 tasks marked working, but nobody is on them/.test(w)), m.why.join(' | '));
  assert.ok(m.dec.some(d => d.x.lab === 'rd-01' && /nobody on it for days/.test(d.why)));
  // with no git history, a missing change says nothing
  const n = load({ tasks: [{ l: 'RD-03', doing: true }], changes: null, agents: [] });
  assert.deepEqual(n.stale, []);
});
