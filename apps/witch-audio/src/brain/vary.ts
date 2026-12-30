// Changes the notes of a bar while they are on their way to the sounds: what a finger on a picture
// does to the rhythm. The song itself stays as it is.
import type { Item } from "../engine/conductor.ts";
import { TRACKS } from "../types.ts";
import type { TrackId } from "../types.ts";
import { Dice } from "./dice.ts";

export type Vary =
  /** One part: none of its notes at -1, as written at 0, and at 1 as many as fit in. */
  | { way: "fill"; track: TrackId; amount: number }
  /** Notes trade places, and break into two, three or four. Both go from 0 to 1. */
  | { way: "break"; trade: number; split: number }
  /** All around the kick and the clap moves by some sixteenths. Every second sixteenth comes late, from 0 to 1. */
  | { way: "weave"; shift: number; swing: number };

/** What starts together: a chord, or a single sound. */
type Group = Item[];

/** Longer notes, in bars, hold the harmony together. They stay where they are. */
const HELD = 0.26;
/** The most that a sixteenth comes late, as a share of itself. */
const LATE = 0.55;
/** The sixteenths of a bar, the ones that carry a rhythm first. After them come the gaps in between. */
const ORDER = [0, 8, 4, 12, 2, 10, 6, 14, 3, 11, 7, 15, 1, 9, 5, 13], PLACES = [...ORDER, ...ORDER.map((s) => s + 0.5)];
const DRUMS: TrackId[] = ["kick", "clap", "hats", "perc"], ANCHORS: TrackId[] = ["kick", "clap"];

const round = (at: number) => ((at % 1) + 1) % 1;
const atOf = (g: Group) => g[0].ev.at;
const gainOf = (g: Group) => Math.max(...g.map(({ ev }) => Number(ev.value.gain ?? 1)));
const isShort = (g: Group) => g.every(({ ev }) => ev.len < HELD);

/** The same sounds at another place, softer or shorter. What came a hair apart stays a hair apart. */
const copy = (g: Group, at: number, gain = 1, len = Infinity): Group =>
  g.map(({ track, ev }) => ({ track, ev: { ...ev, at: round(at + ev.at - atOf(g)), len: Math.min(ev.len, len), value: { ...ev.value, gain: Number(ev.value.gain ?? 1) * gain } } }));

function groupsOf(list: Item[], track: TrackId): Group[] {
  const groups = new Map<number, Group>();
  for (const item of list) if (item.track === track) {
    const key = Math.round(item.ev.at * 192);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()].sort((a, b) => atOf(a) - atOf(b));
}

/** The time until the next one starts, in bars. */
const gapAfter = (groups: Group[], i: number) => (groups.length > 1 ? round(atOf(groups[(i + 1) % groups.length]) - atOf(groups[i])) : 1);

function fill(groups: Group[], track: TrackId, amount: number, swing: number): Group[] {
  if (amount < 0) {
    // The strong ones on strong places stay the longest.
    const worth = (g: Group) => gainOf(g) * (1 - ORDER.indexOf(Math.round(atOf(g) * 16) % 16) / 32);
    return [...groups].sort((a, b) => worth(b) - worth(a)).slice(0, Math.round(groups.length * (1 + amount)));
  }
  const short = groups.filter(isShort), from = short.length ? short : track === "air" ? [] : groups;
  if (!from.length) return groups;
  // The gaps lie in the middle between two sixteenths, also when every second one comes late.
  const free = PLACES.map((s) => ({ at: (s + (s % 1 ? swing / 2 : s % 2 ? swing : 0)) / 16, gain: s % 1 ? 0.5 : 0.66 })).filter(({ at }) => !groups.some((g) => Math.abs(atOf(g) - at) < 0.02));
  const more = free.slice(0, Math.round(amount * free.length * 0.75)).map(({ at, gain }) => {
    // Each one repeats what was there before it.
    const before = from.filter((g) => atOf(g) < at).pop() ?? from[from.length - 1], stab = copy(before, at, gain, 1 / 16);
    if (!short.length) for (const { ev } of stab) Object.assign(ev.value, { attack: 0.005, release: 0.08 });
    return stab;
  });
  const all = [...groups, ...more].sort((a, b) => atOf(a) - atOf(b));
  // What was there makes room for a new one that comes before its end.
  return all.map((g, i) => (more.length && isShort(g) ? copy(g, atOf(g), 1, gapAfter(all, i)) : g));
}

function broken(groups: Group[], track: TrackId, trade: number, split: number, dice: Dice): Group[] {
  // All dice are rolled every time. So a note keeps its luck while the finger moves.
  const luck = groups.map(() => ({ trade: dice.roll(), to: dice.roll(), split: dice.roll(), parts: dice.roll() })), places = groups.map(atOf);
  const free = groups.map((g, i) => (track !== "kick" && isShort(g) ? i : -1)).filter((i) => i >= 0);
  for (const i of free) {
    if (luck[i].trade >= trade) continue;
    if (DRUMS.includes(track)) places[i] = round(places[i] + [-3, -2, -1, 1, 2, 3][Math.floor(luck[i].to * 6)] / 16);
    else {
      const j = free[Math.floor(luck[i].to * free.length)];
      [places[i], places[j]] = [places[j], places[i]];
    }
  }
  const moved = groups.map((g, i) => copy(g, places[i])).sort((a, b) => atOf(a) - atOf(b));
  return moved.flatMap((g, i) => {
    // The kick only stumbles at the end of the bar.
    if (!isShort(g) || luck[i].split >= (track === "kick" ? (i === moved.length - 1 ? split * 2 - 1 : 0) : split)) return [g];
    const parts = split < 0.5 || luck[i].parts < 0.5 ? 2 : luck[i].parts < 0.8 ? 3 : 4, piece = Math.max(1 / 16, Math.min(1 / 8, gapAfter(moved, i))) / parts;
    return Array.from({ length: parts }, (_, k) => copy(g, atOf(g) + k * piece, 0.8 ** k, piece));
  });
}

function weave(item: Item, shift: number, late: number, swing: number): Item {
  const { track, ev } = item, step = Math.floor(ev.at * 16 + 0.25), by = ANCHORS.includes(track) ? 0 : shift, lag = (s: number, most: number) => (s % 2 ? most : 0);
  // Triplets and quick runs have a place of their own between the sixteenths.
  if (ev.len >= HELD || Math.abs(ev.at * 16 - step - lag(step, swing)) > 0.02) return item;
  return { track, ev: { ...ev, at: round(ev.at + (by + lag(step + by, Math.max(swing, late * LATE)) - lag(step, swing)) / 16) } };
}

/** The notes of a bar after a finger has changed them. `swing` is the one that the song has anyway. */
export function vary(list: Item[], how: Vary, cycle: number, swing = 0): Item[] {
  const change = (track: TrackId, groups: Group[], dice: Dice): Group[] =>
    how.way === "fill" ? (how.track === track ? fill(groups, track, how.amount, swing) : groups)
    : how.way === "break" ? broken(groups, track, how.trade, how.split, dice)
    : groups.map((g) => g.map((item) => weave(item, how.shift, how.swing, swing)));
  // Two bars in a row break in the same way. That makes it a rhythm and not an accident.
  return TRACKS.flatMap((track) => change(track, groupsOf(list, track), new Dice(Math.floor(cycle / 2), `vary${track}`)).flat()).sort((a, b) => a.ev.at - b.ev.at);
}
