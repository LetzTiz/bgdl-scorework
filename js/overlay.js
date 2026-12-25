/* ==========================================================================
   GD League broadcast overlay – state, rendering, control panel
   overlay.html#overlay = transparent overlay for OBS, overlay.html#control = control panel
   ========================================================================== */

const KEY = 'gdleague-overlay-v2';
const PLACE_PTS = [5,3,2,0];

const DEFAULT = {
  v: 2,
  league: (typeof CONFIG !== 'undefined' && CONFIG.league) || 'GD E-Sports League',
  rounds: 2,
  minutes: 15,            // time limit per level
  timer: {left:900, end:0},   // seconds left while stopped; end = clock time (ms) at which it runs out while running
  round: 1,
  results: [],          // [{A,B,level,order:[{name,team,pts}]}]
  roundOver: false,
  adj: {A:0,B:0},       // manual score correction
  teams: {
    A: {tag:'FGD', name:"Fightin' Dashers", color:'#9b4dff', logo:''},
    B: {tag:'RQM', name:'Requiem Aeternam', color:'#ffb020', logo:''}
  },
  level: {name:'', creator:'', aredl:'', id:'', pic:'', img:'', video:'', revealed:false, at:0},   // id = GD level ID, pic = own picture link, img = picture that was found
  players: [
    {name:'Player 1', team:'A', cur:0, best:0, bestT:0, done:false, country:'', hardest:''},
    {name:'Player 2', team:'A', cur:0, best:0, bestT:0, done:false, country:'', hardest:''},
    {name:'Player 3', team:'B', cur:0, best:0, bestT:0, done:false, country:'', hardest:''},
    {name:'Player 4', team:'B', cur:0, best:0, bestT:0, done:false, country:'', hardest:''}
  ],
  board: false,
  side: 'off',            // sidebar that slides in on the right: standings | matchday | race | off
  sideSecs: 12,           // it leaves again after this many seconds (0 = stays)
  sideUntil: 0,
  roster: [],             // players of both teams from the Roster tab
  sheetUrl: (typeof CONFIG !== 'undefined' && CONFIG.sheetUrl) || '',
  matches: null, division: '', sheetStatus: '', liveInTable: true,
  events: []
};

/* ---------- state + sync ---------- */
const SCENES = [['starting','Starting Soon'],['casters','Casters'],['players','Players'],['match','Match']];
let S = load();
let seen = S.events.length ? S.events[S.events.length-1].id : 0;
function load(){
  let o=null;
  try{ const r = localStorage.getItem(KEY); if(r) o = upgrade(JSON.parse(r)); }catch(e){}
  return Object.assign(JSON.parse(JSON.stringify(DEFAULT)), o||{});
}
// Saved by the first overlay (attempts instead of a timer, demo players and logos): keep only the teams
function upgrade(o){
  if(!o || o.v!==2) return null;
  if(o.timer) return o;
  const n=JSON.parse(JSON.stringify(DEFAULT)); n.rev=o.rev;
  for(const t of ['A','B']){ Object.assign(n.teams[t], o.teams && o.teams[t]); if(/^img\//.test(n.teams[t].logo)) n.teams[t].logo=''; }
  return n;
}
let bc = null; try{ bc = new BroadcastChannel(KEY); }catch(e){}
function save(){
  S.events = S.events.slice(-20);
  S.rev = Date.now() + Math.random();
  const str = JSON.stringify(S);
  try{ localStorage.setItem(KEY, str); }catch(e){}
  try{ bc && bc.postMessage(str); }catch(e){}
  render();
}
function receive(str){
  try{ const o = upgrade(JSON.parse(str)); if(!o || o.rev === S.rev) return; S = o; render(); }catch(e){}
}
if(bc) bc.onmessage = e => receive(e.data);
addEventListener('storage', e => { if(e.key===KEY && e.newValue) receive(e.newValue); });
setInterval(()=>{ try{ const r = localStorage.getItem(KEY); if(r) receive(r); }catch(e){} }, 400);

/* ---------- mode ---------- */
const hash = location.hash.replace('#','');
const MODE = hash==='overlay' ? 'overlay' : hash==='control' ? 'control' : (window.obsstudio ? 'overlay' : 'control');
document.body.className = 'mode-' + MODE;
document.documentElement.className = 'mode-' + MODE;

const esc = s => String(s??'').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const tc = t => S.teams[t].color;
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));

/* ---------- scoring ---------- */
// Ranking: whoever beat the level first, then best %, then who reached that best earlier
function ranking(){
  const r = S.players.map((p,i)=>({...p,i}));
  r.sort((x,y)=>{
    if(x.done!==y.done) return x.done?-1:1;
    if(x.done&&y.done) return x.doneAt-y.doneAt;
    if(y.best!==x.best) return y.best-x.best;
    return (x.bestAt||0)-(y.bestAt||0);
  });
  const key=p=>p.done?'d'+p.doneAt:'b'+p.best+'_'+(p.bestAt||0);
  r.forEach((p,k)=>{
    if(!p.done && p.best<=0){ p.rank='–'; p.pts=0; return; }
    const first = r.findIndex(q=>key(q)===key(p));
    p.rank=first+1; p.pts=PLACE_PTS[first]??0;
  });
  return r;
}
function rankOf(i){ return ranking().find(p=>p.i===i); }
function roundPts(rk){ const s={A:0,B:0}; rk.forEach(p=>s[p.team]+=p.pts); return s; }
function total(t){ return S.results.reduce((s,r)=>s+r[t],0) + (S.adj[t]||0); }
const ord = n => n==='–' ? '–' : n + (['th','st','nd','rd'][(n%100>10&&n%100<14)?0:(n%10<4?n%10:0)]);

/* ---------- team logos ----------
   uploaded in the control panel, otherwise logos/stream/<team>.png (cut out, only for the stream),
   otherwise logos/<team>.png/.webp/… (same names as on the standings page) */
