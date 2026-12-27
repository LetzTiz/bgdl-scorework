/* icon.html: a player puts his cube together and gets a code for it. Opened from the control panel (?in=panel) it hands the code over directly. */
(() => {
  const $ = s => document.querySelector(s), q = new URLSearchParams(location.search), PANEL = q.get('in') === 'panel', PER = 36;
  const saved = () => { try { return localStorage.getItem('gdleague-my-icon'); } catch (e) { return ''; } };
  const me = GDIcon.parse(q.get('code')) || !PANEL && GDIcon.parse(saved()) || { cube: 1, a: 0, b: 3, glow: null };
  const TABS = { t1: 'a', t2: 'b', t3: 'glow' };
  let which = 'a', page = Math.floor((me.cube - 1) / PER);
  const pages = Math.ceil(GDIcon.CUBES / PER);

  // colors in the order of the rainbow, greys first
  const list = GDIcon.COLORS.map((hex, n) => {
    const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    const h = !d ? -1 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { n, hex, sort: d < .06 ? -10 + (1 - max) : Math.round(h * 2) % 12 * 10 + (1 - (max - d * .5)) };
  }).sort((x, y) => x.sort - y.sort);
  $('#sw').innerHTML = '<button class="off" data-n="" hidden>No glow</button>' + list.map(c => `<button data-n="${c.n}" style="background:#${c.hex}" aria-label="Color ${c.n}"></button>`).join('');

  function cubes() {
    $('#page').textContent = `${page + 1} / ${pages}`; $('#prev').disabled = !page; $('#next').disabled = page === pages - 1;
    $('#cubes').innerHTML = Array.from({ length: Math.min(PER, GDIcon.CUBES - page * PER) }, (_, i) => page * PER + i + 1)
      .map(n => `<button data-cube="${n}" aria-label="Cube ${n}"><img src="${GDIcon.url({ cube: n, a: 17, b: 12, glow: null })}" alt="" loading="lazy"></button>`).join('');
    $('#cubes').querySelectorAll('img').forEach(i => { i.onerror = () => { i.remove(); }; });
    marks();
  }
  function marks() {
    document.querySelectorAll('[data-cube]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.cube === me.cube));
    document.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', b.dataset.n === String(me[which] ?? '')));
    $('.off').hidden = which !== 'glow';
    Object.entries(TABS).forEach(([id, k]) => { const t = $('#' + id), i = t.querySelector('i'), none = me[k] === null; t.setAttribute('aria-pressed', which === k); i.className = none ? 'none' : ''; i.style.background = none ? '' : '#' + GDIcon.COLORS[me[k]]; });
  }
  let turn = 0;
  function draw() {
    const code = GDIcon.code(me), src = GDIcon.url(me), t = ++turn, img = new Image();
    $('#code').textContent = code; $('#done').textContent = PANEL ? 'Use this icon' : 'Copy code'; marks();
    if (!PANEL) try { localStorage.setItem('gdleague-my-icon', code); } catch (e) { /* not remembered then */ }
    $('#busy').hidden = false; $('#busy').textContent = 'Loading';
    img.onload = () => { if (t === turn) { $('#big').src = $('#small').src = src; $('#busy').hidden = true; } };
    img.onerror = () => { if (t === turn) { $('#big').removeAttribute('src'); $('#small').removeAttribute('src'); $('#busy').textContent = 'There is no picture of this cube'; } };
    img.src = src;
  }
  addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cube) { me.cube = +b.dataset.cube; draw(); }
    else if (b.dataset.n !== undefined) { me[which] = b.dataset.n === '' ? null : +b.dataset.n; draw(); }
    else if (TABS[b.id]) { which = TABS[b.id]; marks(); }
    else if (b.id === 'prev' || b.id === 'next') { page += b.id === 'next' ? 1 : -1; cubes(); }
    else if (b.id === 'done') done(b);
  });
  async function done(b) {
    const code = GDIcon.code(me);
    if (PANEL) return parent.postMessage({ icon: code }, location.origin);
    try { await navigator.clipboard.writeText(code); b.textContent = 'Copied'; }
    catch (e) { getSelection().selectAllChildren($('#code')); b.textContent = 'Copy it by hand'; }
    setTimeout(() => { b.textContent = 'Copy code'; }, 2000);
  }
  if (PANEL) document.documentElement.classList.add('panel');
  cubes(); draw();
})();
