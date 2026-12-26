/* ==========================================================================
   Music while everybody is waiting (Starting Soon and the waiting screen of the match scene)

   Songs: added in the control panel (Setup > Music). The files stay on this computer (IndexedDB of the browser in OBS), they are not
   uploaded anywhere. As long as there are none, the free chiptunes from music/ play.
   It works like a radio: which song plays and where it is follows from the clock (t0 = when the list started), so all scenes
   carry on at the same place without talking to each other. Every new song shows its title and artist in the bottom left corner.
   ========================================================================== */
const Music = (() => {
  const KEY = 'gdleague-music', ON = 'gdleague-music-on';
  const FREE = [148.558, 145.632, 163.84].map((dur, i) => ({ id: 'free' + (i + 1), src: `music/action-chiptune-${i + 1}.mp3`, title: `Action Chiptune ${i + 1}`, artist: 'Juhani Junkala', dur }));
  const read = () => { try { return { vol: 50, t0: 0, songs: [], ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) { return { vol: 50, t0: 0, songs: [] }; } };
  const change = f => { const d = read(); f(d); try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} return d; };
  const listOf = d => d.songs.length ? d.songs : FREE;

  // the song of this moment: {song, at: second in it, left: seconds until the next one, next}
  function current(d = read()) {
    const list = listOf(d), all = list.reduce((s, x) => s + x.dur, 0); let at = (((Date.now() - d.t0) / 1000) % all + all) % all, i = 0;
    while (i < list.length - 1 && at >= list[i].dur) at -= list[i++].dur;
    return { song: list[i], at, left: list[i].dur - at, next: list[(i + 1) % list.length] };
  }
  const skip = () => change(d => { d.t0 -= current(d).left * 1000 + 5; });

  /* ---------- files ---------- */
  function store(mode, f) {
    return new Promise((ok, no) => {
      const o = indexedDB.open(KEY, 1); o.onupgradeneeded = () => o.result.createObjectStore('files'); o.onerror = () => no(o.error);
      o.onsuccess = () => { const t = o.result.transaction('files', mode), r = f(t.objectStore('files')); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; };
    });
  }
  const urls = {};      // loaded completely first: then every place in the song can be reached at once
  const urlOf = song => urls[song.id] ||= (song.src ? fetch(song.src).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }) : store('readonly', s => s.get(song.id)))
    .then(b => { if (!b) throw new Error('file is gone'); return URL.createObjectURL(b); }).catch(e => { delete urls[song.id]; if (song.src) return song.src; throw e; });

  // title and artist from the tags in the file, otherwise from its name ("Artist - Title [NCS Release].mp3", "123456_Title.mp3")
  async function describe(file) {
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

  /* ---------- playing it in a scene ----------
     want(): should there be music now?  box(): element for the song title */
  function scene(want, box) {
    const audio = new Audio(); let active = true, id = null, level = 0, timer = 0, busy = false;
    addEventListener('obsSourceActiveChanged', e => { active = !(e.detail && e.detail.active === false); });
    const api = { on: true };
    function title(song) {
      const el = document.createElement('div'), at = box(); if (!at) return; at.querySelectorAll('.song').forEach(o => o.remove());
      el.className = 'song'; el.innerHTML = `<i><u></u><u></u><u></u></i><div><b></b><span></span></div>`;
      el.querySelector('b').textContent = song.title; el.querySelector('span').textContent = [song.artist, song.ncs && 'NCS'].filter(Boolean).join(' · ');
      at.appendChild(el); setTimeout(() => el.classList.add('out'), 7500); setTimeout(() => el.remove(), 8200);
    }
    async function start(c) {
      busy = true; id = c.song.id;
      try {
        audio.src = await urlOf(c.song); await new Promise((ok, no) => { audio.oncanplay = ok; audio.onerror = no; audio.load(); });
        audio.currentTime = Math.min(current().song.id === id ? current().at : 0, c.song.dur - .1); await audio.play(); title(c.song);
      } catch (e) { if (!e || e.name !== 'NotAllowedError') { audio.pause(); id = null; await new Promise(r => setTimeout(r, 3000)); } }
      busy = false;
    }
    function step() {
      const d = read(), on = api.on && active && document.visibilityState === 'visible' && d.vol > 0 && want();
      if (on) {
        // after a pause it begins with a new song; when the scene changes, the running one just goes on
        let last = 0; try { last = +localStorage.getItem(ON) || 0; localStorage.setItem(ON, Date.now()); } catch (e) {}
        if (!id && Date.now() - last > 4000) skip();
        const c = current();
        if (!busy) { if (c.song.id !== id) start(c); else if (audio.paused) audio.play().then(() => title(c.song), () => {});      // a normal browser wants a click first, OBS doesn't
          else if (Math.abs(audio.currentTime - c.at) > 1.5 && c.left > 1.5) audio.currentTime = c.at; }
        if (c.left < 20) urlOf(c.next).catch(() => {});
      }
      clearInterval(timer); timer = setInterval(() => {      // fades: in .8 s, out 1.2 s, and out at the end of a song
        level = Math.min(1, Math.max(0, level + (on ? .05 / .8 : -.05 / 1.2)));
        const v = d.vol / 100, end = id && audio.duration ? Math.min(1, Math.max(0, (audio.duration - audio.currentTime) / 1.2)) : 1; audio.volume = Math.min(1, v * v * level * end);
        if (!level && !on && !busy && id) { audio.pause(); id = null; }
      }, 50);
    }
    step(); setInterval(step, 250);
    return Object.assign(api, { state: () => ({ id, playing: !audio.paused, at: audio.currentTime, volume: audio.volume }) });
  }

  /* ---------- control panel: songs under Setup, what plays now and the volume under Live ---------- */
  function panel(setup, live) {
    const h = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    setup.innerHTML = `<div class="songs"></div><label class="add">+ Add songs<input class="logoin" type="file" accept="audio/*,.mp3" multiple></label><p class="warn" hidden></p>`;
    live.innerHTML = `<span class="now"></span><input type="range" min="0" max="100" step="5" title="Music volume, 0 = off"><button class="ic" title="Next song">⏭</button>`;
    const rows = setup.querySelector('.songs'), warn = setup.querySelector('.warn'), now = live.querySelector('.now'), vol = live.querySelector('input');
    const draw = () => { const l = read().songs; rows.innerHTML = l.length ? l.map(s => `<div class="line" data-song="${s.id}"><input data-f="title" value="${h(s.title)}" placeholder="Title"><input data-f="artist" value="${h(s.artist)}" placeholder="Artist"><button class="ic" title="Remove">✕</button></div>`).join('') : '<p>3 free chiptunes, until you add songs</p>'; };
    const tell = () => { const d = read(), s = current(d).song; now.textContent = d.vol ? '♪ ' + [s.title, s.artist].filter(Boolean).join(' – ') : '♪ Music off'; if (vol !== document.activeElement) vol.value = d.vol; };
    setup.querySelector('.add input').addEventListener('change', async e => {
      const files = [...e.target.files], bad = []; e.target.value = ''; setup.querySelector('.add').classList.add('busy');
      for (const f of files) try { await add(f); } catch (x) { bad.push(f.name); }
      setup.querySelector('.add').classList.remove('busy'); warn.hidden = !bad.length; warn.textContent = bad.length ? 'Could not add: ' + bad.join(', ') : ''; draw(); tell();
    });
    rows.addEventListener('click', async e => { if (!e.target.closest('button')) return; await remove(e.target.closest('[data-song]').dataset.song); draw(); tell(); });
    rows.addEventListener('input', e => { const s = e.target.closest('[data-song]').dataset.song; change(d => { const x = d.songs.find(y => y.id === s); if (x) x[e.target.dataset.f] = e.target.value; }); tell(); });
    vol.addEventListener('input', () => { change(d => { d.vol = +vol.value; }); tell(); });
    live.querySelector('button').addEventListener('click', () => { skip(); tell(); });
    draw(); tell(); setInterval(tell, 1000);
  }
  return { scene, panel, add, remove, skip, current, read, describe };
})();
