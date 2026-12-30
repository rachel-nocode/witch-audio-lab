// The short way to write a song down. The composer always writes the same song from the same seed, so a link only has to say which seed it was, and what is different.
import type { Song, Track, TrackId } from "../types.ts";
import { TRACKS } from "../types.ts";
import { Wrong, listOf, maybe, number, oneOf, shape, whole } from "./check.ts";
import { compose, reroll } from "./compose.ts";
import type { SongLength } from "./form.ts";
import { layerId } from "./parts.ts";
import { macros as sliders, scale as scaleOf, seed as seedOf, style as styleOf, track } from "./song-check.ts";

/** What is different: `[]` is gone, `[x]` is x instead, and an object goes one level deeper. Lists count as objects with numbers for names, and may grow. */
type Change = [] | [unknown] | { [key: string]: Change };
type Bag = Record<string, unknown>;

/** Everything about a song but what is new on every device. */
type Core = Omit<Song, "id" | "made" | "ideas">;

/** What the composer was asked for. */
interface Order { style: string; seed: number; length?: SongLength; bpm?: number; root?: number; scale?: string }
const order = shape<Order>({ style: styleOf, seed: seedOf, length: maybe(oneOf(["short", "normal", "long"])), bpm: maybe(number(20, 400)), root: maybe(whole(0, 11)), scale: maybe(scaleOf) });
const keptOf = shape<NonNullable<Recipe["k"]>>(Object.fromEntries(TRACKS.map((t) => [t, maybe(track)])) as never);

/** A part that was written again on its own, later. */
interface Again { t: TrackId; what: "all" | "notes" | "sound"; seed: number }
const HALVES = ["all", "notes", "sound"] as const;
const rerolls = listOf(shape<Again>({ t: oneOf(TRACKS), what: oneOf(HALVES), seed: seedOf }), 40);

export interface Recipe {
  o: Order;
  /** The sliders were already there when the song was written. */
  m?: Song["macros"];
  /** Parts that were there first, so the others were written around them. */
  k?: Partial<Record<TrackId, Track>>;
  r?: Again[];
  c?: Change;
  /** Tells whether the same song came out. */
  sum: string;
}

const isBag = (x: unknown): x is Bag => typeof x === "object" && x !== null;

function changes(from: unknown, to: unknown): Change | undefined {
  if (from === to) return;
  if (!isBag(from) || !isBag(to) || Array.isArray(from) !== Array.isArray(to) || (Array.isArray(from) && from.length > (to as unknown as unknown[]).length)) return [to];
  const out: { [key: string]: Change } = {};
  for (const key of Object.keys(from)) if (!(key in to)) out[key] = [];
  for (const key of Object.keys(to)) {
    const change = key in from ? changes(from[key], to[key]) : ([to[key]] as [unknown]);
    if (change) out[key] = change;
  }
  if (!Object.keys(out).length) return;
  // A thing that changed all over is shorter when it is written anew.
  return JSON.stringify(out).length < JSON.stringify(to).length ? out : [to];
}

function changed(from: unknown, change: Change): unknown {
  if (Array.isArray(change)) return change[0];
  if (!isBag(from) || !isBag(change)) throw new Wrong("There is nothing to change here.");
  const out = (Array.isArray(from) ? [...from] : { ...from }) as Bag;
  for (const [key, part] of Object.entries(change)) {
    if (key === "__proto__") throw new Wrong("This is not a name.");
    if (Array.isArray(part) && !part.length) delete out[key];
    else out[key] = changed(Object.hasOwn(out, key) ? out[key] : undefined, part);
  }
  return out;
}

const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const trackCore = (track: Track) => ({ ...track, layers: track.layers.map(({ id: _, ...l }) => l) });
/** With names for the layers, which every device makes up itself. */
const named = (track: Track): Track => ({ ...track, layers: track.layers.map((l) => ({ ...l, id: layerId() })) });
const core = ({ id: _, made: __, ideas: ___, ...song }: Song): Core =>
  plain({ ...song, tracks: Object.fromEntries(TRACKS.map((t) => [t, trackCore(song.tracks[t])])), sections: song.sections.map(({ id: ____, ...s }) => s) }) as unknown as Core;

