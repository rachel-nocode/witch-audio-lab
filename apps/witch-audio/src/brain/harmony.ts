// Chord progressions, and how a song picks and voices one.
import type { Chord, Quality } from "../types.ts";
import type { Dice } from "./dice.ts";
import { chordTones, voiceChord } from "./theory.ts";

/**
 * "step:quality*bars". Steps count from the key note. A sign after the step moves the root
 * by semitones, for chords that slide in parallel.
 */
export const PROGRESSIONS = {
  // one chord, for hypnotic tracks
  still: "0:7*4",
  stillnine: "0:m9*4",
  power: "0:5*4",
  stillsus: "0:sus4*4",
  // minor
  onefour: "0:7*2 3:7*2",
  onefournine: "0:m9*2 3:m9*2",
  onesix: "0:9*2 5:7*2",
  onefive: "0:7*2 4:7*2",
  andalus: "0:tri*1 6:tri*1 5:tri*1 6:tri*1",
  epic: "0:add9*2 5:tri*2 2:tri*2 6:tri*2",
  epicshort: "0:add9*1 5:tri*1 2:tri*1 6:tri*1",
  hands: "5:tri*1 6:tri*1 4:7*1 0:add9*1",
  rush: "0:add9*1 6:tri*1 5:7*1 6:tri*1",
  lift: "5:7*2 6:tri*2 0:add9*4",
  yearn: "0:add9*2 2:7*2 5:7*2 4:7*2",
  fall: "0:add9*2 6:add9*2 3:7*2 5:7*2",
  neapolitan: "0:tri*3 1:tri*1",
  neaplong: "0:7*2 1:7*2",
  planed: "0:m9*2 0-2:m9*2",
  planed3: "0:m9*2 0+3:m9*1 0-2:m9*1",
  planedup: "0:m7*3 0+1:m7*1",
  planed5: "0:m9*2 0+5:m9*1 0+3:m9*1",
  soul: "3:9*2 6:9*1 4:7*1",
  soulturn: "0:9*1 3:9*1 5:7*1 4:7*1",
  velvet: "5:7*2 4:7*1 0:9*1",
  disco: "3:7*1 6:tri*1 2:7*1 5:7*1",
  french: "5:7*1 6:tri*1 0:7*1 0:7*1",
  dorianlift: "0:9*2 3:9*2",
  stroll: "0:9*1 3:9*1 6:9*1 2:9*1",
  rainy: "5:9*1 4:7*1 0:9*2",
  sigh: "3:9*1 4:7*1 0:9*1 5:7*1",
  steps: "0:9*1 6:9*1 5:7*1 4:7*1",
  skyline: "5:7*1 6:6*1 0:9*2",
  // major
  float: "0:9*2 3:9*2",
  sunset: "3:7*2 4:tri*2 5:7*2 0:9*2",
  jazz: "1:9*1 4:9*1 0:9*2",
  round: "0:9*1 5:7*1 1:9*1 4:9*1",
  porch: "3:9*1 2:7*1 1:9*1 0:9*1",
  study: "0:9*1 2:7*1 5:9*1 3:9*1",
  tender: "3:9*1 4:7*1 2:7*1 5:9*1",
  glow: "3:7*2 2:7*2 1:7*2 4:sus4*2",
  lydian: "0:9*4 1:tri*4",
  plagal: "0:add9*4 3:add9*4",
  dawn: "0:add9*4 5:7*4 3:7*4 4:sus4*4",
  open: "0:sus2*4 3:sus2*4",
  hymn: "0:add9*4 4:sus4*2 3:add9*2",
  // slow minor
  mist: "0:9*4 5:7*4",
  tide: "0:add9*4 6:sus2*4 5:7*4 5:7*4",
  shadow: "0:add9*4 1:tri*4",
  wide: "0:11*8",
  cold: "0:add9*4 3:tri*2 5:7*2",
};
export type ProgressionId = keyof typeof PROGRESSIONS;

/** Progressions that need a major key. The rest are for minor ones, except the single chords. */
export const MAJOR = new Set<string>(["float", "sunset", "jazz", "round", "porch", "study", "tender", "glow", "lydian", "plagal", "dawn", "open", "hymn"]);
export const EITHER = new Set<string>(["stillsus", "power", "wide", "open", "still"]);

export interface Plan {
  bars: number;
  deg: number;
  acc: number;
  q: Quality;
}

export function readProgression(text: string): Plan[] {
  return text.split(" ").map((token) => {
    const m = /^(\d+)([+-]\d+)?:(\w+)\*([\d.]+)$/.exec(token);
    if (!m) throw new Error(`bad chord ${token}`);
    return { deg: Number(m[1]), acc: Number(m[2] ?? 0), q: m[3] as Quality, bars: Number(m[4]) };
  });
}

/** Turns a plan into voiced chords that lead smoothly into each other, and back to the start. */
export function voiceAll(root: number, scale: string, plans: Plan[], wish: { count: number; center: number; span: number }): Chord[] {
  let prev: number[] | undefined;
  const run = () =>
    plans.map((p): Chord => {
      const { pcs, bass, name } = chordTones(root, scale, p);
      const notes = voiceChord(pcs, { ...wish, prev });
      prev = notes;
      return { bars: p.bars, deg: p.deg, ...(p.acc ? { acc: p.acc } : {}), q: p.q, notes, bass, name };
    });
  run();
  // A second pass starts from the last chord, so the loop point is as smooth as the rest.
  return run();
}

export const loopBars = (chords: Chord[]) => chords.reduce((n, c) => n + c.bars, 0);

/** The chord that sounds at a sixteenth step. */
export function chordAt(chords: Chord[], step: number): Chord {
  let bar = (step / 16) % loopBars(chords);
  for (const c of chords) {
    if (bar < c.bars) return c;
    bar -= c.bars;
  }
  return chords[0];
}

/** Stretches or squeezes the harmony: slow for deep and dubby, quicker for busy tracks. */
export function pace(plans: Plan[], k: number): Plan[] {
  const total = plans.reduce((n, p) => n + p.bars, 0) * k;
  if (total < 1 || total > 16 || plans.some((p) => (p.bars * k) % 0.5)) return plans;
  return plans.map((p) => ({ ...p, bars: p.bars * k }));
}

export function pickProgression(dice: Dice, weights: Record<string, number>, minor: boolean): ProgressionId {
  const fits = Object.entries(weights).filter(([id]) => EITHER.has(id) || MAJOR.has(id) !== minor);
  const from = fits.length ? fits : Object.entries(minor ? { onefour: 1, still: 1 } : { float: 1, plagal: 1 });
  return dice.weigh(from) as ProgressionId;
}
