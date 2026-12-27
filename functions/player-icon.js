/* Cloudflare Pages Function: /player-icon?name=<Geometry Dash name> -> the player's cube in the player's colours (PNG), 404 if there is no such player.

   The profile (icon number and colours) comes from GDBrowser, the picture from the icon renderer by oatmealine. Neither can be
   relied on from a browser directly, so Cloudflare asks them and keeps the answer for a day. ?info=1 shows what came back instead of the picture. */
const PROFILE = 'https://gdbrowser.com/api/profile/', RENDER = 'https://gdicon.oat.zone/icon.png';
const KEEP = 86400, AGENT = 'bgdl-scorework (+https://github.com/LetzTiz/bgdl-scorework)';

const get = (url, accept) => fetch(url, { headers: { Accept: accept, 'User-Agent': AGENT }, signal: AbortSignal.timeout(8000), cf: { cacheTtl: KEEP, cacheEverything: true } });
const text = (body, status) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': status === 404 ? 'public, max-age=3600' : 'no-store' } });
// a colour as the renderer wants it: #rrggbb if the profile has it (all newer colours), else its number
const colour = (rgb, id) => rgb && rgb.r !== undefined ? '#' + [rgb.r, rgb.g, rgb.b].map(v => (+v).toString(16).padStart(2, '0')).join('') : String(+id || 0);

export async function onRequestGet({ request }) {
  const q = new URL(request.url).searchParams, name = (q.get('name') || '').trim().slice(0, 30), info = q.has('info');
  if (!name) return text('name is missing', 400);
  const seen = { name };
  const stop = (why, status) => info ? Response.json({ ...seen, error: why }, { headers: { 'Cache-Control': 'no-store' } }) : text(why, status);
  try {
    const r = await get(PROFILE + encodeURIComponent(name), 'application/json'), body = await r.text();
    seen.profile = r.status;
    if (body.trim() === '-1' || r.status === 404) return stop('no player with this name', 404);
    let p; try { p = JSON.parse(body); } catch (e) { seen.answer = body.slice(0, 120); }
    if (!r.ok || !p || !p.icon) return stop('GDBrowser did not send a profile', 502);
    const url = RENDER + '?' + new URLSearchParams({ type: 'cube', value: +p.icon, color1: colour(p.col1RGB, p.col1), color2: colour(p.col2RGB, p.col2), ...(p.glow ? { color3: colour(p.colGRGB || p.col2RGB, p.colG ?? p.col2), glow: 1 } : {}) });
    Object.assign(seen, { username: p.username, icon: p.icon, col1: p.col1, col2: p.col2, glow: !!p.glow, url });
    const img = await get(url, 'image/png'), type = img.headers.get('Content-Type') || '';
    seen.picture = img.status + ' ' + type;
    if (!img.ok || !type.startsWith('image/')) return stop('the icon renderer did not send a picture', 502);
    if (info) return Response.json(seen, { headers: { 'Cache-Control': 'no-store' } });
    return new Response(img.body, { headers: { 'Content-Type': type, 'Cache-Control': `public, max-age=${KEEP}` } });
  } catch (e) { return stop(String(e.message || e), 502); }
}
