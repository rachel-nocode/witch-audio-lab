// Makes a part busier or simpler without losing its idea: new notes slip in between the old ones,
// and the weakest are the first to leave.
import type { Hit, Layer, Note, TrackId } from "../types.ts";
import type { Dice } from "./dice.ts";
import { strength } from "./rhythm.ts";
import { VOICES, isSlow, kindOf } from "./voices.ts";

type Event = Hit | Note;

const eventsOf = (l: Layer): Event[] => (l.hits.length ? l.hits : l.notes);
const withEvents = (l: Layer, events: Event[]): Layer => ({ ...l, [l.hits.length ? "hits" : "notes"]: [...events].sort((a, b) => a.s - b.s) });
/** Loops that do not fit into bars go round on their own, so for them the whole loop is the bar. */
const barOf = ({ steps }: Layer) => (steps % 16 ? steps : 16);
const perBar = (l: Layer) => (eventsOf(l).length * barOf(l)) / l.steps;
const round = (v: number) => Math.round(v * 100) / 100;

/** How many notes a part plays in a bar, all its sounds together. */
export const countIn = (layers: Layer[]) => layers.reduce((n, l) => n + perBar(l), 0);

function groups(events: Event[], key: (s: number) => number): Event[][] {
  const out = new Map<number, Event[]>();
  for (const e of events) out.set(key(e.s), [...(out.get(key(e.s)) ?? []), e]);
  return [...out.values()];
}

function simpler(layers: Layer[], by: number): Layer[] {
  // Rolls are the first thing to go.
  let out = layers.map((l) => ({ ...l, hits: l.hits.map(({ s, v }): Hit => ({ s, v })) }));
  let goal = countIn(out) * by;
  if (!goal) return out.slice(0, Math.max(1, out.length - 1));
  while (goal > 0) {
    const busiest = out.reduce((a, b) => (perBar(b) > perBar(a) ? b : a)), all = eventsOf(busiest), bar = barOf(busiest), even = bar === 16;
    // Beats of the same weight leave together, and so do the same places in both halves of a bar. That keeps a pattern even.
    let families = groups(all, (s) => (!even ? s % bar : s % 4 ? s % 8 : -strength(s)));
    if (families.length < 2) families = groups(all, (s) => s % bar);
    const weight = (list: Event[]) => list.reduce((sum, e) => sum + e.v, 0) / list.length + (even ? strength(list[0].s) / 10 : 0) + (list[0].s % bar) / 1000;
    if (families.length > 1) {
      const weakest = families.reduce((a, b) => (weight(b) < weight(a) ? b : a));
      out = out.map((l) => (l === busiest ? withEvents(l, all.filter((e) => !weakest.includes(e))) : l));
      goal -= (weakest.length * bar) / busiest.steps;
    } else if (out.length > 1) goal -= perBar(out.pop() as Layer);
    else break;
  }
  return out;
}

/** Where one more note suits a part, the best places first. The beat itself belongs to the kick, so a bass stays off it. */
const ROOM: Partial<Record<TrackId, number[]>> = {
  kick: [14, 10, 7, 3, 11, 6],
  clap: [7, 15, 9, 10, 2],
  hats: [2, 6, 10, 14, 0, 4, 8, 12, 3, 11, 7, 15, 1, 9, 5, 13],
  bass: [6, 14, 3, 11, 10, 2, 7, 15, 13, 5, 9, 1],
};
const ANYWHERE = [6, 14, 3, 11, 10, 2, 7, 15, 5, 13, 9, 1, 12, 4, 8, 0];
const LOUD: Partial<Record<TrackId, number>> = { kick: 0.6, clap: 0.35 };

