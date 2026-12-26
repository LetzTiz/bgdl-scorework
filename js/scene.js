/* ==========================================================================
   Shared code for the OBS scenes (starting.html, casters.html)
   Teams, logos, background shapes, match info from the sheet and a countdown
   that all scenes share, so it keeps ticking when you switch scenes.
   ========================================================================== */

const params = new URLSearchParams(location.search);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const OVERLAY_KEY = 'gdleague-overlay-v2';          // the overlay control panel saves its state here
const COUNTDOWN_KEY = 'gdleague-countdown';         // target from the address of the Starting Soon scene (ms timestamp)
const LEAGUE = (typeof CONFIG !== 'undefined' && CONFIG.league) || 'Beans GD League';
const IN_PREVIEW_SAFE = () => typeof IN_PREVIEW !== 'undefined' ? IN_PREVIEW : /claude\.ai$|claudeusercontent|anthropic/.test(location.hostname);

/* ---------- connection to the control panel ---------- */
// Shows the panel that this scene is open, and reloads the scene when the panel asks for it
const SCENE = (location.pathname.split('/').pop() || '').replace('.html', '');
const born = Date.now();
function sign() {
  try {
    localStorage.setItem('gdleague-on-' + SCENE, String(Date.now()));
    if (+localStorage.getItem('gdleague-reload') > born) location.reload();
  } catch (e) { /* no storage: the scene works from its address options */ }
}
sign(); setInterval(sign, 2000);
addEventListener('pagehide', () => { try { localStorage.removeItem('gdleague-on-' + SCENE); } catch (e) {} });

/* ---------- scale the 1920×1080 stage to the window ---------- */
function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  $('#stage').style.transform = s === 1 ? '' : `scale(${s})`;
}
addEventListener('resize', fit); fit();

/* ---------- teams ---------- */
const slug = n => String(n).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’`´]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const initials = n => String(n || '?').replace(/['’]/g, '').split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
const sameName = (x, y) => String(x || '').trim().toLowerCase() === String(y || '').trim().toLowerCase();

function readOverlay() {
  try { const r = localStorage.getItem(OVERLAY_KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; }
}

// Team from the URL (?a= / ?b=) or from the overlay control panel
function teamData(side) {
  const S = readOverlay(), t = S && S.teams && S.teams[side.toUpperCase()];
  const urlName = params.get(side), normal = name => !!(S && S.normalLogos && S.normalLogos[slug(name)]);
  if (urlName) return { name: urlName, tag: '', logo: '', normal: normal(urlName), color: t && t.color };
  return t ? { name: t.name, tag: t.tag, logo: t.logo, normal: normal(t.name), color: t.color } : { name: side === 'a' ? 'Team 1' : 'Team 2', tag: '', logo: '' };
}

// Logo: uploaded in the control panel -> logos/stream/<team>.png (cut out, only for the stream) -> logos/<team>.png/.webp/.gif/... -> diamond with initials.
// If the normal logo was chosen in the control panel (team.normal), that one comes before the cut out one.
function drawLogo(box, team) {
  const names = [...new Set([slug(team.name), slug(String(team.name).replace(/\./g, ''))])];      // "S.A.Y.O Kings": s-a-y-o-kings or sayo-kings
  const cut = names.map(n => `logos/stream/${n}.png`), normal = names.flatMap(n => ['png', 'webp', 'gif', 'jpg', 'jpeg', 'svg'].map(t => `logos/${n}.${t}`));
  const srcs = [team.logo, ...(team.normal ? [...normal, ...cut] : [...cut, ...normal])].filter(Boolean);
  const ph = `<div class="ph"><span>${esc(initials(team.name))}</span></div>`;
  const tryNext = i => {
    if (i >= srcs.length) { box.innerHTML = ph; return; }
    const img = new Image();
    img.onload = () => { box.innerHTML = ''; box.appendChild(img); };
    img.onerror = () => tryNext(i + 1);
    img.src = srcs[i];
  };
  tryNext(0);
}

// Calls draw(A, B) now and whenever the teams change in the control panel
function watchTeams(draw) {
  let last = '';
  const check = () => {
    const A = teamData('a'), B = teamData('b'), key = JSON.stringify([A, B]);
    if (key === last) return;
    last = key;
    for (const [side, t] of [['a', A], ['b', B]]) if (t.color) $('#stage').style.setProperty('--' + side, t.color);
    draw(A, B);
  };
  check(); setInterval(check, 2000);
}

/* ---------- background shapes ---------- */
// Blocks, spikes and orbs from GD, very faint, rising slowly. Fixed seed = same layout every load.
function drift(count = 18) {
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const kinds = ['block', 'block', 'spike', 'orb'];
  let html = '';
  for (let i = 0; i < count; i++) {
    const k = kinds[Math.floor(rnd() * kinds.length)];
    const size = 30 + Math.round(rnd() * 70);
    const dur = 38 + rnd() * 40;                       // seconds for one trip up the screen
    html += `<i class="${k}" style="left:${Math.round(rnd() * 1880)}px;width:${size}px;height:${size}px;--h:${size / 2}px;` +
            `--r:${Math.round((rnd() - .5) * 360)}deg;animation-duration:${dur.toFixed(1)}s;animation-delay:-${(rnd() * dur).toFixed(1)}s"></i>`;
  }
  $('#drift').innerHTML = html;
}

