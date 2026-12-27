/* A player's cube from Geometry Dash, described by a short code: c<cube>-<color 1>-<color 2>, for glow a g at the end, followed by
   the number of the glow color if it is not color 2: c133-8-12, c133-8-12g, c133-8-12g5.
   Players put it together on /icon (icon.html); it goes into the column "Icon" of the Roster tab or under ✎ into the control panel.
   gdicon.oat.zone draws the cube. The profiles in the game can't be read automatically: GDBrowser and the game's servers lock out other programs. */
const GDIcon = (() => {
  const RENDER = 'https://gdicon.oat.zone/icon.png', CUBES = 485;
  // the colors of the game, the position in the list is their number
  const COLORS = (`7dff00 00ff00 00ff7d 00ffff 007dff 0000ff 7d00ff ff00ff ff007d ff0000 ff7d00 ffff00 ffffff b900ff ffb900 000000 00c8ff afafaf 5a5a5a ff7d7d 00af4b
    007d7d 004baf 4b00af 7d007d af004b af4b00 7d7d00 4baf00 ff4b00 963200 966400 649600 009664 006496 640096 960064 960000 009600 000096 7dffaf 7d7dff
    fffa7f fa7fff 00ffc0 50320e cda576 b680ff ff3a3a 4d4d8f 000a4c fdd4ce beb5ff 700000 520200 380106 804f4f 7a3535 512424 a36246 754936 563528 ffb972
    ffa040 66311e 5b2700 472000 a77b4d 6d5339 513e2a ffffc0 fde0a0 c0ffa0 b1ff6d c0ffe0 94ffe4 43a18a 316d5f 265449 006000 004000 006060 004040 a0ffff
    010770 00496d 00324c 002638 5080ad 335375 233c56 e0e0e0 3d068c 370860 404040 6f49a4 54367f 422a63 fcb5ff af57af 824382 5e315e 808080 66033e 470134
    d2ff32 76bdff`).split(/\s+/);

  function parse(code) {                               // -> {cube, a, b, glow}, or null if it is not a code; glow is the number of its color or null
    const m = /^\s*c?\s*(\d{1,3})[^\da-z]+(\d{1,3})[^\da-z]+(\d{1,3})\s*(?:(g)\s*(\d{1,3})?)?[a-z]*\s*$/i.exec(String(code || ''));
    if (!m) return null;
    const o = { cube: +m[1], a: +m[2], b: +m[3], glow: m[4] ? +(m[5] || m[3]) : null };
    return o.cube >= 1 && COLORS[o.a] && COLORS[o.b] && (o.glow === null || COLORS[o.glow]) ? o : null;
  }
  const code = o => `c${o.cube}-${o.a}-${o.b}${o.glow === null ? '' : o.glow === o.b ? 'g' : 'g' + o.glow}`;       // the c in front keeps Google Sheets from making a date of it
  const color = n => n < 44 ? String(n) : '#' + COLORS[n];                // the newer colors by value
  function url(o) {                                    // address of the picture, for a code or for {cube, a, b, glow}; '' if there is none
    if (typeof o === 'string' || !o) o = parse(o); if (!o) return '';
    return RENDER + '?' + new URLSearchParams({ type: 'cube', value: o.cube, color1: color(o.a), color2: color(o.b), ...(o.glow === null ? {} : { color3: color(o.glow), glow: 1 }) });
  }
  return { parse, code, url, COLORS, CUBES };
})();
