# Practice Room

Play along to any song with the drums pulled out. Slow it down without changing the pitch, loop a section, and keep a click locked to the beat.

Opened from witch.audio, it practises with the open song: a track follows the song's tempo at its own pitch and starts on its bars, parts of the song can step aside, there is a click for the song itself, and a loop of the drums or the music can stay in the song.

- `src/song.js` is that side of it. What it shares with Sigil Booth is in `packages/suite` (`beside.ts`, `beat.ts`).
- `public/dsp.js` pulls the drums out of the mix and finds the tempo. It runs in a Web Worker.
- `public/engine.js` is the player. It runs in an AudioWorklet.
- `src/main.js` is the page. Songs are saved in the browser on this device (IndexedDB).

## Run it

```sh
pnpm dev
```

The directory site at http://localhost:3000 links to it at `/practice-room`. On its own it runs at http://localhost:3001/practice-room/.
