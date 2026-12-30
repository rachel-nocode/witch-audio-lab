// Turns taps of a thumb into a drum pattern of two bars: each tap finds its place on the grid of the song.
import type { Hit, Layer, Song, Track, TrackId } from "../types.ts";

/** The parts that have a pad. */
export const TAPS = ["kick", "clap", "hats", "perc"] as const;
export type Tap = (typeof TAPS)[number];
/** Two bars, in sixteenths. */
export const LOOP = 32;

const wrap = (s: number) => ((s % LOOP) + LOOP) % LOOP;

/** The step that a tap was meant for. `at` counts sixteenths since the start of the song, and every second one swings late. */
export function snap(at: number, swing: number): number {
  const near = Math.round(at), off = (s: number) => Math.abs(s + (s % 2 ? swing : 0) - at);
  return wrap([near - 1, near, near + 1].reduce((best, s) => (off(s) < off(best) ? s : best)));
}

/** Adds a hit. Twice on the same step counts once, at the louder one. */
const withHit = (hits: Hit[], hit: Hit): Hit[] => [...hits.filter((h) => h.s !== hit.s), { ...hit, v: Math.max(hit.v, ...hits.filter((h) => h.s === hit.s).map((h) => h.v)) }].sort((a, b) => a.s - b.s);

const change = (song: Song, id: TrackId, part: Partial<Track>): Song => ({ ...song, tracks: { ...song.tracks, [id]: { ...song.tracks[id], ...part } } });

/** Keeps a tap in the song. `layer` is the one for taps, which joins the part with its first hit. The part is heard in section `here`, and locked, so that a new song keeps it. */
export function tapIn(song: Song, id: Tap, layer: Layer, hit: Hit, here: number): Song {
  const { layers } = song.tracks[id], mine = layers.find((l) => l.id === layer.id), rest = layers.filter((l) => l !== mine);
  const next = change(song, id, { layers: [...rest, { ...(mine ?? layer), on: true, steps: LOOP, hits: withHit(mine?.hits ?? [], hit) }], lock: true });
  // A part that had nothing to play joins in wherever other drums do.
  const others = TAPS.filter((t) => t !== id && song.tracks[t].layers.length);
  const sections = song.sections.map((s, i) => {
    const now = s.on[id], on = i === here ? 2 : layers.length ? now : (Math.max(now, ...others.map((t) => s.on[t])) as 0 | 1 | 2);
    return on === now ? s : { ...s, on: { ...s.on, [id]: on } };
  });
  return { ...next, sections: sections.every((s, i) => s === song.sections[i]) ? song.sections : sections };
}

const eachDrum = (song: Song, work: (layers: Layer[]) => Layer[]): Song => TAPS.reduce((now, id) => change(now, id, { layers: work(now.tracks[id].layers) }), song);

/** Whether the drums that were written before are silent. */
export const isAlone = (song: Song): boolean => TAPS.some((id) => song.tracks[id].layers.some((l) => l.hushed));

/** Silences all drums but the tapped ones, or brings them back. What was off before stays off. */
export const alone = (song: Song, mine: string[], on: boolean): Song =>
  eachDrum(song, (layers) => layers.map(({ hushed, ...l }) => (on && l.on && !mine.includes(l.id) ? { ...l, on: false, hushed: true as const } : hushed ? (on ? { ...l, hushed } : { ...l, on: true }) : l)));

/** Takes the tapped layers out, and brings the other drums back. */
export const withoutTaps = (song: Song, mine: string[]): Song => eachDrum(alone(song, mine, false), (layers) => layers.filter((l) => !mine.includes(l.id)));

/** How late somebody is heard to tap along with a click, in seconds: the middle one of all taps. Null when there are too few, or when they are all over the place. */
export function lateness(taps: number[], beat: number): number | null {
  const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  // A tap that is very late still belongs to the click before it, so the border lies past the middle.
  const off = taps.map((t) => t - Math.floor(t / beat + 0.35) * beat);
  if (off.length < 5) return null;
  const late = middle(off);
  return middle(off.map((x) => Math.abs(x - late))) > 0.05 ? null : late;
}
