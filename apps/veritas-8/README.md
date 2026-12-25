# Veritas-8

Eight-voice subtractive synth with a live test bench. The bench measures the engine as it plays: spectrum, scope, filter response and DSP load.

- `public/dsp.js` is the sound engine. It runs in an AudioWorklet.
- `src/main.js` is the page: knobs, presets, keyboard, MIDI and the bench screens.

- `src/song.js` is what it does inside witch.audio, and `src/line.js` works out the notes.

## Inside witch.audio

Opened from the DAW, it plays a line in the open song: in its key, on its clock, through its mixer.

- The grid takes taps and drags. The pads only have notes of the key, and the ones of the current chord are lit.
- Pads play single notes, chords or an arpeggio. Record writes them into the line while it loops.
- Follow chords moves the line along with the harmony. Replace switches off what the song had in that part.
- In song leaves the line there: the synth is rendered on a few notes and kept as an instrument, so the song plays it by itself. While the plugin is open it plays live, so every knob is heard.

## Run it

```sh
pnpm dev
```

The directory site at http://localhost:3000 links to it at `/veritas-8`. On its own it runs at http://localhost:3008/veritas-8/.
