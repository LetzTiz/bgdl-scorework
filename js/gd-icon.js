/* A player's own cube from Geometry Dash, used by the match scene, the control panel and the players scene.

   GDIcon.find(name) -> address of the picture, or null if there is none.   GDIcon.state(name) -> {why, user} for the control panel.

   The browser asks by itself: OBS sits behind a normal internet connection, while Cloudflare's servers are often locked out by the
   Geometry Dash sites. The ways are tried one after the other, the first one with a picture wins:
     1. profile from GDBrowser, drawn by gdicon.oat.zone (knows the newest cubes)
     2. the picture GDBrowser draws itself
     3. our own Cloudflare function (functions/player-icon.js)
   What was found is remembered in OBS: for a day it is not asked for again, and after that it stays as long as nothing newer can be loaded.
   No permission from the sites is needed for the pictures themselves, only for reading the profile. */
const GDIcon = (() => {
  const SITE = 'https://gdbrowser.com/', RENDER = 'https://gdicon.oat.zone/icon.png', DAY = 864e5, KEY = 'gdleague-icon-';
  const running = {}, states = {}, id = n => String(n || '').trim().toLowerCase();
  const read = k => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* full or blocked: ask again next time */ } };

  // a colour as the renderer wants it: rrggbb if the profile has it, else its number in the game
  const colour = (rgb, n) => rgb && rgb.r !== undefined ? '#' + [rgb.r, rgb.g, rgb.b].map(v => (+v).toString(16).padStart(2, '0')).join('') : String(+n || 0);
  const drawn = p => RENDER + '?' + new URLSearchParams({ type: 'cube', value: +p.icon, color1: colour(p.col1RGB, p.col1), color2: colour(p.col2RGB, p.col2),
    ...(p.glow ? { color3: colour(p.colGRGB || p.col2RGB, p.colG ?? p.col2), glow: 1 } : {}) });
  const own = name => SITE + 'icon/' + encodeURIComponent(name) + '?size=auto';

  const picture = (src, ms = 9000) => new Promise(ok => {              // true if there really is a picture behind the address
    const img = new Image(), t = setTimeout(() => ok(false), ms);
    img.onload = () => { clearTimeout(t); ok(img.naturalWidth > 1); }; img.onerror = () => { clearTimeout(t); ok(false); }; img.src = src;
  });
  async function profile(name) {                                       // the profile, 'none' if there is no such player, null if GDBrowser can't be reached
    try {
      const r = await fetch(SITE + 'api/profile/' + encodeURIComponent(name), { signal: AbortSignal.timeout(8000) }), body = (await r.text()).trim();
      if (body === '-1' || r.status === 404) return 'none';
      const p = JSON.parse(body); return p && +p.icon ? p : null;
    } catch (e) { return null; }
  }
  async function look(name, report = () => {}) {                       // report(step, ok, detail) is for the test page
    const p = await profile(name); report('profile', p === 'none' ? 'none' : !!p, p && p.username);
    if (p === 'none') return { why: 'none' };
    const ways = p ? [['drawn', drawn(p)], ['own', own(p.username || name)], ['server', 'player-icon?name=' + encodeURIComponent(name)]]
                   : [['server', 'player-icon?name=' + encodeURIComponent(name)], ['own', own(name)]];
    for (const [step, src] of ways) { const ok = await picture(src); report(step, ok, src); if (ok) return { src, user: p && p.username || name }; }
    return { why: 'offline' };
  }
  function find(name) {
    const k = id(name), old = k && read(k);
    if (!k || /^player \d$/.test(k)) return Promise.resolve(null);
    return running[k] = running[k] || (async () => {
      const usable = old && old.src && await picture(old.src);
      if (usable && Date.now() - old.at < DAY) { states[k] = old; return old.src; }
      const r = await look(String(name).trim());
      if (r.src) { write(k, { ...r, at: Date.now() }); states[k] = r; return r.src; }
      states[k] = r; setTimeout(() => delete running[k], 6e4);           // ask again in a minute at the earliest
      return r.why === 'offline' && usable ? old.src : null;
    })();
  }
  return { find, look, state: name => states[id(name)] || null };
})();
