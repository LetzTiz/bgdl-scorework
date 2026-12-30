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
  level: {name:'', creator:'', aredl:'', diff:'', id:'', pic:'', img:'', video:'', revealed:false, at:0},   // id = GD level ID, pic = own picture link, img = picture that was found
  players: [
    {name:'Player 1', team:'A', cur:0, best:0, bestT:0, done:false, country:'', hardest:''},
    {name:'Player 2', team:'A', cur:0, best:0, bestT:0, done:false, country:'', hardest:''},
    {name:'Player 3', team:'B', cur:0, best:0, bestT:0, done:false, country:'', hardest:''},
    {name:'Player 4', team:'B', cur:0, best:0, bestT:0, done:false, country:'', hardest:''}
  ],
  board: false,
  side: 'off',            // sidebar that slides in on the right: standings | matchday | prices | level | versus | hardest | top | off
  sideSecs: 12,           // it leaves again after this many seconds (0 = stays)
  sideUntil: 0,
  started: false,         // the round has started (Start was pressed)
  tech: 0,                // technical break since (ms timestamp), 0 = none
  waitScreen: true,       // waiting screen instead of the game windows until the round starts
  replay: true,           // slow-motion replay after "Level beaten" (needs obs/replay.lua)
  countIn: true,          // 3-2-1-GO when a round starts
  normalLogos: {},        // teams that use the normal logo instead of the one cut out for the stream {slug: 1}
  roster: [],             // players of both teams from the Roster tab
  lineups: {},            // the lineups that have been taken over from the schedule (applyLineups)
  facts: {},              // places of the players' hardest levels on AREDL, for the sidebar (findFacts)
  sheetUrl: (typeof CONFIG !== 'undefined' && CONFIG.sheetUrl) || '',
  matches: null, division: '', sheetStatus: '', liveInTable: true,
  events: []
};

/* ---------- state + sync ---------- */
const SCENES = [['starting','Starting'],['casters','Casters'],['players','Players'],['match','Match']];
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
   uploaded in the control panel, otherwise one of the two files, chosen per team in the control panel (S.normalLogos):
   logos/stream/<team>.png (cut out, only for the stream) or logos/<team>.png/.webp/… (same as on the standings page).
   If there is only one of them, that one. */
