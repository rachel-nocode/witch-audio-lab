// Turns taps of a thumb into a drum pattern of two bars: each tap finds its place on the grid of the song.
import type { Hit, Layer, Song, Track, TrackId } from "../types.ts";
import { reroll } from "./compose.ts";
import { isOwn } from "./own.ts";
import { VOICES } from "./voices.ts";

/** The parts that have a pad. */
export const TAPS = ["kick", "clap", "hats", "perc"] as const;
export type Tap = (typeof TAPS)[number];
/** Two bars, in sixteenths. */
export const LOOP = 32;

const wrap = (s: number) => ((s % LOOP) + LOOP) % LOOP;

/** How far a step of the groove reaches for a tap, in sixteenths. Less than one, so a clean tap next to it stays where it is. */
const PULL = 0.6;

/** The step that a tap was meant for. `at` counts sixteenths since the start of the song, and every second one swings late. The steps of a `groove` draw taps to them. */
export function snap(at: number, swing: number, groove: Hit[] = []): number {
  const near = Math.round(at), steps = new Set(groove.map((h) => h.s)), off = (s: number) => Math.abs(s + (s % 2 ? swing : 0) - at) - (steps.has(wrap(s)) ? PULL : 0);
  return wrap([near - 1, near, near + 1].reduce((best, s) => (off(s) < off(best) ? s : best)));
}

/** For songs whose style has hardly any drums. */
const BASIC: Record<Tap, number[]> = { kick: [0, 8, 16, 24], clap: [8, 24], hats: [2, 6, 10, 14, 18, 22, 26, 30], perc: [3, 11, 14, 19, 27, 30] };
/** So many ideas are compared for every pad. */
const IDEAS = 6;

/** Two bars that a drum could play in this song: what the style would write for it, in the version that gets least in the way of the other drums. */
export function grooveFor(song: Song, id: Tap, seed: number): Hit[] {
  const others = new Set(TAPS.filter((t) => t !== id).flatMap((t) => song.tracks[t].layers.filter((l) => l.on).slice(0, 1).flatMap((l) => overLoop(l).map((h) => h.s))));
  const ideas = Array.from({ length: IDEAS }, (_, i) => reroll(song, id, "all", seed + i).tracks[id].layers.find((l) => VOICES[l.voice].play === "hit")).map((l) => (l ? overLoop(l) : [])).filter((hits) => hits.length > 1);
  const crowd = (hits: Hit[]) => hits.filter((h) => others.has(h.s)).length / hits.length;
  return ideas.length ? ideas.reduce((a, b) => (crowd(b) < crowd(a) ? b : a)) : BASIC[id].map((s) => ({ s, v: 0.8 }));
}

/** The hits of a layer in the first two bars. */
function overLoop({ hits, steps }: Layer): Hit[] {
  const times = Math.ceil(LOOP / steps);
  return Array.from({ length: times }, (_, i) => hits.map((h) => ({ s: h.s + i * steps, v: h.v }))).flat().filter((h) => h.s < LOOP);
}

/** Adds a hit. Twice on the same step counts once, at the louder one. */
const withHit = (hits: Hit[], hit: Hit): Hit[] => [...hits.filter((h) => h.s !== hit.s), { ...hit, v: Math.max(hit.v, ...hits.filter((h) => h.s === hit.s).map((h) => h.v)) }].sort((a, b) => a.s - b.s);

const change = (song: Song, id: TrackId, part: Partial<Track>): Song => ({ ...song, tracks: { ...song.tracks, [id]: { ...song.tracks[id], ...part } } });

/** Keeps a tap in the song. `layer` is a fresh one for taps, which joins the part with its first hit. The part is heard in section `here`, and locked, so that a new song keeps it. */
export function tapIn(song: Song, id: Tap, layer: Layer, hit: Hit, here: number): Song {
  const { layers } = song.tracks[id], mine = layers.find((l) => l.tapped), rest = layers.filter((l) => l !== mine);
  const next = change(song, id, { layers: [...rest, { ...(mine ?? layer), tapped: true as const, on: true, steps: LOOP, hits: withHit(mine?.hits ?? [], hit) }], lock: true });
  // A part that had nothing to play joins in wherever other drums do.
  const others = TAPS.filter((t) => t !== id && song.tracks[t].layers.length);
  const sections = song.sections.map((s, i) => {
    const now = s.on[id], on = i === here ? 2 : layers.length ? now : (Math.max(now, ...others.map((t) => s.on[t])) as 0 | 1 | 2);
    return on === now ? s : { ...s, on: { ...s.on, [id]: on } };
  });
  return { ...next, sections: sections.every((s, i) => s === song.sections[i]) ? song.sections : sections };
}

const eachDrum = (song: Song, work: (layers: Layer[]) => Layer[]): Song => TAPS.reduce((now, id) => change(now, id, { layers: work(now.tracks[id].layers) }), song);

/** What the drums of the song do beside the tapped ones: a drum makes room for its tapped twin and the others keep to their first sound, or all play on, or none does. */
export type Room = "room" | "all" | "mine";
const ROOMS: Room[] = ["room", "all", "mine"];

const hasTaps = (layers: Layer[]) => layers.some((l) => l.tapped);
/** Whether anything in the song was tapped. */
export const isTapped = (song: Song): boolean => TAPS.some((id) => hasTaps(song.tracks[id].layers));

/** Makes room for the tapped drums. What was off before stays off, and nothing is lost: "all" brings everything back. */
export function makeRoom(song: Song, room: Room): Song {
  const how = room === "room" && !isTapped(song) ? "all" : room;
  return eachDrum(song, (layers) => {
    // A plugin that plays this part has made its own room.
    if (how !== "mine" && !hasTaps(layers) && layers.some((l) => l.on && isOwn(l.voice))) return layers;
    const back = layers.map(({ hushed, ...l }) => (hushed ? { ...l, on: true } : l)), stays = hasTaps(layers) ? undefined : back.find((l) => l.on);
    return how === "all" ? back : back.map((l) => (!l.on || l.tapped || (how === "room" && l === stays) ? l : { ...l, on: false, hushed: true as const }));
  });
}

/** How much room the song makes now. Where that cannot be told apart, it is `guess`. */
export function roomIn(song: Song, guess: Room = "room"): Room {
  const looks = (s: Song) => TAPS.map((id) => s.tracks[id].layers.map((l) => (l.on ? 1 : l.hushed ? 2 : 0)).join("")).join();
  const fits = ROOMS.filter((r) => looks(makeRoom(song, r)) === looks(song));
  return fits.includes(guess) ? guess : fits[0] ?? guess;
}

/** Takes the tapped layers out, and brings the other drums back. */
export const withoutTaps = (song: Song): Song => eachDrum(makeRoom(song, "all"), (layers) => layers.filter((l) => !l.tapped));

/** How late somebody is heard to tap along with a click, in seconds: the middle one of all taps. Null when there are too few, or when they are all over the place. */
export function lateness(taps: number[], beat: number): number | null {
  const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  // A tap that is very late still belongs to the click before it, so the border lies past the middle.
  const off = taps.map((t) => t - Math.floor(t / beat + 0.35) * beat);
  if (off.length < 5) return null;
  const late = middle(off);
  return middle(off.map((x) => Math.abs(x - late))) > 0.05 ? null : late;
}