const LOGOS = {};   // file -> working link, '' while searching or if there is none
const slug = n => norm(n).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/['’`´]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
function logoOf(name, dir='logos'){
  if(!slug(name)) return '';
  const k = dir+'/'+slug(name);
  if(LOGOS[k]===undefined){
    LOGOS[k]='';
    // "S.A.Y.O Kings": first s-a-y-o-kings, then sayo-kings (same as on the standings page)
    const names=[...new Set([slug(name),slug(String(name).replace(/\./g,''))])];
    const files=[...(dir==='logos'?names.map(n=>`logos/stream/${n}.png`):[]), ...names.flatMap(n=>['png','webp','gif','jpg','jpeg','svg'].map(t=>`${dir}/${n}.${t}`))];
    const next = i => { if(i>=files.length) return; const img=new Image(), src=files[i];
      img.onload=()=>{ LOGOS[k]=src; render(); }; img.onerror=()=>next(i+1); img.src=src; };
    next(0);
  }
  return LOGOS[k];
}
const teamLogo = t => S.teams[t].logo || logoOf(S.teams[t].name);
const logoImg = (src, cls) => src ? `<img class="${cls||'logo'}" src="${src}" alt="">` : '';
// black or white text, whichever reads better on a team colour
function onColor(hex){ const n=parseInt(String(hex).replace('#',''),16)||0; const [r,g,b]=[n>>16&255,n>>8&255,n&255].map(v=>{v/=255; return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}); return .2126*r+.7152*g+.0722*b>.3?'#1a0702':'#fff'; }
const teamVars = t => `--tc:${tc(t)};--on:${onColor(tc(t))}`;

/* ---------- player pictures ----------
   uploaded in the control panel, otherwise players/<name>.png/.webp/… */
function avatar(p, cls){
  const ini = esc((p.name||'?').replace(/[^A-Za-z0-9ÄÖÜäöü]/g,' ').trim().split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase()||'?');
  const src = p.avatar || logoOf(p.name,'players');
  return src ? `<img class="av ${cls||''}" src="${src}" alt="">` : `<div class="av ini ${cls||''}" style="background:${tc(p.team)};color:${onColor(tc(p.team))}">${ini}</div>`;
}
/* ---------- timer ---------- */
const timeLeft = () => S.timer.end ? Math.max(0,(S.timer.end-Date.now())/1000) : S.timer.left;
const elapsed = () => S.minutes*60 - timeLeft();
const mmss = sec => { sec=Math.max(0,sec); return Math.floor(sec/60)+':'+String(Math.floor(sec%60)).padStart(2,'0'); };
const clockText = () => mmss(Math.ceil(timeLeft()));
const digits = t => t.replace(/\d/g,'<i>$&</i>');     // every digit in a box of the same width
const clockClass = () => 'clock' + (timeLeft()<=0?' over':timeLeft()<=60?' low':'') + (S.timer.end?'':' stopped');

// runs four times a second and exactly when a second is over; only touches the clock, not the whole picture
let wasHeld=false;
function tick(){
  document.querySelectorAll('.clock').forEach(e=>{ const t=clockText(), c=clockClass();
    if(e.textContent!==t) e.innerHTML=digits(t); if(e.className!==c) e.className=c; });
  if(wasHeld && !scoreHeld()) render();               // the result has gone: now the scoreboard counts up
  wasHeld=scoreHeld();
  if(S.side!=='off' && S.sideUntil && Date.now()>S.sideUntil){ S.side='off'; render(); }
  if(MODE==='control' && S.timer.end && timeLeft()<=0) act.timeUp();
  setTimeout(tick, Math.min(250, (timeLeft()%1)*1000+2));
}

/* ---------- league data (Google Sheet, Schedule tab) ----------
   Loading a tab (loadTabRows, parseCSV, norm, lc) comes from js/sheet.js. */
function parseSchedule(rows){
  let H=null; for(let i=0;i<Math.min(rows.length,8);i++){ const h=rows[i].map(lc); if(h.some(x=>x.includes('team a'))&&h.some(x=>x.includes('team b'))){ H={i,h}; break; } }
  if(!H) throw new Error('no Team A / Team B columns in the Schedule tab');
  const idx=(...n)=>{ for(const k of n){ const j=H.h.findIndex(x=>x===k); if(j>=0) return j; } for(const k of n){ const j=H.h.findIndex(x=>x.includes(k)); if(j>=0) return j; } return -1; };
  const c={day:idx('match day'),a:idx('team a'),b:idx('team b'),pa:idx('points a'),pb:idx('points b'),pl:idx('played')};
  const off={day:-2,b:1,pa:4,pb:5,pl:7}; for(const k in off) if(c[k]<0) c[k]=c.a+off[k];
  const num=v=>{ const t=String(v??'').trim().replace(',','.'); return t===''?null:(Number.isFinite(+t)?+t:null); };
  return rows.slice(H.i+1).map(r=>{
    const g=k=>(r[c[k]]??'').trim(); const s1=num(g('pa')), s2=num(g('pb')); const pl=lc(g('pl'));
    const has=s1!==null&&s2!==null, done=pl==='1'||pl==='true'||pl==='yes';
    return {day:g('day'),t1:g('a'),t2:g('b'),s1:has?s1:null,s2:has?s2:null,done:has&&done,live:has&&!done};
  }).filter(m=>m.t1&&m.t2);
}
function computeTable(matches, extra){
  const T=new Map(); const team=n=>{ if(!T.has(n)) T.set(n,{name:n,p:0,pts:0,pf:0,pa:0}); return T.get(n); };
  const add=m=>{ const a=team(m.t1),b=team(m.t2); a.p++;b.p++; a.pf+=m.s1;a.pa+=m.s2;b.pf+=m.s2;b.pa+=m.s1;
    if(m.s1>m.s2) a.pts+=3; else if(m.s2>m.s1) b.pts+=3; else { a.pts++; b.pts++; } };
  (matches||[]).forEach(m=>{ team(m.t1); team(m.t2); if(m.s1!==null && (m.done||m.live)) add(m); });
  if(extra) add(extra);
  const rows=[...T.values()]; rows.forEach(r=>r.diff=r.pf-r.pa);
  rows.sort((x,y)=>y.pts-x.pts||y.diff-x.diff||y.pf-x.pf||x.name.localeCompare(y.name));
  rows.forEach((r,i)=>r.rank=i+1); return rows;
}
function thisMatch(){ // the schedule row of the match on stream
  const a=norm(S.teams.A.name), b=norm(S.teams.B.name);
  const all=(S.matches||[]).filter(m=>[norm(m.t1),norm(m.t2)].sort().join('|')===[a,b].sort().join('|'));
  return all.find(m=>!m.done) || all[all.length-1] || null;
}
function leagueTable(){
  const ms=S.matches||[]; const cur=thisMatch();
  // count the match on stream live (once a round is scored), unless the sheet already has its score
  let extra=null;
  if(cur && S.liveInTable && S.results.length && !cur.done && !cur.live){
    const aFirst = norm(cur.t1)===norm(S.teams.A.name);
    extra={t1:cur.t1,t2:cur.t2,s1:aFirst?total('A'):total('B'),s2:aFirst?total('B'):total('A')};
  }
  return {base:computeTable(ms), cur:computeTable(ms,extra), live:!!extra || !!(cur&&cur.live)};
}
function teamSide(name){ const n=norm(name); return n===norm(S.teams.A.name)?'A':n===norm(S.teams.B.name)?'B':null; }

let lastSide='standings';   // so the sidebar keeps its content while it slides out
function sideHTML(bars){
  if(S.side!=='off') lastSide=S.side;
  const v=lastSide;
  let head='', body='';
  if(v==='standings'){
    const t=leagueTable(), rows=t.cur.slice(0,20);
    head=`<b>${esc(S.division||'Standings')}</b>${t.live?'<small><i class="live"></i>Live table</small>':''}`;
    body = !S.matches ? `<p class="none">No sheet data yet</p>` : `<div class="table">`+
      rows.map(r=>{ const sd=teamSide(r.name), b=t.base.find(x=>x.name===r.name);
        const mv = t.live && b && b.rank!==r.rank ? (b.rank>r.rank?'<i class="up">▲</i>':'<i class="dn">▼</i>') : '';
        return `<div class="tr ${sd?'hot':''}" style="${sd?teamVars(sd):''}"><span class="r">${r.rank}</span><span class="lg">${logoImg(sd?teamLogo(sd):logoOf(r.name))}</span>
          <span class="n">${esc(r.name)}${mv}</span><span class="p">${r.pts}</span></div>`; }).join('')+`</div>`;
  } else if(v==='matchday'){
    const cur=thisMatch(), day=cur?cur.day:'';
    const list=(S.matches||[]).filter(m=>m.day===day);
    head=`<b>Matchday ${esc(day||'–')}</b>`;
    body = !list.length ? `<p class="none">No sheet data yet</p>` : `<div class="games">`+list.map(m=>{
      const me = cur && m===cur;
      let s1=m.s1, s2=m.s2, live=m.live;
      if(me && m.s1===null && S.results.length){ const aF=norm(m.t1)===norm(S.teams.A.name); s1=aF?total('A'):total('B'); s2=aF?total('B'):total('A'); live=true; }
      const lost=(x,y)=> x!==null && !live && x<y ? 'l' : '';
      return `<div class="gm ${me?'cur':''}">${me?'<small>On stream</small>':live?'<small><i class="live"></i>Live</small>':''}
        <div class="${lost(s1,s2)}"><span>${esc(m.t1)}</span><span>${s1??'–'}</span></div>
        <div class="${lost(s2,s1)}"><span>${esc(m.t2)}</span><span>${s2??'–'}</span></div></div>`; }).join('')+`</div>`;
  } else {
    head=`<b>Level race</b>`;
    body=`<div class="bars">${bars}</div>`;
  }
  return `<div class="rail ${S.side==='off'?'off':''}" data-view="${S.side}"><h4>${head}</h4><div class="body">${body}</div></div>`;
}

/* ---------- background ----------
   Drawn once (not on every update) so the shapes keep drifting. css/match.css cuts the four game windows out of it.
   overlay.html?bg=0#overlay leaves the background away. */
function backdropHTML(){
  let seed=7; const rnd=()=>(seed=(seed*9301+49297)%233280)/233280;
  const kinds=['block','block','spike','orb']; let html='';
  for(let i=0;i<22;i++){
    const k=kinds[Math.floor(rnd()*kinds.length)], size=26+Math.round(rnd()*50), dur=38+rnd()*40;
    html+=`<i class="${k}" style="left:${Math.round(rnd()*1880)}px;width:${size}px;height:${size}px;--h:${size/2}px;--r:${Math.round((rnd()-.5)*360)}deg;animation-duration:${dur.toFixed(1)}s;animation-delay:-${(rnd()*dur).toFixed(1)}s"></i>`;
  }
  return `<div class="backdrop"><div class="drift">${html}</div></div>`;
}
const WITH_BG = new URLSearchParams(location.search).get('bg')!=='0';

/* ---------- stage markup ---------- */
const FRAMES = [[64,72],[64,576],[960,72],[960,576]];   // top left corner of each game window, 896×504 (same numbers in css/match.css)

// font size in px so that a text fits into a width (the font is about 0.36 em wide per letter)
const fitSize = (text, max, width) => Math.min(max, Math.floor(width/(Math.max(1,String(text).length)*.36)));

const scoreHeld = () => S.score && Date.now()<S.score.until;
const shownScore = t => scoreHeld() ? S.score[t] : total(t);
function stageHTML(preview){
  const A=S.teams.A, B=S.teams.B, L={...S.level, revealed:S.level.revealed && Date.now()-(S.level.at||0)>800};
  const rk = ranking(), live = roundPts(rk), cm = thisMatch();
  const frames = S.players.map((p,i)=>{ const me=rk.find(x=>x.i===i); return `
    <div class="frame p${i} ${p.team==='A'?'left':'right'} ${p.done?'won':''}" style="${teamVars(p.team)}">
      ${preview?'<div class="fill">Game capture</div>':''}
      <div class="border"></div>
      <div class="lane">
        <div class="place">${ord(me.rank)}</div>
        <div class="track"><i style="height:${p.cur}%"></i><u style="bottom:${p.best}%"></u></div>
        <b>${p.best}%</b>
      </div>
      <div class="plate">${avatar(p)}<b>${esc(p.name)}</b>${p.done?`<span><small>Beaten</small>${mmss(p.bestT)}</span>`:''}</div>
    </div>`}).join('');
  const bars = S.players.map((p,i)=>{ const me=rk.find(x=>x.i===i); return `
    <div class="vb ${p.done?'won':''}" style="${teamVars(p.team)}">
      <b>${p.best}%</b>
      <div class="track"><i style="height:${p.cur}%"></i><u style="bottom:${p.best}%"></u></div>
      ${avatar(p)}
      <span>+${me.pts}</span>
    </div>`}).join('');
  const aredl=String(L.aredl).trim().replace('#','');
  const score=(t,id)=>`<span id="${id}">${shownScore(t)}</span>`;
  return `
  <div class="stage pic ${preview?'preview':''}" style="--a:${A.color};--b:${B.color}">
    ${frames}
    ${sideHTML(bars)}
  </div>
  <div class="stage hud" style="--a:${A.color};--b:${B.color}">
    <div class="top">
      <div class="cap l"><b>${esc(S.division||S.league)}</b>${cm&&cm.day?`<small>Matchday ${esc(cm.day)}</small>`:''}</div>
      <div class="bug">
        <div class="tm a"><b style="font-size:${fitSize(A.name,56,320)}px">${esc(A.name)}</b>${logoImg(teamLogo('A'))}</div>
        <div class="mid">${score('A','sa')}<div class="${clockClass()}">${digits(clockText())}</div>${score('B','sb')}</div>
        <div class="tm b">${logoImg(teamLogo('B'))}<b style="font-size:${fitSize(B.name,56,320)}px">${esc(B.name)}</b></div>
      </div>
      <div class="cap r"><b style="font-size:${fitSize(L.revealed&&L.name?L.name:'',33,180)}px">${L.revealed&&L.name?esc(L.name):'Level ???'}</b><small>Round ${S.round}/${S.rounds}${L.revealed&&L.name&&aredl?` · AREDL #${esc(aredl)}`:''}</small></div>
    </div>
    ${boardHTML(rk, live)}
  </div>`;
}

function boardHTML(rk, live){
  const A=S.teams.A,B=S.teams.B;
  const rounds = Array.from({length:S.rounds},(_,k)=>{ const r=S.results[k] || (k===S.round-1&&!S.roundOver ? {...live,level:S.level.revealed?S.level.name:'',now:true} : null);
    return `<div class="${r&&r.now?'now':''}"><small>${r&&r.now?'<i class="live"></i>':''}Round ${k+1}${r&&r.level?' · '+esc(r.level):''}</small><b>${r?`${r.A} – ${r.B}`:'–'}</b></div>`; }).join('');
  return `<div class="board ${S.board?'on':''}">
    <div class="card">
      <div class="hd">
        <div class="t a">${logoImg(teamLogo('A'))}<b>${esc(A.name)}</b></div>
        <div class="score"><span>${shownScore('A')}</span><i></i><span>${shownScore('B')}</span></div>
        <div class="t b"><b>${esc(B.name)}</b>${logoImg(teamLogo('B'))}</div>
      </div>
      <div class="rounds">${rounds}</div>
      <table>
        <tr><th></th><th class="l">Player</th><th class="l">Best</th><th>Time</th><th>Points</th></tr>
        ${rk.map(p=>`<tr style="${teamVars(p.team)}" class="${p.done?'won':''}">
          <td class="rk"><span>${ord(p.rank)}</span></td>
          <td class="l who">${avatar(p)}${esc(p.name)}</td>
          <td class="l bst"><div class="meter"><i style="width:${p.best}%"></i></div>${p.best}%</td>
          <td>${p.best>0?mmss(p.bestT||0):'–'}</td>
          <td class="pts">+${p.pts}</td></tr>`).join('')}
      </table>
    </div>
  </div>`;
}

/* ---------- popups ---------- */
function playEvents(root){
  const fx = root.querySelector('.fx'); if(!fx) return;
  for(const ev of S.events){
    if(ev.id <= seen) continue;
    seen = ev.id;
    if(Date.now() - ev.t > 8000 + (ev.delay||0)) continue;
    if(ev.kind==='dead'){ setTimeout(()=>flashDead(ev.p),30); continue; }
    const wait = Math.max(0, (ev.delay||0) - (Date.now()-ev.t));
    setTimeout(()=>showEvent(ev), wait);
  }
}
const fxLayer = () => document.querySelector(MODE==='overlay' ? '#app .fx' : '.prev .fx');
function showEvent(ev){
  const fx = fxLayer(); if(!fx) return;
  if(ev.kind==='undo'){ fx.parentNode.querySelectorAll('.win,.reveal').forEach(o=>o.remove()); return; }
  if(FULL[ev.kind]){ setTimeout(()=>fx.querySelectorAll('.win,.drop').forEach(o=>o.remove()), 600); return FULL[ev.kind](ev, fx.parentNode.querySelector('.fx2')); }
  const el = document.createElement('div'); let dur = 4200;
  if(ev.kind==='toast'){          // slides over the player's name plate for a moment
    const p = S.players[ev.p], [x,y] = FRAMES[ev.p];
    fx.querySelectorAll('.toast.t'+ev.p).forEach(o=>o.remove());
    el.className = `toast t${ev.p} ${p.team==='A'?'left':'right'} ${ev.style||''}`;
    el.style.cssText = `left:${x}px;top:${y+504-58}px;${teamVars(p.team)}`;
    if(p.team==='B' && S.side!=='off') el.style.width='616px';     // ends at the sidebar while it is open
    el.innerHTML = `<div><b>${esc(ev.title)}</b><span>${esc(ev.text)}</span></div>`;
    dur = 2800;
  } else {
    fx.querySelectorAll('.win,.drop').forEach(o=>o.remove());
    if(ev.kind==='win') fx.querySelectorAll('.toast').forEach(o=>o.remove());
    if(ev.kind==='win'){          // level beaten: winner's window in gold, card in the team mate's window, opponents dark
      const p = S.players[ev.p], at = i => `left:${FRAMES[i][0]}px;top:${FRAMES[i][1]}px`;
      const mate = ev.p^1, others = [0,1,2,3].filter(i=>i!==ev.p&&i!==mate), pic = p.avatar || logoOf(p.name,'players');
      const time = ev.sec>=60 ? [mmss(ev.sec),'min'] : [Math.max(1,Math.round(ev.sec)),'sec'];
      el.className = 'win'; el.style.cssText = teamVars(p.team);
      el.innerHTML = others.map(i=>`<div class="dim" style="${at(i)}"></div>`).join('')+
        `<div class="gold" style="${at(ev.p)}"><i></i></div>
        <div class="wcard ${mate>ev.p?'below':'above'}" style="${at(mate)}"><div>
          <div class="face">${pic?`<img src="${pic}" alt="">`:'<div class="cube"><i></i></div>'}</div>
          <div class="say"><b style="font-size:${fitSize(p.name,92,440)}px">${esc(p.name)}</b><span>Level beaten${ev.sec?' in':''}</span>${ev.sec?`<strong>${time[0]}<small>${time[1]}</small></strong>`:''}</div>
        </div></div>`;
      dur = 8000;
    } else {                      // drops out of the scoreboard: level reveal, time's up, results, own messages
      el.className = 'drop';
      const c = /^#/.test(ev.color||'') ? ev.color : '#f39a2e';
      el.style.cssText = `--tc:${c}`;
      el.innerHTML = `<div><small>${esc(ev.title||'')}</small><b style="font-size:${fitSize(ev.text||'',112,820)}px">${esc(ev.text||'')}</b><span>${esc(ev.sub||'')}</span></div>`;
    }
  }
  fx.appendChild(el);
  setTimeout(()=>{ el.classList.add('out'); setTimeout(()=>el.remove(), 600); }, dur);
}
/* ---------- full-screen moments: level reveal, time's up, round and match result ----------
   The stinger bands cover the match, the scene plays, the bands wipe back. `end` = second at which they come back;
   the timing inside each scene is in css/match.css. */
const FULL = { level:showLevel, timeup:showTimeUp, result:showResult };
const BANDS = '<u></u><u></u><u></u>';
function fullScreen(layer, cls, html, end){
  layer.querySelectorAll('.reveal').forEach(o=>o.remove());
  const el=document.createElement('div');
  el.className='reveal '+cls; el.style.setProperty('--end',end+'s');
  el.innerHTML=`<div class="show"><div class="bands">${BANDS}</div>${html}</div><div class="bands exit">${BANDS}</div>`;
  layer.appendChild(el);
  setTimeout(()=>el.remove(), (end+1.4)*1000);
  return el;
}

/* "the level is" -> the picture slides together in diagonal strips -> name, creator, AREDL place */
function showLevel(ev, layer){
  const N=7, SL=351, w=(1920+SL)/N, name=ev.text||'???';       // SL: how far an 18° edge moves over 1080 px
  const strips = Array.from({length:N},(_,i)=>{
    const l=i*w-1, r=(i+1)*w+1, d=i%2?-1:1;
    return `<i style="clip-path:polygon(${l}px 0,${r}px 0,${r-SL}px 100%,${l-SL}px 100%);--dx:${d*358}px;--dy:${-d*1102}px;--n:${i}"></i>`; }).join('');
  const el=fullScreen(layer, 'level'+(ev.img?'':' plain'), `
      <div class="intro"><small>Round ${ev.round}</small><b>The level is</b></div>
      <div class="shot">${strips}<em></em></div><div class="shade"></div>
      <div class="tag"><span>Round ${ev.round}</span></div>
      ${ev.aredl?`<div class="rank"><small>AREDL</small><b>#${esc(ev.aredl)}</b></div>`:''}
      <div class="title"><div><b style="font-size:${fitSize(name,330,1720)}px">${esc(name)}</b></div>${ev.creator?`<span>by ${esc(ev.creator)}</span>`:''}</div>`, 6.9);
  if(ev.img) el.style.setProperty('--img',`url("${new URL(ev.img,document.baseURI).href}")`);   // full address, because CSS looks relative to css/
  if(ev.img){ const t=new Image(); t.onerror=()=>el.classList.add('plain'); t.src=ev.img; }   // picture gone: league colours instead
  setTimeout(render, 900);                          // the level name in the top bar appears only behind the bands
}

/* a big clock ticks to 12, then "time's up" */
function showTimeUp(ev, layer){
  const marks=Array.from({length:12},(_,i)=>`<rect x="${i%3?-7:-12}" y="-300" width="${i%3?14:24}" height="${i%3?34:58}" transform="rotate(${i*30})"/>`).join('');
  fullScreen(layer, 'timeup', `
      <div class="rings"><i></i><i></i><i></i></div>
      <div class="dial"><svg viewBox="-370 -370 740 740">
        <circle r="340" fill="#1a0702"/><circle class="pie" r="160" pathLength="12"/>
        <circle r="340" fill="none" stroke="#fff" stroke-width="30"/><g fill="#fff">${marks}</g>
        <rect x="-13" y="-160" width="26" height="180" fill="#fff"/><rect class="hand" x="-9" y="-262" width="18" height="300" fill="#fff"/><circle r="30" fill="#fff"/><circle r="12" fill="#1a0702"/>
      </svg></div>
      <div class="upsay"><small>Round ${ev.round}</small><b>Time's</b><b>up</b></div>`, 5);
}

/* both teams side by side, then the winner grows and gets the crown, the other one shrinks into the dark */
const CROWN = `<svg class="crown" viewBox="0 0 380 270"><g stroke="#1a0702" stroke-width="12" stroke-linejoin="round">
  <path d="M42 206L18 74L108 138L190 30L272 138L362 74L338 206Z" fill="#ffc94d"/><path d="M190 30L272 138L362 74L338 206H190Z" fill="#f0a024"/><path d="M42 206H338V254H42Z" fill="#ffdc7d"/>
  <circle cx="18" cy="66" r="19" fill="#ffdc7d"/><circle cx="190" cy="26" r="21" fill="#ffdc7d"/><circle cx="362" cy="66" r="19" fill="#ffdc7d"/></g>
  <g fill="#1a0702"><path d="M190 212l18 18-18 18-18-18z"/><path d="M104 216l14 14-14 14-14-14z"/><path d="M276 216l14 14-14 14-14-14z"/></g></svg>`;
function showResult(ev, layer){
  const team = t => { const T=S.teams[t], win=ev.w===t, logo=teamLogo(t), pts=t==='A'?ev.a:ev.b;
    return `<div class="tside ${t.toLowerCase()} ${ev.w?(win?'winner':'loser'):''}">
      <div class="emblem">${win?CROWN:''}${logo?`<img src="${logo}" alt="">`:`<div class="nologo"><span>${esc(T.tag||T.name.slice(0,3))}</span></div>`}</div>
      <b style="font-size:${fitSize(T.name,150,980)}px">${esc(T.name)}</b><strong>${pts}</strong></div>`; };
  const el=fullScreen(layer, 'result '+(ev.w?'win'+ev.w:'tie'), `
      <div class="field b">${ev.w==='B'?'<div class="rays"></div>':''}</div><div class="field a">${ev.w==='A'?'<div class="rays"></div>':''}</div>
      ${team('A')}${team('B')}
      <div class="tag"><span>${esc(ev.title)}</span></div>
      ${ev.w?'':'<div class="tiebox">Tie</div>'}${ev.sub?`<div class="foot">${esc(ev.sub)}</div>`:''}`, 6);
  el.style.setProperty('--a',S.teams.A.color); el.style.setProperty('--b',S.teams.B.color);
}
function push(ev){ ev.id = (S.events.length ? S.events[S.events.length-1].id : 0) + 1; ev.t = Date.now(); S.events.push(ev); }
function flashDead(i){
  const fx=fxLayer(); if(!fx) return;
  const el=document.createElement('div'), [x,y]=FRAMES[i];
  el.className='flash'; el.style.cssText=`left:${x}px;top:${y}px`;
  fx.prepend(el); setTimeout(()=>el.remove(),750);
}

/* ---------- actions ---------- */
function freshPlayers(){ S.players.forEach(p=>Object.assign(p,{cur:0,best:0,bestT:0,bestAt:0,done:false,doneAt:0,undo:null})); }
function freshTimer(){ S.timer={left:S.minutes*60,end:0}; }
const RESULT_MS = 7000;                            // how long a result is on screen; the scoreboard counts up when it has gone
const beaten = () => S.players.some(p=>p.done);     // somebody beat the level: the round has stopped
const act = {
  death(i, pct){
    const p=S.players[i]; if(p.done || S.roundOver) return;
    pct=clamp(Math.round(pct),0,99);
    p.cur=pct;
    const nb = pct>p.best; const old=p.best; if(nb){ p.best=pct; p.bestT=elapsed(); p.bestAt=Date.now(); }
    if(beaten()){ save(); return; }                  // late entry after the round has stopped: counts, but no pop-up
    if(nb) push({kind:'toast',p:i,title:'New best',text:`${pct}%`});
    else if(pct>=Math.max(80,old-3)) push({kind:'toast',p:i,title:'So close',text:`${pct}%`,style:'red'});
    push({kind:'dead',p:i}); save();
  },
  complete(i){                               // beats the level: stops the round. A second click takes it back.
    const p=S.players[i]; if(S.roundOver) return;
    if(p.done){
      const u=p.undo||{};
      Object.assign(p,{cur:u.cur||0,best:u.best||0,bestT:u.bestT||0,bestAt:u.bestAt||0,done:false,doneAt:0,undo:null});
      if(u.run && S.timer.left>0) S.timer={left:S.timer.left,end:Date.now()+S.timer.left*1000};
      push({kind:'undo'}); save(); return;
    }
    if(beaten()) return;
    const sec=elapsed();
    p.undo={cur:p.cur,best:p.best,bestT:p.bestT,bestAt:p.bestAt,run:!!S.timer.end};
    Object.assign(p,{cur:100,best:100,bestT:sec,bestAt:Date.now(),done:true,doneAt:Date.now()});
    S.timer={left:timeLeft(),end:0}; S.side='off'; S.board=false;
    push({kind:'win',p:i,sec}); save();
  },
  timer(){                                   // start / pause
    if(S.timer.end) S.timer={left:timeLeft(),end:0};
    else if(S.timer.left>0 && !beaten() && !S.roundOver) S.timer={left:S.timer.left,end:Date.now()+S.timer.left*1000};
    save();
  },
  timerAdd(d){ const l=clamp(timeLeft()+d,0,5999); S.timer={left:l,end:S.timer.end&&l>0?Date.now()+l*1000:0}; save(); },
  timerReset(){ freshTimer(); save(); },
  timeUp(){
    S.timer={left:0,end:0}; S.side='off'; S.board=false;
    push({kind:'timeup',round:S.round}); save();
  },
  reveal(){
    const L=S.level; L.revealed = !L.revealed;
    if(L.revealed){
      L.at=Date.now(); S.side='off'; S.board=false;
      push({kind:'level',round:S.round,text:L.name,creator:L.creator,aredl:String(L.aredl||'').replace('#','').trim(),img:L.img});
    } else push({kind:'undo'});
    save();
  },
  endRound(){
    if(S.roundOver) return;
    const rk=ranking(), pts=roundPts(rk), A=S.teams.A, B=S.teams.B;
    S.score={A:total('A'),B:total('B'),until:Date.now()+RESULT_MS};      // the old score stays up while the result is shown
    S.results.push({A:pts.A,B:pts.B,level:S.level.name,order:rk.map(p=>({name:p.name,team:p.team,pts:p.pts}))});
    S.roundOver=true; S.timer={left:timeLeft(),end:0};
    const w = pts.A>pts.B?'A':pts.B>pts.A?'B':null;
    S.side='off'; S.board=false;
    push({kind:'result',title:`Round ${S.round} result`,a:pts.A,b:pts.B,w});
    if(S.results.length>=S.rounds){
      const ta=total('A'), tb=total('B'), mw = ta>tb?'A':tb>ta?'B':null;
      push({kind:'result',delay:RESULT_MS+1200,title:'Match result',a:ta,b:tb,w:mw,sub:mw?'+3 league points':'+1 league point each'});
    }
    save();
  },
  nextRound(){
    if(!S.roundOver || S.results.length>=S.rounds) return;
    S.round = S.results.length+1; S.roundOver=false; S.level.revealed=false;
    S.level={name:'',creator:'',aredl:'',id:'',pic:'',img:'',video:'',revealed:false,at:0};
    freshPlayers(); freshTimer(); save();
  },
  resetMatch(){ S.score=null; S.results=[]; S.round=1; S.roundOver=false; S.adj={A:0,B:0}; freshPlayers(); freshTimer(); save(); },
  resetRound(){ S.score=null; freshPlayers(); freshTimer(); S.roundOver=false; if(S.results.length>=S.round) S.results=S.results.slice(0,S.round-1); save(); },
  adj(t,d){ S.adj[t]=(S.adj[t]||0)+d; save(); },
  board(){ S.board=!S.board; save(); },
  side(v){ S.side = S.side===v ? 'off' : v; S.sideUntil = S.side!=='off' && S.sideSecs ? Date.now()+S.sideSecs*1000 : 0; save(); },
  sheet(){ loadSheet(); },
  liveTable(){ S.liveInTable=!S.liveInTable; save(); },
  custom(title,text){ push({kind:'drop',title,text}); save(); }
};

/* ---------- render ---------- */
function render(){
  if(MODE==='overlay') patchStage(document.getElementById('app'), false);
  else {
    if(!document.querySelector('.ctl')) buildControl();
    patchStage(document.querySelector('.prev'), true);
    syncControl();
  }
}
function patchStage(root, preview){
  const oldA = root.querySelector('#sa')?.textContent, oldB = root.querySelector('#sb')?.textContent;
  const ANIM='.track i,.track u';
  const old=[...root.querySelectorAll(ANIM)].map(e=>e.getAttribute('style'));
  const wasBoard=root.querySelector('.board')?.classList.contains('on');
  const oldView=root.querySelector('.rail')?.dataset.view;
  if(WITH_BG && !root.querySelector('.backdrop')) root.insertAdjacentHTML('afterbegin', backdropHTML());
  // Layers from back to front: windows and sidebar (.pic), pop-ups (.fx), scoreboard and stats board (.hud), level reveal (.fx2).
  // .fx and .fx2 are created once and never touched again: redrawing or even moving them would restart their animations.
  if(!root.querySelector('.fx')) root.insertAdjacentHTML('beforeend','<div class="stage fx"></div><div class="stage fx2"></div>');
  const fx=root.querySelector('.fx'), tpl=document.createElement('template');
  root.querySelectorAll('.pic,.hud').forEach(e=>e.remove());
  tpl.innerHTML=stageHTML(preview);
  fx.before(tpl.content.querySelector('.pic')); fx.after(tpl.content.querySelector('.hud'));
  if(S.level.img && root.levelImg!==S.level.img){ root.levelImg=S.level.img; new Image().src=S.level.img; }     // load it before it is needed
  const now=[...root.querySelectorAll(ANIM)];
  if(old.length===now.length){
    const target=now.map(e=>e.getAttribute('style'));
    now.forEach((e,i)=>e.setAttribute('style',old[i])); void root.offsetWidth;
    requestAnimationFrame(()=>now.forEach((e,i)=>e.setAttribute('style',target[i])));
  }
  // sidebar in / out; an update in the middle of it carries on where the animation was
  if(oldView!==undefined && (oldView==='off')!==(S.side==='off')) root.railMove={cls:S.side==='off'?'leave':'enter',t:Date.now()};
  const mv=root.railMove, sd=root.querySelector('.rail');
  if(mv && sd && Date.now()-mv.t<550){ sd.classList.add(mv.cls); sd.style.animationDelay=(mv.t-Date.now())+'ms'; }
  const bd=root.querySelector('.board');
  if(bd && S.board && !wasBoard){ bd.classList.remove('on'); void bd.offsetWidth; requestAnimationFrame(()=>bd.classList.add('on')); }
  if(oldA!==undefined && oldA!==String(shownScore('A'))) root.querySelector('#sa').classList.add('bump');
  if(oldB!==undefined && oldB!==String(shownScore('B'))) root.querySelector('#sb').classList.add('bump');
  if(MODE==='overlay') fitOverlay(root); else fitPreview();
  playEvents(root);
}
function fitOverlay(root){
  const s=Math.min(innerWidth/1920, innerHeight/1080);
  root.querySelectorAll('.stage,.backdrop').forEach(e=>e.style.transform = s===1?'':`scale(${s})`);
}
function fitPreview(){
  const pv=document.querySelector('.prev'); if(!pv) return;
  pv.querySelectorAll('.stage,.backdrop').forEach(e=>e.style.transform=`scale(${pv.clientWidth/1920})`);
}
addEventListener('resize', ()=> MODE==='overlay'? fitOverlay(document.getElementById('app')) : fitPreview());

/* ---------- control panel ---------- */
function buildControl(){
  const app=document.getElementById('app');
  app.innerHTML = `
  <div class="ctl">
    <h1>GD LEAGUE · CONTROL<small>Level race format · changes show up in the overlay instantly</small></h1>
    <div class="col">
      <div class="box"><h3>SCENES <span class="mini">open right now</span></h3>
        <div class="row" id="scenes">${SCENES.map(([k,n])=>`<span class="pill" data-scene="${k}">${n}</span>`).join('')}<button data-a="reloadScenes" style="margin-left:auto">Reload scenes</button></div>
        <div class="ptsinfo" id="sceneHelp"></div>
      </div>

      <div class="box"><h3>STREAM START <span class="mini">Starting Soon &amp; Casters</span></h3>
        <div class="row"><input id="stTime" placeholder="HH:MM" maxlength="5" autocomplete="off" style="width:78px"><button class="pri" data-a="startSet">Set</button>
          <button data-a="startIn" data-d="5">In 5 min</button><button data-a="startIn" data-d="10">In 10 min</button></div>
        <div class="row"><button data-a="startAdd" data-d="-1">−1 min</button><button data-a="startAdd" data-d="1">+1 min</button><button data-a="startClear">Clear</button></div>
        <div class="status" id="stInfo" style="margin:10px 0 0"></div>
      </div>

      <div class="box"><h3>MATCH</h3>
        <div class="row"><input data-k="league" placeholder="League name" style="flex:1"></div>
        <div class="row"><span class="mini">Rounds</span><input type="number" min="1" max="5" data-k="rounds" style="width:60px">
          <span class="mini" style="margin-left:auto">Minutes per level</span><input type="number" min="1" max="60" data-k="minutes" style="width:64px"></div>
        <div class="ptsinfo">Places 1/2/3/4 = 5/3/2/0 points. The round stops when the first player beats the level or the time is up; the others are ranked by best %. Tie: whoever got there first.</div>
      </div>

      <div class="box"><h3>TIMER</h3>
        <div class="scorectl" style="margin-top:0"><b class="clock" style="width:auto;font-size:44px"></b></div>
        <div class="row" style="justify-content:center;margin-top:10px"><button class="pri" data-a="timer" id="bTimer"></button><button data-a="timerReset">Reset</button>
          <button data-a="tadd" data-d="-10">−10 s</button><button data-a="tadd" data-d="10">+10 s</button><button data-a="tadd" data-d="-60">−1 min</button><button data-a="tadd" data-d="60">+1 min</button></div>
      </div>

      <div class="box"><h3>LEVEL <span class="mini">shows “???” until revealed</span></h3>
        <div class="row"><input data-k="level.name" placeholder="Level" list="levels" style="flex:1.3"><datalist id="levels"></datalist><input data-k="level.creator" placeholder="Creator" style="flex:1"></div>
        <div class="row"><span class="mini">GD level ID</span><input data-k="level.id" placeholder="e.g. 10565740" style="width:110px"><span class="mini">AREDL #</span><input data-k="level.aredl" placeholder="e.g. 120" style="width:70px"></div>
        <div class="row"><input data-k="level.pic" placeholder="Own picture link (optional)" style="flex:1"></div>
        <div class="row"><div class="lvimg" id="lvImg"></div><span class="mini" id="lvInfo" style="flex:1"></span>
          <button id="bReveal" class="gold" data-a="reveal"></button></div>
      </div>

      <div class="box"><h3>TEAMS & SCORE</h3>
        ${['A','B'].map(t=>`
        <div class="teamrow">
          <input type="color" data-k="teams.${t}.color">
          <input data-k="teams.${t}.tag" placeholder="TAG">
          <span class="pick"><select data-team="${t}" title="Team"></select><input placeholder="Team name" hidden></span>
          <label class="logobtn" data-logo="${t}" title="Upload logo"><input class="logoin" type="file" accept="image/*" data-logoin="${t}"></label>
        </div>`).join('')}
        <div class="scorectl">
          <button data-a="adj" data-t="A" data-d="-1">−</button><b id="cA"></b><button data-a="adj" data-t="A" data-d="1">+</button>
          <span class="mini" style="width:70px;text-align:center">correction</span>
          <button data-a="adj" data-t="B" data-d="-1">−</button><b id="cB"></b><button data-a="adj" data-t="B" data-d="1">+</button>
        </div>
      </div>

      <div class="box"><h3>PLAYERS <span class="mini">type death % → Enter</span></h3>
        <div id="pls"></div>
        <div class="ptsinfo">The lists show the players from the Roster tab, country and hardest are filled in from there. Pictures: upload here or put players/name.png in the project.</div>
      </div>

      <div class="box"><h3>ROUND</h3>
        <div class="status" id="status"></div>
        <div class="row">
          <button class="pri" data-a="endRound" id="bEnd">End & score round</button>
          <button data-a="nextRound" id="bNext">Next round →</button>
        </div>
        <div class="row">
          <button data-a="resetRound">Restart round</button>
          <button class="red" data-a="resetMatch">Reset whole match</button>
        </div>
      </div>

      <div class="box"><h3>SIDEBAR <span class="mini">slides in on the right and leaves again</span></h3>
        <div class="row">
          <button data-a="sv" data-v="standings" id="sv-standings">Standings <kbd>T</kbd></button>
          <button data-a="sv" data-v="matchday" id="sv-matchday">Match day <kbd>M</kbd></button>
          <button data-a="sv" data-v="race" id="sv-race">Level race <kbd>R</kbd></button>
          <button data-a="sv" data-v="off" id="sv-off">Hide <kbd>H</kbd></button>
        </div>
        <div class="row"><span class="mini">Stays for</span><input type="number" min="0" max="600" data-k="sideSecs" style="width:64px"><span class="mini">seconds (0 = until hidden)</span></div>
        <div class="row"><input data-k="sheetUrl" placeholder="League Google Sheet link" style="flex:1"><button data-a="sheet">Reload</button></div>
        <div class="status" id="sheetStatus" style="margin:8px 0 0"></div>
        <div class="row"><label class="mini" style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" id="liveT"> Count this match live in the standings (after round 1)</label></div>
      </div>

      <div class="box"><h3>POP-UPS & BOARD</h3>
        <div class="row"><button id="bBoard" data-a="board">Stats Board <kbd>S</kbd></button></div>
        <div class="row"><input id="cT" placeholder="Small title (e.g. BREAKING)" style="flex:1"></div>
        <div class="row"><input id="cX" placeholder="Big text" style="flex:1"><button class="gold" id="cGo">Show message</button></div>
      </div>
    </div>

    <div class="prevwrap">
      <div class="prev"></div>
      <div class="hint">
        <b style="color:var(--txt)">OBS:</b> Browser sources (1920×1080): ${[['Match','overlay','#overlay'],['Starting Soon','starting',''],['Players','players',''],['Casters','casters','']].map(([n,f,h])=>`${n} <code>${esc(pageUrl(f)+h)}</code>`).join(' · ')}.
        This panel as a <i>Custom browser dock</i>: <code>${esc(pageUrl('overlay')+'#control')}</code>. Put the four gameplay sources <b>below</b> the match scene, each 896×504: left column x 64, right column x 960, upper row y 72, lower row y 576. Shortcuts: <kbd>P</kbd> timer · <kbd>S</kbd> stats board · <kbd>R</kbd>/<kbd>T</kbd>/<kbd>M</kbd>/<kbd>H</kbd> sidebar · <kbd>1</kbd>–<kbd>4</kbd> player % field.
      </div>
    </div>
  </div>`;

  app.querySelectorAll('[data-k]').forEach(el=>{
    el.addEventListener('input',()=>{
      const path=el.dataset.k.split('.'); let o=S; for(let i=0;i<path.length-1;i++) o=o[path[i]];
      let v = el.type==='number' ? (+el.value||0) : el.value;
      if(el.dataset.k==='minutes') v=clamp(v,1,60);
      if(el.dataset.k==='rounds') v=clamp(v,1,5);
      o[path.at(-1)] = v;
      if(el.dataset.k==='minutes' && !S.timer.end) freshTimer();
      save();
    });
  });
  app.addEventListener('click',e=>{
    const b=e.target.closest('[data-a]'); if(!b) return;
    const a=b.dataset.a, i=+b.dataset.i;
    if(a==='adj') act.adj(b.dataset.t, +b.dataset.d);
    else if(a==='complete') act.complete(i);
    else if(a==='death'){ const inp=app.querySelector('#pc'+i); if(inp.value!==''){ act.death(i, +inp.value); inp.value=''; } }
    else if(a==='avdel'){ remember('pic',S.players[i].name,null); S.players[i].avatar=''; save(); }
    else if(a==='reloadScenes') reloadScenes();
    else if(a==='tadd') act.timerAdd(+b.dataset.d);
    else if(a==='sv') act.side(b.dataset.v);
    else if(a==='startIn') setStart(Date.now()+b.dataset.d*60000);
    else if(a==='startAdd') setStart(startTime()+b.dataset.d*60000);
    else if(a==='startClear') setStart(0);
    else if(a==='startSet') typedStart();
    else if(act[a]) act[a]();
  });
  app.querySelector('#stTime').addEventListener('keydown',e=>{ if(e.key==='Enter') typedStart(); });
  showStart(); setInterval(showStart,250);
  app.querySelector('#cGo').onclick=()=>{ const x=app.querySelector('#cX').value.trim(); if(!x) return;
    act.custom(app.querySelector('#cT').value.trim()||'ANNOUNCEMENT', x); };
  app.querySelectorAll('[data-logoin]').forEach(inp=>inp.addEventListener('change',()=>{
    const f=inp.files[0]; if(!f) return; const t=inp.dataset.logoin;
    const img=new Image(); img.onload=()=>{ const c=document.createElement('canvas'); const s=Math.min(1,200/Math.max(img.width,img.height));
      c.width=img.width*s; c.height=img.height*s; c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      S.teams[t].logo=c.toDataURL('image/png'); save(); };
    img.src=URL.createObjectURL(f);
  }));
  addEventListener('keydown',e=>{
    if(e.target.matches('input,select')) return;
    if(e.key==='s'||e.key==='S') act.board();
    if(e.key==='p'||e.key==='P') act.timer();
    const sv={r:'race',t:'standings',m:'matchday',h:'off'}[e.key.toLowerCase()]; if(sv) act.side(sv);
    if('1234'.includes(e.key)){ e.preventDefault(); app.querySelector('#pc'+(+e.key-1))?.focus(); }
  });

  const box=document.getElementById('pls');
  box.innerHTML = S.players.map((p,i)=>`
    <div class="pl" data-pl="${i}">
      <div class="row">
        <label class="avbtn" data-av="${i}" title="Upload profile picture"><input class="logoin" type="file" accept="image/*" data-avin="${i}"></label>
        <span class="pick n"><select data-player="${i}" title="Player"></select><input placeholder="Player name" hidden></span>
        <select data-pk="team" data-i="${i}"><option value="A"></option><option value="B"></option></select>
        <button data-a="avdel" data-i="${i}" title="Remove profile picture">✕</button>
      </div>
      <div class="row">
        <input id="pc${i}" type="number" min="0" max="99" placeholder="Death %">
        <button data-a="death" data-i="${i}">✕ Died</button>
        <button class="gold" data-a="complete" data-i="${i}">Beaten ✓</button>
        <span class="mini" style="margin-left:auto">Best <input type="number" data-pk="best" data-i="${i}" style="width:54px"></span>
      </div>
      <div class="row"><input data-pk="country" data-i="${i}" placeholder="Country" style="flex:1"><input data-pk="hardest" data-i="${i}" placeholder="Hardest" style="flex:1.4"></div>
      <div class="row"><span class="mini rkc"></span></div>
    </div>`).join('');
  box.querySelectorAll('[data-avin]').forEach(inp=>inp.addEventListener('change',()=>{
    const f=inp.files[0]; if(!f) return; const i=+inp.dataset.avin;
    const img=new Image(); img.onload=()=>{
      // square crop from the center, 480px (shown large in the players scene)
      const c=document.createElement('canvas'); c.width=c.height=480; const sz=Math.min(img.width,img.height);
      c.getContext('2d').drawImage(img,(img.width-sz)/2,(img.height-sz)/2,sz,sz,0,0,480,480);
      S.players[i].avatar=c.toDataURL('image/jpeg',0.85); remember('pic',S.players[i].name,S.players[i].avatar); save(); inp.value=''; };
    img.src=URL.createObjectURL(f);
  }));
  box.querySelectorAll('[data-pk]').forEach(el=>{
    el.addEventListener('input',()=>{ const p=S.players[+el.dataset.i]; const k=el.dataset.pk;
      p[k] = k==='best' ? clamp(+el.value||0,0,100) : el.value;
      if(k==='best'){ p.bestT=elapsed(); p.bestAt=Date.now(); }
      if(k==='team'){ clearPlayer(p); applySheet(); }
      save(); });
  });
  box.querySelectorAll('input[id^=pc]').forEach(el=>el.addEventListener('keydown',e=>{
    if(e.key==='Enter' && el.value!==''){ act.death(+el.id.slice(2), +el.value); el.value=''; }
  }));
  app.querySelector('#liveT').addEventListener('change',()=>act.liveTable());
  app.querySelector('[data-k=sheetUrl]').addEventListener('change',()=>loadSheet());
  app.querySelectorAll('[data-team]').forEach(el=>picker(el,v=>setTeam(el.dataset.team,v)));
  app.querySelectorAll('[data-player]').forEach(el=>picker(el,v=>setPlayer(+el.dataset.player,v)));
  showScenes(); setInterval(showScenes,1000);
  loadSheet(); setInterval(loadSheet, 60000);
  let wait; app.querySelectorAll('[data-k="level.name"],[data-k="level.id"],[data-k="level.pic"]').forEach(el=>el.addEventListener('input',()=>{ clearTimeout(wait); wait=setTimeout(()=>findLevel(el.dataset.k==='level.name'),600); }));
  ['id','aredl','creator'].forEach(f=>app.querySelector(`[data-k="level.${f}"]`).addEventListener('input',()=>{ S.level.hand={...S.level.hand,[f]:norm(S.level.name)}; }));
  aredlList().then(l=>{ app.querySelector('#levels').innerHTML=l.map(x=>`<option value="${esc(x.name)}">`).join(''); });
  if(S.level.name && !S.level.img) findLevel(true);
}

/* ---------- stream start ----------
   Saved on its own (not in the match), so "Reset whole match" keeps it. The scenes read it in js/scene.js. */
const START_KEY='gdleague-start', HOUR=3600000;
const startTime = () => { try{ const t=+localStorage.getItem(START_KEY); return t>Date.now()-6*HOUR ? t : 0; }catch(e){ return 0; } };   // one from the last stream doesn't count
function setStart(t){
  try{ t ? localStorage.setItem(START_KEY,String(t)) : localStorage.removeItem(START_KEY); }catch(e){}
  document.querySelector('#stTime').value=''; document.querySelector('#stTime').style.borderColor=''; showStart();
}
// "19:30", "19.30", "1930" or "19" -> the next time it is 19:30 (if that was less than an hour ago: that one)
function typedStart(){
  const el=document.querySelector('#stTime'), m=/^(\d{1,2})(?:\s*[:.h ]\s*(\d{2}))?$/.exec(el.value.trim()) || /^(\d{1,2})(\d{2})$/.exec(el.value.trim());
  if(!m || +m[1]>23 || +(m[2]||0)>59){ el.style.borderColor='var(--red)'; el.focus(); return; }
  const d=new Date(); d.setHours(+m[1],+(m[2]||0),0,0);
  if(d-Date.now()<-HOUR) d.setDate(d.getDate()+1); else if(d-Date.now()>23*HOUR) d.setDate(d.getDate()-1);
  setStart(d.getTime());
}
function showStart(){
  const t=startTime(), s=Math.ceil((t-Date.now())/1000), p=n=>String(n).padStart(2,'0');
  let h='No start time set. The scenes show “Starting soon”.';
  if(t){ const d=new Date(t), day=d.toDateString()===new Date().toDateString()?'':d>new Date()?'tomorrow ':'yesterday ';
    h=`Start ${day}<b>${p(d.getHours())}:${p(d.getMinutes())}${d.getSeconds()?':'+p(d.getSeconds()):''}</b> · `+(s>0?`<b>${s>=3600?Math.floor(s/3600)+':'+p(Math.floor(s/60)%60):Math.floor(s/60)}:${p(s%60)}</b> left`:'starting now'); }
  document.querySelectorAll('[data-a=startAdd],[data-a=startClear]').forEach(x=>x.disabled=!t);
  const el=document.querySelector('#stInfo'); if(el.dataset.h!==h){ el.dataset.h=h; el.innerHTML=h; }
}

/* ---------- level data and picture ----------
   Name -> GD level ID and place: AREDL API. If it can't be reached: the old AREDL files on GitHub (ID and video, state of May 2025).
   ID -> picture: Level Thumbnails (the server of the GD mod), otherwise the preview picture of the verification video.
   Own pictures win: a link in the control panel or levels/<name>.jpg/.png/.webp in the project. */
const AREDL_API = 'https://api.aredl.net/v2/api/aredl/levels', AREDL_OLD = 'https://raw.githubusercontent.com/All-Rated-Extreme-Demon-List/AREDL/main/data/';
const getJSON = async (url, ms=8000) => { const c=new AbortController(), t=setTimeout(()=>c.abort(),ms); try{ const r=await fetch(url,{signal:c.signal}); if(!r.ok) throw new Error('HTTP '+r.status); return await r.json(); } finally{ clearTimeout(t); } };
let aredlCache;
function aredlList(){   // [{id, name, place}], place '' for legacy levels; empty list if the API can't be reached
  return aredlCache ||= getJSON(AREDL_API).then(l=>(Array.isArray(l)?l:l.data||[]).filter(x=>x&&x.name&&x.level_id)
    .map(x=>({id:x.level_id,name:String(x.name),place:String(x.status||'').toLowerCase()==='legacy'||x.legacy===true?'':x.position||''}))).catch(()=>{ aredlCache=null; return []; });
}
async function aredlFind(name, id){
  const list=await aredlList(), hits=list.filter(x=>id ? String(x.id)===String(id) : norm(x.name)===norm(name));
  if(hits.length){
    const hit=hits.sort((a,b)=>(a.place||1e9)-(b.place||1e9))[0], out={...hit,src:'AREDL'};
    try{ const d=await getJSON(`${AREDL_API}/${hit.id}`), who=d.publisher||{}, v=(d.verifications||[])[0]||{};
      out.creator=who.global_name||who.username||''; out.video=v.video_url||''; }catch(e){ /* the list is enough */ }
    return out;
  }
  if(!name) return null;
  try{
    const file=norm(name).replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,''), d=await getJSON(AREDL_OLD+encodeURIComponent(file)+'.json');
    return {id:d.id||'',name:d.name,place:'',creator:isNaN(d.author)?d.author:'',video:d.verification||'',src:list.length?'old AREDL data':'old AREDL data (API not reachable)'};
  }catch(e){ return null; }
}
const loads = (src, minWidth) => new Promise(ok=>{ const i=new Image(); i.onload=()=>ok(i.naturalWidth>=minWidth); i.onerror=()=>ok(false); i.src=src; });
async function levelPicture(L){
  const yt=(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/.exec(L.video||'')||[])[1], k=slug(L.name);
  const list=[...(L.pic?[[L.pic,'your link']]:[]), ...(k?['jpg','png','webp'].map(t=>[`levels/${k}.${t}`,'levels folder']):[]),
    ...(/^\d+$/.test(L.id)?[[`https://levelthumbs.prevter.me/thumbnail/${L.id}/high`,'Level Thumbnails']]:[]),
    ...(yt?[['maxresdefault',1000],['hqdefault',400]].map(([q,w])=>[`https://i.ytimg.com/vi/${yt}/${q}.jpg`,'verification video',w]):[])];
  for(const [src,from,w] of list) if(await loads(src,w||200)) return {src,from};
  return null;
}
let levelJob=0, levelInfo='';
async function findLevel(byName){
  const job=++levelJob, L=S.level, name=L.name.trim();
  levelInfo = name||L.id||L.pic ? 'Searching …' : ''; syncControl();
  let hit=null;
  if(byName ? name : L.id) hit = await aredlFind(byName?name:'', byName?'':L.id.trim());
  if(job!==levelJob || S.level!==L && S.level.name!==L.name) return;        // something newer was typed in the meantime
  const M=S.level, found={id:String(hit?.id||''),aredl:String(hit?.place||''),creator:hit?.creator||''};
  if(!byName && hit && !M.name) M.name=hit.name;
  // values typed in by hand for this level stay, everything else belongs to an earlier level
  for(const f of ['id','aredl','creator']) if(!(M[f] && M.hand?.[f]===norm(M.name)) && (byName||f!=='id')) M[f]=found[f];
  M.video=hit?.video||'';
  const pic=await levelPicture(M);
  if(job!==levelJob) return;
  S.level.img=pic?pic.src:'';
  levelInfo=[hit?`Found on ${hit.src}`:name?'Not found on AREDL':'', pic?`picture: ${pic.from}`:(name?'no picture (reveal works without one)':'')].filter(Boolean).join(' · ');
  save();
}

