# Beans GD League

Standings website and OBS overlay for the Beans GD League. Data comes from the league Google Sheet.

## Files

```
index.html              standings website (Gold League / Silver League)
overlay.html            OBS scene "Match" (#overlay) and the control panel (#control)
starting.html           OBS scene "Starting Soon": both logos, countdown, chat frame
chat.html               YouTube live chat for the chat frame, opens the stream from the control panel
players.html            OBS scene "Players": who plays today (picture, name, country, hardest)
casters.html            OBS scene "Casters": Discord call frame, corner countdown
config.js               settings: league name, sheet link, tabs, divisions  <- edit this
js/
  sheet.js              loads and reads the Google Sheet (used by both pages)
  overlay.js            match scene and control panel: scores, timer, pop-ups
  music.js              music while waiting: player, song title, songs in the control panel
  waiting.js            running cube on the waiting screen of the match scene
  scene.js              shared code of the OBS scenes (teams, logos, shared countdown)
  starting.js           Starting Soon scene
  casters.js            Casters scene
  players.js            Players scene
  replay.js             slow-motion replay after "Level beaten" (needs obs/replay.lua)
  gd-icon.js            a player's cube from Geometry Dash, drawn from a short code (gdicon.oat.zone)
  icon-picker.js        the page icon.html, where players put their cube together
  flags.js              country flags (country-flag-icons, MIT licence)
  standings/
    state.js            shared state
    teams.js            Teams and Roster tabs
    logos.js            team logos
    table.js            league table
    matches.js          match days and match cards
    roster.js           roster window
    main.js             start-up, events, loading
css/
  overlay.css           control panel
  match.css             match scene
  scene.css             shared look of the OBS scenes (colours, background)
  starting.css
  casters.css
  players.css
  standings/
    base.css            colours, fonts, frames, messages
    header.css          title and Gold / Silver switch
    table.css           league table
    matches.css         match cards
    roster.css          roster window
logos/                  team logos, e.g. requiem-aeternam.png
  stream/               the same logos cut out (PNG), only used by the OBS scenes; without one, the normal logo is shown.
                        Click the logo in the control panel (Setup) to choose between the two for a team
stinger/
  bgdl-stinger.webm     stinger transition for OBS (transparent, GD cube jump)
  stinger.html          its source; open it to watch the animation
functions/              run on Cloudflare by themselves: find-level.js searches for levels that are not on AREDL
levels/                 own level pictures, e.g. sonic-wave.jpg (optional)
obs/                    auto-refresh.lua: OBS script that refreshes the scenes after OBS has started; replay.lua: OBS script for the replays;
                        stream-deck.lua: OBS script with hotkeys for the buttons of the panel;
                        youtube-chat.css: look of the YouTube chat in OBS
players/                player pictures, e.g. player-one.png (optional)
fonts/                  BGDL Condensed, the font of the OBS scenes (narrower Anton, free, OFL);
                        Inter and Chakra Petch for the control panel (free, OFL)
```

The script order in index.html matters: config.js, then js/sheet.js, then the standings files.

## Where it runs (Cloudflare Pages)
https://bgdl-standings.pages.dev/ is built from this repository: everything on `main` goes live by itself after about a minute.
Other branches get their own preview address, which Cloudflare posts in the pull request.

The control panel and the OBS scenes talk to each other through the browser storage of one address, so use the same
address for all of them (not the panel from a preview and the scenes from the live site).

## Match scene in OBS
1. New scene "Match". Add a Browser source (1920×1080): `https://bgdl-standings.pages.dev/overlay#overlay`
2. Below it, add the four gameplay sources, each **896×504** (a browser source for every online player, a game capture only for a game on this PC):

   | | Team 1 (left) | Team 2 (right) |
   |---|---|---|
   | upper row | x 64, y 72 | x 960, y 72 |
   | lower row | x 64, y 576 | x 960, y 576 |

3. Docks → Custom Browser Docks: `https://bgdl-standings.pages.dev/overlay#control`

The control panel has two tabs (next to each other if the window is wide enough):
- **Live**: score and timer, best % per player, Beaten, Reveal level, End round / Next round, and what is shown on stream (Standings, Match day,
  Orbs, Stats, Level, Teams, Hardest, Top 8; a second click hides it). More: correct the score, own message, restart round, new match.
- **Setup**: start time, teams, players, level. ✎ opens the fields that are normally filled in by themselves. More: rounds, minutes, tags, sheet.

"Died at" + Enter raises the best % when it is higher and shows the pop-up. To correct a best %, click on the number.
Hold the mouse over a button to see its key: P timer, 1–4 player, S stats, T / M / O / L / V / D / B sidebar, K technical break, H hide.

