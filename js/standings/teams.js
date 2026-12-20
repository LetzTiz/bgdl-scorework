/* ==========================================================================
   Standings – Teams and Roster tabs
   ========================================================================== */

// Teams tab -> [{name, captain, logo}]
function parseTeams(rows) {
  const H = headerOf(rows, ['team name']); if (!H) return [];
  const iN = idx(H.h, 'team name'), iL = idx(H.h, 'logo url', 'logo link', 'logo'), iM = idx(H.h, 'manager / captain', 'manager', 'captain');
  return rows.slice(H.i + 1).map(r => ({
    name: (r[iN] || '').trim(),
    logo: iL >= 0 ? imgUrl(r[iL]) : '',
    captain: iM >= 0 ? (r[iM] || '').trim() : '',
  })).filter(t => t.name);
}

// Roster tab -> [{team, slot, player, country, hardest, price}]  (empty slots are skipped)
function parseRoster(rows) {
  // look for the header by its text columns only: Google's export blanks out the labels of
  // number columns ("Slot", "Price (orbs)"), so "slot" may not be in the header row at all
  const H = headerOf(rows, ['team', 'player']); if (!H) return [];
  const c = { team: idx(H.h, 'team'), slot: idx(H.h, 'slot'), player: idx(H.h, 'player'), country: idx(H.h, 'country'),
              hardest: idx(H.h, 'hardest'), price: idx(H.h, 'price (orbs)', 'price') };
  // blanked labels: fall back to the sheet's fixed order (Team | Slot | Player | Country | Hardest | Price (orbs) | Bought on)
  const off = { team: -2, slot: -1, country: 1, hardest: 2, price: 3 };
  for (const k in off) if (c[k] < 0 && c.player + off[k] >= 0) c[k] = c.player + off[k];
  return rows.slice(H.i + 1).map(r => {
    const v = k => c[k] >= 0 ? String(r[c[k]] ?? '').trim() : '';
    return { team: v('team'), slot: v('slot'), player: v('player'), country: v('country'), hardest: v('hardest'), price: v('price') };
  }).filter(x => x.team && x.player);
}
