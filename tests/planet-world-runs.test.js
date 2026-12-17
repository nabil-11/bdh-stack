'use strict';
// planet.html world(): quality tiers, context loss, and running-agent satellites. The page source is read as text and
// its pure pieces are cut out and run with small stubs (there is no browser in the test run).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts', 'planet.html'), 'utf8').replace(/\r\n/g, '\n');
const cut = (re, what) => { const m = html.match(re); assert.ok(m, 'not found in planet.html: ' + what); return m[0]; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const lapSrc = cut(/const lap=ms=>\{[^\n]*\};/, 'lap');
const hubSrc = cut(/const hubOf=r=>\{[^\n]*\};/, 'hubOf');
const lap = new Function(lapSrc + ';return lap')();
const hubOf = (A, r) => new Function('A', hubSrc + ';return hubOf')(A)(r);

test('lap: seconds, minutes, hours; never negative', () => {
  assert.equal(lap(0), '0s');
  assert.equal(lap(-5000), '0s');
  assert.equal(lap(59400), '59s');
  assert.equal(lap(60000), '1m');
  assert.equal(lap(3599000), '59m');
  assert.equal(lap(3600000), '1h00m');
  assert.equal(lap(3600000 * 26 + 5 * 60000), '26h05m');
});

test('hubOf: role first, then type without bdh-stack:, case-insensitive, else no hub', () => {
  const A = new Map([['frontend', 1], ['qa', 1]]);
  assert.equal(hubOf(A, { role: 'qa', type: 'x' }), 'qa');
  assert.equal(hubOf(A, { role: 'Frontend' }), 'frontend');
  assert.equal(hubOf(A, { type: 'bdh-stack:qa' }), 'qa');
  assert.equal(hubOf(A, { role: 'nobody', type: 'bdh-stack:qa' }), 'qa', 'unknown role falls through to the type');
  assert.equal(hubOf(A, { role: 'nobody', type: 'general-purpose' }), '');
  assert.equal(hubOf(A, {}), '');
  assert.equal(hubOf(A, { role: null, type: null }), '');
  assert.equal(hubOf(A, { role: 42 }), '');
});

// paint(): the hub tag text and aria
const paintSrc = cut(/function paint\(a\)\{[\s\S]*?a\.lw=0\}\n/, 'paint');
function mkEl() {
  const cls = new Set(); const attrs = {};
  return { cls, attrs, innerHTML: '', querySelector: () => ({}), classList: { toggle: (c, on) => on ? cls.add(c) : cls.delete(c) }, setAttribute: (k, v) => { attrs[k] = v; } };
}
function paint(a) {
  a.el = a.el || mkEl();
  new Function('a', 'runAge', paintSrc + ';paint(a)')(a, () => '3m');
  return a;
}
test('paint: no runs leaves the tag unchanged', () => {
  const a = paint({ hh: '<b>QA</b>', al: 'QA, stage 3.', runs: [], full: false });
  assert.equal(a.el.innerHTML, '<b>QA</b>');
  assert.equal(a.el.attrs['aria-label'], 'QA, stage 3.');
  assert.ok(a.el.cls.has('min'), 'idle hub stays minimal');
});
test('paint: one run, singular wording, full size', () => {
  const a = paint({ hh: 'H', al: 'AL.', runs: [{}], full: false });
  assert.match(a.el.innerHTML, /●<\/span> 1 run · <span class="rt">3m<\/span><\/i>/);
  assert.equal(a.el.attrs['aria-label'], 'AL. 1 agent running.');
  assert.ok(!a.el.cls.has('min'), 'a running hub is not minimized');
});
test('paint: more than 3 runs shows the count and "+n"', () => {
  const a = paint({ hh: 'H', al: 'AL.', runs: [{}, {}, {}, {}, {}], full: true });
  assert.match(a.el.innerHTML, /5 runs · .*\+2<\/i>/);
  assert.equal(a.el.attrs['aria-label'], 'AL. 5 agents running.');
  const b = paint({ hh: 'H', al: 'AL.', runs: [{}, {}, {}], full: true });
  assert.doesNotMatch(b.el.innerHTML, /\+\d/, 'exactly 3 has no "+n"');
});

// the role card's run list
const listSrc = cut(/\$\{a\.runs\.length\?`<ul class="rl"[^\n]*`:''\}/, 'card run list').slice(2, -1);
function cardList(runs) { return new Function('a', 'esc', 'lap', 'return `${' + listSrc + '}`')({ runs }, esc, lap); }
test('card run list: descriptions are escaped, empty ones read "Working", max 5', () => {
  const out = cardList([{ description: '<img src=x onerror=alert(1)>"\'&', startTime: Date.now() }, { description: '   ' }, { }]);
  assert.doesNotMatch(out, /<img/);
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;/);
  assert.equal((out.match(/Working/g) || []).length, 2);
  assert.equal((out.match(/<li>/g) || []).length, 3);
  assert.equal((cardList(new Array(9).fill({ description: 'x' })).match(/<li>/g) || []).length, 5);
  assert.equal(cardList([]), '');
  assert.match(cardList([{ description: 'x', startTime: 'abc' }]), /data-st="0"/, 'a non-numeric startTime cannot reach the attribute');
  assert.match(cardList([{ description: 'x', startTime: '"><b>' }]), /data-st="0"/);
});