The control panel also fills the other scenes: team names, colours and logos are the same everywhere.
Teams and players are chosen from lists that come from the sheet (Schedule and Roster tabs). The columns "Players A" and "Players B" of the
schedule are the lineup (managers enter it with `/lineup` in Discord): both players are chosen by themselves as soon as the teams are chosen,
and a changed lineup is taken over until the first round starts. Players chosen by hand stay. A new team brings its players, logo,
league, match day and table with it. "Other …" at the end of a list turns it into a text field, for guests and substitutes. Tag, colour and uploaded pictures are
remembered for each team and player.

The dots at the bottom of Setup show which scenes are connected. If one stays grey: refresh it in OBS (Properties → Refresh cache of current page).
Panel and scenes must run in the same OBS and use the same address. After an update of this project, OBS keeps showing the old version until
the panel and the scenes are refreshed: press "Reload" next to the dots. The button turns orange when there is a new version.

### Scenes stay empty after OBS was restarted
OBS loads each browser source once at the start. If the site can't be reached at that moment (Wi-Fi not ready yet), the scene stays empty until
it is refreshed. `obs/auto-refresh.lua` does that by itself 5, 20 and 60 seconds after OBS has started, but never while streaming or recording.
Install it once: download the file, keep it in a fixed place, then OBS > Tools > Scripts > + > choose the file. It also has a button
"Refresh all now".

Level reveal: type the level name or the level ID in the control panel. Extreme demons come from the AREDL API with their place,
every other level from GDHistory (history.geometrydash.eu) through `functions/find-level.js`. If several levels have the same name,
the one on AREDL wins, then the most downloaded rated demon; buttons under the field switch to the others. The picture comes from
Level Thumbnails (levelthumbs.prevter.me) or, if there is none, from the verification video. The panel shows the picture that was found. Own pictures: paste a link under ✎, or put `levels/<name>.jpg` into the project ("Sonic Wave" -> `levels/sonic-wave.jpg`).
If nothing is found, type the ID by hand under ✎; the reveal also works without a picture. "Reveal level" plays it (8 seconds).

Timer: 15 minutes per level, start and pause it with the button or the key P.
The round stops as soon as somebody beats the level (button "Beaten", a second click takes it back) or when the time
is up. Then check the best % of the others and press "End round".
"Technical break" (key K) stops the clock and covers the game windows until everything works again, with the waiting music.
It shows the level that is being played (only after it has been revealed) and the time that is left. "Continue" goes on
at the same time on the clock, with 3-2-1-GO for everyone. "End break" only brings the windows back, the clock stays paused.
"Time's up" (6 s), the round result and, after the last round, the match result (7 s each) play full screen on their own. The
winner gets the crown, the other team shrinks into the dark. The score at the top counts up when the result has gone.

Course of a round: the match scene waits for the level ("Waiting for the level"), "Reveal level" shows it and it stays on screen
("Get ready"), "Start" opens the game windows and counts 3-2-1-GO. The waiting screen and 3-2-1-GO can be switched off under Setup > More.

Music plays on Starting Soon and on the waiting screen and fades out at GO. No songs are part of this project: add yours under Setup > Music
(MP3, several at once), until then it stays quiet. Title and artist come from the file and can be corrected there; the songs of the official
levels by DJVI and Waterflame are recognised by their file name. They are shown in the bottom left corner when a song starts. The songs stay on
your computer. Volume and "next song" are under Live. The sound comes out of your speakers and is in the stream through "Desktop Audio"; with
"Control audio via OBS" in the browser source it gets its own fader instead.
During a round the song of the level can play: Setup > Level shows its number, title and artist by itself (AREDL and GDHistory). The file has to be
added once per song with "Add MP3", because Newgrounds doesn't let programs download: from the song's page on Newgrounds, or the file Geometry
Dash has already saved (`%localappdata%\GeometryDash\<number>.mp3`; several at once are sorted by their number). It starts at GO, pauses
with the clock and stops with the round. "Volume in the match" is under Setup > Music. Every artist on Newgrounds sets his own license, it is on
the page of the song.

Only use songs you are allowed to use, and copy their credit into the description of the stream (NCS and most others ask for that).

Who takes the lead (from 20 %) gets a band over the window, whoever dies from 80 % on a big "So close". The sign beside each window shows place,
name and best run and fills with the team colour as far as the player got; whoever beats the level gets it in gold with the time. Behind each team name in the scoreboard its logo
is shown large and pale in the team colour, it comes from the same logo by itself. The bar under the scoreboard shows
the points both teams would get if the round ended now. The last minute is announced, the last ten seconds are counted.

The sidebar (standings, match day, or what the players cost in the auction, from "Price (orbs)" in the Roster tab) slides in and leaves again after 12 seconds; the time can be changed in the control panel.
Keep the control panel open during the match: it reads the sheet and notices when the time is up.
`overlay?bg=0#overlay` leaves the orange background away.

