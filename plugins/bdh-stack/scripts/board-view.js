'use strict';
// Renders the team board model as one self-contained HTML page.
// No dependencies, no network references. Task text is escaped on the server
// side (header, groups) or inserted with textContent in the browser (tasks).

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Escape first, then turn `code` spans into <code>.
function inline(s) {
  return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
}

function jsonForScript(v) {
  return JSON.stringify(v)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const CSS = String.raw`
:root{color-scheme:light dark;--bg:#f6f7f9;--panel:#fff;--text:#1b1f24;--muted:#5b6571;--line:#d8dde3;--accent:#2457d6;--accent-t:#fff;
--ready:#1d5fbf;--ready-bg:#e4eeff;--blocked:#a3340f;--blocked-bg:#ffe9e0;--done:#17692f;--done-bg:#dff4e5;--code:#eceff3;--focus:#b35c00}
@media (prefers-color-scheme:dark){:root{--bg:#14171b;--panel:#1d2227;--text:#e8ebee;--muted:#a0a9b3;--line:#323a43;--accent:#7aa2ff;--accent-t:#0c1220;
--ready:#8db6ff;--ready-bg:#1b2c4a;--blocked:#ffa27f;--blocked-bg:#46231a;--done:#7fd89a;--done-bg:#173523;--code:#2a3139;--focus:#ffb454}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1280px;margin:0 auto;padding:16px}
h1{font-size:1.5rem;margin:0}h2{font-size:1.05rem;margin:0}
code{background:var(--code);padding:0 .3em;border-radius:4px;font:.9em ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.top{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline;justify-content:space-between}
.meta{color:var(--muted);font-size:.9rem;display:flex;gap:14px;align-items:center}
.live{display:inline-flex;align-items:center;gap:6px}
.live::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--done)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:14px 0}
.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px}
.card b{display:block;font-size:1.7rem;line-height:1.1}.card span{color:var(--muted);font-size:.85rem}
.bar{height:10px;background:var(--line);border-radius:5px;overflow:hidden}
.bar i{display:block;height:100%;background:var(--done)}
.overall{display:flex;gap:10px;align-items:center;margin-bottom:16px}.overall .bar{flex:1}
.groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px;margin-bottom:16px}
.group{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px}
.group p{margin:4px 0;color:var(--muted);font-size:.88rem}
.group .row{display:flex;gap:10px;align-items:center;margin-top:6px;font-size:.85rem}.group .bar{flex:1}
.tools{display:flex;flex-wrap:wrap;gap:10px;align-items:end;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-bottom:12px}
.tools label{display:flex;flex-direction:column;gap:2px;font-size:.8rem;color:var(--muted)}
select,input,button{font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:6px 8px;min-height:36px}
button{cursor:pointer}
.seg{display:inline-flex}.seg button{border-radius:0}.seg button:first-child{border-radius:6px 0 0 6px}.seg button:last-child{border-radius:0 6px 6px 0}
.seg button[aria-pressed=true]{background:var(--accent);color:var(--accent-t);border-color:var(--accent);font-weight:600}
.count{margin-left:auto;font-size:.9rem;color:var(--muted)}
.chip{display:inline-block;border-radius:999px;padding:0 8px;font-size:.78rem;border:1px solid var(--line);background:var(--bg);white-space:nowrap}
.st{display:inline-block;border-radius:4px;padding:0 6px;font-size:.78rem;font-weight:600;white-space:nowrap}
.st-ready{background:var(--ready-bg);color:var(--ready)}.st-blocked{background:var(--blocked-bg);color:var(--blocked)}.st-done{background:var(--done-bg);color:var(--done)}
.kanban{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;align-items:start}
.col{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px;min-width:0}
.col h2{display:flex;justify-content:space-between;margin-bottom:8px}
.k{border:1px solid var(--line);border-left-width:4px;border-radius:6px;padding:8px;margin-bottom:8px;background:var(--bg)}
.k.ready{border-left-color:var(--ready)}.k.blocked{border-left-color:var(--blocked)}.k.done{border-left-color:var(--done)}
.k .t{margin:0 0 6px;overflow-wrap:anywhere}.k .chips{display:flex;flex-wrap:wrap;gap:4px}
.k .blk{color:var(--blocked);font-size:.85rem;margin-top:6px;overflow-wrap:anywhere}
.k .ev{color:var(--muted);font-size:.78rem;margin-top:6px;overflow-wrap:anywhere}
.none{color:var(--muted);font-size:.85rem;margin:0}
.wrap{overflow-x:auto;background:var(--panel);border:1px solid var(--line);border-radius:8px}
table{border-collapse:collapse;width:100%;min-width:860px}
th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid var(--line)}
th{font-size:.8rem;white-space:nowrap}th button{border:0;background:none;padding:0;min-height:0;font-weight:700;color:var(--muted)}
td.ev{color:var(--muted);font-size:.85rem}
.empty{background:var(--panel);border:1px dashed var(--line);border-radius:8px;padding:28px;text-align:center;color:var(--muted)}
.empty button{margin-top:8px}
[hidden]{display:none!important}
@media (max-width:820px){.kanban{grid-template-columns:1fr}.count{margin-left:0;width:100%}}
@media (max-width:420px){main{padding:10px}.tools>label,.tools input,.tools select{width:100%}}
`;

const JS = String.raw`
(function(){
var M=JSON.parse(document.getElementById('model').textContent);
var T=[];M.groups.forEach(function(g){g.tasks.forEach(function(t){T.push({i:T.length,id:t.id||'',group:g.name,title:t.title||'',owner:t.owner||'',evidence:t.evidence||'',blockedBy:t.blockedBy||'',status:t.status,done:!!t.done});});});
var LBL={ready:'Ready',blocked:'Blocked',done:'Done'},MARK={ready:'\u25CB ',blocked:'\u2715 ',done:'\u2713 '};
var COLS=[['i','#'],['status','Status'],['title','Task'],['owner','Owner'],['group','Group'],['blockedBy','Blocked by'],['evidence','Evidence']];
var S={view:'kanban',status:'',owner:'',group:'',q:'',sort:'i',dir:'asc'};
function load(){var p=new URLSearchParams(location.hash.slice(1));Object.keys(S).forEach(function(k){if(p.has(k))S[k]=p.get(k);});
 if(S.view!=='table')S.view='kanban';if(S.dir!=='desc')S.dir='asc';if(!COLS.some(function(c){return c[0]===S.sort;}))S.sort='i';}
function save(){var p=new URLSearchParams();var d={view:'kanban',status:'',owner:'',group:'',q:'',sort:'i',dir:'asc'};
 Object.keys(S).forEach(function(k){if(S[k]!==d[k])p.set(k,S[k]);});var h=p.toString();
 history.replaceState(null,'',location.pathname+location.search+(h?'#'+h:''));}
function $(id){return document.getElementById(id);}
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
// text with backtick code spans, built with DOM nodes only
function rich(parent,s){String(s).split(String.fromCharCode(96)).forEach(function(part,n,a){
 if(n%2===1&&n<a.length-1){parent.appendChild(el('code',null,part));}
 else{parent.appendChild(document.createTextNode(n>0&&n%2===1?String.fromCharCode(96)+part:part));}});return parent;}
function status(t){return el('span','st st-'+t.status,MARK[t.status]+LBL[t.status]);}
function chip(text,title){var c=el('span','chip',text);if(title)c.title=title;return c;}
function match(t){
 if(S.status&&t.status!==S.status)return false;
 if(S.owner&&t.owner!==S.owner)return false;
 if(S.group&&t.group!==S.group)return false;
 if(S.q){var h=(t.id+' '+t.title+' '+t.owner+' '+t.group+' '+t.blockedBy+' '+t.evidence).toLowerCase();
  if(h.indexOf(S.q.toLowerCase())<0)return false;}
 return true;}
function cmp(a,b){var k=S.sort,r;
 if(k==='i')r=a.i-b.i;else if(k==='status'){var o={ready:0,blocked:1,done:2};r=o[a.status]-o[b.status];}
 else r=String(a[k]).localeCompare(String(b[k]),undefined,{numeric:true,sensitivity:'base'});
 if(r===0)r=a.i-b.i;return S.dir==='desc'?-r:r;}
function card(t){var k=el('div','k '+t.status);var h=el('p','t');if(t.id)h.appendChild(el('strong',null,t.id+' '));rich(h,t.title);k.appendChild(h);
 var c=el('div','chips');c.appendChild(chip(t.owner||'no owner','Owner'));c.appendChild(chip(t.group,'Group'));k.appendChild(c);
 if(t.status==='blocked'){var b=el('div','blk');b.appendChild(document.createTextNode('Blocked by: '));rich(b,t.blockedBy||'unknown');k.appendChild(b);}
 if(t.evidence){var e=el('div','ev');e.appendChild(document.createTextNode('Evidence: '));rich(e,t.evidence);k.appendChild(e);}
 return k;}
function kanban(list){var w=el('div','kanban');['ready','blocked','done'].forEach(function(s){
 var items=list.filter(function(t){return t.status===s;});var col=el('section','col');col.setAttribute('aria-label',LBL[s]);
 var h=el('h2');h.appendChild(status({status:s}));h.appendChild(el('span',null,String(items.length)));col.appendChild(h);
 if(!items.length)col.appendChild(el('p','none','Nothing here.'));items.forEach(function(t){col.appendChild(card(t));});w.appendChild(col);});return w;}
function table(list){var wrap=el('div','wrap');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Tasks table');
 var tb=el('table'),thead=el('thead'),tr=el('tr');
 COLS.forEach(function(c){var th=el('th');th.scope='col';var b=el('button',null,c[1]+(S.sort===c[0]?(S.dir==='asc'?' \u25B2':' \u25BC'):''));b.type='button';
  b.setAttribute('data-sort',c[0]);b.title='Sort by '+c[1];th.setAttribute('aria-sort',S.sort===c[0]?(S.dir==='asc'?'ascending':'descending'):'none');th.appendChild(b);tr.appendChild(th);});
 thead.appendChild(tr);tb.appendChild(thead);var body=el('tbody');
 list.slice().sort(cmp).forEach(function(t){var r=el('tr');
  r.appendChild(el('td',null,t.id||String(t.i+1)));var s=el('td');s.appendChild(status(t));r.appendChild(s);
  var ti=el('td');rich(ti,t.title);r.appendChild(ti);r.appendChild(el('td',null,t.owner||'-'));r.appendChild(el('td',null,t.group));
  var b=el('td');if(t.blockedBy&&t.blockedBy.toLowerCase()!=='nothing')rich(b,t.blockedBy);else b.textContent='-';r.appendChild(b);
  var e=el('td','ev');if(t.evidence)rich(e,t.evidence);else e.textContent='-';r.appendChild(e);body.appendChild(r);});
 tb.appendChild(body);wrap.appendChild(tb);return wrap;}
function render(){save();var list=T.filter(match);var out=$('out');out.textContent='';
 $('count').textContent='Showing '+list.length+' of '+T.length+' tasks';
 var filtered=!!(S.status||S.owner||S.group||S.q);$('clear').hidden=!filtered;
 ['kanban','table'].forEach(function(v){$('v-'+v).setAttribute('aria-pressed',String(S.view===v));});
 if(!T.length){var e=el('div','empty');e.appendChild(el('p',null,'This board has no tasks yet.'));
  e.appendChild(el('p',null,'Add lines like "- [ ] T1 Title \u2014 owner: backend \u2014 evidence: ... \u2014 blocked by: nothing" to .bdh-stack/tasks.md.'));out.appendChild(e);return;}
 if(!list.length){var n=el('div','empty');n.appendChild(el('p',null,'No task matches these filters.'));var b=el('button',null,'Clear filters');b.type='button';b.setAttribute('data-clear','1');n.appendChild(b);out.appendChild(n);return;}
 out.appendChild(S.view==='table'?table(list):kanban(list));}
function fill(id,vals,label){var s=$(id);vals.forEach(function(v){var o=el('option',null,v);o.value=v;s.appendChild(o);});}
function uniq(f){var r=[];T.forEach(function(t){if(t[f]&&r.indexOf(t[f])<0)r.push(t[f]);});return r;}
function sync(){$('f-status').value=S.status;$('f-owner').value=S.owner;$('f-group').value=S.group;$('f-q').value=S.q;}
function clear(){S.status=S.owner=S.group=S.q='';sync();render();}
load();fill('f-owner',(M.owners&&M.owners.length?M.owners:uniq('owner')));fill('f-group',M.groups.map(function(g){return g.name;}).filter(function(n,i,a){return a.indexOf(n)===i;}));sync();
['status','owner','group'].forEach(function(k){$('f-'+k).addEventListener('change',function(e){S[k]=e.target.value;render();});});
$('f-q').addEventListener('input',function(e){S.q=e.target.value;render();});
$('clear').addEventListener('click',clear);
$('v-kanban').addEventListener('click',function(){S.view='kanban';render();});
$('v-table').addEventListener('click',function(){S.view='table';render();});
$('out').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
 if(b.getAttribute('data-clear')){clear();return;}
 var k=b.getAttribute('data-sort');if(k){if(S.sort===k)S.dir=S.dir==='asc'?'desc':'asc';else{S.sort=k;S.dir='asc';}render();
  var nb=document.querySelector('button[data-sort="'+k+'"]');if(nb)nb.focus();}});
window.addEventListener('hashchange',function(){load();sync();render();});
render();
setInterval(function(){var a=document.activeElement,typing=a&&(a.tagName==='INPUT'||a.tagName==='SELECT');
 if(!document.hidden&&!typing)location.reload();},4000);
})();
`;

function render(model) {
  const m = model || {};
  const groups = Array.isArray(m.groups) ? m.groups : [];
  const c = m.counts || { total: 0, ready: 0, blocked: 0, done: 0, percent: 0 };
  const pct = Math.max(0, Math.min(100, Number(c.percent) || 0));
  const safe = {
    updated: m.updated || null,
    owners: Array.isArray(m.owners) ? m.owners : [],
    groups: groups.map(g => ({
      kind: g.kind, name: g.name, tasks: Array.isArray(g.tasks) ? g.tasks : [],
    })),
  };

  const groupHtml = groups.map(g => {
    const tasks = Array.isArray(g.tasks) ? g.tasks : [];
    const done = tasks.filter(t => t.status === 'done').length;
    const p = tasks.length ? Math.round(done * 100 / tasks.length) : 0;
    return '<article class="group"><h2>' + inline(g.name) + '</h2>' +
      (g.goal ? '<p>' + inline(g.goal) + '</p>' : '') +
      (g.ships ? '<p><strong>Ships:</strong> ' + inline(g.ships) + '</p>' : '') +
      '<div class="row"><div class="bar" role="progressbar" aria-label="' + esc(g.name) + ' progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + p + '"><i style="width:' + p + '%"></i></div>' +
      '<span>' + done + '/' + tasks.length + ' done</span></div></article>';
  }).join('');

  const card = (n, label) => '<div class="card"><b>' + esc(n) + '</b><span>' + label + '</span></div>';

  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Team board</title><style>' + CSS + '</style></head><body><main>' +
    '<header><div class="top"><h1>Team board</h1><div class="meta">' +
    '<span>Updated: ' + (safe.updated ? esc(safe.updated) : 'unknown') + '</span>' +
    '<span class="live" role="status">Live, refreshes every 4 s</span></div></div>' +
    '<div class="cards">' + card(c.total, 'Total') + card(c.ready, 'Ready') + card(c.blocked, 'Blocked') + card(c.done, 'Done') + '</div>' +
    '<div class="overall"><strong>' + pct + '% done</strong><div class="bar" role="progressbar" aria-label="Overall progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div></div></header>' +
    (groupHtml ? '<section class="groups" aria-label="Groups">' + groupHtml + '</section>' : '') +
    '<section class="tools" aria-label="View and filters">' +
    '<div class="seg" role="group" aria-label="View"><button type="button" id="v-kanban" aria-pressed="true">Kanban</button><button type="button" id="v-table" aria-pressed="false">Table</button></div>' +
    '<label>Status<select id="f-status"><option value="">All</option><option value="ready">Ready</option><option value="blocked">Blocked</option><option value="done">Done</option></select></label>' +
    '<label>Owner<select id="f-owner"><option value="">All</option></select></label>' +
    '<label>Group<select id="f-group"><option value="">All</option></select></label>' +
    '<label>Search<input id="f-q" type="search" placeholder="Search tasks"></label>' +
    '<button type="button" id="clear" hidden>Clear filters</button>' +
    '<span class="count" id="count" role="status" aria-live="polite"></span></section>' +
    '<section id="out" aria-label="Tasks"><noscript><div class="empty">This page needs JavaScript to show tasks.</div></noscript></section>' +
    '</main><script type="application/json" id="model">' + jsonForScript(m.groups ? Object.assign({}, safe, { groups: groups.map(g => ({ kind: g.kind, n: g.n, name: g.name, tasks: Array.isArray(g.tasks) ? g.tasks : [] })) }) : safe) + '</script>' +
    '<script>' + JS + '</script></body></html>\n';
}

module.exports = { render };