/* Roster tab -> [{team, slot, player, country, hardest}] */
function rosterRows(rows){
  // Google's export blanks the labels of number columns ("Slot"), so look for the text columns and use the fixed order for the rest
  const H=headerOf(rows,['team','player']); if(!H) return [];
  const c={team:idx(H.h,'team'),slot:idx(H.h,'slot'),player:idx(H.h,'player'),country:idx(H.h,'country'),hardest:idx(H.h,'hardest')};
  const off={team:-2,slot:-1,country:1,hardest:2}; for(const k in off) if(c[k]<0 && c.player+off[k]>=0) c[k]=c.player+off[k];
  return rows.slice(H.i+1).map(r=>{ const o={}; for(const k in c) o[k]=c[k]>=0?String(r[c[k]]??'').trim():''; return o; }).filter(x=>x.team&&x.player);
}
/* Country and hardest of a player from the sheet. Values typed in by hand are left alone. */
function fromRoster(p){
  const is=r=>norm(r.player)===norm(p.name), list=S.roster||[];
  const r=list.find(r=>is(r) && norm(r.team)===norm(S.teams[p.team].name)) || list.find(is) || {}, old=p.sheet||{};
  for(const k of ['country','hardest']) if(!p[k] || p[k]===old[k]) p[k]=r[k]||'';
  p.sheet={country:r.country||'',hardest:r.hardest||''};
}

