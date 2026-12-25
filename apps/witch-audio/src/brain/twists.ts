// Twists: timed changes to the sound of single parts. Which ones a bar plays, how the performer
// changes them from round to round, and new ones that suit the song.
import { NO_TWISTS, TWISTS, addTwist, clash } from "@repo/suite/twists";
import type { Played, Twist, TwistFx } from "@repo/suite/twists";
import type { StemFx } from "../engine/console-types.ts";
import { TRACKS } from "../types.ts";
import type { Song, Track, TrackId } from "../types.ts";
import { liveLayers } from "./code.ts";
import { Dice } from "./dice.ts";
import type { Weighted } from "./dice.ts";

/** The effect of the mixing desk behind each twist. */
export const DESK_FX: Record<TwistFx, StemFx> = { stutter: "roll", reverse: "reverse", echo: "throw", sweep: "sweep", chop: "gate", stop: "stop", crush: "crush", gap: "gap" };

export const twistsOf = (song: Song) => song.twists ?? NO_TWISTS;

/** What suits a part. The kick keeps the floor steady, so it only gets short ones. */
const TASTE: Record<TrackId, Weighted<TwistFx>> = {
  kick: [["stutter", 2], ["gap", 3]],
  clap: [["echo", 4], ["stutter", 3], ["reverse", 1]],
  hats: [["stutter", 3], ["chop", 2], ["sweep", 2], ["reverse", 1], ["crush", 1]],
  perc: [["echo", 3], ["stutter", 2], ["reverse", 2], ["crush", 1]],
  bass: [["gap", 2], ["sweep", 3], ["chop", 1], ["stop", 1]],
  keys: [["chop", 3], ["reverse", 2], ["echo", 2], ["sweep", 2]],
  lead: [["echo", 4], ["reverse", 2], ["stutter", 2], ["crush", 1]],
  air: [["chop", 2], ["sweep", 2], ["reverse", 1]],
};
/** Lengths in sixteenths. Quiet music gets the longer half. */
const LENGTHS: Record<TwistFx, number[]> = { stutter: [2, 4, 4, 8], reverse: [4, 4, 8, 8], echo: [4, 8, 8, 12], sweep: [8, 16, 16, 32], chop: [4, 8, 8, 16], stop: [4, 4, 8, 8], crush: [2, 4, 8, 8], gap: [2, 4, 4, 8] };

const plays = ({ code, ...track }: Track) => (code !== undefined ? code.trim() !== "" : liveLayers(track).length > 0);
/** The parts that have something to play. */
const partsIn = ({ tracks }: Song) => TRACKS.filter((id) => plays(tracks[id]));

/** One new twist. Most of them end where a bar does, because that is where ears expect a change. */
function inventOne(song: Song, dice: Dice, parts: TrackId[]): Twist {
  const { bars } = twistsOf(song), ambient = song.genre === "ambient";
  const part = dice.pick(parts), fx = dice.weigh(TASTE[part]);
  const d = Math.min(bars * 16, LENGTHS[fx][dice.int(ambient ? 2 : 0, part === "kick" ? 1 : 3)]);
  // The last bar of the phrase first, then the one in the middle.
  const bar = dice.weigh([[bars, 4], [bars / 2, 3], [dice.int(1, bars), 2]]);
  const end = bar * 16 - (d <= 4 && dice.chance(0.3) ? 8 : 0);
  // As coarse as fits at least twice, but a slow sweep goes over its whole length.
  const fits = TWISTS[fx].sizes.map((x, size) => ({ x, size })).filter(({ x }) => (fx === "sweep" || fx === "stop" || fx === "reverse" ? x <= d : x * 2 <= d));
  const size = fits.length ? (fx === "sweep" || fx === "stop" ? fits[0] : dice.pick(fits.slice(0, 2))).size : 3;
  return { part, fx, s: Math.max(0, end - d), d, size };
}

/** A handful of new twists for the phrase of a song, each on another part. */
export function invent(song: Song, seed: number): Twist[] {
  const dice = new Dice(seed, "twists"), { bars } = twistsOf(song);
  let parts = partsIn(song), out: Twist[] = [];
  const count = Math.min(parts.length, dice.int(3, 4) + (bars > 4 ? 2 : 0) - (song.genre === "ambient" ? 1 : 0));
  while (out.length < count) {
    const twist = inventOne(song, dice, parts);
    out = addTwist(out, twist);
    parts = parts.filter((id) => id !== twist.part);
  }
  return out;
}

/** What a round of the phrase plays. The more change is wished for, the more of it differs from what was written. The first round never does. */
export function roundOf(song: Song, round: number): Played[] {
  const { list, change, bars } = twistsOf(song);
  if (change < 0.01 || round === 0) return list;
  const dice = new Dice(song.seed, `round${round}`), parts = partsIn(song);
  let out: Played[] = [];
  for (const twist of list) {
    if (!dice.chance(change * 0.75)) { out = addTwist(out, twist); continue; }
    const other = dice.weigh<Partial<Twist> | null>([
      [null, 1],
      [{ size: Math.max(0, Math.min(3, twist.size + dice.pick([-1, 1]))) }, 2],
      [{ fx: dice.weigh(TASTE[twist.part].filter(([fx]) => fx !== twist.fx)) }, 2],
      [{ s: (twist.s + dice.pick([-8, -4, 4, 8]) + bars * 16) % (bars * 16) }, 2],
    ]);
    if (other) {
      const next = { ...twist, ...other };
      out = addTwist(out, { ...next, d: Math.min(next.d, bars * 16 - next.s), fresh: true });
    }
  }
  const more = change * 2;
  if (parts.length) for (let n = Math.floor(more) + (dice.chance(more % 1) ? 1 : 0); n > 0; n--) {
    const extra: Played = { ...inventOne(song, dice, parts), fresh: true };
    if (!out.some((t) => clash(t, extra))) out.push(extra);
  }
  return out;
}

/** A twist as one bar sees it: where it starts and how long it lasts, in bars. It may have begun before. */
export interface Placed {
  track: TrackId;
  at: number;
  len: number;
  fx: TwistFx;
  size: number;
}

export function twistsIn(song: Song, cycle: number): Placed[] {
  if (!song.twists) return [];
  const { bars } = song.twists, from = cycle % bars;
  return roundOf(song, Math.floor(cycle / bars))
    .map(({ part, fx, s, d, size }) => ({ track: part, at: s / 16 - from, len: d / 16, fx, size }))
    .filter(({ at, len }) => at < 1 && at + len > 0);
}

/** The sixteenths of the phrase where a part starts a sound. Parts that are written as code do not say. Null when there is nothing to play. */
export function beatsOf(song: Song, id: TrackId): number[] | null {
  const steps = twistsOf(song).bars * 16, track = song.tracks[id];
  if (!plays(track)) return null;
  if (track.code !== undefined) return [];
  const all = liveLayers(track).flatMap((l) => [...l.hits, ...l.notes].flatMap(({ s }) => Array.from({ length: Math.ceil(Math.max(0, steps - s) / l.steps) }, (_, n) => s + n * l.steps)));
  return [...new Set(all)].sort((a, b) => a - b);
}

/** Length of one piece of a twist in sixteenths. */
export const pieceOf = (fx: TwistFx, size: number) => TWISTS[fx].sizes[size] ?? TWISTS[fx].sizes[0];
