/* ==========================================================================
   Starting Soon scene – both teams, countdown, chat frame
   Needs js/scene.js (shared scene code) loaded first.
   ========================================================================== */

document.title = LEAGUE + ' – Starting Soon';
$('#league').textContent = params.get('heading') || LEAGUE;
$('#sub').textContent = params.get('sub') || '';

/* ---------- teams ---------- */
watchTeams((A, B) => {
  for (const [side, t] of [['a', A], ['b', B]]) {
    const el = $('#team' + side.toUpperCase());
    el.querySelector('.name').textContent = t.name;
    drawLogo(el.querySelector('.logo'), t);
  }
});

drift();

/* ---------- heading and table positions from the sheet ---------- */
watchMatchInfo(r => {
  $('#league').textContent = r.heading || LEAGUE;
  $('#sub').textContent = r.sub;
  $('#teamA .rec').textContent = r.rec.a || '';
  $('#teamB .rec').textContent = r.rec.b || '';
});

/* ---------- countdown to the start time from the control panel ---------- */
runCountdown(true, left => {
  const done = !left;                                  // time is up, or no start time is set
  $('.countdown').classList.toggle('done', done);
  $('#cdLabel').textContent = done ? '' : 'Starting in';
  setClock(left === null ? 'Starting soon' : done ? 'Starting now' : fmtLeft(left));
});

/* ---------- chat frame ---------- */
if (params.get('chat') === '0') $('#chat').classList.add('hidden');
// Outside OBS, show sample messages so you can see where the chat goes
if (!window.obsstudio) {
  $('#stage').classList.add('preview');
  $('#chatSlot').innerHTML = [['viewer123', 'hype!!'], ['geo_fan', 'FGD all the way'], ['bee_keeper', 'Hivemind takes this'], ['mod', 'Match starts soon, chat be nice']]
    .map(([u, t]) => `<p><b>${u}</b>${t}</p>`).join('');
}

/* ---------- music (songs and volume: control panel) ---------- */
window.MUSIC = Music.scene(() => true, () => $('#stage'));