/* The control panel loads the sheet (every division and the Roster tab) and shares what the match needs with the overlay.
   The last copy is kept, so the lists are there right away and also when Google can't be reached. */
let sheetData=null;                                // {divs:[{name, ms:[matches]}], roster:[{team,slot,player,country,hardest}]}
try{ sheetData=JSON.parse(localStorage.getItem('gdleague-sheet')); }catch(e){}
async function loadSheet(){
  if(!S.sheetUrl){ sheetData=null; S.matches=null; S.division=''; S.sheetStatus=''; save(); return; }
  const cfg=typeof CONFIG !== 'undefined' ? CONFIG : {}, divs=[]; let err=null;
  for(const d of cfg.divisions || [{name:'',tab:'Schedule'}]){ try{ divs.push({name:d.name, ms:parseSchedule(await loadTabRows(S.sheetUrl,d.tab))}); }catch(e){ err=e; } }
  let roster=sheetData?.roster||[];
  try{ roster=rosterRows(await loadTabRows(S.sheetUrl,cfg.rosterTab||'Roster')); }catch(e){ /* keep the last one */ }
  if(!divs.length) S.sheetStatus='err:'+((err&&err.message)||'could not load');
  else {
    sheetData={divs,roster}; try{ localStorage.setItem('gdleague-sheet',JSON.stringify(sheetData)); }catch(e){}
    applySheet();
    S.sheetStatus=`ok:${S.division?S.division+' · ':''}${S.matches.length} matches · `+new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  }
  save();
}
// Division, schedule and players for the two teams on stream. The division is the one in which they play each other.
function applySheet(){
  if(!sheetData?.divs?.length) return;
  const a=norm(S.teams.A.name), b=norm(S.teams.B.name), has=(d,...n)=>n.every(x=>d.ms.some(m=>norm(m.t1)===x||norm(m.t2)===x));
  const d=sheetData.divs.find(d=>has(d,a,b)) || sheetData.divs.find(d=>has(d,a)||has(d,b)) || sheetData.divs[0];
  S.matches=d.ms; S.division=d.name;
  S.roster=sheetData.roster.filter(r=>[a,b].includes(norm(r.team)));
  S.players.forEach(p=>{                             // "Player 1" … are placeholders: take the first free player of the team
    if(/^Player \d$/.test(p.name)){ const free=S.roster.find(r=>norm(r.team)===norm(S.teams[p.team].name) && !S.players.some(q=>norm(q.name)===norm(r.player)));
      if(free){ p.name=free.player; p.avatar=recall('pic',p.name)||''; } }
    fromRoster(p); });
}

