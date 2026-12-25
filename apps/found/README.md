# found fs-1

A pocket street sampler. Record keys, doors, bottles and footsteps. Every hit becomes a pad. Then sequence them, play an arp made from your own sounds, and perform live transitions.

- `src/main.js` is the whole instrument: hit chopping, sound analysis, the Web Audio engine, the sequencer and the screen.
- Pads and settings are saved in the browser on this device (IndexedDB and localStorage).
- "rec take" records what you play and downloads it as an audio file.
- The "build with Claude" button only works inside a Claude artifact. Here, "quick build" turns your pads into a track on its own.

## Inside witch.audio

The DAW opens found on top of a song (`@repo/suite/link`). Then tempo, swing, key and chords come from the song, and the sound goes through its Perc channel.

- "join" plays along for as long as the song runs.
- "in song" moves the drums into the song. Every edit goes along, and they stay when found is closed.

## Run it

```sh
pnpm dev
```

The directory site at http://localhost:3000 links to it at `/found`. On its own it runs at http://localhost:3002/found/.