/** A few letters that differ when songs differ. Phones may disagree on the last digit of a number, so that one does not count. */
export function sumOf(song: Song): string {
  // Names in the order of the alphabet, because a changed song may hold them in another one.
  const text = JSON.stringify(core(song), (_, x) => (typeof x === "number" ? Number(x.toPrecision(6)) : isBag(x) && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  let sum = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 0x01000193);
  return (sum >>> 0).toString(36);
}

type Way = Pick<Recipe, "o" | "m" | "k" | "r">;
const start = ({ o, m, k, r = [] }: Way): Song => r.reduce((song, { t, what, seed }) => reroll(song, t, what, seed), compose(o.seed, { ...o, macros: m }, { tracks: plain(k ?? {}) }));

/** Finds out which parts were written again, and in which order. A part listens to the others, so the order matters. */
function rewritten(way: Way, to: Core): Again[] {
  const found: Again[] = [], same = (a: Track, b: { layers: unknown }) => !changes(plain(trackCore(a).layers), b.layers);
  const left = new Set(TRACKS), again = (t: TrackId, now: Song) => HALVES.map((what) => ({ what, next: reroll(now, t, what, to.tracks[t].seed) })).find(({ next }) => same(next.tracks[t], to.tracks[t]));
  let now = start(way);
  for (const t of TRACKS) if (to.tracks[t].seed === now.tracks[t].seed) left.delete(t);
  for (let before = -1; before !== found.length; ) {
    before = found.length;
    for (const t of left) {
      const hit = again(t, now);
      if (!hit) continue;
      found.push({ t, what: hit.what, seed: to.tracks[t].seed });
      now = hit.next;
      left.delete(t);
      break;
    }
  }
  return found;
}

/** The shortest recipe for a song. */
export function recipeOf(song: Song): Recipe {
  const { style, seed, bpm, root, scale, macros } = song, to = core(song), sum = sumOf(song);
  const written = (way: Way) => { const made: Recipe = plain({ ...way, c: changes(core(start(way)), to), sum }); return { made, size: JSON.stringify(made).length }; };
  const shortest = (ways: Way[]) => ways.map(written).reduce((a, b) => (b.size < a.size ? b : a));
  const there = TRACKS.filter((t) => song.tracks[t].lock || song.tracks[t].written), kept = Object.fromEntries(there.map((t) => [t, to.tracks[t]])) as Recipe["k"];
  const moved = Object.values(macros).some((v) => v !== 0.5) ? [undefined, macros] : [undefined];
  const ways = (k?: Recipe["k"]): Way[] => moved.flatMap((m) => ([undefined, "short", "long"] as const).flatMap((length) => [{}, { bpm, root, scale }].map((key) => ({ o: { style, seed, length, ...key }, m, k }))));
  const plainest = shortest(ways()), r = rewritten(plainest.made, to), all = [plainest];
  if (r.length) all.push(written({ ...plainest.made, r }));
  if (there.length) all.push(shortest(ways(kept)));
  return all.reduce((a, b) => (b.size < a.size ? b : a)).made;
}

/** The song that a recipe stands for. Nothing in it can be trusted yet. */
export function follow(x: unknown): unknown {
  if (!isBag(x)) throw new Wrong("This is not a recipe.");
  const { m, k, r, c } = x as unknown as Recipe, withIds = (from: Bag) => Object.fromEntries(Object.entries(from).map(([t, one]) => [t, named(one as Track)]));
  const made = start({ o: order(x.o), m: m && sliders(m), k: k && keptOf(withIds(k)), r: r && rerolls(r) }), out = (c ? changed(core(made), c) : core(made)) as Core;
  return {
    ...out, id: made.id, made: made.made, ideas: made.ideas, sections: out.sections.map((s) => ({ ...s, id: layerId() })),
    tracks: Object.fromEntries(TRACKS.map((t) => [t, named(out.tracks[t])])),
  };
}