const LOGOS = {};   // folder/name -> working link, '' while searching, null if there is none
const slug = n => norm(n).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/['’`´]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
function pictureOf(name, dir){
  if(!slug(name)) return null;
  const k = dir+'/'+slug(name);
  if(LOGOS[k]===undefined){
    LOGOS[k]='';
    // "S.A.Y.O Kings": first s-a-y-o-kings, then sayo-kings (same as on the standings page)
    const names=[...new Set([slug(name),slug(String(name).replace(/\./g,''))])], types=dir==='logos/stream'?['png']:['png','webp','gif','jpg','jpeg','svg'];
    const files=names.flatMap(n=>types.map(t=>`${dir}/${n}.${t}`));
    const next = i => { if(i>=files.length){ LOGOS[k]=null; return render(); } const img=new Image(), src=files[i];
      img.onload=()=>{ LOGOS[k]=src; render(); }; img.onerror=()=>next(i+1); img.src=src; };
    next(0);
  }
  return LOGOS[k];
}
const usesNormal = name => !!S.normalLogos[slug(name)];
function logoOf(name){
  const [first,second]=usesNormal(name)?['logos','logos/stream']:['logos/stream','logos'], src=pictureOf(name,first);
  return (src===null ? pictureOf(name,second) : src) || '';
}
const teamLogo = t => S.teams[t].logo || logoOf(S.teams[t].name);
const logoImg = (src, cls) => src ? `<img class="${cls||'logo'}" src="${src}" alt="">` : '';
// how bright a colour is, 0 (black) to 1 (white)
function brightness(hex){ const n=parseInt(String(hex).replace('#',''),16)||0; const [r,g,b]=[n>>16&255,n>>8&255,n&255].map(v=>{v/=255; return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}); return .2126*r+.7152*g+.0722*b; }
// black or white text, whichever reads better on a team colour
const onColor = hex => brightness(hex)>.3 ? '#1a0702' : '#fff';
const teamVars = t => `--tc:${tc(t)};--on:${onColor(tc(t))}`;

/* ---------- player pictures ----------
   uploaded in the control panel, otherwise players/<name>.png/.webp/…, otherwise the player's own cube from Geometry Dash
   (js/gd-icon.js, from the icon code of the player) */
function gdIcon(p){
  const src=IN_PREVIEW?'':GDIcon.url(p.icon), k='gd/'+src; if(!src) return null;
  if(LOGOS[k]===undefined){ LOGOS[k]=''; const img=new Image(); img.onload=()=>{ LOGOS[k]=src; render(); }; img.onerror=()=>{ LOGOS[k]=null; setTimeout(()=>{ delete LOGOS[k]; render(); },6e4); render(); }; img.src=src; }
  return LOGOS[k];
}
function pictureFor(p){                             // {src, gd: it is the cube}
  if(p.avatar) return {src:p.avatar};
  const own=pictureOf(p.name,'players'); if(own || own==='') return {src:own};
  return {src:gdIcon(p)||'', gd:true};
}
function avatar(p, cls){
  const ini = esc((p.name||'?').replace(/[^A-Za-z0-9ÄÖÜäöü]/g,' ').trim().split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase()||'?');
  const {src,gd} = pictureFor(p);
  return src ? `<img class="av ${gd?'gd':''} ${cls||''}" src="${src}" alt="" ${gd?`style="background-color:color-mix(in srgb, ${tc(p.team)} 45%, #1a0702)"`:''}>` : `<div class="av ini ${cls||''}" style="background:${tc(p.team)};color:${onColor(tc(p.team))}">${ini}</div>`;
}
/* ---------- timer ---------- */
// while 3-2-1-GO runs, the end is a few seconds later, so the clock stays at the full time until GO
const timeLeft = () => S.timer.end ? clamp((S.timer.end-Date.now())/1000,0,S.timer.left) : S.timer.left;
const counting = () => S.timer.end && S.timer.end-Date.now()>S.timer.left*1000;
const elapsed = () => S.minutes*60 - timeLeft();
const ROUND = { key:()=>Music.keyOf(S.level), at:()=>S.timer.end && !counting() && timeLeft()>0 && !S.roundOver ? Math.max(0,elapsed()) : null };   // for the song of the level
const mmss = sec => { sec=Math.max(0,sec); return Math.floor(sec/60)+':'+String(Math.floor(sec%60)).padStart(2,'0'); };
const clockText = () => mmss(Math.ceil(timeLeft()));
const digits = t => t.replace(/\d/g,'<i>$&</i>');     // every digit in a box of the same width
const clockClass = () => 'clock' + (timeLeft()<=0?' over':timeLeft()<=60?' low':'') + (S.timer.end?'':' stopped');

// runs four times a second and exactly when a second is over; only touches the clock, not the whole picture
let wasHeld=false;
const techText = () => S.tech ? `End break (${mmss((Date.now()-S.tech)/1000)})` : 'Technical break';      // the panel counts how long it has been
function tick(){
  if(MODE==='control' && S.tech){ const b=document.querySelector('#bTech'), t=techText(); if(b && b.textContent!==t) b.textContent=t; }
  document.querySelectorAll('.clock').forEach(e=>{ const t=clockText(), c=clockClass();
    if(e.textContent!==t) e.innerHTML=digits(t); if(e.className!==c) e.className=c; });
  if(wasHeld && !scoreHeld()) render();               // the result has gone: now the scoreboard counts up
  wasHeld=scoreHeld();
  if(S.side!=='off' && S.sideUntil && Date.now()>S.sideUntil){ S.side='off'; render(); }
  if(MODE==='control' && S.timer.end && timeLeft()<=0) act.timeUp();
  if(MODE==='overlay') lastSeconds();
  setTimeout(tick, S.timer.end && !counting() ? Math.min(250, (timeLeft()%1)*1000+2) : 100);
}

/* The last minute is announced, the last ten seconds are counted in the middle of the screen */
let leftBefore=Infinity;
function lastSeconds(){
  const left=timeLeft(), run=S.timer.end && !counting() && left>0, n=Math.ceil(left), fx=document.querySelector('#app .fx');
  if(run && leftBefore>60 && left<=60 && leftBefore<62) showEvent({kind:'drop',cls:'red',text:'Final minute'});
  leftBefore = run ? left : Infinity;
  document.body.classList.toggle('last10', !!run && n<=10);
  const el=document.querySelector('.last');
  if(!run || n>10){ el && el.remove(); return; }
  if(fx && el?.dataset.n!==String(n)){ el && el.remove(); fx.insertAdjacentHTML('beforeend',`<div class="last" data-n="${n}"><b>${n}</b></div>`); }
}

/* ---------- league data (Google Sheet, Schedule tab) ----------
   Loading a tab (loadTabRows, parseCSV, norm, lc) comes from js/sheet.js. */
function parseSchedule(rows){
  let H=null; for(let i=0;i<Math.min(rows.length,8);i++){ const h=rows[i].map(lc); if(h.some(x=>x.includes('team a'))&&h.some(x=>x.includes('team b'))){ H={i,h}; break; } }
  if(!H) throw new Error('no Team A / Team B columns in the Schedule tab');
  const idx=(...n)=>{ for(const k of n){ const j=H.h.findIndex(x=>x===k); if(j>=0) return j; } for(const k of n){ const j=H.h.findIndex(x=>x.includes(k)); if(j>=0) return j; } return -1; };
  const c={day:idx('match day'),a:idx('team a'),b:idx('team b'),pa:idx('points a'),pb:idx('points b'),pl:idx('played'),la:idx('players a'),lb:idx('players b')};
  const off={day:-2,b:1,pa:4,pb:5,pl:7}; for(const k in off) if(c[k]<0) c[k]=c.a+off[k];
  const num=v=>{ const t=String(v??'').trim().replace(',','.'); return t===''?null:(Number.isFinite(+t)?+t:null); };
  const who=(r,k)=>c[k]<0?[]:String(r[c[k]]??'').split(/[,;]/).map(n=>n.trim().replace(/^@/,'')).filter(Boolean);      // the lineup, entered with /lineup in Discord
  return rows.slice(H.i+1).map(r=>{
    const g=k=>(r[c[k]]??'').trim(); const s1=num(g('pa')), s2=num(g('pb')); const pl=lc(g('pl'));
    const has=s1!==null&&s2!==null, done=pl==='1'||pl==='true'||pl==='yes';
    return {day:g('day'),t1:g('a'),t2:g('b'),s1:has?s1:null,s2:has?s2:null,done:has&&done,live:has&&!done,la:who(r,'la'),lb:who(r,'lb')};
  }).filter(m=>m.t1&&m.t2);
}
function computeTable(matches, extra){
  const T=new Map(); const team=n=>{ if(!T.has(n)) T.set(n,{name:n,p:0,pts:0,pf:0,pa:0}); return T.get(n); };
  const add=m=>{ const a=team(m.t1),b=team(m.t2); a.p++;b.p++; a.pf+=m.s1;a.pa+=m.s2;b.pf+=m.s2;b.pa+=m.s1;
    if(m.s1>m.s2) a.pts+=3; else if(m.s2>m.s1) b.pts+=3; else { a.pts++; b.pts++; } };
  (matches||[]).forEach(m=>{ team(m.t1); team(m.t2); if(m.s1!==null && (m.done||m.live)) add(m); });
  if(extra) add(extra);
  const rows=[...T.values()]; rows.forEach(r=>r.diff=r.pf-r.pa);
  rows.sort((x,y)=>y.pts-x.pts||y.diff-x.diff||y.pf-x.pf||bySeed(S.seeds,x.name,y.name));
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

// price of a player in orbs from the Roster tab; the captain (slot 1) was not for sale
function bought(p){
  const r=(S.roster||[]).find(r=>norm(r.player)===norm(p.name)), d=String(r?.price??'').replace(/\D/g,''); if(!r || (!d && r.slot!=='1')) return {};
  return {price:+d||0, captain:r.slot==='1' && !+d};
}
/* ---------- more views of the sidebar ---------- */
// wins, draws and losses of a team, oldest first
const record = name => (S.matches||[]).filter(m=>m.done && (norm(m.t1)===norm(name)||norm(m.t2)===norm(name))).map(m=>{ const me=norm(m.t1)===norm(name)?m.s1-m.s2:m.s2-m.s1; return me>0?'W':me<0?'L':'D'; });
function levelFacts(){                               // the level of the round: AREDL and the Geometry Dash Demon Ladder
  const L=S.level, big=(label,v,unit)=>`<div class="ft"><small>${label}</small><b>${v}${unit?`<i>${unit}</i>`:''}</b></div>`;
  if(!L.revealed || !L.name) return '';
  return [L.aredl&&big('AREDL','#'+esc(L.aredl)), L.tier&&big('GDDL tier',(+L.tier).toFixed(1).replace(/\.0$/,'')), L.fun&&big('Enjoyment',Math.round(L.fun),'/100'),
    L.creator&&`<div class="ft"><small>Creator</small><b style="font-size:${fitSize(L.creator,64,270)}px">${esc(L.creator)}</b></div>`,
    L.tags&&L.tags.length&&`<div class="ft tags">${L.tags.slice(0,6).map(t=>`<span>${esc(t)}</span>`).join('')}</div>`].filter(Boolean).join('');
}
function versus(){                                   // both teams side by side, the better value in full colour
  const tb=leagueTable().cur, f=S.facts.teams||{}, T=['A','B'].map(t=>{ const n=S.teams[t].name, row=tb.find(r=>norm(r.name)===norm(n)), rec=record(n), c=k=>rec.filter(x=>x===k).length;
    return {t, row:row&&row.p?row:null, rec, wdl:[c('W'),c('D'),c('L')], ...f[t]}; });
  const both=k=>T.every(x=>x[k]), line=(label,a,b,better)=>`<div class="vs"><small>${label}</small>${T.map((x,i)=>`<b class="${better===i||better===2?'up':''}" style="${tmVars(x.t)};${signVars(x.t)}">${i?b:a}</b>`).join('')}</div>`;
  const less=(a,b)=>a===b?2:a<b?0:1, more=(a,b)=>a===b?2:a>b?0:1, form=r=>`<span class="form">${r.slice(-5).map(x=>`<i class="${x}">${x}</i>`).join('')}</span>`, [a,b]=T;
  const rows=[ both('row')&&line('Place',a.row.rank,b.row.rank,less(a.row.rank,b.row.rank)), both('row')&&line('Points',a.row.pts,b.row.pts,more(a.row.pts,b.row.pts)),
    T.some(x=>x.rec.length)&&line('Won – drawn – lost',a.wdl.join('–'),b.wdl.join('–'),more(a.wdl[0],b.wdl[0])), T.some(x=>x.rec.length>1)&&line('Last matches',form(a.rec),form(b.rec),2),
    both('best')&&line('Hardest level','#'+a.best.rank,'#'+b.best.rank,less(a.best.rank,b.best.rank)), both('avg')&&line('Average hardest','#'+a.avg,'#'+b.avg,less(a.avg,b.avg)),
    T.some(x=>x.spent)&&line('Orbs spent',a.spent||0,b.spent||0,2) ].filter(Boolean).slice(0,6);
  return rows.length?`<div class="heads2">${T.map(x=>`<span>${logoImg(teamLogo(x.t))}</span>`).join('')}</div>`+rows.join(''):'';
}
function hardestList(){                              // the hardest level of each player in this match, the hardest on top
  const f=S.facts.players||{}; return S.players.map((p,i)=>({p,i,...(f[norm(p.name)]||{lv:p.hardest})})).filter(x=>x.lv).sort((a,b)=>(a.rank||1e9)-(b.rank||1e9)||a.i-b.i)
    .map(x=>`<div class="pr" style="${tmVars(x.p.team)};${signVars(x.p.team)}"><b style="font-size:${fitSize(x.p.name,34,270)}px">${esc(x.p.name)}</b><em style="font-size:${fitSize(x.lv,54,285)}px">${esc(x.lv)}</em>${x.rank?`<strong>#${x.rank}</strong>`:''}</div>`).join('');
}
function topList(){                                  // the hardest levels that players of the league have beaten
  return (S.facts.top||[]).map(x=>{ const sd=teamSide(x.team); return `<div class="tp ${sd?'hot':''}" style="${sd?teamVars(sd):''}"><strong>#${x.rank}</strong><span><b style="font-size:${fitSize(x.lv,32,190)}px">${esc(x.lv)}</b><small style="font-size:${fitSize(x.player,24,190)}px">${esc(x.player)}</small></span></div>`; }).join('');
}
const VIEWS = { level:['This level','ftl',levelFacts,'Reveal the level first'], versus:['Head to head','vsl',versus,'No sheet data yet'], hardest:['Hardest level','prices hl',hardestList,'No sheet data yet'], top:['Top demons','tpl',topList,'No sheet data yet'] };
let lastSide='standings';   // so the sidebar keeps its content while it slides out
function sideHTML(){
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
  } else if(VIEWS[v]){
    const [title,cls,html,none]=VIEWS[v], h=html(); head=`<b>${title}</b>${v==='top'&&S.division?`<small>${esc(S.division)}</small>`:''}`; body=h?`<div class="${cls}">${h}</div>`:`<p class="none">${none}</p>`;
  } else {                                          // what the players cost in the auction, the most expensive one on top
    const list=S.players.map((p,i)=>({p,i,...bought(p)})).filter(x=>x.price!==undefined).sort((a,b)=>b.price-a.price||a.i-b.i);
    head=`<b>Auction price</b>`;
    body = !list.length ? `<p class="none">No prices in the sheet yet</p>` : `<div class="prices">`+list.map(x=>`<div class="pr ${x.p.team==='A'?'a':'b'}" style="${tmVars(x.p.team)};${signVars(x.p.team)}">
      <b style="font-size:${fitSize(x.p.name,44,280)}px">${esc(x.p.name)}</b>${x.price?`<strong>${x.price}<small>orbs</small></strong>`:`<strong class="w">${x.captain?'Captain':'Free'}</strong>`}</div>`).join('')+`</div>`;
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
// the team's logo large and pale behind its name in the scoreboard; the lighter the colour, the darker it is mixed, so the white name stays readable
const bigLogo = t => `<div class="big">${logoImg(teamLogo(t))}</div>`;
const tmVars = t => `--c:${tc(t)};--k:${Math.round(82-34*brightness(tc(t)))}%`;
const shownScore = t => scoreHeld() ? S.score[t] : total(t);
/* Sign beside each game window: place, name, best run. It turns into the team colour from the bottom up to the place, as far as the
   player got. It is drawn twice, dark and in colour, and the coloured one is cut off at the best run: so the writing turns with it. */
const signVars = t => { const c=tc(t), b=brightness(c), dark=b<.16;      // --v fill, --w writing on it, --u writing on the dark part. Nearly black would not show on the dark sign
  return `--v:${b<.03?`color-mix(in srgb, ${c} 65%, #fff)`:c};--w:${dark?'#fff':'#1a0702'};--u:color-mix(in srgb, ${c} ${dark?40:80}%, #fff)`; };
function signHTML(p, me){
  const text = `<div class="nm"><b class="${/_/.test(p.name)?'us':''}" style="font-size:${fitSize(p.name,56,360)}px">${esc(p.name)}</b></div><div class="pc">${p.done?`<b style="font-size:${fitSize(mmss(p.bestT),46,72)}px">${mmss(p.bestT)}</b>`:`<b>${p.best}</b><small>%</small>`}</div>`;
  return `<div class="sign"><div class="place">${String(ord(me.rank)).replace(/(\d)(\w+)/,'$1<small>$2</small>')}</div><div class="lay">${text}</div><div class="lay full" style="--n:${p.done?1:p.best/100}">${text}</div></div>`;
}
/* Points if the round ended now: both teams push the slanted edge with running arrows, the team that is ahead pushes harder.
   The delay keeps the arrows running where they were when the picture is redrawn. */
function tugHTML(live){
  const half = (t,c) => `<div class="half ${c}" style="${signVars(t)}"><i style="animation-delay:-${Date.now()%1600}ms"></i></div>`, tab = (t,c) => `<b class="${c}" style="${signVars(t)}">${live[t]}</b>`;
  return `<div class="tug ${live.A>live.B?'la':live.B>live.A?'lb':''}" style="--x:${clamp(50+(live.A-live.B)*4,14,86)}%">${half('B','b')}${half('A','a')}<u></u>${tab('A','ta')}${tab('B','tb')}</div>`;
}
// wide names: smaller, until they fit between the place and the number
function fitNames(root){ root.querySelectorAll('.nm b').forEach(e=>{ const h=e.offsetHeight; if(h>344) e.style.fontSize=Math.floor(parseFloat(e.style.fontSize)*344/h)+'px'; }); }
// a new best run: the number counts up and the sign lights up for a moment
function countUp(root){
  const was=root.bests, up=root.up||(root.up={}); root.bests=S.players.map(p=>p.best);
  S.players.forEach((p,i)=>{
    if(p.done || !was || p.best<=was[i]){ if(p.done || (was && p.best<was[i])) delete up[i]; return; }
    up[i]={from:was[i],t:Date.now()};
    root.querySelector(`.p${i} .full`)?.animate([{filter:'brightness(1.6)'},{filter:'none'}],{duration:800,easing:'ease-out'});
  });
  const step=()=>{ let more=false;
    for(const i in up){ const u=up[i], k=Math.min(1,(Date.now()-u.t)/700), n=Math.round(u.from+(S.players[i].best-u.from)*(1-(1-k)**3));
      root.querySelectorAll(`.p${i} .pc b`).forEach(e=>e.textContent=n); if(k<1) more=true; else delete up[i]; }
    root.counting=more; if(more) requestAnimationFrame(step); };
  if(Object.keys(up).length) root.counting ? 0 : step();
}

function stageHTML(){
  const A=S.teams.A, B=S.teams.B, L={...S.level, revealed:S.level.revealed && Date.now()-(S.level.at||0)>800};
  const rk = ranking(), live = roundPts(rk), cm = thisMatch();
  const frames = S.players.map((p,i)=>{ const me=rk.find(x=>x.i===i); return `
    <div class="frame p${i} ${p.team==='A'?'left':'right'} ${p.done?'won':''} ${me.rank===1?'first':''}" style="${teamVars(p.team)};${signVars(p.team)}">
      <div class="border"></div>
      ${signHTML(p,me)}
    </div>`}).join('');
  const aredl=String(L.aredl).trim().replace('#','');
  const score=(t,id)=>`<span id="${id}">${shownScore(t)}</span>`;
  return `
  <div class="stage pic" style="--a:${A.color};--b:${B.color}">
    ${frames}
    ${sideHTML()}
  </div>
  <div class="stage hud" style="--a:${A.color};--b:${B.color}">
    <div class="top">
      <div class="cap l">${(()=>{ const d=S.division&&norm(S.division)!==norm(S.league)?S.division:'', day=cm&&cm.day?`Matchday ${esc(cm.day)}`:'';      // league, below it the division and the matchday by turns
        return `<b style="font-size:${fitSize(S.league,33,190)}px">${esc(S.league)}</b>${d&&day?`<small class="turns" style="--d:-${Date.now()%16000}ms"><span>${esc(d)}</span><span>${day}</span></small>`:d||day?`<small>${esc(d)||day}</small>`:''}`; })()}</div>
      <div class="bug">
        <div class="tm a" style="${tmVars('A')}">${bigLogo('A')}<b style="font-size:${fitSize(A.name,56,320)}px">${esc(A.name)}</b>${logoImg(teamLogo('A'))}</div>
        <div class="mid">${score('A','sa')}<div class="${clockClass()}">${digits(clockText())}</div>${score('B','sb')}</div>
        <div class="tm b" style="${tmVars('B')}">${bigLogo('B')}${logoImg(teamLogo('B'))}<b style="font-size:${fitSize(B.name,56,320)}px">${esc(B.name)}</b></div>
        ${tugHTML(live)}
      </div>
      <div class="cap r"><b style="font-size:${fitSize(L.revealed&&L.name?L.name:'',33,180)}px">${L.revealed&&L.name?esc(L.name):'Level ???'}</b>${L.revealed&&L.name&&aredl?`<small class="turns" style="--d:-${Date.now()%16000}ms"><span>Round ${S.round}/${S.rounds}</span><span>AREDL #${esc(aredl)}</span></small>`:`<small>Round ${S.round}/${S.rounds}</small>`}</div>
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
function showEvent(ev){
  const fx = document.querySelector('#app .fx'); if(!fx) return;
  if(ev.kind==='count') return showCount(document.querySelector('#app .fx2'));
  if(ev.kind==='undo'){ fx.parentNode.querySelectorAll('.win,.reveal').forEach(o=>o.remove()); return; }
  if(FULL[ev.kind]){ setTimeout(()=>fx.querySelectorAll('.win,.drop').forEach(o=>o.remove()), 600); return FULL[ev.kind](ev, fx.parentNode.querySelector('.fx2')); }
  const el = document.createElement('div'); let dur = 4200;
  if(ev.kind==='toast'){          // slides over the lower corner of the player's window, beside the sign
    const p = S.players[ev.p], [x,y] = FRAMES[ev.p];
    fx.querySelectorAll('.toast.t'+ev.p).forEach(o=>o.remove());
    el.className = `toast t${ev.p} ${p.team==='A'?'left':'right'} ${ev.style||''}`;
    el.style.cssText = `left:${x}px;top:${y+504-58}px;${teamVars(p.team)}`;
    if(p.team==='B' && S.side!=='off') el.style.width='616px';     // ends at the sidebar while it is open
    el.innerHTML = `<div><b>${esc(ev.title)}</b><span>${esc(ev.text)}</span></div>`;
    dur = 2800;
  } else if(ev.kind==='lead' || ev.kind==='close'){      // takes the lead: band over the window's lower edge. Dies shortly before the end: the % hits the window
    const p = S.players[ev.p], [x,y] = FRAMES[ev.p];
    fx.querySelectorAll('.toast.t'+ev.p+',.hit.t'+ev.p).forEach(o=>o.remove());
    el.className = `hit ${ev.kind} t${ev.p} ${p.team==='A'?'left':'right'}`;
    el.style.cssText = `left:${x}px;top:${y}px;${teamVars(p.team)}`;
    el.innerHTML = ev.kind==='lead' ? `<div class="bar"><div><b style="font-size:${fitSize(p.name,84,500)}px">${esc(p.name)}</b><span>Takes the lead</span></div><strong>${ev.pct}%</strong></div>`
      : `<div class="bar"><strong>${ev.pct}%</strong><div><b>So close</b>${ev.sub?`<span>${esc(ev.sub)}</span>`:''}</div></div>`;
    dur = ev.kind==='lead' ? 2600 : 2200;
  } else {
    fx.querySelectorAll('.win,.drop').forEach(o=>o.remove());
    if(ev.kind==='win'){ fx.querySelectorAll('.toast').forEach(o=>o.remove()); Replay.win(ev); }
    if(ev.kind==='win'){          // level beaten: winner's window in gold, card in the team mate's window, opponents dark
      const p = S.players[ev.p], at = i => `left:${FRAMES[i][0]}px;top:${FRAMES[i][1]}px`;
      const mate = ev.p^1, others = [0,1,2,3].filter(i=>i!==ev.p&&i!==mate), pic = pictureFor(p);
      const time = ev.sec>=60 ? [mmss(ev.sec),'min'] : [Math.max(1,Math.round(ev.sec)),'sec'];
      el.className = 'win'; el.style.cssText = teamVars(p.team);
      el.innerHTML = others.map(i=>`<div class="dim" style="${at(i)}"></div>`).join('')+
        `<div class="gold" style="${at(ev.p)}"><i></i></div>
        <div class="wcard ${mate>ev.p?'below':'above'}" style="${at(mate)}"><div>
          <div class="face">${pic.src?`<img class="${pic.gd?'gd':''}" src="${pic.src}" alt="">`:'<div class="cube"><i></i></div>'}</div>
          <div class="say"><b style="font-size:${fitSize(p.name,92,440)}px">${esc(p.name)}</b><span>Level beaten${ev.sec?' in':''}</span>${ev.sec?`<strong>${time[0]}<small>${time[1]}</small></strong>`:''}</div>
        </div></div>`;
      dur = 8000;
    } else {                      // drops out of the scoreboard: level reveal, time's up, results, own messages
      el.className = 'drop '+(ev.cls||'');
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
/* ---------- waiting screen ----------
   Until the round starts, a full screen takes the place of the game windows: "Waiting for the level" with the running cube, after the
   reveal the level. Start opens the match. It lies behind the sidebar and the scoreboard, those can be shown as always. */
function waitView(){                                // '' = match, 'level' = waiting for the level, 'ready' = level is known, 'tech' = technical break (at any time)
  if(S.tech) return 'tech';
  if(!S.waitScreen || S.started || S.roundOver || S.timer.end || S.players.some(p=>p.best||p.done)) return '';
  return S.level.revealed && Date.now()-(S.level.at||0)>800 ? 'ready' : 'level';
}
// Technical break: the level that is being played, but never before it has been revealed
function techHTML(){
  const L=S.level, goes=S.started&&!S.roundOver?`Round ${S.round} continues with ${mmss(Math.ceil(timeLeft()))} on the clock`:'The match continues soon', aredl=String(L.aredl||'').replace('#','').trim();
  if(!L.name || !L.revealed || S.roundOver) return `<small>We’ll be right back</small><b style="font-size:236px">Technical break</b><span>${goes}</span>`;
  return `<small class="low">We’ll be right back</small><b class="low" style="font-size:176px">Technical break</b>
    <div class="wlevel">${L.img?`<i style="background-image:url('${esc(L.img)}')"></i>`:''}<div><em>${goes}</em><strong style="font-size:${fitSize(L.name,100,860)}px">${esc(L.name)}</strong>${L.creator||aredl?`<p>${[L.creator&&`by ${esc(L.creator)}`,aredl&&`<q>AREDL #${esc(aredl)}</q>`].filter(Boolean).join('')}</p>`:''}</div></div>`;
}
function patchWait(root){
  if(!root.querySelector('.waitl')){
    root.querySelector('.pic').insertAdjacentHTML('beforebegin','<div class="stage waitl"><div class="wpic"></div><div class="wtext"></div><canvas width="1920" height="420"></canvas></div>');
    root.run=runner(root.querySelector('.waitl canvas'));
  }
  const want=waitView(), show=()=>{ const v=waitView(), L=S.level, el=root.querySelector('.waitl'), name=L.name||'???';
    const html = v==='tech' ? techHTML()
      : v==='ready' ? `<small>Get ready</small><b style="font-size:${fitSize(name,300,1640)}px">${esc(name)}</b>${L.creator?`<span>by ${esc(L.creator)}</span>`:''}`
      : v ? `<small>Round ${S.round}</small><b style="font-size:224px">Waiting for the level</b>` : root.waitHTML||'';
    root.waitNow=v; root.classList.toggle('waiting',!!v); root.run(!!v);
    if(html!==root.waitHTML) el.querySelector('.wtext').innerHTML=root.waitHTML=html;      // only when it changes, so its entrance doesn't start again
    const pic=v==='ready'&&L.img?`url("${L.img}")`:''; if(el.dataset.pic!==pic){ el.dataset.pic=pic; el.querySelector('.wpic').style.backgroundImage=pic; } };
  if(root.waitNow===undefined || !want===!root.waitNow){ show(); return; }
  if(root.waitMove) return;                         // between match and waiting screen: the bands run over the picture, behind them it changes
  root.waitMove=true;
  root.querySelector('.fx2').insertAdjacentHTML('beforeend',`<div class="reveal wipe" style="--end:0s"><div class="bands exit">${BANDS}</div></div>`);
  setTimeout(show,650); setTimeout(()=>{ root.waitMove=false; root.querySelector('.wipe')?.remove(); patchWait(root); },1250);
}

/* 3 - 2 - 1 - GO over the dark windows, in time with the clock */
const COUNT_MS = 3500;
function showCount(layer){
  if(!layer || !S.timer.end) return;
  layer.querySelectorAll('.count').forEach(o=>o.remove());
  const el=document.createElement('div'), go=S.timer.end-S.timer.left*1000; el.className='count'; el.hidden=true; layer.prepend(el);
  let last=null;
  const step=()=>{
    if(!el.isConnected) return;
    const wait=go-Date.now(), n=wait>0?Math.min(3,Math.ceil(wait/1000)):0;
    if(!S.timer.end || wait<-1500) return el.remove();     // paused, or over
    if(wait<=3400) el.hidden=false;
    if(wait<=3050 && n!==last){ last=n; el.classList.toggle('go',!n); el.innerHTML=`<div><b>${n||'Go!'}</b></div>`; }
    setTimeout(step,30);
  };
  step();
}
function flashDead(i){
  const fx=document.querySelector('#app .fx'); if(!fx) return;
  const el=document.createElement('div'), [x,y]=FRAMES[i];
  el.className='flash'; el.style.cssText=`left:${x}px;top:${y}px`;
  fx.prepend(el); setTimeout(()=>el.remove(),750);
}

/* ---------- actions ---------- */
function freshPlayers(){ S.players.forEach(p=>Object.assign(p,{cur:0,best:0,bestT:0,bestAt:0,done:false,doneAt:0,undo:null})); }
function freshTimer(){ S.timer={left:S.minutes*60,end:0}; S.started=false; S.tech=0; }
const RESULT_MS = 7000;                            // how long a result is on screen; the scoreboard counts up when it has gone
const beaten = () => S.players.some(p=>p.done);     // somebody beat the level: the round has stopped
const act = {
  death(i, pct){
    const p=S.players[i]; if(p.done || S.roundOver) return;
    pct=clamp(Math.round(pct),0,99);
    p.cur=pct;
    const was=ranking()[0], nb = pct>p.best; const old=p.best; if(nb){ p.best=pct; p.bestT=elapsed(); p.bestAt=Date.now(); }
    if(beaten()){ save(); return; }                  // late entry after the round has stopped: counts, but no pop-up
    const lead = nb && pct>=20 && was.i!==i && was.best>0 && ranking()[0].i===i;     // not in the first seconds, when it changes all the time
    if(pct>=(nb?80:Math.max(80,old-3))) push({kind:'close',p:i,pct,sub:lead?'Takes the lead':nb?'New best':''});
    else if(lead) push({kind:'lead',p:i,pct});
    else if(nb) push({kind:'toast',p:i,title:'New best',text:`${pct}%`});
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
    if(S.timer.end){ if(counting() && S.timer.left>=S.minutes*60) S.started=false; S.timer={left:timeLeft(),end:0}; }
    else if(S.timer.left>0 && !beaten() && !S.roundOver){
      const count = S.countIn && (S.tech || !S.started && S.players.every(p=>!p.best)), ms = waitView() ? COUNT_MS+800 : COUNT_MS;      // at the start of a round and after a technical break
      S.started=true; S.tech=0; S.timer={left:S.timer.left,end:Date.now()+S.timer.left*1000+(count?ms:0)};
      if(count){ S.side='off'; S.board=false; push({kind:'count'}); }
    }
    save();
  },
  // Technical break: the clock stops and a full screen covers the game windows. "Continue" goes on with 3-2-1-GO, "End break" only shows the windows again.
  tech(){
    if(S.tech){ S.tech=0; return save(); }
    if(S.timer.end) act.timer();
    S.tech=Date.now(); S.side='off'; S.board=false; save();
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
    S.roundOver=true; S.timer={left:timeLeft(),end:0}; S.tech=0;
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
    S.level={name:'',creator:'',aredl:'',diff:'',id:'',pic:'',img:'',video:'',revealed:false,at:0};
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

/* ---------- keys of the Stream Deck ----------
   obs/stream-deck.lua makes real OBS hotkeys out of these. They arrive here in the match scene (event "bgdl-key"), because OBS can't reach a dock.
   Same as the buttons in the panel, only more careful: a wrong key must not end a running round or skip a result. */
const KEYS = {
  reveal(){ if(S.level.name && !(S.level.revealed && S.started)) act.reveal(); },
  timer(){ act.timer(); },
  tech(){ act.tech(); },
  round(){ if(S.roundOver){ if(!scoreHeld()) act.nextRound(); } else if(beaten() || timeLeft()<=0) act.endRound(); },
  board(){ act.board(); }
};
['standings','matchday','prices','level','versus','hardest','top'].forEach(v=>{ KEYS[v]=()=>act.side(v); });
let keyAt=0;
if(MODE==='overlay') addEventListener('bgdl-key',e=>{
  const k=e.detail&&e.detail.key; if(!Object.hasOwn(KEYS,k) || Date.now()-keyAt<200) return; keyAt=Date.now();
  try{ receive(localStorage.getItem(KEY)); }catch(x){}          // the newest state first
  KEYS[k]();
});

/* ---------- render ---------- */
function render(){
  if(MODE==='overlay') patchStage(document.getElementById('app'));
  else {
    if(!document.querySelector('.ctl')) buildControl();
    syncControl();
  }
}
function patchStage(root){
  const oldA = root.querySelector('#sa')?.textContent, oldB = root.querySelector('#sb')?.textContent;
  const ANIM='.sign .full,.tug';
  const old=[...root.querySelectorAll(ANIM)].map(e=>e.getAttribute('style'));
  const wasBoard=root.querySelector('.board')?.classList.contains('on');
  const oldView=root.querySelector('.rail')?.dataset.view;
  if(WITH_BG && !root.querySelector('.backdrop')) root.insertAdjacentHTML('afterbegin', backdropHTML());
  // Layers from back to front: waiting screen (.waitl), windows and sidebar (.pic), pop-ups (.fx), scoreboard and stats board (.hud), level reveal (.fx2).
  // .fx and .fx2 are created once and never touched again: redrawing or even moving them would restart their animations.
  if(!root.querySelector('.fx')) root.insertAdjacentHTML('beforeend','<div class="stage fx"></div><div class="stage fx2"></div>');
  const fx=root.querySelector('.fx'), tpl=document.createElement('template');
  root.querySelectorAll('.pic,.hud').forEach(e=>e.remove());
  tpl.innerHTML=stageHTML();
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
  fitNames(root); countUp(root);
  patchWait(root);
  fitOverlay(root);
  playEvents(root);
}
function fitOverlay(root){
  const s=Math.min(innerWidth/1920, innerHeight/1080);
  root.querySelectorAll('.stage,.backdrop').forEach(e=>e.style.transform = s===1?'':`scale(${s})`);
}
if(MODE==='overlay') addEventListener('resize', ()=>fitOverlay(document.getElementById('app')));

/* ---------- control panel ---------- */
function buildControl(){
  const app=document.getElementById('app');
  const num=(k,label,min,max)=>`<label class="opt"><span>${label}</span><input type="number" min="${min}" max="${max}" data-k="${k}"></label>`;
  const player=i=>`
        <div class="pl" data-pl="${i}">
          <div class="line">
            <button class="avbtn" data-av="${i}" data-a="pickIcon" data-i="${i}" title="Choose the Geometry Dash icon"></button>
            <span class="pick"><select data-player="${i}" title="Player"></select><input placeholder="Player name" hidden></span>
            <button class="ic" data-edit title="Icon, country, hardest, picture">✎</button>
          </div>
          <div class="line more" hidden><input data-pk="icon" data-i="${i}" placeholder="Icon code, e.g. c133-8-12" title="The player's cube in Geometry Dash" autocomplete="off" spellcheck="false" style="flex:2 1 150px"><button data-a="pickIcon" data-i="${i}">Choose</button><i class="brk"></i><input data-pk="country" data-i="${i}" placeholder="Country"><input data-pk="hardest" data-i="${i}" placeholder="Hardest"><label class="btn">Picture<input class="logoin" type="file" accept="image/*" data-avin="${i}"></label><button class="ic" data-a="avdel" data-i="${i}" title="Remove the picture">✕</button><small class="gdsay" data-gdsay="${i}"></small></div>
        </div>`;
  app.innerHTML = `
  <div class="ctl">
    <nav><button data-pane="live">Live</button><button data-pane="setup">Setup</button></nav>

    <section class="live">
      <div class="score"><i data-mark="A"></i><b id="cA"></b><strong class="clock"></strong><b id="cB"></b><i data-mark="B"></i></div>
      <p id="status"></p>
      <div class="line"><button class="pri grow" data-a="timer" id="bTimer" title="Key P"></button><button data-a="tadd" data-d="-10" title="10 seconds less">−10</button><button data-a="tadd" data-d="10" title="10 seconds more">+10</button><button data-a="timerReset">Reset</button></div>

      <div class="group race">
        <div class="lp heads"><span></span><span>Best</span><span>Died at</span><span></span></div>
        ${S.players.map((p,i)=>`
        <div class="lp" data-lp="${i}"><span class="nm"></span>
          <input class="flat" type="number" min="0" max="100" data-pk="best" data-i="${i}" title="Best %, click to correct it">
          <input id="pc${i}" type="number" min="0" max="99" placeholder="%" title="Type the % and press Enter (key ${i+1} jumps here)">
          <button class="gold" data-a="complete" data-i="${i}"></button></div>`).join('')}
      </div>

      <div class="line"><button class="grow" data-a="tech" id="bTech" title="Key K: stops the clock and covers the game windows"></button></div>

      <div class="group line"><button id="bReveal" class="grow" data-a="reveal"></button>
        <button class="pri grow" data-a="endRound" id="bEnd">End round</button><button class="pri grow" data-a="nextRound" id="bNext">Next round</button><button class="pri grow" data-a="resetMatch" data-ask id="bNew">New match</button></div>

      <div class="line four"><button data-a="sv" data-v="standings" id="sv-standings" title="Key T">Standings</button><button data-a="sv" data-v="matchday" id="sv-matchday" title="Key M">Match day</button><button data-a="sv" data-v="prices" id="sv-prices" title="Key O">Orbs</button><button id="bBoard" data-a="board" title="Key S">Stats</button></div>
      <div class="line four"><button data-a="sv" data-v="level" id="sv-level" title="Key L: place, tier, enjoyment and style of the level">Level</button><button data-a="sv" data-v="versus" id="sv-versus" title="Key V: both teams side by side">Teams</button><button data-a="sv" data-v="hardest" id="sv-hardest" title="Key D: hardest level of each player">Hardest</button><button data-a="sv" data-v="top" id="sv-top" title="Key B: hardest levels in the league">Top 8</button></div>

      <div class="line" id="musicLive"></div>

      <details><summary>More</summary>
        ${['A','B'].map(t=>`<div class="opt"><span data-tname="${t}"></span><button class="ic" data-a="adj" data-t="${t}" data-d="-1">−</button><button class="ic" data-a="adj" data-t="${t}" data-d="1">+</button></div>`).join('')}
        <div class="line"><input id="cT" placeholder="Title" style="flex:1"><input id="cX" placeholder="Message" style="flex:1.6"><button id="cGo">Show</button></div>
        <div class="line"><button class="grow" data-a="resetRound" data-ask>Restart round</button><button class="grow red" data-a="resetMatch" data-ask>New match</button></div>
      </details>
    </section>

    <section class="setup">
      <h3>Start time</h3>
      <div class="line"><input id="stTime" placeholder="HH:MM" maxlength="5" autocomplete="off"><span id="stInfo"></span>
        <button data-a="startIn" data-d="5">In 5 min</button><button data-a="startIn" data-d="10">In 10 min</button>
        <button data-a="startAdd" data-d="-1" title="1 minute earlier">−1</button><button data-a="startAdd" data-d="1" title="1 minute later">+1</button><button class="ic" data-a="startClear" title="No start time">✕</button></div>

      <h3>Live chat</h3>
      <div class="line"><input id="ytLink" placeholder="YouTube link of the stream" autocomplete="off"><button class="ic" data-a="chatClear" title="No live chat">✕</button></div>

      <h3>Teams</h3>
      ${['A','B'].map((t,k)=>`
      <div class="team" data-side="${t}">
        <div class="line">
          <button class="logobtn" data-logo="${t}" title="Choose the logo"></button>
          <span class="pick"><select data-team="${t}" title="Team"></select><input placeholder="Team name" hidden></span>
          <input type="color" data-k="teams.${t}.color" title="Colour">
        </div>
        <div class="logos" data-logos="${t}" hidden><button data-a="logo" data-t="${t}" data-v="stream"><i></i>Stream</button><button data-a="logo" data-t="${t}" data-v="normal"><i></i>Normal</button><label title="Upload a logo"><i>+</i>Upload<input class="logoin" type="file" accept="image/*" data-logoin="${t}"></label></div>${player(k*2)}${player(k*2+1)}
      </div>`).join('')}
      <p class="warn" id="sheetStatus" hidden></p>

      <h3>Music</h3>
      <div id="musicSetup"></div>

      <h3>Level</h3>
      <div class="line"><div class="lvimg" id="lvImg"></div><div class="grow"><input data-k="level.name" placeholder="Level name or ID" list="levels" autocomplete="off"><datalist id="levels"></datalist><p id="lvInfo"></p><div id="lvTwins"></div></div><button class="ic" data-edit title="Fill in by hand">✎</button></div>
      <div class="line more" hidden><input data-k="level.creator" placeholder="Creator" style="flex:2"><input data-k="level.aredl" placeholder="AREDL #"><input data-k="level.id" placeholder="Level ID"><input data-k="level.pic" placeholder="Picture link" style="flex-basis:100%"></div>
      <div class="line" id="lvSong" hidden></div>

      <details><summary>More</summary>
        <label class="opt"><span>League</span><input data-k="league"></label>
        ${num('rounds','Rounds',1,5)}${num('minutes','Minutes per level',1,60)}${num('sideSecs','Sidebar seconds (0 = stays)',0,600)}
        <div class="opt"><span>Team tags</span><input data-k="teams.A.tag" maxlength="5"><input data-k="teams.B.tag" maxlength="5"></div>
        <label class="opt"><span>Waiting screen until the round starts</span><input type="checkbox" id="waitScreen"></label>
        <label class="opt"><span>3-2-1-GO at the start of a round</span><input type="checkbox" id="countIn"></label>
        <label class="opt"><span>Replay after a win<small id="rpInfo"></small></span><input type="checkbox" id="replayOn"></label>
        <label class="opt"><span>Count this match live in the standings</span><input type="checkbox" id="liveT"></label>
        <div class="opt"><span>Google Sheet</span><input data-k="sheetUrl" style="flex:1"><button data-a="sheet">Reload</button></div>
      </details>
      <div class="scenes">${SCENES.map(([k,n])=>`<span class="pill" data-scene="${k}">${n}</span>`).join('')}<button data-a="reloadScenes" title="Reload the panel and all scenes, for example after an update">Reload</button></div>
    </section>
  </div>`;
  S.players.forEach((p,i)=>{ p.team=i<2?'A':'B'; });      // windows 1 and 2 belong to the left team, 3 and 4 to the right one

  // tabs; on a wide window both are visible next to each other
  const ctl=app.querySelector('.ctl'), pane=v=>{ ctl.dataset.pane=v; try{ localStorage.setItem('gdleague-pane',v); }catch(e){} };
  let last='setup'; try{ last=localStorage.getItem('gdleague-pane')||last; }catch(e){}
  window.checkVersion=watchVersion();
  if(S.level.id && S.level.tier===undefined) findLevel();      // a level from before these facts were kept
  pane(last); app.querySelectorAll('[data-pane]').forEach(b=>b.tagName==='BUTTON'&&b.addEventListener('click',()=>pane(b.dataset.pane)));
  app.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',()=>{ const m=b.parentElement.nextElementSibling; m.hidden=!m.hidden; b.classList.toggle('on',!m.hidden); }));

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
    if('ask' in b.dataset && !b.classList.contains('sure')){        // these throw something away: the first click only asks
      const t=b.textContent; b.classList.add('sure'); b.textContent='Sure?'; setTimeout(()=>{ b.classList.remove('sure'); b.textContent=t; },2500); return; }
    if(a==='adj') act.adj(b.dataset.t, +b.dataset.d);
    else if(a==='complete') act.complete(i);
    else if(a==='avdel'){ remember('pic',S.players[i].name,null); S.players[i].avatar=''; save(); }
    else if(a==='pickIcon') pickIcon(i);
    else if(a==='reloadScenes') reloadScenes();
    else if(a==='tadd') act.timerAdd(+b.dataset.d);
    else if(a==='sv') act.side(b.dataset.v);
    else if(a==='startIn') setStart(Date.now()+b.dataset.d*60000);
    else if(a==='startAdd') setStart(startTime()+b.dataset.d*60000);
    else if(a==='startClear') setStart(0);
    else if(a==='logo'){ const T=S.teams[b.dataset.t], n=slug(T.name); T.logo=''; if(b.dataset.v==='normal') S.normalLogos[n]=1; else delete S.normalLogos[n]; save(); }
    else if(a==='chatClear'){ app.querySelector('#ytLink').value=''; typedChat(); }
    else if(a==='twin'){ S.level.id=b.dataset.id; S.level.hand={}; findLevel(false); }
    else if(act[a]) act[a]();
  });
  const st=app.querySelector('#stTime'); st.addEventListener('keydown',e=>{ if(e.key==='Enter') st.blur(); }); st.addEventListener('change',typedStart); st.addEventListener('input',()=>st.classList.remove('bad'));
  const yt=app.querySelector('#ytLink'); yt.addEventListener('keydown',e=>{ if(e.key==='Enter') yt.blur(); }); yt.addEventListener('change',typedChat); yt.addEventListener('input',()=>yt.classList.remove('bad')); showChat();
  showStart(); setInterval(showStart,250);
  app.querySelector('#cGo').onclick=()=>{ const x=app.querySelector('#cX').value.trim(); if(!x) return;
    act.custom(app.querySelector('#cT').value.trim()||'ANNOUNCEMENT', x); };
  app.querySelectorAll('[data-logo]').forEach(b=>b.addEventListener('click',()=>{ const l=app.querySelector(`[data-logos="${b.dataset.logo}"]`); l.hidden=!l.hidden; syncControl(); }));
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
    if(e.key==='k'||e.key==='K') act.tech();
    const sv={o:'prices',t:'standings',m:'matchday',l:'level',v:'versus',d:'hardest',b:'top',h:'off'}[e.key.toLowerCase()]; if(sv) act.side(sv);
    if('1234'.includes(e.key)){ e.preventDefault(); pane('live'); app.querySelector('#pc'+(+e.key-1)).focus(); }
  });

  app.querySelectorAll('[data-avin]').forEach(inp=>inp.addEventListener('change',()=>{
    const f=inp.files[0]; if(!f) return; const i=+inp.dataset.avin;
    const img=new Image(); img.onload=()=>{
      // square crop from the center, 480px (shown large in the players scene)
      const c=document.createElement('canvas'); c.width=c.height=480; const sz=Math.min(img.width,img.height);
      c.getContext('2d').drawImage(img,(img.width-sz)/2,(img.height-sz)/2,sz,sz,0,0,480,480);
      S.players[i].avatar=c.toDataURL('image/jpeg',0.85); remember('pic',S.players[i].name,S.players[i].avatar); save(); inp.value=''; };
    img.src=URL.createObjectURL(f);
  }));
  app.querySelectorAll('[data-pk]').forEach(el=>{
    el.addEventListener(el.dataset.pk==='icon'?'change':'input',()=>{ const p=S.players[+el.dataset.i]; const k=el.dataset.pk;
      if(k==='icon'){ setIcon(p,el.value.trim()); return save(); }
      p[k] = k==='best' ? clamp(+el.value||0,0,100) : el.value;
      if(k==='best'){ p.bestT=elapsed(); p.bestAt=Date.now(); }
      save(); });
  });
  app.querySelectorAll('input[id^=pc]').forEach(el=>el.addEventListener('keydown',e=>{
    if(e.key==='Enter' && el.value!==''){ act.death(+el.id.slice(2), +el.value); el.value=''; }
  }));
  Music.panel(app.querySelector('#musicSetup'),app.querySelector('#musicLive'),ROUND);
  Music.levelPanel(app.querySelector('#lvSong'),()=>S.level,L=>getJSON('find-level?song='+L.id,16000).then(d=>d.song&&+d.song.id===+L.song?d.song:null).catch(()=>null));
  app.querySelector('#liveT').addEventListener('change',()=>act.liveTable());
  app.querySelector('#countIn').addEventListener('change',e=>{ S.countIn=e.target.checked; save(); });
  app.querySelector('#replayOn').addEventListener('change',e=>{ S.replay=e.target.checked; save(); });
  app.querySelector('#waitScreen').addEventListener('change',e=>{ S.waitScreen=e.target.checked; save(); });
  app.querySelector('[data-k=sheetUrl]').addEventListener('change',()=>loadSheet());
  app.querySelectorAll('[data-team]').forEach(el=>picker(el,v=>setTeam(el.dataset.team,v)));
  app.querySelectorAll('[data-player]').forEach(el=>picker(el,v=>setPlayer(+el.dataset.player,v)));
  showScenes(); setInterval(showScenes,1000);
  loadSheet(); setInterval(loadSheet, 60000);
  let wait; app.querySelectorAll('[data-k="level.name"],[data-k="level.id"],[data-k="level.pic"]').forEach(el=>el.addEventListener('input',()=>{ clearTimeout(wait); wait=setTimeout(()=>findLevel(el.dataset.k==='level.name'),600); }));
  ['id','aredl','creator'].forEach(f=>app.querySelector(`[data-k="level.${f}"]`).addEventListener('input',()=>{ S.level.hand={...S.level.hand,[f]:norm(S.level.name)}; }));
  levelList();
  if(S.level.name && !S.level.img) findLevel(!S.level.id);
}

/* ---------- stream start ----------
   Saved on its own (not in the match), so "Reset whole match" keeps it. The scenes read it in js/scene.js. */
const START_KEY='gdleague-start', HOUR=3600000;
const startTime = () => { try{ const t=+localStorage.getItem(START_KEY); return t>Date.now()-6*HOUR ? t : 0; }catch(e){ return 0; } };   // one from the last stream doesn't count
function setStart(t){ try{ t ? localStorage.setItem(START_KEY,String(t)) : localStorage.removeItem(START_KEY); }catch(e){} showStart(); }
// "19:30", "19.30", "1930" or "19" -> the next time it is 19:30 (if that was less than an hour ago: that one). Empty: no start time.
function typedStart(){
  const el=document.querySelector('#stTime'), v=el.value.trim(), m=/^(\d{1,2})(?:\s*[:.h ]\s*(\d{2}))?$/.exec(v) || /^(\d{1,2})(\d{2})$/.exec(v);
  if(!v) return setStart(0);
  if(!m || +m[1]>23 || +(m[2]||0)>59) return el.classList.add('bad');
  const d=new Date(); d.setHours(+m[1],+(m[2]||0),0,0);
  if(d-Date.now()<-HOUR) d.setDate(d.getDate()+1); else if(d-Date.now()>23*HOUR) d.setDate(d.getDate()-1);
  setStart(d.getTime());
}
function showStart(){
  const t=startTime(), s=Math.ceil((t-Date.now())/1000), p=n=>String(n).padStart(2,'0'), d=new Date(t), el=document.querySelector('#stTime');
  if(el!==document.activeElement && !el.classList.contains('bad')) el.value=t?`${p(d.getHours())}:${p(d.getMinutes())}`:'';
  document.querySelector('#stInfo').textContent = !t ? '' : s<=0 ? 'Starting now' : `in ${s>=3600?Math.floor(s/3600)+':'+p(Math.floor(s/60)%60):Math.floor(s/60)}:${p(s%60)}`;
  document.querySelectorAll('[data-a=startIn]').forEach(x=>x.hidden=!!t); document.querySelectorAll('[data-a=startAdd],[data-a=startClear]').forEach(x=>x.hidden=!t);
}

/* ---------- YouTube live chat ----------
   Only the video ID is saved; chat.html opens the chat of that stream. A link older than a day is from the last stream. */
const CHAT_KEY='gdleague-chat';
// youtube.com/watch?v=…, youtu.be/…, youtube.com/live/…, studio.youtube.com/video/…/livestreaming, or just the ID
const videoId = v => (/(?:[?&]v=|youtu\.be\/|\/(?:live|video|embed|shorts)\/)([\w-]{11})(?![\w-])/.exec(v) || /^([\w-]{11})$/.exec(v) || [])[1] || '';
function typedChat(){
  const el=document.querySelector('#ytLink'), v=el.value.trim(), id=videoId(v);
  if(v && !id) return el.classList.add('bad');
  el.classList.remove('bad');
  try{ id ? localStorage.setItem(CHAT_KEY,JSON.stringify({id,at:Date.now()})) : localStorage.removeItem(CHAT_KEY); }catch(e){}
  showChat();
}
function showChat(){
  let id=''; try{ const c=JSON.parse(localStorage.getItem(CHAT_KEY)); if(c && Date.now()-c.at<24*HOUR) id=c.id; }catch(e){}
  document.querySelector('#ytLink').value = id ? 'youtube.com/watch?v='+id : '';
}

/* ---------- level data and picture ----------
   Name -> GD level ID and place: AREDL API. If it can't be reached: the old AREDL files on GitHub (ID and video, state of May 2025).
   Not on AREDL (every other level) -> functions/find-level.js, which searches GDHistory. A level ID works instead of the name.
   ID -> picture: Level Thumbnails (the server of the GD mod), otherwise the preview picture of the verification video.
   Own pictures win: a link in the control panel or levels/<name>.jpg/.png/.webp in the project. */
const AREDL_API = 'https://api.aredl.net/v2/api/aredl/levels', AREDL_OLD = 'https://raw.githubusercontent.com/All-Rated-Extreme-Demon-List/AREDL/main/data/';
const getJSON = async (url, ms=8000) => { const c=new AbortController(), t=setTimeout(()=>c.abort(),ms); try{ const r=await fetch(url,{signal:c.signal}); if(!r.ok) throw new Error('HTTP '+r.status); return await r.json(); } finally{ clearTimeout(t); } };
let aredlCache;
function aredlList(){   // [{id, name, place}], place '' for legacy levels; empty list if the API can't be reached
  return aredlCache ||= getJSON(AREDL_API).then(l=>(Array.isArray(l)?l:l.data||[]).filter(x=>x&&x.name&&x.level_id)
    .map(x=>({id:x.level_id,name:String(x.name),place:String(x.status||'').toLowerCase()==='legacy'||x.legacy===true?'':x.position||'',song:x.song>0?x.song:x.song==null?'':0,
      tier:+x.gddl_tier||'',fun:x.is_edel_pending?'':+x.edel_enjoyment||'',tags:[]}))).catch(()=>{ aredlCache=null; return []; });
}
async function aredlFind(name, id){
  const list=await aredlList(), hits=list.filter(x=>id ? String(x.id)===String(id) : norm(x.name)===norm(name));
  if(hits.length){
    const hit=hits.sort((a,b)=>(a.place||1e9)-(b.place||1e9))[0], out={...hit,src:'AREDL'};
    try{ const d=await getJSON(`${AREDL_API}/${hit.id}`), who=d.publisher||{}, v=(d.verifications||[])[0]||{};
      out.creator=who.global_name||who.username||''; out.video=v.video_url||'';
      const by=c=>(d.tags||[]).filter(t=>t&&t.category===c&&t.name).map(t=>t.name); out.tags=[...by('Gameplay').filter(t=>t!=='Unbalanced'),...by('Gamemode'),...by('Length')].slice(0,6); }catch(e){ /* the list is enough */ }
    return out;
  }
  if(!name || list.length) return null;
  try{
    const file=norm(name).replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,''), d=await getJSON(AREDL_OLD+encodeURIComponent(file)+'.json');
    return {id:d.id||'',name:d.name,place:'',creator:isNaN(d.author)?d.author:'',video:d.verification||'',src:'old AREDL data (API not reachable)'};
  }catch(e){ return null; }
}
// The demons in the game itself: many copies on the servers have the same name
const OFFICIAL = [['14','Clubstep'],['18','Theory of Everything 2'],['20','Deadlocked']].map(([id,name])=>({id,name,creator:'RobTop',diff:'Demon',src:'official level'}));
const levelSearch = async q => { try{ const l=(await getJSON('find-level?q='+encodeURIComponent(q),16000)).levels; return Array.isArray(l)?l:null; }catch(e){ return null; } };
let similar=[], twins=[];                            // last search result (for the list under the name), rated levels with the same name (buttons)
async function levelData(name, id){                 // null: no such level, undefined: the search can't be reached
  const hit=OFFICIAL.find(l=>name&&norm(l.name)===norm(name)) || await aredlFind(name,id);
  if(hit) return hit;
  const job=levelJob, list=await levelSearch(id||name); if(!list) return undefined;
  if(job===levelJob){ similar=list; levelList(); }
  const l=list.find(l=>id ? l.id===id : norm(l.name)===norm(name));
  return l ? {...l,src:'GDHistory'} : null;
}
// Several levels can have the same name (e.g. "Nine Circles" and its remake on AREDL): offer the others as buttons
async function findTwins(name){
  const job=levelJob, [list,aredl]=await Promise.all([levelSearch(name),aredlList()]);
  if(job!==levelJob || !list) return;
  const same=l=>norm(l.name)===norm(name), top=aredl.filter(same).map(x=>({id:String(x.id),name,place:x.place,diff:'Extreme Demon',creator:list.find(l=>l.id===String(x.id))?.creator}));
  twins=[...top,...list.filter(l=>l.diff && same(l) && !top.some(x=>x.id===l.id))];
  syncControl();
}
async function levelList(){                          // names from the last search and from AREDL
  const list=await aredlList(), seen=new Set(list.map(x=>norm(x.name)));
  const more=similar.filter(l=>!seen.has(norm(l.name))&&seen.add(norm(l.name))).map(l=>`<option value="${esc(l.name)}" label="${esc([l.creator&&`by ${l.creator}`,l.diff||'unrated'].filter(Boolean).join(' · '))}">`);
  const el=document.querySelector('#levels'); if(el) el.innerHTML=more.join('')+list.map(x=>`<option value="${esc(x.name)}">`).join('');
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
let levelJob=0, levelInfo={};                       // short: only while searching or if nothing was found, long: where the data comes from (tooltip)
async function findLevel(byName){
  const job=++levelJob, L=S.level, name=L.name.trim(), byId=byName&&/^\d{5,10}$/.test(name);      // an ID in the name field
  levelInfo = name||L.id||L.pic ? {short:'Searching …'} : {}; syncControl();
  let hit=null;
  if(byName ? name : L.id) hit = byName&&!byId ? await levelData(name,'') : await levelData('',byId?name:L.id.trim());
  if(job!==levelJob || S.level!==L && S.level.name!==L.name) return;        // something newer was typed in the meantime
  const M=S.level, found={id:String(hit?.id||''),aredl:String(hit?.place||''),creator:hit?.creator||''};
  if(!byName && hit && !M.name) M.name=hit.name;
  if(byId && hit) M.name=document.querySelector('[data-k="level.name"]').value=hit.name;
  // values typed in by hand for this level stay, everything else belongs to an earlier level
  for(const f of ['id','aredl','creator']) if(!(M[f] && M.hand?.[f]===norm(M.name)) && (byName || f!=='id'&&hit!==undefined)) M[f]=found[f];
  if(byId && !hit) M.id=name;
  M.video=hit?.video||''; M.diff=hit?.diff||''; M.song=hit?.song??''; M.tier=hit?.tier||''; M.fun=hit?.fun||''; M.tags=hit?.tags||[];
  if(hit) findTwins(hit.name);
  const pic=await levelPicture(M);
  if(job!==levelJob) return;
  S.level.img=pic?pic.src:'';
  levelInfo={short:hit||M.creator||!(name||M.id) ? '' : hit===undefined ? 'Not on AREDL, and the level search can’t be reached' : byId||!byName ? 'No level with this ID' : `Not found: ${similar.length?'pick it from the list or ':''}type the level ID`, long:[hit&&`Data: ${hit.src}`,pic&&`Picture: ${pic.from}`].filter(Boolean).join(' · ')};
  save();
}

/* Roster tab -> [{team, slot, player, country, hardest, price, icon}]. "Icon" is an optional column with the code from /icon */
function rosterRows(rows){
  // Google's export blanks the labels of number columns ("Slot"), so look for the text columns and use the fixed order for the rest
  const H=headerOf(rows,['team','player']); if(!H) return [];
  const c={team:idx(H.h,'team'),slot:idx(H.h,'slot'),player:idx(H.h,'player'),country:idx(H.h,'country'),hardest:idx(H.h,'hardest'),price:idx(H.h,'price'),icon:idx(H.h,'icon','icon code')};
  const off={team:-2,slot:-1,country:1,hardest:2,price:3}; for(const k in off) if(c[k]<0 && c.player+off[k]>=0) c[k]=c.player+off[k];
  return rows.slice(H.i+1).map(r=>{ const o={}; for(const k in c) o[k]=c[k]>=0?String(r[c[k]]??'').trim():''; return o; }).filter(x=>x.team&&x.player);
}
/* Country, hardest and icon of a player from the sheet. Values typed in by hand are left alone. */
function fromRoster(p){
  const is=r=>norm(r.player)===norm(p.name), list=S.roster||[];
  const r=list.find(r=>is(r) && norm(r.team)===norm(S.teams[p.team].name)) || list.find(is) || {}, old=p.sheet||{};
  for(const k of ['country','hardest','icon']) if(!p[k] || p[k]===old[k]) p[k]=r[k]||'';
  p.sheet={country:r.country||'',hardest:r.hardest||'',icon:r.icon||''};
}

/* The control panel loads the sheet (every division and the Roster tab) and shares what the match needs with the overlay.
   The last copy is kept, so the lists are there right away and also when Google can't be reached. */
let sheetData=null;                                // {divs:[{name, ms:[matches]}], roster:[{team,slot,player,country,hardest}], seeds:{team: number}}
try{ sheetData=JSON.parse(localStorage.getItem('gdleague-sheet')); }catch(e){}
async function loadSheet(){
  if(!S.sheetUrl){ sheetData=null; S.matches=null; S.division=''; S.sheetStatus=''; save(); return; }
  const cfg=typeof CONFIG !== 'undefined' ? CONFIG : {}, divs=[]; let err=null;
  for(const d of cfg.divisions || [{name:'',tab:'Schedule'}]){ try{ divs.push({name:d.name, ms:parseSchedule(await loadTabRows(S.sheetUrl,d.tab))}); }catch(e){ err=e; } }
  let roster=sheetData?.roster||[];
  try{ roster=rosterRows(await loadTabRows(S.sheetUrl,cfg.rosterTab||'Roster')); }catch(e){ /* keep the last one */ }
  let seeds=sheetData?.seeds;
  try{ seeds=parseSeeds(await loadTabRows(S.sheetUrl,cfg.teamsTab||'Teams')); }catch(e){}
  if(!divs.length) S.sheetStatus='err:'+((err&&err.message)||'could not load');
  else {
    sheetData={divs,roster,seeds,ranks:sheetData?.ranks}; try{ localStorage.setItem('gdleague-sheet',JSON.stringify(sheetData)); }catch(e){}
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
  S.matches=d.ms; S.division=d.name; S.seeds=sheetData.seeds;
  S.roster=sheetData.roster.filter(r=>[a,b].includes(norm(r.team)));
  applyLineups();
  S.players.forEach(p=>{                             // "Player 1" … are placeholders: take the first free player of the team
    if(/^Player \d$/.test(p.name)){ const free=S.roster.find(r=>norm(r.team)===norm(S.teams[p.team].name) && !S.players.some(q=>norm(q.name)===norm(r.player)));
      if(free){ p.name=free.player; p.avatar=recall('pic',p.name)||''; p.icon=recall('icon',p.name)||''; } }
    fromRoster(p); });
  findFacts(d);
}
/* The two players of each team from the schedule ("Players A" / "Players B"). Every lineup is used only once, and only until the first
   round starts, so players chosen by hand stay. */
function applyLineups(){
  const cm=thisMatch(); if(!cm || S.started || S.results.length || S.timer.end) return;
  for(const t of ['A','B']){
    const T=norm(S.teams[t].name), own=S.roster.filter(r=>norm(r.team)===T), names=(T===norm(cm.t1)?cm.la:cm.lb)||[];
    const list=names.map(n=>(own.find(r=>norm(r.player)===norm(n))||{}).player||n).slice(0,2), key=[T,cm.day,...list.map(norm).sort()].join('|');
    if(!list.length || (S.lineups||{})[t]===key) continue;
    S.lineups={...S.lineups,[t]:key};
    const slots=S.players.filter(p=>p.team===t), inUse=n=>slots.some(p=>norm(p.name)===norm(n));
    const free=slots.filter(p=>!list.some(n=>norm(n)===norm(p.name)));          // whoever is there already keeps the window
    list.filter(n=>!inUse(n)).forEach(n=>{ const p=free.shift(); if(!p) return; clearPlayer(p); p.name=n; p.avatar=recall('pic',n)||''; p.icon=recall('icon',n)||''; });
  }
}
/* The "Hardest" column is typed by hand ("Bloodbath as of April 2026", "kowareta (video"). -> the level on AREDL, or null if that is not certain. */
function hardestOn(text, list){
  const clean=t=>norm(t).replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim(), t=clean(text), short=clean(String(text||'').split(/[(\/,|]/)[0]), exact=n=>list.filter(x=>clean(x.name)===n);
  if(!t || /start ?pos|off video|private server/i.test(text)) return null;
  for(const n of [t,short]){ const hit=n?exact(n):[]; if(hit.length) return hit.sort((a,b)=>b.place-a.place)[0]; }      // several with this name: the easier one, nobody gets too much
  const by=list.filter(x=>clean(x.name.replace(/\(.*/,''))===short); if(by.length===1) return by[0];
  const front=list.filter(x=>clean(x.name).length>4 && short.startsWith(clean(x.name)+' ')).sort((a,b)=>b.name.length-a.name.length)[0];
  return front && /^(as|by|on|in|with|100|and)\b/.test(short.slice(clean(front.name).length+1)) ? front : null;
}
async function findFacts(d){
  const list=(await aredlList()).filter(x=>x.place), all=sheetData.roster; if(!list.length) return;
  const rows=all.map(r=>{ const x=hardestOn(r.hardest,list); return {player:r.player,team:r.team,lv:x?x.name:r.hardest,rank:x?x.place:0,price:+String(r.price||'').replace(/\D/g,'')||0}; });
  const inDiv=new Set(d.ms.flatMap(m=>[norm(m.t1),norm(m.t2)])), F={players:{},teams:{},top:rows.filter(r=>r.rank&&inDiv.has(norm(r.team))).sort((a,b)=>a.rank-b.rank).slice(0,8).map(({player,team,lv,rank})=>({player,team,lv,rank}))};
  for(const t of ['A','B']){
    const mine=rows.filter(r=>norm(r.team)===norm(S.teams[t].name)), known=mine.filter(r=>r.rank).sort((a,b)=>a.rank-b.rank);
    mine.forEach(r=>{ if(r.lv) F.players[norm(r.player)]={lv:r.rank?r.lv:r.lv.length>26?'':r.lv,rank:r.rank}; });
    F.teams[t]={best:known[0]&&{lv:known[0].lv,rank:known[0].rank},avg:known.length>=3?Math.round(known.reduce((n,r)=>n+r.rank,0)/known.length):0,spent:mine.reduce((n,r)=>n+r.price,0)};
  }
  if(JSON.stringify(F)!==JSON.stringify(S.facts)){ S.facts=F; save(); }
}

/* ---------- choosing teams and players ----------
   Tag, colour and logo of a team and the uploaded picture of a player are remembered by name and come back with them. */
const memKey=(kind,name)=>`gdleague-${kind}-${slug(name)}`;
function remember(kind,name,v){ try{ v ? localStorage.setItem(memKey(kind,name),JSON.stringify(v)) : localStorage.removeItem(memKey(kind,name)); }catch(e){} }
function recall(kind,name){ try{ return JSON.parse(localStorage.getItem(memKey(kind,name))); }catch(e){ return null; } }
function tagOf(name){ const w=name.replace(/['’`´]/g,'').split(/\s+/).filter(Boolean); return (w.length>1 ? w.map(x=>x[0]).join('').slice(0,3) : (w[0]||'').slice(0,4)).toUpperCase(); }
function setIcon(p,code){ p.icon=code; remember('icon',p.name,code); fromRoster(p); }
/* "Choose": the page icon.html on top of the panel, it answers with the code */
function pickIcon(i){
  const p=S.players[i], el=document.createElement('div'); el.className='picker';
  el.innerHTML=`<div><b>${esc(p.name)}</b><button class="ic" title="Close">✕</button></div><iframe src="icon?in=panel&code=${encodeURIComponent(p.icon||'')}" title="Choose the icon"></iframe>`;
  const answer=e=>{ if(e.origin===location.origin && e.source===el.querySelector('iframe').contentWindow && e.data && e.data.icon){ setIcon(p,e.data.icon); save(); close(); } };
  const close=()=>{ el.remove(); removeEventListener('message',answer); };
  addEventListener('message',answer); el.querySelector('button').onclick=close; document.querySelector('.ctl').append(el);
}
function clearPlayer(p){ Object.assign(p,{name:`Player ${S.players.indexOf(p)+1}`,avatar:'',icon:'',country:'',hardest:'',sheet:null}); }

function setTeam(t, name){
  const T=S.teams[t], o=S.teams[t==='A'?'B':'A']; if(norm(name)===norm(T.name)) return;
  remember('team',T.name,{tag:T.tag,color:T.color,logo:T.logo});
  const m=recall('team',name)||{};
  Object.assign(T,{name,tag:m.tag||tagOf(name),logo:m.logo||'',color:[m.color,DEFAULT.teams[t].color].find(c=>c&&c!==o.color)||T.color});
  S.players.filter(p=>p.team===t).forEach(clearPlayer); S.lineups={};
  applySheet(); save(); loadSheet();
}
function setPlayer(i, name){
  const p=S.players[i], q=S.players.find(x=>x!==p && norm(x.name)===norm(name)); if(norm(name)===norm(p.name)) return;
  if(q) for(const k of ['name','avatar','icon','country','hardest','sheet']) [p[k],q[k]]=[q[k],p[k]];      // already in another window: swap the two
  else { clearPlayer(p); p.name=name; p.avatar=recall('pic',name)||''; p.icon=recall('icon',name)||''; fromRoster(p); }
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
// "Reload": all scenes and the panel itself. Everything that was entered stays, it is in the browser storage.
function reloadScenes(){ try{ localStorage.setItem('gdleague-reload',String(Date.now())); }catch(e){} setTimeout(()=>location.reload(),400); }
/* Is there a newer version on the server than the one that is open here? Then the button says so. It never reloads by itself in the middle of a stream. */
function watchVersion(){
  if(IN_PREVIEW || !/^http/.test(location.protocol)) return;
  const files=[...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(x=>x.src||x.href).filter(u=>u.startsWith(location.origin));
  const look=()=>Promise.all(files.map(u=>fetch(u,{method:'HEAD',cache:'no-store'}).then(r=>r.ok&&(r.headers.get('etag')||r.headers.get('last-modified'))||Promise.reject()))).then(a=>a.join());
  let mine=''; const check=()=>look().then(v=>{ mine=mine||v; const b=document.querySelector('[data-a=reloadScenes]'); if(v!==mine && b){ b.classList.add('new'); b.textContent='Update available: Reload'; } }).catch(()=>{});   // offline: try again later
  check(); setInterval(check,3*60e3);
  return check;
}
function showScenes(){
  document.querySelectorAll('[data-scene]').forEach(x=>{ const on=alive(x.dataset.scene); x.classList.toggle('on',on);
    x.title = on ? 'Connected' : `Not connected. Refresh this scene in OBS. It has to use the address ${location.host}.`; });
}

function syncControl(){
  const app=document.getElementById('app'), $=q=>app.querySelector(q), rk=ranking(), pts=roundPts(rk), A=S.teams.A, B=S.teams.B;
  app.querySelectorAll('[data-k]').forEach(el=>{ if(el!==document.activeElement) el.value=el.dataset.k.split('.').reduce((o,k)=>o[k],S); });
  app.querySelectorAll('[data-pk]').forEach(el=>{ if(el!==document.activeElement) el.value=S.players[+el.dataset.i][el.dataset.pk]??''; });
  const groups=teamGroups();
  ['A','B'].forEach(t=>{
    const T=S.teams[t], lg=teamLogo(t), mark=$(`[data-mark="${t}"]`);
    $('#c'+t).textContent=total(t); $(`[data-side="${t}"]`).style.setProperty('--tc',tc(t)); $(`[data-tname="${t}"]`).textContent=`Score ${T.name}`;
    mark.textContent=lg?'':T.tag; mark.title=T.name; mark.style.backgroundImage=$(`[data-logo="${t}"]`).style.backgroundImage=lg?`url("${lg}")`:'';
    const row=$(`[data-logos="${t}"]`);              // the logos to choose from; not loaded before the row is open
    if(!row.hidden){
      const st=pictureOf(T.name,'logos/stream'), nm=pictureOf(T.name,'logos'), use=T.logo?2:!st||usesNormal(T.name)&&nm?1:0;
      [st,nm,T.logo].forEach((src,i)=>{ const el=row.children[i], pic=el.querySelector('i'); pic.style.backgroundImage=src?`url("${src}")`:''; el.classList.toggle('on',i===use&&!!src); if(i<2) el.hidden=src===null; else pic.textContent=src?'':'+'; });
    }
    fillPicker($(`[data-team="${t}"]`),groups,T.name,S.teams[t==='A'?'B':'A'].name);
  });
  S.players.forEach((p,i)=>{
    const {src:pic,gd}=pictureFor(p), ab=$(`[data-av="${i}"]`), lp=$(`[data-lp="${i}"]`), ok=lp.querySelector('[data-a=complete]');
    fillPicker($(`[data-player="${i}"]`),[['',(S.roster||[]).filter(r=>norm(r.team)===norm(S.teams[p.team].name)).map(r=>r.player)]],p.name);
    ab.style.backgroundImage=pic?`url("${pic}")`:''; ab.classList.toggle('has',!!pic); ab.classList.toggle('gd',!!gd&&!!pic); $(`[data-a=avdel][data-i="${i}"]`).disabled=!p.avatar;
    $(`[data-gdsay="${i}"]`).textContent = p.icon&&!GDIcon.parse(p.icon) ? 'This is not an icon code. Press Choose and pick the icon.' : p.icon&&p.avatar ? 'The uploaded picture is shown instead of the icon. ✕ removes it.' : p.icon&&gdIcon(p)===null ? 'The icon can’t be loaded right now.' : '';
    lp.style.setProperty('--tc',tc(p.team)); lp.querySelector('.nm').textContent=p.name;
    ok.textContent=p.done?'Undo':'Beaten'; ok.disabled=S.roundOver||(beaten()&&!p.done);
  });
  const over=timeLeft()<=0||beaten(), finished=S.roundOver&&S.results.length>=S.rounds, L=S.level;
  $('#status').textContent = finished ? 'Match finished' : S.roundOver ? `Round ${S.round} finished` : `Round ${S.round} of ${S.rounds} · ${A.tag} ${pts.A} – ${pts.B} ${B.tag}`;
  const tb=$('#bTimer'); tb.textContent=S.timer.end?'Pause':S.tech&&S.started&&!S.roundOver?'Continue'+(S.countIn?' (3-2-1)':''):'Start'; tb.classList.toggle('on',!!S.timer.end); tb.disabled=!S.timer.end&&(over||S.roundOver);
  $('#bTech').textContent=techText(); $('#bTech').classList.toggle('new',!!S.tech);
  $('#bEnd').hidden=S.roundOver; $('#bEnd').classList.toggle('pri',over); $('#bNext').hidden=!S.roundOver||finished; $('#bNew').hidden=!finished;
  const rv=$('#bReveal'); rv.textContent=L.revealed?'Hide level':'Reveal level'; rv.disabled=!L.name&&!L.revealed; rv.title=L.name||'Enter the level under Setup first';
  $('#lvImg').style.backgroundImage=L.img?`url("${L.img}")`:'';
  const li=$('#lvInfo'); li.textContent = levelInfo.short || [L.creator&&`by ${L.creator}`,L.diff,L.aredl&&`#${String(L.aredl).replace('#','')}`,L.name&&!L.img&&'no picture'].filter(Boolean).join(' · '); li.title=levelInfo.long||'';
  const tw=twins.filter(l=>norm(l.name)===norm(L.name) && l.id!==String(L.id)).slice(0,4).map(l=>`<button data-a="twin" data-id="${esc(l.id)}">${esc([l.creator&&`by ${l.creator}`,l.place?`#${l.place}`:l.diff].filter(Boolean).join(' · '))}</button>`).join('');
  const tb2=$('#lvTwins'); if(tb2.innerHTML!==tw) tb2.innerHTML=tw;
  $('#bBoard').classList.toggle('on',S.board); ['prices','standings','matchday','level','versus','hardest','top'].forEach(v=>$('#sv-'+v).classList.toggle('on',S.side===v));
  $('#liveT').checked=S.liveInTable; $('#countIn').checked=S.countIn; $('#waitScreen').checked=S.waitScreen; $('#replayOn').checked=S.replay; $('#rpInfo').textContent=S.replay?Replay.status():'';
  // only says something when something is wrong
  const st=S.sheetStatus||'', ss=$('#sheetStatus');
  ss.textContent = !S.sheetUrl ? 'No Google Sheet linked.' : st.startsWith('err:') ? `Could not load the Google Sheet${S.matches?', showing the last data':''}.` : S.matches&&!thisMatch() ? 'These two teams don’t play each other in the schedule.' : '';
  ss.title=st.slice(st.indexOf(':')+1); ss.hidden=!ss.textContent;
}

// The match scene tells the panel that it is open, and reloads when the panel asks for it
if(MODE==='overlay'){
  const born=Date.now(), sign=()=>{ try{ localStorage.setItem('gdleague-on-match',String(Date.now())); if(+localStorage.getItem('gdleague-reload')>born) location.reload(); }catch(e){} };
  sign(); setInterval(sign,2000); addEventListener('pagehide',()=>{ try{ localStorage.removeItem('gdleague-on-match'); }catch(e){} });
}
window.MUSIC = MODE==='overlay' ? Music.scene(()=>!!waitView()||counting(), ()=>document.querySelector(ROUND.at()===null?'.waitl':'#app .fx'), ROUND) : null;      // while waiting, until GO, and the song of the level
window.GDL = { act, get state(){ return S; }, save, timeLeft };   // for scripts that drive the overlay from outside
render();
tick();
document.documentElement.dataset.ready='1';        // the panel is there: overlay.html shows no loading or error text any more
document.fonts && document.fonts.ready.then(()=>render());