// tier stepping: cut the judging block out of WS.frame and drive it with fake costs
const judgeSrc = cut(/if\(mov&&dt&&c0>warm\)\{[\s\S]*?else if\(avg>=5\)okWin=0\}\}/, 'tier judge');
const setTierSrc = cut(/const setTier=n=>\{[^\n]*\};/, 'setTier');
const initSrc = cut(/const TPR=\[[^\n]*\n/, 'tier init');
function rig({ comp = true, bloom = true } = {}) {
  const env = { comp: comp ? {} : null, bloom: bloom ? { strength: 1 } : null, avg: 0, clock: 1e6 };
  const code = `const comp=env.comp,bloom=env.bloom,size=()=>{},wkick=()=>{},performance={now:()=>env.clock+env.avg};
    ${initSrc.replace('warm=performance.now()+2000', 'warm=-1')}
    const baseBloom=bloom?bloom.strength:0;
    ${setTierSrc}
    const mov=true,dt=1;
    return {win(){const c0=env.clock;${judgeSrc}},
      get tier(){return tier},get useComp(){return useComp},get upNeed(){return upNeed},get okWin(){return okWin}};`;
  const r = new Function('env', code)(env);
  return { env, r, get tier() { return r.tier; }, get useComp() { return r.useComp; }, get upNeed() { return r.upNeed; },
    win(avg) { env.avg = avg; env.clock += 10000; for (let i = 0; i < 60; i++) r.win(); } };
}
// each rig.win(avg) feeds 60 frames of cost `avg` ms; the judge sees performance.now()-c0 = avg
const W = (r, avg, n = 1) => { for (let i = 0; i < n; i++) r.win(avg); };
test('tiers: step down only above 12 ms, one tier per 60-frame window, down to 3 with a composer', () => {
  const r = rig();
  W(r, 11.9); assert.equal(r.tier, 0);
  W(r, 12.5); assert.equal(r.tier, 1);
  W(r, 30); W(r, 30); assert.equal(r.tier, 3);
  assert.equal(r.useComp, false, 'tier 3 drops the composer');
  W(r, 99); assert.equal(r.tier, 3, 'cannot go past the last tier');
});
test('tiers: no composer stops at tier 2; no bloom does not throw', () => {
  const r = rig({ comp: false, bloom: false });
  W(r, 50, 5); assert.equal(r.tier, 2);
  assert.equal(r.useComp, false);
});
test('tiers: step up needs 3 quiet windows in a row, a middling window resets', () => {
  const r = rig();
  W(r, 20); assert.equal(r.tier, 1);
  W(r, 4, 2); assert.equal(r.tier, 1);
  W(r, 8); assert.equal(r.tier, 1); // 5..12 ms resets the count
  W(r, 4, 2); assert.equal(r.tier, 1);
  W(r, 4); assert.equal(r.tier, 0);
});
test('tiers: bounce back doubles the wait, capped at 24', () => {
  const r = rig();
  assert.equal(r.upNeed, 3);
  W(r, 20); W(r, 4, 3); assert.equal(r.tier, 0);
  W(r, 20); // stepped down again right after stepping up: back-off
  assert.equal(r.upNeed, 6, 'first bounce doubles the wait');
  for (let i = 0; i < 10; i++) { W(r, 4, r.upNeed); W(r, 20); }
  assert.ok(r.upNeed <= 24, 'capped: ' + r.upNeed);
});

test('source: wiring that cannot be unit-run', () => {
  // S8-01
  assert.match(html, /cv\.addEventListener\('webglcontextlost',e=>\{e\.preventDefault\(\);WS\.lost=true;/);
  assert.match(html, /setTimeout\(w3fail,8000\)/);
  assert.match(html, /webglcontextrestored[\s\S]*?clearTimeout\(lostT\)[\s\S]*?tex\.needsUpdate=true;landTex\.needsUpdate=true;size\(\)/);
  assert.match(html, /catch\{w3fail\(\)\}/, 'a failed restore falls back to the chart');
  assert.match(html, /function wloop\(t\)\{[^\n]*WS\.lost\)return/, 'the loop stops while lost');
  assert.match(html, /function w3fail\(\)\{[^\n]*W3=null;render\(\)\}/);
  assert.doesNotMatch(html, /slow\/60>22|frames===60/, 'the old rAF-gap bloom drop is gone');
  // S8-02 null-safety: every W3 use after creation is guarded
  assert.match(html, /renderCostTab\(\);if\(W3\)W3\.runs\(S\.agents\)/);
  assert.match(html, /W3=world\(m,fx\);if\(S\)W3\.runs\(S\.agents\)/);
  assert.match(html, /runs\(l\)\{RL=Array\.isArray\(l\)\?l:\[\];apply\(\)\}/, 'a non-array agents value is an empty list');
  // reduced motion: orbits stand still, no spawn flare, no burst
  assert.match(html, /const ph=t\.ph\+\(mov\?s\*t\.sp:0\)/);
  assert.match(html, /\(mov\?2\.2\*Math\.exp\(-age\*3\.5\):0\)/);
  assert.match(html, /if\(mov&&a&&r&&r\.status==='completed'\)/);
  // only running runs get a satellite
  assert.match(html, /r&&r\.status==='running'/);
  // timers in the tag are text, not HTML
  assert.match(html, /e\.textContent=lap\(Date\.now\(\)-e\.dataset\.st\)/);
});
