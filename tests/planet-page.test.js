'use strict';
// planet.html checked as text: there is no browser in the test run.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const dir = path.join(__dirname, '..', 'plugins', 'bdh-stack', 'scripts');
const html = fs.readFileSync(path.join(dir, 'planet.html'), 'utf8').replace(/\r\n/g, '\n');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];

test('the page makes no external request', () => {
  assert.equal((html.match(/<script/g) || []).length, scripts.length, 'no script has attributes or src');
  const attrs = [...html.matchAll(/\s(?:src|href|action|poster|data|srcset)\s*=\s*["']([^"']*)["']/gi)].map(m => m[1]);
  for (const u of attrs) assert.ok(u === '' || u.startsWith('#') || (!/^[a-z][a-z0-9+.-]*:/i.test(u) && !u.startsWith('//')), 'external: ' + u);
  assert.doesNotMatch(html, /@import|url\(\s*["']?(https?:)?\/\//i);
  for (const m of html.matchAll(/fetch\(\s*([^,)]*)/g)) assert.doesNotMatch(m[1], /https?:|^["'`]\/\//, m[1]);
  assert.doesNotMatch(html, /new WebSocket|XMLHttpRequest|EventSource|sendBeacon|<iframe|<link\b|<img\b/i);
  // http(s) text may appear only as the SVG namespace
  const urls = [...html.matchAll(/https?:\/\/[^\s"'`<>)]+/g)].map(m => m[0]);
  for (const u of urls) assert.equal(u, 'http://www.w3.org/2000/svg', u);
});

test('every inline script is hashed in the CSP; no handlers, no javascript: links', async () => {
  const { pageCsp } = await import(pathToFileURL(path.join(dir, 'planet.js')).href);
  assert.equal(scripts.length, 2);
  const csp = pageCsp(html);
  for (const [, s] of scripts) assert.ok(csp.includes(`'sha256-${crypto.createHash('sha256').update(s, 'utf8').digest('base64')}'`));
  assert.equal((csp.match(/sha256-/g) || []).length, scripts.length);
  assert.doesNotMatch(csp, /unsafe-inline.*script|script-src[^;]*unsafe/);
  assert.doesNotMatch(html.replace(/<script>[\s\S]*?<\/script>/g, ''), /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /javascript:/i);
});

test('the theme script runs in the head, before the body, and only accepts light or dark', () => {
  const at = html.indexOf(scripts[0][0]);
  assert.ok(at > html.indexOf('<head') && at < html.indexOf('</head>'), 'first script is in <head>');
  assert.ok(at < html.indexOf('<body'));
  assert.ok(at < html.indexOf('<style'), 'before the styles');
  assert.ok(html.indexOf(scripts[1][0]) > html.indexOf('<body'));
  assert.match(scripts[0][1], /localStorage\.getItem\("bdh-planet-theme"\)/);
  assert.match(scripts[0][1], /==="light"\|\|\w+==="dark"/);
  assert.match(scripts[0][1], /^try\{[\s\S]*\}catch\(e\)\{\}$/, 'a blocked localStorage cannot break the page');
  assert.match(html, /:root\[data-theme=light\]/);
  assert.match(html, /prefers-color-scheme:light/);
  assert.match(html, /:root:not\(\[data-theme=dark\]\)/, 'the system light theme does not override a chosen dark');
});

test('every id in the page is unique (an SVG symbol sharing a tab id breaks getElementById)', () => {
  const ids = [...html.replace(/<script>[\s\S]*?<\/script>/g, '').matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  assert.deepEqual(dup, []);
});

test('the fonts and three.js come only from /vendor on this server', () => {
  const urls = [...html.matchAll(/url\(([^)]+)\)/g)].map(m => m[1]).filter(u => !u.startsWith('#'));
  assert.ok(urls.length >= 4);
  for (const u of urls) assert.match(u, /^\/vendor\/[a-z0-9-]+\.woff2$/);
  const s = scripts[1][1];
  assert.deepEqual([...s.matchAll(/import\('([^']+)'\)/g)].map(m => m[1]), ['/vendor/three.module.js', '/vendor/three-bloom.js']);
});

test('tabs CEO/Project/Workflow/Bus/Tasks/Cost/Report/Timeline with keys 1 to 8 and arrow keys', () => {
  const s = scripts[1][1];
  for (const t of ['ceo', 'project', 'flow', 'bus', 'tasks', 'cost', 'report']) assert.match(html, new RegExp(`id="t-${t}"`)), assert.match(html, new RegExp(`id="p-${t}"`));
  assert.match(s, /TABS\s*=\s*\['ceo','project','flow','bus','tasks','cost','report','timeline'\]/);
  assert.match(s, /'12345678'\.indexOf\(e\.key\)/);
  assert.match(s, /TABS\[\(i\+d\+TABS\.length\)%TABS\.length\]/);
  assert.match(s, /ArrowRight/);
  assert.match(s, /ArrowLeft/);
  assert.match(html, /role="tablist"/);
});

test('Delete asks in a dialog first; edit sends the title without the label', () => {
  const s = scripts[1][1];
  assert.match(html, /<dialog id="dlg"/);
  // the Delete button (data-act) has no handler but askDelete, which opens the dialog
  assert.match(s, /data-act="del"/);
  assert.match(s, /else askDelete\(x,b\)/);
  // the only POST of /task/delete is in the dialog's confirm handler
  const posts = [...s.matchAll(/write\('\/task\/delete'/g)];
  assert.equal(posts.length, 1);
  const yes = s.indexOf("$('dlg-yes').addEventListener('click'");
  assert.ok(yes > -1 && posts[0].index > yes && posts[0].index - yes < 200);
  assert.match(s, /function askDelete[^\n]*showModal\(\)/);
  assert.match(s, /id="dlg-no"|dlg-no/);
  // edit: title is the bare title, sent only when changed; the label is not in the body
  assert.match(s, /if\(t!==bare\(x\)\)body\.title=t/);
  assert.match(s, /const bare=|function bare/);
  assert.doesNotMatch(s, /body\.label|label:\s*x\.lab/);
  assert.match(s, /'x-planet-write':'1'/);
  assert.match(s, /method:'POST'/);
});

test('the page polls with If-None-Match, handles 304, and pairs with a one-time code', () => {
  const s = scripts[1][1];
  assert.match(s, /'if-none-match':etag/);
  assert.match(s, /r\.status!==304&&!r\.ok/);
  assert.match(s, /r\.headers\.get\('etag'\)/);
  assert.match(s, /fetch\('\/pair',\{method:'POST'/);
  assert.match(s, /body:JSON\.stringify\(\{code:PCODE\}\)/);
  assert.match(s, /x-planet-key/);
  // the read key is never written to localStorage
  assert.doesNotMatch(s, /localStorage\.setItem\([^)]*[kK]ey/);
});

test('motion: reduced-motion guard, rAF only inside count/burst/step/wloop/wkick, and no class clash with buttons', () => {
  const s = scripts[1][1];
  assert.match(html, /@media \(prefers-reduced-motion:reduce\)\{\*\{animation:none!important;transition:none!important\}\}/);
  assert.match(s, /const RM=matchMedia\('\(prefers-reduced-motion:reduce\)'\)/);
  assert.match(s, /function snap\(\)\{const m=new Map\(\);if\(RM\.matches\|\|document\.hidden\)return m/);
  assert.match(s, /function play\(old,ch\)\{if\(RM\.matches\|\|document\.hidden\)return/);
  // every requestAnimationFrame call sits in count(), burst() or step(); none at the top level
  const fns = [...s.matchAll(/^function (count|burst|step|wloop|wkick)\b[^\n]*(?:\n  [^\n]*)*/gm)].map(m => [m.index, m.index + m[0].length]);
  const raf = [...s.matchAll(/requestAnimationFrame/g)].map(m => m.index);
  assert.ok(raf.length >= 3);
  for (const i of raf) assert.ok(fns.some(([a, b]) => i >= a && i < b), 'requestAnimationFrame outside count/burst/step/wloop/wkick at ' + i);
  // the loop stops when idle or hidden
  assert.match(s, /raf=P\.length&&!document\.hidden\?requestAnimationFrame\(step\):0/);
  // the 3D world's loop stops when it is off screen, hidden or motion is reduced
  assert.match(s, /function wloop\(t\)\{WS\.raf=0;if\(!WS\.on\|\|document\.hidden\)return/);
  assert.match(s, /WS\.raf=!RM\.matches\?requestAnimationFrame\(wloop\):0/);
  // no timer drives animation
  assert.doesNotMatch(s, /setInterval\([^)]*(?:play|burst|step|count|wloop|wkick)/);
  // the floating "ghost" row must not share a class with a button: `.btn.ghost` would become position:fixed
  if (/(^|\n)\.ghost\{[^}]*position:fixed/.test(html)) {
    assert.doesNotMatch(html, /class="[^"]*\bbtn\b[^"]*\bghost\b|class="[^"]*\bghost\b[^"]*\bbtn\b/, 'a button uses the .ghost class that is position:fixed');
  }
});