More views, all of them fill themselves:
- **Level**: place on AREDL, GDDL tier, enjoyment, creator and style of the level (AREDL; only after "Reveal level")
- **Teams**: both teams side by side: place, points, results so far, last matches, hardest level, average hardest, before the first matchday also orbs spent
- **Hardest**: hardest level of each of the four players with its place on AREDL
- **Top 8**: the hardest levels players of this division have beaten

The places come from the column "Hardest" of the Roster tab and AREDL. Additions like "(video)" or "by ..." are ignored; if it isn't clear which level is
meant, no place is shown. The level name alone is the safest entry.

### Replays

After "Level beaten" the match scene can show the last seconds of the winner's window in slow motion. Install `obs/replay.lua` once
(OBS > Tools > Scripts > + > choose the file, keep the file where it is) and restart OBS. The script switches on OBS' replay buffer, starts it
together with the stream or a recording, and hands the clip over to the match scene. No extra scene or source is needed. The clips also stay
in your recording folder. "End round" ends a replay early. The control panel says under Setup > More whether replays are ready and can switch them off.

## Stream Deck
Scenes, microphone and stream: Elgato's plugin "OBS Studio" (actions Scene, Mute, Stream). The buttons of the control panel: `obs/stream-deck.lua`.
Install it once: download the file, keep it in a fixed place, then OBS > Tools > Scripts > + > choose the file. It adds hotkeys that work no
matter which window is open, even with the panel closed. On the Stream Deck use the action "Hotkey" with these keys:

| F13 | F14 | F15 | F16 | F17 | F18 |
|---|---|---|---|---|---|
| Reveal level | Start / Pause / Continue | Technical break | End round / Next round | Standings | Match day |

| F19 | F20 | F21 | F22 | F23 | F24 |
|---|---|---|---|---|---|
| Level | Teams | Hardest | Top 8 | Stats | Orbs |

They do the same as the buttons, only more careful: "End round" works when somebody has beaten the level or the time is up, "Next round" when the
result has gone. Other keys: OBS > Settings > Hotkeys, "BGDL: ...". The match scene must not be shut down while it is hidden (Properties of the
browser source, "Shutdown source when not visible" off).

## Players scene in OBS
Browser source (1920×1080): `https://bgdl-standings.pages.dev/players`
- Shows the four players from the control panel. When you pick a name there, country and hardest come from the Roster tab.
- Pictures: upload them in the control panel (circle next to the name) or put them into `players/`,
  named like the player in lower case with dashes: "Player One" -> `players/player-one.png`
- Without a picture the card shows the player's cube from Geometry Dash. Everybody puts it together once on `https://bgdl-standings.pages.dev/icon`
  and gets a short code like `c133-8-12g` (cube, color 1, color 2, g = glow, with a number behind it if the glow has its own color). The code goes into a column "Icon" anywhere in the Roster tab,
  or into the control panel under ✎ ("Choose" opens the same page there). gdicon.oat.zone draws the cubes
- No code, or the picture can't be loaded: a white cube on the team colour

## Starting Soon scene in OBS
Browser source (1920×1080): `https://bgdl-standings.pages.dev/starting`
- The start time is set in the control panel (Setup): type a time like 19:30 and press Enter, or use "In 10 min".
  Starting Soon and Casters follow right away. Without a start time they show "Starting soon" instead of a countdown.
- Without the control panel: `?until=19:30` or `?minutes=10` in the address. A time from the control panel always wins.
- The heading (e.g. Gold League / Matchday 3) and the table positions come from the sheet;
  `&heading=...&sub=...` sets them by hand, `&chat=0` hides the chat frame
- `&a=Team&b=Team` sets the teams; otherwise they come from the overlay control panel
- YouTube chat: add a second Browser source **above** it, 584×210, at x 668, y 792: `https://bgdl-standings.pages.dev/chat`.
  Switch on "Shutdown source when not visible" and paste `obs/youtube-chat.css` into "Custom CSS". For every stream, paste its link
  into the control panel (Setup > Live chat) before the scene is shown. If the scene is already visible, hide the source and show it again.

## Casters scene (Discord call) in OBS
1. New scene "Casters". Add a Browser source (1920×1080):
   `https://bgdl-standings.pages.dev/casters`
   The corner shows the start time from the control panel, like Starting Soon.
2. Above it, add the screen share of the Discord call: Window Capture of the call window
   (crop it with Alt+drag) and fit it into the 16:9 frame (inside 1696×954, from x=112, y=98).
3. Option: `&corner=right` puts the countdown in the top right.

## Stinger transition
1. Scene Transitions (bottom right in OBS) → `+` → Stinger.
2. Video file: `stinger/bgdl-stinger.webm`, Transition point: **750 ms** (Time), Audio: none.
3. Select it as the active transition and switch from Starting Soon to Casters.
