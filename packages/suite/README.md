# @repo/suite

What makes the DAW witch.audio (`apps/witch-audio`) and the plugins one instrument. It has no sound of its own.

- `link.ts` is the agreement between the DAW and a plugin.
- `sounds.ts` is a store of recorded sounds that all apps of the site share.
- `look.css` is the look: colors, fonts and corner ticks. A plugin imports it, and puts `link.look` on its root element when it is inside the DAW.
- `scale.ts` turns scale steps into MIDI notes and back.
- `chords.ts` tells which chord sounds where, and which notes belong to it.
- `canvas.ts` prepares a canvas for a sharp screen.
- `beat.ts` and `beside.ts` are for plugins that play finished tracks: they follow the tempo and the beat of the song, let parts of it step aside, and keep a loop in it.
- `twists.ts` lists the timed changes that a song can make to its parts. `link.twists` reads and writes them, and plays them by hand.
- `set.ts` is the brain of the live set: which song comes next, and how one song turns into another.

## How a plugin joins in

The DAW opens a plugin in a frame inside its own page and puts a `Link` on `window.witchLink`. The plugin calls `findLink()`:

- It gets the link: it plays through `link.input(part)`, on the clock of the DAW. The faders, the Jam effects and recordings include it, and the song keeps playing while it opens and closes.
- It gets `null`: it was opened on its own and works as it always did.

`onTick` hands over the stretch of time to fill, and `stepsIn(tick)` lists its sixteenths with the swing of the song. A plugin in the DAW needs no clock and no timer.

What should stay in the song after the plugin closes is given to it: `keepSound()` puts the recording in the store, and `link.give()` adds patterns that play it. A gift takes the place of the recorded pattern that the same part had before, so a plugin can send every edit. The DAW then plays it by itself, also in saved files. Drum parts get hits, the other parts get notes in scale steps, so they move along when the song changes key. An instrument is one sound with `zones`: the same patch played on a few notes, one after the other. `link.cover()` lets a plugin play its own pattern live while it is open, instead of the kept one. A sound never changes once it is kept, so a song sounds the same when its pad is recorded again.

Phones only open the sound from inside a tap, so call `link.wake()` on taps that should sound while the song stands still.

To let a new plugin in, add it to `PLUGINS` in `apps/witch-audio/src/ui/plugins.ts`, and set `joins` on its card in `apps/web/app/data/tools.ts`. `/?plugin=found` opens the DAW with a plugin.

Call the functions that `onTick` and `onChange` return when the plugin's page goes away (`pagehide`).

## How a live set works

All songs have the same eight parts. In a blend, `planBlend` says for every bar which song each part comes from, so one player is enough for a phone.

- Tempos within 8 percent: a "mix". The beat goes on while parts change hands.
- Tempos further apart: a "break". The drums leave, the tempo travels, the drums return.

The next song is moved by at most two semitones, so that the keys fit.

## Limits

- One plugin at a time. Put aside, it plays on; closed, only what was given to the song stays.
- Plugins work inside the DAW on the website only. The version inside Claude is a single app without the other pages.
- Songs and sounds stay on the device they were made on.
