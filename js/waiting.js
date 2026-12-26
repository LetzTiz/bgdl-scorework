/* ==========================================================================
   The cube on the waiting screen of the match scene: runs and jumps over spikes, without an end.
   Speed, height and length of the jump are the same as in stinger/stinger.html (measured from real gameplay).
   runner(canvas) returns a function that switches it on (true) and off (false).
   ========================================================================== */
function runner(canvas) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, B = 92;       // B: one block in pixels
  const GY = H - 60, AT = 560, SPEED = 10.43 * B, FROM = -2.342 * B, TO = 2.11 * B, HIGH = 2.139 * B, TURN = 39.95 / B, REST = GY - .473 * B;
  const WHITE = '#fff', INK = '#160501', rnd = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

  // spikes: [middle in blocks, how many]; the whole track repeats after LOOP blocks
  const TRACK = [[7, 1], [14, 3], [21.5, 2], [28, 1], [34.5, 3], [44, 2], [50.5, 3], [58, 1], [64.5, 2], [73, 3]], LOOP = 80 * B;
  const mod = (x, n) => ((x % n) + n) % n;
  function cubeAt(world) {
    const x = mod(world, LOOP);
    for (const [c] of TRACK) {
      const d = x - c * B; if (d <= FROM || d >= TO) continue;
      const p = (d - FROM) / (TO - FROM); return { y: REST - 4 * HIGH * p * (1 - p), rot: (d - FROM) * TURN, air: true };
    }
    return { y: REST, rot: 0, air: false };
  }

  // length of the path, so that the dashes of the trail stay where they are
  const STEP = 4, LEN = [0]; for (let x = STEP, y = cubeAt(0).y; x <= LOOP; x += STEP) { const n = cubeAt(x).y; LEN.push(LEN.at(-1) + Math.hypot(STEP, n - y)); y = n; }
  const PERIOD = LEN.at(-1) / Math.round(LEN.at(-1) / (.87 * B)), DASH = PERIOD * .52;

  function draw(t) {
    const here = 5 * B + t * SPEED, sx = world => AT + world - here;
    g.clearRect(0, 0, W, H); g.fillStyle = g.strokeStyle = WHITE;
    // trail
    g.lineWidth = .107 * B; g.lineJoin = 'round';
    for (let w = Math.floor((here - AT) / STEP) * STEP, on = false; ; w += STEP) {
      const end = w >= here - .3 * B, dash = !end && mod(LEN[mod(w, LOOP) / STEP | 0], PERIOD) < DASH;
      if (dash && !on) { g.beginPath(); g.moveTo(sx(w), cubeAt(w).y); g.globalAlpha = Math.min(1, Math.max(0, sx(w)) / 260); } else if (dash) g.lineTo(sx(w), cubeAt(w).y); else if (on) g.stroke();
      on = dash; if (end) break;
    }
    g.globalAlpha = 1;
    // little squares behind the cube while it is on the ground
    for (let i = Math.floor(t / .015), k = i - 26; k <= i; k++) {
      const b = k * .015, a = t - b, life = .16 + rnd(k) * .22, w = 5 * B + b * SPEED; if (a > life || k < 0 || cubeAt(w).air) continue;
      const s = (.1 + rnd(k + .5) * .13) * B * (1 - a / life), y = Math.min(GY - s / 2, GY - (.06 + rnd(k + .2) * .1) * B - (.15 + rnd(k + .7) * 1.1) * B * a);
      g.fillRect(sx(w) - .5 * B + (.2 + rnd(k + .3) * 1.3) * B * a - s / 2, y - s / 2, s, s);
    }
    // spikes and ground
    for (let n = Math.floor((here - AT) / LOOP); n * LOOP < here + W; n++) for (const [c, count] of TRACK) for (let i = 0; i < count; i++) {
      const x = sx(n * LOOP + (c + i - (count - 1) / 2) * B); if (x < -B || x > W + B) continue;
      g.beginPath(); g.moveTo(x, GY - .98 * B); g.lineTo(x + .488 * B, GY); g.lineTo(x - .488 * B, GY); g.fill();
    }
    const c = cubeAt(here), sq = (q, colour) => { g.fillStyle = colour; g.fillRect(-q * B / 2, -q * B / 2, q * B, q * B); };
    g.save(); g.beginPath(); g.rect(0, 0, W, GY); g.clip(); g.translate(AT, c.y); g.rotate(c.rot * Math.PI / 180);
    sq(1.094, WHITE); sq(1.013, INK); sq(.93, WHITE); sq(.533, INK); sq(.2, WHITE); g.restore();
    g.fillStyle = WHITE; g.fillRect(0, GY - 3, W, 6);
  }

  let on = false, t0 = 0;
  const loop = now => { if (!on) return; draw((now - t0) / 1000); requestAnimationFrame(loop); };
  return want => { if (want === on) return; on = want; if (on) { t0 = performance.now(); requestAnimationFrame(loop); } };
}