/* ---------- match info from the league sheet ---------- */
// Looks up the match of the two teams in the schedule tabs and each team's table position (Win 3 / Draw 1 / Loss 0).
function standings(matches, seeds) {
  const T = new Map();
  const get = n => { if (!T.has(n)) T.set(n, { name: n, w: 0, d: 0, l: 0, pts: 0, pf: 0, pa: 0 }); return T.get(n); };
  for (const m of matches) {
    const a = get(m.t1), b = get(m.t2);
    if (m.s1 === null || m.s2 === null || m.status === 'live') continue;   // finished matches only
    a.pf += m.s1; a.pa += m.s2; b.pf += m.s2; b.pa += m.s1;
    if (m.s1 > m.s2) { a.w++; b.l++; a.pts += 3; } else if (m.s1 < m.s2) { b.w++; a.l++; b.pts += 3; } else { a.d++; b.d++; a.pts++; b.pts++; }
  }
  const rows = [...T.values()];
  rows.sort((x, y) => y.pts - x.pts || (y.pf - y.pa) - (x.pf - x.pa) || y.pf - x.pf || bySeed(seeds, x.name, y.name));
  rows.forEach((r, i) => r.rank = i + 1);
  return rows;
}

// divs: [{ name, matches }] -> { heading: 'Gold League', sub: 'Matchday 3 · 03.01.', rec: { a: '#2', b: '#4' } }
function matchInfo(divs, A, B, seeds) {
  const out = { heading: '', sub: '', rec: {} };
  for (const d of divs) {
    const table = standings(d.matches, seeds);
    for (const [side, t] of [['a', A], ['b', B]]) {
      const r = table.find(x => sameName(x.name, t.name));
      if (r && !out.rec[side]) out.rec[side] = '#' + r.rank;
    }
    // the next (or current) match between the two teams
    const m = d.matches.filter(m => (sameName(m.t1, A.name) && sameName(m.t2, B.name)) || (sameName(m.t1, B.name) && sameName(m.t2, A.name)))
                       .find(m => m.s1 === null || m.status === 'live');
    if (m && !out.heading) {
      out.heading = d.name;
      out.sub = [m.week && m.week !== '–' ? 'Matchday ' + m.week : '', m.date].filter(Boolean).join(' · ');
    }
  }
  return out;
}

// Shown in the claude.ai preview, which can't load the sheet
const DEMO_INFO = { heading: 'Gold League', sub: 'Matchday 3', rec: { a: '#2', b: '#4' } };