/** Fills some of the gaps. */
function fill(id: TrackId, layer: Layer, by: number, dice: Dice): Layer | undefined {
  const { steps, notes, hits } = layer, { play } = VOICES[layer.voice], bar = barOf(layer), bars = steps / bar, all = eventsOf(layer);
  // A piano chord that was only held gets a rhythm.
  if (!all.length) return play === "chord" && !isSlow(layer.voice) ? { ...layer, steps: 16, notes: [{ s: 0, d: 6, p: 0, v: 0.8 }, { s: 6, d: 4, p: 0, v: 0.55 }, { s: 10, d: 6, p: 0, v: 0.65 }] } : undefined;
  const places = bar === 16 ? ROOM[id] ?? ANYWHERE : Array.from({ length: bar }, (_, s) => s);
  const order = places.map((place, i) => ({ place, rank: bar === 16 ? i + dice.between(0, 3) : dice.roll() })).sort((a, b) => a.rank - b.rank);
  const out = [...all], isFree = (s: number) => !out.some((e) => s >= e.s && s < e.s + ("d" in e ? e.d : 1));
  let want = Math.max(1, Math.round((all.length / bars) * by * 1.5));
  for (const { place } of order) {
    // The same place in every bar, so that it sounds meant.
    const free = Array.from({ length: bars }, (_, b) => b * bar + place).filter(isFree);
    if (!free.length || want-- <= 0) continue;
    const back = dice.chance(0.6), up = play === "note" && dice.chance(0.25) ? 7 : 0;
    for (const s of free) {
      if (hits.length) {
        out.push({ s, v: round((LOUD[id] ?? (strength(s) > 1 ? 0.5 : 0.36)) + dice.between(-0.05, 0.05)) });
        continue;
      }
      const before = notes.filter((n) => n.s < s).pop() ?? notes[notes.length - 1], after = notes.find((n) => n.s > s) ?? notes[0], from = back ? before : after;
      const gap = Math.min(...out.map((e) => (e.s > s ? e.s - s : Infinity)), steps - s);
      out.push({ ...from, s, d: Math.min(from.d, gap, 2), p: from.p + up, v: round(from.v * 0.72) });
    }
  }
  return out.length > all.length ? withEvents(layer, out) : undefined;
}

/** More movement where every step is taken: drums roll, long notes are struck twice, and short ones jump an octave. */
function stir(layer: Layer, by: number, dice: Dice): Layer | undefined {
  const { hits, notes, voice } = layer, bar = barOf(layer);
  if (hits.length) {
    const plain = hits.filter((h) => !h.r), at = [15, 7, 11, 3].find((s) => plain.some((h) => h.s % bar === s)) ?? plain[0]?.s % bar;
    return plain.length ? { ...layer, hits: hits.map((h) => (h.s % bar === at ? { ...h, r: 2 } : h)) } : undefined;
  }
  if (!notes.length) return;
  const tune = VOICES[voice].play === "note", long = notes.filter((n) => n.d >= 4).sort((a, b) => b.d - a.d).slice(0, Math.max(1, Math.round(notes.length * by * 1.5)));
  if (long.length) return withEvents(layer, notes.flatMap((n) => {
    if (!long.includes(n)) return [n];
    const d = Math.ceil(n.d / 2);
    return [{ ...n, d }, { s: n.s + d, d: n.d - d, p: n.p + (tune ? dice.pick([4, 7]) : 0), v: round(n.v * 0.85) }];
  }));
  const low = Math.min(...notes.map((n) => n.p)), middle = Math.min(low + 7, notes.reduce((sum, n) => sum + n.p, 0) / notes.length + 4);
  const jumps = [3, 6, 7, 2, 5].map((at) => notes.filter((n) => n.s % 8 === at && n.p < middle)).reduce((a, b) => (b.length > a.length ? b : a));
  return tune && jumps.length ? { ...layer, notes: notes.map((n) => (jumps.includes(n) ? { ...n, p: n.p + 7 } : n)) } : undefined;
}

/** The same part with about this much more or less in it. It comes back as it is when nothing fits. */
export function denser(id: TrackId, layers: Layer[], by: number, dice: Dice): Layer[] {
  if (by < 0) return simpler(layers, -by);
  // One sound gets busier. An open hat on every step would drown the rest.
  const able = layers.filter((l) => !/open|ride/.test(kindOf(l.voice))).sort((a, b) => perBar(b) - perBar(a));
  for (const more of [(l: Layer) => fill(id, l, by, dice), (l: Layer) => stir(l, by, dice)]) for (const layer of able) {
    const now = more(layer);
    if (now) return layers.map((l) => (l === layer ? now : l));
  }
  return layers;
}
