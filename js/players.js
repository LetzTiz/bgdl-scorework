/* ==========================================================================
   Players scene – who plays today: picture, name, country, hardest level
   Needs js/scene.js (shared scene code) and js/flags.js loaded first.
   ========================================================================== */

document.title = LEAGUE + ' – Players';
drift();

/* ---------- country name, code or flag emoji -> flag ---------- */
const COUNTRY = (() => {
  const map = { usa: 'US', 'united states of america': 'US', america: 'US', uk: 'GB', 'great britain': 'GB', britain: 'GB', england: 'GB-ENG', scotland: 'GB-SCT', wales: 'GB-WLS',
    korea: 'KR', 'republic of korea': 'KR', czechia: 'CZ', 'czech republic': 'CZ', turkey: 'TR', holland: 'NL', 'the netherlands': 'NL', uae: 'AE', vietnam: 'VN', bosnia: 'BA', macedonia: 'MK' };
  for (const lang of ['en', 'de']) {
    const names = new Intl.DisplayNames([lang], { type: 'region' });
    for (const code of Object.keys(FLAGS)) try { const n = names.of(code).toLowerCase(); if (!map[n]) map[n] = code; } catch (e) { /* no country code */ }
  }
  return map;
})();
function country(text) {
  const t = String(text || '').trim();
  const emoji = [...t].map(c => c.codePointAt(0) - 0x1F1E6).filter(n => n >= 0 && n < 26);
  const code = emoji.length === 2 ? String.fromCharCode(65 + emoji[0], 65 + emoji[1]) : FLAGS[t.toUpperCase()] ? t.toUpperCase() : COUNTRY[t.toLowerCase()] || '';
  let name = t;
  if (code.length === 2) try { name = new Intl.DisplayNames(['en'], { type: 'region' }).of(code); } catch (e) { /* keep the text */ }   // always in English
  return { flag: FLAGS[code] || '', name };
}

/* ---------- picture: uploaded in the control panel -> players/<name>.png/… -> the player's icon from Geometry Dash -> white cube ---------- */
function drawPicture(box, p) {
  const name = String(p.gd || p.name || '').trim(), icon = name && !/^Player \d$/.test(name) && !IN_PREVIEW_SAFE() && location.protocol !== 'file:' ? 'player-icon?name=' + encodeURIComponent(name) : '';
  const srcs = [p.avatar, ...['png', 'webp', 'gif', 'jpg', 'jpeg'].map(t => `players/${slug(p.name)}.${t}`), icon].filter(Boolean);
  const next = i => {
    if (i >= srcs.length) return;                       // the cube stays
    const img = new Image();
    img.onload = () => { if (srcs[i] === icon) { img.className = 'gd'; box.classList.add('gd'); box.querySelector('.cube').remove(); } box.appendChild(img); };
    img.onerror = () => next(i + 1);
    img.src = srcs[i];
  };
  next(0);
}

// Makes the text smaller until it fits into its line
function shrink(el) {
  el.style.fontSize = '';
  let size = parseFloat(getComputedStyle(el).fontSize);
  while (el.scrollWidth > el.clientWidth && size > 24) el.style.fontSize = (size -= 2) + 'px';
}

/* ---------- cards ---------- */
// Shown until the control panel has saved something (e.g. in the claude.ai preview)
const SAMPLE = [
  { name: 'Player 1', team: 'A', country: 'Germany', hardest: 'Bloodbath' }, { name: 'Player 2', team: 'A', country: 'United States', hardest: 'Cataclysm' },
  { name: 'Player 3', team: 'B', country: 'South Korea', hardest: 'Sonic Wave' }, { name: 'Player 4', team: 'B', country: 'France', hardest: 'Digital Descent' }];

let last = '';
function drawPlayers() {
  const S = readOverlay(), players = (S && S.players) || SAMPLE;
  const show = players.map(p => ({ name: p.name, team: p.team, country: p.country, hardest: p.hardest, avatar: p.avatar, gd: p.gd }));
  const key = JSON.stringify(show);
  if (key === last) return;                             // only redraw when something changed
  last = key;
  let n = 0;
  for (const side of ['A', 'B']) {
    const box = $('#cards' + side); box.innerHTML = '';
    for (const p of show.filter(p => p.team === side)) {
      const c = country(p.country), card = document.createElement('div');
      card.className = 'card';
      card.style.cssText = `--tc:var(--${side.toLowerCase()});--n:${n++}`;
      card.innerHTML = `<div class="pic"><div class="cube"><i></i></div></div>
        <div class="about"><div class="name">${esc(p.name)}</div>
          <div class="from">${c.flag}<span>${esc(c.name)}</span></div>
          <div class="hard">${p.hardest ? `<small>Hardest</small><b>${esc(p.hardest)}</b>` : ''}</div></div>`;
      box.appendChild(card);
      drawPicture(card.querySelector('.pic'), p);
    }
  }
  document.querySelectorAll('.card .name, .card .hard b').forEach(shrink);   // once all cards have their final width
}

watchTeams((A, B) => {
  for (const [side, t] of [['A', A], ['B', B]]) {
    const el = $('#team' + side);
    el.querySelector('b').textContent = t.name;
    drawLogo(el.querySelector('.logo'), t);
    shrink(el.querySelector('b'));
  }
});
watchMatchInfo(r => { $('#league').textContent = r.heading || LEAGUE; $('#sub').textContent = r.sub.split(' · ')[0]; });

/* ---------- entrance animation, replayed each time the scene goes live in OBS ---------- */
// OBS reports "active" when the transition starts, so it waits until the stinger clears the screen
function enter(wait = 1.1) {
  const st = $('#stage');
  st.style.setProperty('--wait', wait + 's');
  st.classList.remove('enter'); void st.offsetWidth; st.classList.add('enter');
}

document.fonts.load("88px 'BGDL Condensed'").catch(() => {}).then(() => { drawPlayers(); setInterval(drawPlayers, 1500); enter(0); });
addEventListener('obsSourceActiveChanged', e => { if (e.detail && e.detail.active) enter(); });
