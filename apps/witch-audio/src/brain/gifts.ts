// Puts patterns that were made in a plugin into the song.
import type { Gift, Tune } from "@repo/suite/link";
import { TRACKS } from "../types.ts";
import type { Layer, Song } from "../types.ts";
import { Dice, anySeed } from "./dice.ts";
import { isOwn, ownVoice } from "./own.ts";
import { makeLayer } from "./parts.ts";

/** The slide, the room and the echo that a plugin asks for, as Strudel settings. */
const settings = ({ room = 0, echo = 0, echoTime = 3, slide = 0 }: Tune): Layer["fx"] => ({
  ...(slide ? { penv: slide, pdecay: 0.16 } : {}),
  ...(room > 0.01 ? { room, roomsize: 4 } : {}),
  ...(echo > 0.01 ? { delay: echo, delaysync: `${echoTime}/16` } : {}),
});

const played = (g: Gift): Partial<Layer> => ("hits" in g ? { steps: g.steps, hits: g.hits } : { steps: g.steps, notes: g.notes, oct: g.oct, fx: settings(g) });

/** The layers of a part without those from a plugin. What the plugin had switched off comes back on, and what was off before stays off. */
export const withoutGifts = (layers: Layer[]): Layer[] => layers.filter((l) => !isOwn(l.voice)).map(({ hushed, ...l }) => (hushed ? { ...l, on: true } : l));

/** Patterns from a plugin take the place of earlier ones in the same part, and lie on top of everything else there. The very same song comes back when nothing changes. */
export function withGifts(song: Song, gifts: Gift[]): Song {
  const tracks = { ...song.tracks }, dice = new Dice(anySeed(), "gift");
  for (const part of new Set(gifts.map((g) => g.part))) {
    const { layers } = tracks[part], mine = gifts.filter((g) => g.part === part && ("hits" in g ? g.hits : g.notes).length);
    const own = mine.map((g) => makeLayer(ownVoice(part, g.sound), dice, played(g))), had = layers.some((l) => isOwn(l.voice));
    if (!own.length && !had) continue;
    const alone = mine.some((g) => "alone" in g && g.alone);
    const rest = alone ? layers.filter((l) => !isOwn(l.voice)).map((l) => (l.on ? { ...l, on: false, hushed: true as const } : l)) : withoutGifts(layers);
    tracks[part] = { ...tracks[part], layers: [...rest, ...own], mute: false, code: undefined, written: true };
  }
  return TRACKS.some((id) => tracks[id] !== song.tracks[id]) ? { ...song, tracks } : song;
}
