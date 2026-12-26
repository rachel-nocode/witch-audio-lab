# Ghost Choir

A choir of ghosts that sings where your fingers are. It follows the chords of the open song.

- **The stage**: up is higher, left to right opens the mouth from "oo" over "ah" to "ee". The lines are the notes of the chord that sounds now. A finger that stays down moves along when the chord changes.
- **Voices**: one finger sings alone, or with one or two more voices of the chord below it.
- **Notes**: only those of the chord, or all of the key.
- **Record** writes down what the fingers sing. It goes round with the chords, so more can be sung on top.
- **Sing for me** writes a new phrase over the chords.
- **Sings in** picks the part of the song. "Only choir" switches off what the song had there.

What was recorded or written stays in the song and plays without the plugin. The song gets one instrument per mouth, recorded on a few notes. Slides become a short slide into the note, and the mouth of a note is the closest of the three.

On its own the page brings four chords along, and nothing is kept.

Where things are:

- `src/voice.ts` is the sound of the voices, `src/voice.worklet.ts` runs it on the audio thread.
- `src/phrase.ts` is the plain math: which notes a finger finds, how the phrase follows the chords, how a new one is written.
- `src/stage.ts` draws the ghosts and reads the fingers.
- `src/sound.ts` has the room, and makes the instruments that a song keeps.
- `src/alone.ts` stands in for the DAW when there is none.

```sh
pnpm dev    # http://localhost:3006/ghost-choir/
pnpm test
```
