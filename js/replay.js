/* Replay after "Level beaten": the winner's window in slow motion.

   The match scene asks OBS to save its replay buffer, obs/replay.lua hands the clip over in pieces (event "bgdl-replay"), and here the
   window of the winner is cut out of it. Without the script nothing happens and nothing is missing. */
const Replay = (() => {
  const SECONDS = 8, SPEED = .75, AFTER = 7600, WAIT = 14000;       // seconds shown, speed, ms after the win, longest wait for the clip
  const STATUS = 'gdleague-replay', W = 1680;                       // width of the picture on the screen (css/match.css)
  let want = null, parts = null, type = '', url = '';

  // what is cut out of the stream picture: the part of the window that the scoreboard and the pop-ups don't cover, always 2:1
  function cut(i) { const [x, y] = FRAMES[i], up = y < 300, w = up ? 796 : 872; return { x: x + (896 - w) * .35, y: up ? 177 : y + 14, w }; }

  addEventListener('bgdl-replay', e => {
    const d = e.detail || {};
    if (d.hello) try { localStorage.setItem(STATUS, JSON.stringify({ at: Date.now(), enabled: !!d.enabled, running: !!d.running })); } catch (x) { /* only for the panel */ }
    if (d.start !== undefined) { parts = []; type = d.start; }
    if (d.data && parts) parts.push(Uint8Array.from(atob(d.data), c => c.charCodeAt(0)));
    if (d.done && parts) { const blob = parts.length === d.done && new Blob(parts, { type: type === 'mkv' ? 'video/x-matroska' : 'video/mp4' }); parts = null; if (blob && want && !want.clip) load(blob, want); }
  });
  function load(blob, w) {
    if (url) URL.revokeObjectURL(url);
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url = URL.createObjectURL(blob);
    v.onloadedmetadata = () => { v.currentTime = Math.max(0, v.duration - SECONDS - .4); };
    v.onseeked = () => { v.onseeked = null; w.clip = v; };
    v.onerror = () => { want = null; };
  }

  function win(ev) {                                                 // called when "Level beaten" appears
    want = null;
    if (!S.replay || !window.obsstudio || !obsstudio.saveReplayBuffer || document.hidden) return;
    const w = want = { p: ev.p, sec: ev.sec, t: Date.now() };
    obsstudio.saveReplayBuffer();
    const go = () => {
      if (want !== w || !S.players[w.p].done || S.roundOver) return;  // taken back or already at the result
      if (w.clip) return show(w);
      if (Date.now() - w.t < AFTER + WAIT) setTimeout(go, 200);
    };
    setTimeout(go, AFTER);
  }
  function show(w) {
    want = null;
    const p = S.players[w.p], c = cut(w.p), k = W / c.w, pic = pictureFor(p), v = w.clip, secs = Math.min(SECONDS, v.duration) / SPEED;
    const el = fullScreen(document.querySelector('#app .fx2'), 'replay', `
      <div class="rfield"></div>
      <div class="rbox"><i></i></div>
      <div class="tag"><span><em></em>Replay</span></div>
      <div class="rname"><div class="rface">${pic.src ? `<img class="${pic.gd ? 'gd' : ''}" src="${pic.src}" alt="">` : '<div class="cube"><i></i></div>'}</div><b style="font-size:${fitSize(p.name, 104, 760)}px">${esc(p.name)}</b></div>
      ${w.sec ? `<div class="foot"><small>${esc(S.level.name || 'Level')}</small> ${mmss(w.sec)}</div>` : ''}`, .6 + secs);
    el.style.cssText += teamVars(p.team) + `;--secs:${secs}s;`;
    v.style.cssText = `position:absolute;left:${-c.x * k}px;top:${-c.y * k}px;width:${1920 * k}px;height:${1080 * k}px`;
    el.querySelector('.rbox').prepend(v);
    v.playbackRate = SPEED; setTimeout(() => v.play().catch(() => {}), 550);
  }
  // for the control panel
  function status() {
    let s; try { s = JSON.parse(localStorage.getItem(STATUS)); } catch (e) { /* nothing yet */ }
    if (!s || Date.now() - s.at > 12000) return 'Needs the script obs/replay.lua (OBS > Tools > Scripts)';
    return !s.enabled ? 'Restart OBS once to switch on the replay buffer' : s.running ? 'Ready' : 'Ready, starts together with the stream';
  }
  return { win, status };
})();
