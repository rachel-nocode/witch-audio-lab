# witch.audio

A pocket studio for techno, house, UK garage, jungle, drum and bass, trance, amapiano, lofi and ambient. It writes a whole song, plays it with [Strudel](https://strudel.cc), shows it like the head-up display of a cockpit, and lets you change every note. Made for a phone held in one hand; it also fits foldables, tablets and computers.

All sounds are made in code, no samples are used.

## Run it

```sh
pnpm dev
```

It is the home page of the site at http://localhost:3000, and also answers at `/witch-audio`. On its own it runs at http://localhost:3004/witch-audio/. A link such as `/witch-audio/?style=dub&seed=42` opens that very song.

Every visit starts with a song that was just made. The one from last time is one Undo away, and songs that were heard but not saved wait under "Earlier songs" in the menu. A tab that is loaded again goes on with its song if someone chose or changed it.

"Clip for Reels and TikTok" in the menu films about 15 seconds: the last bars before the drop and the drop, 1080 by 1920, with the live picture, the name and the sound. `bestCut` in `src/brain/form.ts` picks the bars and `src/save/clip.ts` films them while they play. The caption stays above the part that those apps cover with their own buttons.

The Tap Kit on the Jam screen has four pads for two thumbs. While it records, the section repeats and every tap goes to the nearest step of a two-bar loop, swing included. It lands in a layer of its own in the drum part, which gets locked. The song makes room: a drum that was tapped replaces the written one, and the other drums keep to their first sound. With "Groove help" every pad has a groove that fits the song. It pulls taps to it, lights up the pads, and plays by itself while a pad is held. `src/brain/taps.ts` does the work. Phones play sound and report touches late, so a timing check (`src/app/timing.ts`) measures that once.

"Send a link" in the menu packs the whole song, with every change, into the part of the link after `#`. That part never reaches a server. The same seed always gives the same song, so a link only names the seed and what was changed (`src/brain/recipe.ts`). That is why a change to the composer must not change what old seeds give: a test in `test/carry.test.ts` holds links that have to go on working. The first links carried every note, and still open. `src/brain/carry.ts` packs and reads both. A new field of `Song` has to be added to `src/brain/song-check.ts` too, or it gets lost on the way. Everything in such a link is checked, because a song turns into code that runs on the page. Code that somebody typed stays off until the person who opens the link allows it. Recorded sounds do not fit into a link and stay behind.

The app was called Isomer first. The directory site still sends `/isomer` links here, and songs are still stored under the old name, so nothing gets lost.

## Where things are

- `src/brain` writes the music: 53 styles, grooves, chords, melodies, song shapes. `invent.ts` bends the written lines, chords and shapes, so that no two songs are put together from the same pieces. It reads typed wishes, turns a song into Strudel code and back, and performs it bar by bar.
- `src/engine` plays it. `conductor.ts` runs the code, `console.worklet.ts` is the mixing desk (rooms, echoes, sidechain, and a level that keeps every song equally loud), `loudness.ts` says how loud that is, `bounce.ts` renders files.
- `src/sound` makes the drums and instruments.
- `src/pictures` draws the live pictures with WebGL2. `windshield.ts` picks one for every section of the song.
- `src/ui` holds the seven screens: Make, Edit, Mix, Song, Jam, Set and Code. `hud.ts` puts the readings on the glass.
- `src/save` writes MP3, WAV, MIDI and loops.
- `src/app` holds the open song, the saved songs, the live set (`live.ts`) and the links to Claude and to plugins.

## Every picture is a pad

A finger on the big picture plays the sound, and each picture does something else: echo on the river, a loop on the clock, another rhythm on the molecule. A tap still clears the glass, and a flick to the side brings another picture.

- `src/pictures/pads.ts` says what a finger does on each picture, sideways and up. A new picture needs a pad too, the type check asks for it.
- A pad can do three things: put an effect on the whole mix (`src/engine/touch.ts`), hold single parts back, or change the notes on their way to the sounds (`src/brain/vary.ts`). The song itself stays as it is, unless Perform is on.
- Six pictures play effect chains: echoes and halls that run into bands, gates and compressors (`src/engine/chains.ts`). `src/pictures/chains.ts` draws them, and buttons on Jam bring them up.
- `src/ui/play-pad.ts` follows the finger, and `src/ui/gesture.ts` tells a tap, a flick and playing apart.
- In `src/pictures/panels.ts` each picture answers the finger in its own way.

## The performance mode

While Perform is on, everything that is played on the picture, the FX pads and the filter pad stays in the song, and so in the MP3 and WAV. It is not in the loops, the MIDI file or the Strudel code.

- `src/app/hands.ts` follows the hands and writes down their moves. A move belongs to the section that it was played over (`Section.moves`), so it goes along when the section is copied or put elsewhere.
- `src/brain/moves.ts` says what the moves do in a bar. A picture is kept as the place of the finger, not as the effect, so it follows when the song changes key.
- The desk gets them as `acts`, live and in a file alike. A real hand comes before a recorded one.
- `src/ui/moves.ts` has the button and the list where each move can be taken out.

## The live set

The Set screen leads from one song to the next, by hand or by itself. `live.ts` keeps the next song ready, `src/brain/blend.ts` says who plays what in every bar, and `conductor.ts` puts such a bar together from both songs. How songs are picked and blended is explained in `packages/suite/README.md`.

## Teach it new words

The wish box reads plain English. To add a word, put it here in `src/brain`:

- Genres, artists and scenes: the `words` of a style in `styles.ts`.
- Moods: `FEELINGS` in `vocabulary.ts`, or `BLENDS` for a mood that is made of others.
- What a song borrows from another style, such as the drums in "latin techno": `LENDS` in `wish.ts`.
- Rhythms with a name, such as "offbeat": `FIGURES` in `grooves.ts`.
- Everything else, such as sounds, parts and actions: `vocabulary.ts`.

## Two builds

- `pnpm build` makes the page for the directory site.
- `pnpm build:artifact` makes `dist-artifact`, which runs inside Claude as an artifact. There, wishes that the built-in reader does not understand go to Claude, and songs are also kept in the viewer's own private space.

`vite.config.ts` patches two places in superdough at build time, and stops the build if they no longer fit.

## Tests and tools

- `pnpm test` checks the composer, the Strudel code, the wish reader, the mixing desk with all its effects, the pads and the sums behind the head-up display.
- `node tools/levels.mjs` measures how loud every sound is and rewrites `src/brain/levels.ts`. Run it with a filter after you change a sound, for example `node tools/levels.mjs '^dubsub$'`. It needs the dev server and Playwright.

## License

AGPL-3.0-or-later, because Strudel is. People who use the app must be able to get this source code: the license page links to it, and the menu links there. If you run a changed copy, let that link (`OWN_LICENSE` in `vite.config.ts`) lead to your own source.

The build collects the license texts of all packages in `licenses.txt`, below witch.audio's own license and the link to its source. Fonts and packages that run in a worker have to be named in `restOfLicenses` in `vite.config.ts`.
