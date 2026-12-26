/* ==========================================================================
   Standings – match days and match cards
   ========================================================================== */

// Dates of a match day as one range: "15.01. – 21.01.2027". The time of each match is on its card.
function dateRange(dates) {
  const days = dates.map(d => {
    const m = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(d), iso = /(\d{4})-(\d{2})-(\d{2})/.exec(d);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : iso ? iso[0] : '';
  }).filter(Boolean).sort();
  if (!days.length) return [...new Set([dates[0], dates[dates.length - 1]])].join(' – ');     // other format: as in the sheet
  const [y1, m1, d1] = days[0].split('-'), [y2, m2, d2] = days[days.length - 1].split('-'), last = `${d2}.${m2}.${y2}`;
  return days[0] === days[days.length - 1] ? last : `${d1}.${m1}.${y1 === y2 ? '' : y1} – ${last}`;
}

function drawMatches(ms) {
  // default: the first match day that is still open (live or not played)
  const days = [...new Set(ms.map(m => m.week))];
  const open = days.find(d => ms.some(m => m.week === d && (isLive(m) || !played(m))));
  if (!days.includes(DAY)) DAY = open ?? days[days.length - 1];

  $('#days').innerHTML = days.map(d => {
    const all = ms.filter(m => m.week === d);
    const lv = all.some(m => isLive(m) && played(m)), fin = all.every(m => played(m) && !isLive(m));
    return `<button class="day ${d === DAY ? 'on' : ''} ${lv ? 'lvd' : ''} ${fin ? 'fin' : ''}" data-day="${esc(d)}" aria-pressed="${d === DAY}">${esc(d)}</button>`;
  }).join('');

  const list = ms.filter(m => m.week === DAY);
  const date = dateRange(list.map(m => m.date).filter(Boolean));
  $('#dayTitle').innerHTML = `Match Day ${esc(DAY)}` + (date ? `<small>${esc(date)}</small>` : '');

  $('#weeks').innerHTML = list.map(m => {
    const live = isLive(m), done = played(m);
    const w1 = done && !live && m.s1 > m.s2, w2 = done && !live && m.s2 > m.s1;
    const status = live ? '<em class="livetag">Live</em>' : done ? 'Final' : (m.date ? esc(m.date) : 'Upcoming');
    const row = (name, score, win, lose) =>
      `<div class="mr ${win ? 'win' : ''} ${lose ? 'lose' : ''}">${logo(name, '')}<button class="tn" data-team="${esc(name)}">${esc(name)}</button><span class="ms">${score ?? '–'}</span></div>`;
    return `<li class="match frame ${live ? 'live' : ''} ${done ? '' : 'up'}">
      <div class="mh"><span>${status}</span></div>
      ${row(m.t1, done ? m.s1 : null, w1, w2)}${row(m.t2, done ? m.s2 : null, w2, w1)}</li>`;
  }).join('');
}
