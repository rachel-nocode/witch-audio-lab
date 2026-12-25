# Hex Pad

Bends the parts of the open song in time: stutter, reverse, echo, sweep, chop, stop, crush and gap. The page has no sound of its own. It works on the song in witch.audio, so on its own it only links there.

- **Hold a pad** and the picked parts are twisted from the next sixteenth on. Slide sideways on the pad for a coarser or finer one. With "Keep moves" on, the move is written into the phrase and comes round again.
- **Lanes** show the phrase: what each part plays, and the twists on it. Tap or drag to paint with the last pad, drag a twist to move it, tap it to take it out.
- **Surprise me** writes a handful of twists that suit the song.
- **Change it up** lets the performer change them from round to round. What is new in a round is drawn in red.

Twists are part of the song (`Song.twists`). They play without the plugin, in the live set and in saved audio files. MIDI files and the Strudel code do not have them.

Where things are:

- `src/lanes.ts`, `src/pads.ts`: the two playing surfaces. `src/shape.ts` draws the picture of a twist for both.
- `src/phrase.ts`: places and lengths in the phrase, plain math with tests.
- `packages/suite/src/twists.ts`: what twists there are. `Link.twists` in `link.ts` is how this page reaches them.
- In `apps/witch-audio`: `src/brain/twists.ts` decides what a bar plays, `src/engine/hand.ts` makes the sound.

```sh
pnpm dev    # http://localhost:3005/hex-pad/
```
