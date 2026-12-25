# Sigil Booth

Two decks for your own tracks: scrolling waveforms, jog wheels, cue, and four effects per deck. Files stay on the device.

The DAW does not offer it any more: Hex Pad took its place there. It works on its own page, and loops that it left in a song still play. `src/song.ts` still knows how to play along. With an entry in `PLUGINS` (`apps/witch-audio/src/ui/plugins.ts`) it does this again:

- **Sync** keeps a deck at the song's tempo and on its beat. Play starts on the next bar. Like on vinyl, the pitch goes along with the tempo.
- **Song plays** lets the drums, the bass or the music of the song step aside for a track.
- **Keep in the song** puts one or two bars of a track into the song. The loop starts when the deck stops, and stays after the booth is closed.

Where things are:

- `src/song.ts`: the decks beside the open song. What it shares with Practice Room is in `packages/suite` (`beside.ts`, `beat.ts`).
- `src/deck.ts` and `src/player.worklet.ts`: one deck and its player.
- `src/fx.ts`, `src/mixer.ts`: effects, and the way to the speakers or into witch.audio's mixer.
- `src/colors.ts`: the colors for the canvases, from the page's CSS variables.

```sh
pnpm dev    # http://localhost:3003/sigil-booth/
```