// Calls show(info) once the sheet is loaded, then every 3 minutes. ?heading= / ?sub= override the lines.
function watchMatchInfo(show) {
  const apply = r => show({ heading: params.get('heading') || r.heading || '', sub: params.get('sub') || r.sub || '', rec: r.rec || {} });
  async function load() {
    const cfg = typeof CONFIG !== 'undefined' ? CONFIG : null;
    const url = params.get('sheet') || (cfg && cfg.sheetUrl);
    if (IN_PREVIEW_SAFE() && !params.get('sheet')) return apply(DEMO_INFO);   // preview can't reach Google
    if (typeof loadTabRows !== 'function' || !url || !cfg || !cfg.divisions) return apply({});
    const divs = [];
    for (const d of cfg.divisions) {
      try { divs.push({ name: d.name, matches: parseMatches(await loadTabRows(url, d.tab)) }); } catch (e) { /* skip a tab that fails */ }
    }
    let seeds; try { seeds = parseSeeds(await loadTabRows(url, cfg.teamsTab)); } catch (e) { /* then by name */ }
    apply(divs.length ? matchInfo(divs, teamData('a'), teamData('b'), seeds) : {});
  }
  // the scene loader runs config.js and sheet.js before this file, so the sheet code is there
  load(); setInterval(load, 180000);
}

/* ---------- shared countdown ---------- */
// The start time comes from the control panel (Setup) and is the same in every scene.
// Only if none is set there, the address counts:
//   ?until=19:30   count down to 19:30
//   ?minutes=10    count down 10 minutes from when the Starting Soon scene loads; the other scenes follow it
// Without any of these, the scenes show no countdown.
const START_KEY = 'gdleague-start';                 // written by the control panel (ms timestamp)
const HOUR = 3600000;

// "19:30" -> timestamp of the next 19:30; if it was less than an hour ago, that one (then the stream is starting now)
function clockTime(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text || '');
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const d = new Date(); d.setHours(+m[1], +m[2], 0, 0);
  if (d - Date.now() < -HOUR) d.setDate(d.getDate() + 1);
  else if (d - Date.now() > 23 * HOUR) d.setDate(d.getDate() - 1);
  return d.getTime();
}

const stored = key => { try { return +localStorage.getItem(key) || null; } catch (e) { return null; } };
function panelStart() { const t = stored(START_KEY); return t && t > Date.now() - 6 * HOUR ? t : null; }   // an old one from the last stream doesn't count

// Returns a function that gives the current target; it is asked every tick, so changes show up right away.
// owner = true on the Starting Soon scene
function countdownTarget(owner) {
  const minutes = parseFloat(params.get('minutes'));
  const own = clockTime(params.get('until')) || (minutes > 0 ? Date.now() + minutes * 60000 : null);
  if (owner) try { own ? localStorage.setItem(COUNTDOWN_KEY, String(own)) : localStorage.removeItem(COUNTDOWN_KEY); } catch (e) {}
  if (owner || params.get('until')) return () => panelStart() || own;
  return () => panelStart() || stored(COUNTDOWN_KEY) || own;
}

// Seconds left -> "9:58", "1:02:05"
function fmtLeft(left) {
  const h = Math.floor(left / 3600), m = Math.floor(left / 60) % 60, s = left % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}

// Puts the time into the clock, each digit in its own box of the same width (see .clock i in scene.css)
function setClock(text) {
  const el = $('#clock');
  if (el.textContent !== text) el.innerHTML = esc(text).replace(/\d/g, '<i>$&</i>');
}

// Calls draw(secondsLeft or null) at least four times a second and exactly when a second is over,
// so the clocks of all scenes change at the same moment
function runCountdown(owner, draw) {
  const target = countdownTarget(owner);
  const tick = () => {
    const t = target(), ms = t ? Math.max(0, t - Date.now()) : 0;
    draw(t ? Math.ceil(ms / 1000) : null);
    setTimeout(tick, Math.min(250, (ms % 1000) + 1));
  };
  tick();
}
