/* ==========================================================================
   Sound effects of the match scene. Everything is made here with Web Audio, there are no sound files and nothing
   that belongs to anybody else. Volume: control panel, Setup > More.
   sfx('lead') plays a sound; `at` in play() is the time in seconds, matching the animations in css/match.css.
   ========================================================================== */
const SFX = (() => {
  let ac = null, out = null, noise = null, onAir = true;
  addEventListener('obsSourceActiveChanged', e => { onAir = !(e.detail && e.detail.active === false); });   // silent while the scene is not on stream
  addEventListener('pointerdown', () => ac && ac.resume());

  function start() {
    if (ac) return;
    ac = new AudioContext();
    const limit = ac.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 8; limit.connect(ac.destination);
    out = ac.createGain(); out.connect(limit);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  // gain that rises in `a` seconds to `v` and is gone after `len`
  function env(t, v, a, len, to = out) {
    const g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + len); g.connect(to); return g;
  }
  function osc(type, f, t, v, len, { a = .005, to, detune = 0, dest } = {}) {
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len * .6);
    o.detune.value = detune; o.connect(env(t, v, a, len, dest)); o.start(t); o.stop(t + len + .05);
  }
  function hiss(t, v, len, from, to, { a = .01, q = 1.2, type = 'bandpass' } = {}) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len); s.connect(f); f.connect(env(t, v, a, len)); s.start(t, Math.random()); s.stop(t + len + .05);
  }
  const boom = (t, v = .9, len = .9) => { osc('sine', 150, t, v, len, { to: 42 }); hiss(t, v * .35, .12, 2400, 300, { a: .002, type: 'lowpass' }); };
  const whoosh = (t, v = .3, len = .6) => hiss(t, v, len, 300, 3200, { a: len * .55 });
  // brass-like chord: detuned saws through a filter that opens quickly
  function stab(t, notes, v = .16, len = .6) {
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(4200, t + .06); f.frequency.exponentialRampToValueAtTime(700, t + len); f.connect(out);
    for (const n of notes) for (const d of [-7, 7]) osc('sawtooth', 440 * 2 ** ((n - 69) / 12), t, v, len, { a: .012, detune: d, dest: f });
  }
  const bell = (t, f, v, len) => [1, 2.01, 2.76, 5.4].forEach((k, i) => osc('sine', f * k, t, v / (i + 1), len / (1 + i * .5)));

  const play = {
    count: t => { osc('square', 440, t, .22, .26); boom(t, 1.1, .6); },
    go:    t => { boom(t, 1, 1.1); stab(t, [50, 57, 62, 66, 69], .13, 1.1); hiss(t, .3, .7, 3500, 500); },
    best:  t => { osc('triangle', 659, t, .5, .22); osc('triangle', 988, t + .09, .5, .45); },
    lead:  t => { whoosh(t, .22, .3); boom(t + .16, .8, .7); stab(t + .16, [50, 57, 62], .15, .3); stab(t + .36, [53, 60, 65, 69], .15, .75); },
    close: t => { boom(t, 1, .8); stab(t, [45, 51, 57, 58], .14, .9); boom(t + .42, .55, .5); },
    win:   t => { boom(t, 1, 1.2); [62, 66, 69].forEach((n, i) => stab(t + .1 + i * .13, [n, n - 12], .15, .22)); stab(t + .52, [50, 57, 62, 66, 69, 74], .13, 1.9); boom(t + .52, .8, 1.2); hiss(t + .52, .16, 1.6, 6000, 1500); },
    level: t => { whoosh(t, .35, .5); boom(t + .5, .7, .8); hiss(t + .6, .3, .95, 250, 5000, { a: .85 }); boom(t + 1.55, 1, 1.4); stab(t + 2.15, [50, 57, 62, 65, 69], .14, 1.6); whoosh(t + 6.9, .28, .6); },
    timeup:t => { whoosh(t, .35, .5); for (let i = 0; i < 5; i++) osc('square', i % 2 ? 1100 : 1400, t + .9 + i * .2, .07, .05); bell(t + 1.75, 392, .4, 2.6); boom(t + 1.75, .9, 1); bell(t + 2.25, 392, .28, 2.4); whoosh(t + 5, .28, .6); },
    result:t => { whoosh(t, .35, .5); boom(t + .6, .7, .8); hiss(t + 1, .22, .9, 300, 4000, { a: .8 }); boom(t + 1.9, 1, 1.3); stab(t + 1.9, [50, 57, 62, 66], .14, .5); stab(t + 2.4, [55, 62, 67, 71, 74], .13, 1.8); whoosh(t + 6, .28, .6); },
    final: t => { for (let i = 0; i < 3; i++) stab(t + i * .24, [57 + (i === 2 ? 5 : 0), 45], .16, i === 2 ? .8 : .18); boom(t + .48, .9, .9); },
    last:  t => { osc('square', 880, t, .2, .2); boom(t, 1, .5); },
    drop:  t => { whoosh(t, .35, .35); boom(t + .2, 1, .7); },
  };
  return name => {
    const v = clamp(+S.sound || 0, 0, 100) / 100; if (!v || !onAir || !play[name]) return;
    try { start(); if (ac.state === 'suspended') ac.resume(); out.gain.value = v * v * 1.4; play[name](ac.currentTime + .02); } catch (e) { /* no sound output: go on without */ }
  };
})();
function sfx(name) { if (MODE === 'overlay') SFX(name); }