// Address of another page of this project, written the same way as the current one (with or without .html)
function pageUrl(f){ return location.href.split(/[?#]/)[0].replace(/[^/]*$/,'')+f+(/\.html$/.test(location.pathname)?'.html':''); }

/* ---------- choosing teams and players ----------
   Tag, colour and logo of a team and the uploaded picture of a player are remembered by name and come back with them. */
const memKey=(kind,name)=>`gdleague-${kind}-${slug(name)}`;
function remember(kind,name,v){ try{ v ? localStorage.setItem(memKey(kind,name),JSON.stringify(v)) : localStorage.removeItem(memKey(kind,name)); }catch(e){} }
function recall(kind,name){ try{ return JSON.parse(localStorage.getItem(memKey(kind,name))); }catch(e){ return null; } }
function tagOf(name){ const w=name.replace(/['’`´]/g,'').split(/\s+/).filter(Boolean); return (w.length>1 ? w.map(x=>x[0]).join('').slice(0,3) : (w[0]||'').slice(0,4)).toUpperCase(); }
function clearPlayer(p){ Object.assign(p,{name:`Player ${S.players.indexOf(p)+1}`,avatar:'',country:'',hardest:'',sheet:null}); }

function setTeam(t, name){
  const T=S.teams[t], o=S.teams[t==='A'?'B':'A']; if(norm(name)===norm(T.name)) return;
  remember('team',T.name,{tag:T.tag,color:T.color,logo:T.logo});
  const m=recall('team',name)||{};
  Object.assign(T,{name,tag:m.tag||tagOf(name),logo:m.logo||'',color:[m.color,DEFAULT.teams[t].color].find(c=>c&&c!==o.color)||T.color});
  S.players.filter(p=>p.team===t).forEach(clearPlayer);
  applySheet(); save(); loadSheet();
}
function setPlayer(i, name){
  const p=S.players[i], q=S.players.find(x=>x!==p && norm(x.name)===norm(name)); if(norm(name)===norm(p.name)) return;
  if(q) for(const k of ['name','avatar','country','hardest','sheet']) [p[k],q[k]]=[q[k],p[k]];      // already in another window: swap the two
  else { clearPlayer(p); p.name=name; p.avatar=recall('pic',name)||''; fromRoster(p); }
  save();
}

// A list with "Other …" at the end, which turns it into a text field
const OTHER='__other__';
function picker(el, choose){
  const inp=el.nextElementSibling, close=()=>{ inp.hidden=true; el.hidden=false; syncControl(); };
  el.addEventListener('change',()=>{
    if(el.value===OTHER){ el.hidden=true; inp.hidden=false; inp.value=''; inp.focus(); return; }
    const v=el.value; el.blur(); choose(v); });
  inp.addEventListener('keydown',e=>{ if(e.key==='Enter') inp.blur(); if(e.key==='Escape'){ inp.value=''; inp.blur(); } });
  inp.addEventListener('blur',()=>{ const v=inp.value.trim(); close(); if(v) choose(v); });
}
// groups: [[label, [names]]]; only rebuilt when something changed, so an open list doesn't close
function fillPicker(el, groups, value, off=''){
  const known=groups.some(g=>g[1].some(n=>norm(n)===norm(value))), opt=n=>`<option value="${esc(n)}"${norm(n)===norm(off)&&off?' disabled':''}>${esc(n)}</option>`;
  const html=(known?'':opt(value))+groups.filter(g=>g[1].length).map(([l,ns])=>l?`<optgroup label="${esc(l)}">${ns.map(opt).join('')}</optgroup>`:ns.map(opt).join('')).join('')+`<option value="${OTHER}">Other …</option>`;
  if(el.dataset.h!==html){ el.dataset.h=html; el.innerHTML=html; }
  el.value=[...el.options].find(o=>norm(o.value)===norm(value))?.value ?? value;
}
function teamGroups(){
  const seen=new Set(), take=names=>[...new Set(names)].filter(n=>n && !seen.has(norm(n)) && seen.add(norm(n))).sort((a,b)=>a.localeCompare(b));
  if(!sheetData) return [];
  return [...sheetData.divs.map(d=>[d.name,take(d.ms.flatMap(m=>[m.t1,m.t2]))]), ['Only in the roster',take(sheetData.roster.map(r=>r.team))]];
}

/* ---------- which scenes are open ----------
   Every scene leaves a sign of life in the browser storage (js/scene.js, for the match scene at the end of this file).
   The storage only reaches pages in the same browser and from the same address. */
const alive = k => { try{ return Date.now()-(+localStorage.getItem('gdleague-on-'+k)||0) < 70000; }catch(e){ return false; } };   // browsers slow hidden tabs down to one sign a minute
function reloadScenes(){ try{ localStorage.setItem('gdleague-reload',String(Date.now())); }catch(e){} }
function showScenes(){
  const off=SCENES.filter(([k])=>!alive(k));
  document.querySelectorAll('[data-scene]').forEach(x=>x.classList.toggle('on',!off.some(([k])=>k===x.dataset.scene)));
  const h = !off.length ? '' : `Grey scenes don’t follow this panel. Refresh them in OBS (Properties → Refresh cache of current page). They must run in the same OBS or browser as this panel and use the address <b>${esc(location.host||'of this file')}</b>.`;
  const el=document.querySelector('#sceneHelp'); if(el.dataset.h!==h){ el.dataset.h=h; el.innerHTML=h; }
}

function syncControl(){
  const app=document.getElementById('app');
  app.querySelectorAll('[data-k]').forEach(el=>{
    if(el===document.activeElement) return;
    el.value=el.dataset.k.split('.').reduce((o,k)=>o[k],S);
  });
  ['A','B'].forEach(t=>{
    app.querySelector('#c'+t).textContent=total(t);
    const lb=app.querySelector(`[data-logo="${t}"]`); const lg=teamLogo(t); lb.style.backgroundImage=lg?`url(${lg})`:'';
  });
  const rk=ranking();
  S.players.forEach((p,i)=>{
    const row=app.querySelector(`[data-pl="${i}"]`); row.style.setProperty('--tc',tc(p.team));
    row.querySelectorAll('[data-pk]').forEach(el=>{ if(el!==document.activeElement) el.value=p[el.dataset.pk]??''; });
    fillPicker(row.querySelector('[data-player]'),[['',(S.roster||[]).filter(r=>norm(r.team)===norm(S.teams[p.team].name)).map(r=>r.player)]],p.name);
    const sel=row.querySelector('[data-pk=team]'); sel.options[0].text=S.teams.A.tag; sel.options[1].text=S.teams.B.tag;
    const ab=row.querySelector('.avbtn'), pic=p.avatar||logoOf(p.name,'players'); ab.style.backgroundImage=pic?`url(${pic})`:''; ab.classList.toggle('has',!!pic);
    row.querySelector('[data-a=avdel]').style.display=p.avatar?'':'none';
    const me=rk.find(x=>x.i===i); row.querySelector('.rkc').textContent= me.rank==='–' ? 'no progress yet' : `${p.done?'beaten at '+mmss(p.bestT)+' · ':''}currently ${ord(me.rank)} · +${me.pts}`;
  });
  const pts=roundPts(rk), A=S.teams.A, B=S.teams.B;
  const allDone = timeLeft()<=0 || beaten();
  app.querySelectorAll('[data-a=complete]').forEach(b=>{ const p=S.players[+b.dataset.i]; b.textContent=p.done?'Undo beaten':'Beaten ✓'; b.disabled=S.roundOver||(beaten()&&!p.done); });
  const groups=teamGroups(); ['A','B'].forEach(t=>fillPicker(app.querySelector(`[data-team="${t}"]`),groups,S.teams[t].name,S.teams[t==='A'?'B':'A'].name));
  const tb=app.querySelector('#bTimer'); tb.textContent=S.timer.end?'Pause (P)':'Start (P)'; tb.classList.toggle('on',!!S.timer.end);
  app.querySelector('#status').innerHTML =
    `Round <b>${S.round}/${S.rounds}</b> · ${S.roundOver?'<b>scored</b>':'running'} · Live: <b>${A.tag} ${pts.A} – ${pts.B} ${B.tag}</b><br>`+
    (S.results.length? S.results.map((r,k)=>`R${k+1} (${esc(r.level)}): ${A.tag} ${r.A} – ${r.B} ${B.tag}`).join(' · ') : 'No round scored yet') +
    (!S.roundOver && allDone ? '<br><b style="color:var(--gold)">→ check the best % of the others, then score the round</b>' : '');
  app.querySelector('#bEnd').disabled = S.roundOver;
  app.querySelector('#bNext').disabled = !S.roundOver || S.results.length>=S.rounds;
  const rv=app.querySelector('#bReveal'); rv.textContent = S.level.revealed?'Hide level':'Reveal level';
  app.querySelector('#lvImg').style.backgroundImage=S.level.img?`url("${S.level.img}")`:''; app.querySelector('#lvInfo').textContent=levelInfo;
  app.querySelector('#bBoard').classList.toggle('on',S.board);
  ['race','standings','matchday','off'].forEach(v=>app.querySelector('#sv-'+v).classList.toggle('on',S.side===v));
  app.querySelector('#liveT').checked=S.liveInTable;
  const ss=app.querySelector('#sheetStatus'), st=S.sheetStatus||'', cm=thisMatch();
  ss.innerHTML = !S.sheetUrl ? 'No sheet linked.' : st.startsWith('ok:') ? `Loaded <b>${esc(st.slice(3))}</b>` :
    st.startsWith('err:') ? (IN_PREVIEW ? 'This preview can’t load data from Google – it works in OBS.' : `Could not load the sheet (${esc(st.slice(4))})${S.matches?' – showing the last loaded data':''}.`) : 'Loading…';
  if(S.matches && !cm) ss.innerHTML += `<br>“${esc(S.teams.A.name)}” vs “${esc(S.teams.B.name)}” is not in the schedule.`;
  else if(cm) ss.innerHTML += `<br>This match: match day ${esc(cm.day)}.`;
}

// The match scene tells the panel that it is open, and reloads when the panel asks for it
if(MODE==='overlay'){
  const born=Date.now(), sign=()=>{ try{ localStorage.setItem('gdleague-on-match',String(Date.now())); if(+localStorage.getItem('gdleague-reload')>born) location.reload(); }catch(e){} };
  sign(); setInterval(sign,2000); addEventListener('pagehide',()=>{ try{ localStorage.removeItem('gdleague-on-match'); }catch(e){} });
}
window.GDL = { act, get state(){ return S; }, save, timeLeft };   // for scripts that drive the overlay from outside
render();
tick();
document.documentElement.dataset.ready='1';        // the panel is there: overlay.html shows no loading or error text any more
document.fonts && document.fonts.ready.then(()=>render());
