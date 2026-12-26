/* Cloudflare Pages Function: /find-level?q=<level name or ID> -> {levels:[{id, name, creator, diff}]}, best match first.

   Finds levels that are not on AREDL. The data comes from GDHistory (history.geometrydash.eu), which can't be read
   from a browser directly, only from a server. Cloudflare runs this file by itself, there is nothing to set up. */
const SEARCH = 'https://history.geometrydash.eu/api/v1/search/level/advanced/';
const DIFF = { 1: 'Auto', 2: 'Easy', 3: 'Normal', 4: 'Hard', 5: 'Harder', 6: 'Insane', 8: 'Easy Demon', 9: 'Medium Demon', 10: 'Hard Demon', 11: 'Insane Demon', 12: 'Extreme Demon' };
const LIMIT = 20, KEEP = 600;                        // results per search, seconds an answer is kept
const norm = s => String(s || '').trim().toLowerCase();

const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: {
  'Content-Type': 'application/json', 'Cache-Control': status === 200 ? `public, max-age=${KEEP}` : 'no-store' } });

async function search(query, filter) {
  const url = new URL(SEARCH);
  url.search = new URLSearchParams({ query, filter, limit: LIMIT, sort: 'cache_downloads:desc' });
  const r = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'bgdl-scorework (+https://github.com/LetzTiz/bgdl-scorework)' },
    signal: AbortSignal.timeout(7000), cf: { cacheTtl: KEEP, cacheEverything: true },
  });
  if (!r.ok) throw new Error('GDHistory: HTTP ' + r.status);
  const d = await r.json();
  if (!Array.isArray(d.hits)) throw new Error('GDHistory: no result list');
  return d.hits.filter(h => h && h.online_id && h.cache_level_name).map(h => ({
    id: String(h.online_id), name: String(h.cache_level_name).trim(), creator: h.cache_username || '',
    diff: h.cache_stars > 0 && DIFF[h.cache_filter_difficulty] || '' }));
}

export async function onRequestGet({ request }) {
  const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 40);
  if (!q) return answer({ error: 'q is missing' }, 400);
  try {
    if (/^\d{5,10}$/.test(q)) return answer({ levels: await search('', `online_id = ${q}`) });
    // Many levels share a name: a rated demon with exactly this name wins, then the most downloaded level
    const same = l => norm(l.name) === norm(q);
    const demons = await search(q, 'is_deleted = false AND cache_stars > 0 AND cache_filter_difficulty >= 8');
    if (demons.some(same)) return answer({ levels: [...demons.filter(same), ...demons.filter(l => !same(l))] });
    const all = (await search(q, 'is_deleted = false')).filter(l => !demons.some(d => d.id === l.id));
    return answer({ levels: [...all.filter(same), ...demons, ...all.filter(l => !same(l))].slice(0, LIMIT) });
  } catch (e) {
    return answer({ error: String(e.message || e) }, 502);
  }
}
