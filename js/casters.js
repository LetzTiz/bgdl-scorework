/* ==========================================================================
   Casters scene – Discord call frame, corner countdown
   Needs js/scene.js (shared scene code) loaded first.
   ========================================================================== */

document.title = LEAGUE + ' – Casters';
if (params.get('corner') === 'right') $('#stage').classList.add('right');

drift(14);

/* ---------- teams in the corner ---------- */
watchTeams((A, B) => { drawLogo($('#logoA'), A); drawLogo($('#logoB'), B); });

/* ---------- countdown: same time as on the Starting Soon scene ---------- */
runCountdown(false, left => {
  const done = !left;                                  // time is up, or no start time is set
  $('#corner').classList.toggle('done', done);
  setClock(done ? 'Live soon' : fmtLeft(left));
});

/* ---------- call frame ---------- */
// Outside OBS, say what goes into the frame
if (!window.obsstudio) $('#hint').textContent = 'Discord call screen share';

/* ---------- entrance animation, replayed each time the scene goes live in OBS ---------- */
// OBS reports "active" when the transition starts, so it waits until the stinger clears the screen
function enter(wait = 1.1) {
  const st = $('#stage');
  st.style.setProperty('--wait', wait + 's');
  st.classList.remove('enter'); void st.offsetWidth; st.classList.add('enter');
}
enter(0);
addEventListener('obsSourceActiveChanged', e => { if (e.detail && e.detail.active) enter(); });
