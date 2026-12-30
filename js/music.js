/* ==========================================================================
   Music while everybody is waiting (Starting Soon and the waiting screen of the match scene)

   Songs: added in the control panel (Setup > Music). The files stay on this computer (IndexedDB of the browser in OBS), they are not
   uploaded anywhere. As long as there are none, it is quiet.
   It works like a radio: which song plays and where it is follows from the clock (t0 = when the list started), so all scenes
   carry on at the same place without talking to each other. Every new song shows its title and artist in the bottom left corner.

   During a round the song of the level can play (Setup > Level). Its number and title are found automatically, the file has to be added once,
   because Newgrounds doesn't let programs download: from Newgrounds, or the one Geometry Dash has already saved (<number>.mp3).
   It starts at GO, pauses together with the clock and is over when the round is. Without a file it stays quiet.
   ========================================================================== */
const Music = (() => {
  const KEY = 'gdleague-music', ON = 'gdleague-music-on';
  // songs of the official levels, as they are called in the game's folder Resources or on Newgrounds: these files have no proper title inside
  const KNOWN = { 'DJVI': { BackOnTrack: [522654, 'Back On Track'], DryOut: [498543, 'Dry Out'], BaseAfterBase: [404997, 'Base After Base'], CantLetGo: [485351, 'Can’t Let Go'], Cycles: [529148, 'Cycles'], xStep: [516735, 'xStep'] },
    'Waterflame': { Jumper: [168734, 'Jumper'], TimeMachine: [291458, 'Time Machine'], Clutterfunk: [505816, 'Clutterfunk'], Electroman: [479319, 'Electroman Adventures'], HexagonForce: [568699, 'Hexagon Force'], BlastProcessing: [507560, 'Blast Processing'], GeometricalDominator: [641172, 'Geometrical Dominator'] } };
  const known = file => {
    const n = file.replace(/\.\w{2,4}$/, '').replace(/\s*\(\d+\)$/, ''), id = (/^\d{4,}(?=\D|$)/.exec(n) || [])[0], key = n.toLowerCase().replace(/[^a-z]/g, '');
    for (const [artist, songs] of Object.entries(KNOWN)) for (const [f, [ng, title]] of Object.entries(songs)) if (id ? +id === ng : key === f.toLowerCase() || key === title.toLowerCase().replace(/[^a-z]/g, '')) return { title, artist, ncs: false };
    return null;
  };
  const NEW = () => ({ vol: 50, t0: 0, songs: [], mvol: 30, levels: {} });         // mvol: volume during a round, levels: key -> song
  const read = () => { try { return { ...NEW(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) { return NEW(); } };
  const change = f => { const d = read(); f(d); try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} return d; };

  // the song of this moment: {song, at: second in it, left: seconds until the next one, next}, or null without songs
  function current(d = read()) {
    const list = d.songs; if (!list.length) return null; const all = list.reduce((s, x) => s + x.dur, 0); let at = (((Date.now() - d.t0) / 1000) % all + all) % all, i = 0;
    while (i < list.length - 1 && at >= list[i].dur) at -= list[i++].dur;
    return { song: list[i], at, left: list[i].dur - at, next: list[(i + 1) % list.length] };
  }
  const skip = () => change(d => { const c = current(d); if (c) d.t0 -= c.left * 1000 + 5; });

  /* ---------- files ---------- */
  function store(mode, f) {
    return new Promise((ok, no) => {
      const o = indexedDB.open(KEY, 1); o.onupgradeneeded = () => o.result.createObjectStore('files'); o.onerror = () => no(o.error);
      o.onsuccess = () => { const t = o.result.transaction('files', mode), r = f(t.objectStore('files')); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; };
    });
  }
  const urls = {};      // loaded completely first: then every place in the song can be reached at once
  const urlOf = song => urls[song.id] ||= store('readonly', s => s.get(song.id))
    .then(b => { if (!b) throw new Error('file is gone'); return URL.createObjectURL(b); }).catch(e => { delete urls[song.id]; throw e; });

  // title and artist from the tags in the file, otherwise from its name ("Artist - Title [NCS Release].mp3", "123456_Title.mp3")
  async function describe(file) {
    const official = known(file.name); if (official) return official;
    const b = new Uint8Array(await file.slice(0, 300000).arrayBuffer()), tag = {}; let seen = file.name;
    if (String.fromCharCode(...b.slice(0, 3)) === 'ID3') {
      const v = b[3], n7 = p => b[p] << 21 | b[p + 1] << 14 | b[p + 2] << 7 | b[p + 3], n8 = p => (b[p] << 24 | b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3]) >>> 0;
      const end = Math.min(b.length, 10 + n7(6)), w = v < 3 ? 3 : 4; let p = 10; if (b[5] & 64 && v > 2) p += v > 3 ? n7(10) : n8(10) + 4;
      while (p + 2 * w < end && b[p]) {
        const id = String.fromCharCode(...b.slice(p, p + w)), size = v < 3 ? b[p + 3] << 16 | b[p + 4] << 8 | b[p + 5] : v > 3 ? n7(p + 4) : n8(p + 4), at = p + (v < 3 ? 6 : 10);
        if (/^(T|COM|W)/.test(id) && size > 1 && size < 5000) {
          const text = new TextDecoder(['windows-1252', 'utf-16', 'utf-16be', 'utf-8'][b[at]] || 'utf-8').decode(b.slice(at + 1, at + size)).replace(/\0+$/, '').replace(/\0/g, ' ').trim();
          seen += ' ' + text; if (/^(TIT2|TT2)$/.test(id)) tag.title = text; if (/^(TPE1|TP1)$/.test(id)) tag.artist = text;
        }
        p = at + size;
      }
    }
    const clean = s => (s || '').replace(/_/g, ' ').replace(/\s*[|｜].*$/, '').replace(/\s*[[(][^\])]*(ncs|nocopyright|copyright free|official|lyric|visuali|free download)[^\])]*[\])]/gi, '').replace(/\s+/g, ' ').trim();
    let title = clean(tag.title), artist = clean(tag.artist);
    let name = clean(file.name.replace(/\.\w{2,4}$/, '').replace(/^\d{4,}[_-]/, '')); if (!name.includes(' ')) name = name.replace(/-/g, ' ');
    const two = (title || name).split(/ [-–] /);          // "Artist - Title", unless the artist is known and somebody else
    if (two.length > 1 && (!artist || two[0].trim().toLowerCase() === artist.toLowerCase())) { artist ||= two[0].trim(); title = two.slice(1).join(' - ').trim(); }
    return { title: title || name, artist, ncs: /\bNCS\b|NoCopyrightSounds/i.test(seen) };
  }
  const duration = file => new Promise((ok, no) => { const a = new Audio(), u = URL.createObjectURL(file), done = f => { URL.revokeObjectURL(u); f(); };
    a.preload = 'metadata'; a.onloadedmetadata = () => done(() => Number.isFinite(a.duration) && a.duration > 1 ? ok(a.duration) : no(new Error('no length'))); a.onerror = () => done(() => no(new Error('no music file'))); a.src = u; });
  async function add(file) {
    const song = { id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...await describe(file), dur: await duration(file) };
    await store('readwrite', s => s.put(file, song.id)); change(d => { if (!d.songs.length) d.t0 = Date.now(); d.songs.push(song); });
  }
  const remove = id => { change(d => { d.songs = d.songs.filter(s => s.id !== id); d.t0 = Date.now(); }); return store('readwrite', s => s.delete(id)).catch(() => {}); };

  /* ---------- songs of the levels ---------- */
  const keyOf = L => +L.song > 0 ? 'ng' + L.song : L.id ? 'lv' + L.id : L.name ? 'ln' + L.name.trim().toLowerCase() : '';
  // files: <number>.mp3 (Geometry Dash) and <number>_Title.mp3 (Newgrounds) belong to that number, a single other file to the level L
  async function addLevel(files, L, info) {
    const mine = keyOf(L), out = { here: false, others: 0, bad: [] };
    for (const f of files) try {
      const n = (/^(\d{3,8})(?=\D)/.exec(f.name) || [])[1], key = n && !(files.length === 1 && !mine.startsWith('ng')) ? 'ng' + n : files.length === 1 ? mine : '';
      if (!key) { out.bad.push(f.name); continue; }
      const t = await describe(f), named = !/^\d+$/.test(t.title), known = key === mine && info || {}, song = { id: 'L' + key + '~' + Date.now().toString(36), title: known.title || (named ? t.title : ''), artist: known.artist || t.artist, ncs: t.ncs, dur: await duration(f) };
      await store('readwrite', s => s.put(f, song.id)); await removeLevel(key); change(d => { d.levels[key] = song; });
      if (key === mine) out.here = true; else out.others++;
    } catch (e) { out.bad.push(f.name); }
    return out;
  }
  function removeLevel(key) { const s = read().levels[key]; if (!s) return; change(d => { delete d.levels[key]; }); return store('readwrite', x => x.delete(s.id)).catch(() => {}); }

  /* ---------- playing it in a scene ----------
     want(): should there be music now?  box(): element for the song title
     round: {key(): the level's song, at(): seconds since GO, or null while no round is running} */
  function scene(want, box, round) {
    const audio = new Audio(); let active = true, id = null, level = 0, timer = 0, busy = false, play = 0;
    addEventListener('obsSourceActiveChanged', e => { active = !(e.detail && e.detail.active === false); });
    const api = { on: true };
    const levelSong = d => round && d.levels[round.key()];
    const here = (d = read()) => { const s = levelSong(d), t = s ? round.at() : null; if (t === null) return current(d); const at = t % s.dur; return { song: s, at, left: s.dur - at, next: s, match: true }; };
    function title(song) {
      const el = document.createElement('div'), at = box(); if (!at) return; at.querySelectorAll('.song').forEach(o => o.remove());
      el.className = 'song'; el.innerHTML = `<i><u></u><u></u><u></u></i><div><b></b><span></span></div>`;
      if (!song.title) return;
      el.querySelector('b').textContent = song.title; el.querySelector('span').textContent = [song.artist, song.ncs && 'NCS'].filter(Boolean).join(' · ');
      at.appendChild(el); setTimeout(() => el.classList.add('out'), 7500); setTimeout(() => el.remove(), 8200);
    }
    async function start(c) {
      busy = true; id = c.song.id;
      try {
        audio.src = await urlOf(c.song); await new Promise((ok, no) => { audio.oncanplay = ok; audio.onerror = no; audio.load(); });
        const h = here(); audio.currentTime = Math.min(h && h.song.id === id ? h.at : 0, c.song.dur - .1); await audio.play(); title(c.song);
      } catch (e) { if (!e || e.name !== 'NotAllowedError') { audio.pause(); id = null; await new Promise(r => setTimeout(r, 3000)); } }
      busy = false;
    }
    function step() {
      const d = read(), c = here(d), on = !!c && api.on && active && document.visibilityState === 'visible' && (c.match ? d.mvol > 0 : d.vol > 0 && want());
      if (on) play = c.match ? d.mvol : d.vol;
      if (levelSong(d)) urlOf(levelSong(d)).catch(() => {});               // ready before GO
      if (on) {
        // after a pause it begins with a new song; when the scene changes, the running one just goes on
        let last = 0; try { last = +localStorage.getItem(ON) || 0; localStorage.setItem(ON, Date.now()); } catch (e) {}
        if (!id && !c.match && Date.now() - last > 4000) { skip(); Object.assign(c, here()); }
        if (!busy) { if (c.song.id !== id) start(c); else if (audio.paused) audio.play().then(() => title(c.song), () => {});      // a normal browser wants a click first, OBS doesn't
          else if (Math.abs(audio.currentTime - c.at) > 1.5 && c.left > 1.5) audio.currentTime = c.at; }
        if (c.left < 20) urlOf(c.next).catch(() => {});
      }
      clearInterval(timer); timer = setInterval(() => {      // fades: in .8 s, out 1.2 s, and out at the end of a song
        level = Math.min(1, Math.max(0, level + (on ? .05 / .8 : -.05 / 1.2))); if (level < .001) level = 0;
        const v = play / 100, end = id && audio.duration ? Math.min(1, Math.max(0, (audio.duration - audio.currentTime) / 1.2)) : 1; audio.volume = Math.min(1, v * v * level * end);
        if (!level && !on && !busy && id) { audio.pause(); id = null; }
      }, 50);
    }
    step(); setInterval(step, 250);
    return Object.assign(api, { state: () => ({ id, playing: !audio.paused, at: audio.currentTime, volume: audio.volume }) });
  }

  /* ---------- control panel: songs under Setup, what plays now and the volume under Live ---------- */
  function panel(setup, live, round) {
    const h = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    setup.innerHTML = `<div class="songs"></div><label class="add">+ Add songs<input class="logoin" type="file" accept="audio/*,.mp3" multiple></label><p class="warn" hidden></p><label class="opt"><span>Volume in the match</span><input type="range" min="0" max="100" step="5" data-mvol></label>`;
    live.innerHTML = `<span class="now"></span><input type="range" min="0" max="100" step="5" title="Music volume, 0 = off"><button class="ic" title="Next song">⏭</button>`;
    const rows = setup.querySelector('.songs'), warn = setup.querySelector('.warn'), now = live.querySelector('.now'), vol = live.querySelector('input');
    const draw = () => { const l = read().songs; rows.innerHTML = l.length ? l.map(s => `<div class="line" data-song="${s.id}"><input data-f="title" value="${h(s.title)}" placeholder="Title"><input data-f="artist" value="${h(s.artist)}" placeholder="Artist"><button class="ic" title="Remove">✕</button></div>`).join('') : '<p>No songs yet, so it stays quiet while waiting</p>'; };
    const mvol = setup.querySelector('[data-mvol]'), inRound = d => round && round.at() !== null && d.levels[round.key()];
    const tell = () => { const d = read(), lv = inRound(d), s = lv || (current(d) || {}).song, v = lv ? d.mvol : d.vol; if (mvol !== document.activeElement) mvol.value = d.mvol; live.querySelector('button').hidden = !!lv || !s; now.textContent = !s ? '♪ No songs yet (Setup > Music)' : v ? '♪ ' + [s.title, s.artist].filter(Boolean).join(' – ') : '♪ Music off'; if (vol !== document.activeElement) vol.value = v; };
    setup.querySelector('.add input').addEventListener('change', async e => {
      const files = [...e.target.files], bad = []; e.target.value = ''; setup.querySelector('.add').classList.add('busy');
      for (const f of files) try { await add(f); } catch (x) { bad.push(f.name); }
      setup.querySelector('.add').classList.remove('busy'); warn.hidden = !bad.length; warn.textContent = bad.length ? 'Could not add: ' + bad.join(', ') : ''; draw(); tell();
    });
    rows.addEventListener('click', async e => { if (!e.target.closest('button')) return; await remove(e.target.closest('[data-song]').dataset.song); draw(); tell(); });
    rows.addEventListener('input', e => { const s = e.target.closest('[data-song]').dataset.song; change(d => { const x = d.songs.find(y => y.id === s); if (x) x[e.target.dataset.f] = e.target.value; }); tell(); });
    vol.addEventListener('input', () => { change(d => { d[inRound(d) ? 'mvol' : 'vol'] = +vol.value; }); tell(); });
    mvol.addEventListener('input', () => { change(d => { d.mvol = +mvol.value; }); tell(); });
    live.querySelector('button').addEventListener('click', () => { skip(); tell(); });
    draw(); tell(); setInterval(tell, 1000);
  }
  /* ---------- control panel: the song of the level under Setup > Level ----------
     level(): the level, info(level): promise of {title, artist} */
  function levelPanel(el, level, info) {
    let shown = '', note = '', names = {};
    const h = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function draw() {
      const L = level(), key = keyOf(L), d = read(), song = d.levels[key], n = +L.song > 0 ? +L.song : 0, now = [key, song && song.id, note, names[key] && names[key].title].join('|');
      el.hidden = !key; if (now === shown || !key || el.contains(document.activeElement) && document.activeElement.matches('input:not([type=file])')) return; shown = now;
      if (n && L.id && names[key] === undefined) { names[key] = null; info(L).then(x => { names[key] = x && x.title ? x : null; if (x && x.title) change(m => { const s = m.levels[key]; if (s && !s.title) Object.assign(s, { title: x.title, artist: x.artist }); }); draw(); }); }
      const t = names[key], name = t ? [t.title, t.artist].filter(Boolean).join(' – ') : n ? 'Song ' + n : L.song === 0 ? 'Song from the game itself' : 'Song not known';
      el.innerHTML = song ? `<b>♪</b><input data-f="title" value="${h(song.title)}" placeholder="Song title"><input data-f="artist" value="${h(song.artist)}" placeholder="Artist"><button class="ic" title="Remove the song">✕</button>${n && n < 1e7 ? `<a href="https://www.newgrounds.com/audio/listen/${n}" target="_blank" rel="noopener">License on Newgrounds</a>` : ''}`
        : `<span class="grow">♪ ${h(name)}</span>${n && n < 1e7 ? `<a href="https://www.newgrounds.com/audio/listen/${n}" target="_blank" rel="noopener">Newgrounds</a>` : ''}<label class="add">+ Add MP3<input class="logoin" type="file" accept="audio/*,.mp3,.ogg" multiple></label>${n ? `<small>Or take ${n}.mp3 from the folder %localappdata%\\GeometryDash</small>` : ''}`;
      if (note) el.insertAdjacentHTML('beforeend', `<small>${h(note)}</small>`);
    }
    el.addEventListener('change', async e => {
      if (e.target.type !== 'file') return; const files = [...e.target.files]; if (!files.length) return; el.querySelector('.add').classList.add('busy');
      const L = level(), r = await addLevel(files, L, names[keyOf(L)]);
      note = [r.others && `${r.others} song${r.others > 1 ? 's' : ''} saved for other levels.`, r.bad.length && `Could not add: ${r.bad.join(', ')}`].filter(Boolean).join(' '); draw(); setTimeout(() => { note = ''; draw(); }, 9000);
    });
    el.addEventListener('input', e => { const f = e.target.dataset.f; if (f) change(d => { const s = d.levels[keyOf(level())]; if (s) s[f] = e.target.value; }); });
    el.addEventListener('click', async e => { if (e.target.closest('button')) { await removeLevel(keyOf(level())); draw(); } });
    draw(); setInterval(draw, 1000);
  }
  return { scene, panel, levelPanel, addLevel, keyOf, add, remove, skip, current, read, describe };
})();
