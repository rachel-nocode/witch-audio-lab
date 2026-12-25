// The live set: which song comes next, and how one song turns into another.
//
// All songs have the same eight parts, so a set needs only one player. During a blend every
// part belongs to one of the two songs, and they change hands a few at a time. A phone has no
// more work than with one song, and two basslines never fight.
import { PARTS } from "./link.ts";
import type { Part } from "./link.ts";

/** What the set has to know about a song. */
export interface SetSong {
  id: string;
  bpm: number;
  /** The major key with the same notes as the song's scale, 0 = C. */
  key: number;
  /** 0..1 */
  energy: number;
}

/** The song a part is taken from. Null leaves the part out. */
export type Owner = "from" | "to" | null;

export interface BlendBar {
  bpm: number;
  owner: Record<Part, Owner>;
}

export interface Blend {
  /** "mix" swaps parts while the beat goes on. "break" takes the drums out, so that the tempo can travel far. */
  kind: "mix" | "break";
  /** Semitones that the next song moves, so that both sound good together. */
  shift: number;
  bars: BlendBar[];
}

/** Tempos closer than this can glide while people dance to them. */
const NEAR = 0.08;

/** How far apart two tempos are. 0.08 is about eight percent. */
const tempoGap = (a: number, b: number) => Math.abs(Math.log(b / a));

/** The smallest move that brings a song into the same key as another, or into a next-door key that shares all notes but one. */
export function keyShift(from: number, to: number): number {
  const fits = (shift: number) => [0, 5, 7].includes((((to + shift - from) % 12) + 12) % 12);
  return [0, -1, 1, -2, 2].find(fits) as number;
}

/** Who plays what in each quarter of a blend. Bass, chords and texture change hands together, so their harmonies never mix. */
const PLANS: Record<Blend["kind"], Record<Part, [Owner, Owner, Owner, Owner]>> = {
  mix: {
    hats: ["to", "to", "to", "to"],
    perc: ["to", "to", "to", "to"],
    clap: ["from", "to", "to", "to"],
    kick: ["from", "from", "to", "to"],
    bass: ["from", "from", "to", "to"],
    keys: ["from", "from", "to", "to"],
    air: ["from", "from", "to", "to"],
    lead: ["from", null, null, "to"],
  },
  break: {
    kick: [null, null, null, null],
    bass: [null, null, null, null],
    clap: ["from", null, null, null],
    hats: ["from", null, null, "to"],
    perc: ["from", null, null, "to"],
    keys: ["from", "from", "to", "to"],
    air: ["from", "from", "to", "to"],
    lead: ["from", null, null, "to"],
  },
};

/** Plans the way from one song to the next, bar by bar. The next song plays alone after the last one. */
export function planBlend(from: SetSong, to: SetSong, length = 16): Blend {
  const kind = tempoGap(from.bpm, to.bpm) <= NEAR ? "mix" : "break", plan = PLANS[kind];
  // Four quarters, so that everything changes on a phrase.
  const bars = Math.max(4, Math.round(length / 4) * 4);
  // A big change of tempo hides in the middle, where no drums play.
  const [start, end] = kind === "mix" ? [0, bars] : [bars / 4, (bars * 3) / 4];
  return {
    kind,
    shift: keyShift(from.key, to.key),
    bars: Array.from({ length: bars }, (_, i) => {
      const way = Math.max(0, Math.min(1, (i + 1 - start) / (end - start))), quarter = Math.floor((i * 4) / bars);
      return {
        bpm: way === 1 ? to.bpm : from.bpm * (to.bpm / from.bpm) ** way,
        owner: Object.fromEntries(PARTS.map((p) => [p, plan[p][quarter]])) as BlendBar["owner"],
      };
    }),
  };
}

/** How the energy moves through a set. */
export const ARCS = {
  rise: (x: number) => 0.2 + 0.75 * x,
  peak: (x: number) => 0.25 + 0.7 * Math.sin(Math.PI * x ** 1.4),
  waves: (x: number) => 0.55 - 0.35 * Math.cos(x * Math.PI * 6),
} satisfies Record<string, (x: number) => number>;
export type Arc = keyof typeof ARCS;

/** The energy wanted at a point of the set, from 0 at the start to 1 at the end. */
export const energyAt = (arc: Arc, x: number) => ARCS[arc](Math.max(0, Math.min(1, x)));

/**
 * The song that fits best now: close to the wanted energy, and not too far away in tempo.
 * `played` lists the songs of this set, newest last. The one heard longest ago comes back first
 * when all have been played.
 */
export function pickNext(pool: SetSong[], now: SetSong, energy: number, played: string[] = []): SetSong | undefined {
  const others = pool.filter((s) => s.id !== now.id), fresh = others.filter((s) => !played.includes(s.id));
  if (!fresh.length) return others.sort((a, b) => played.lastIndexOf(a.id) - played.lastIndexOf(b.id))[0];
  const cost = (s: SetSong) => Math.abs(s.energy - energy) + 1.5 * tempoGap(now.bpm, s.bpm);
  return fresh.sort((a, b) => cost(a) - cost(b))[0];
}
