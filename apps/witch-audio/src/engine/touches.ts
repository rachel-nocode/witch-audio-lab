// What a finger on a picture does to the music. Effects on the whole mix run on the audio thread, see
// touch.ts. This file is for both sides.
import type { Vary } from "../brain/vary.ts";

export type TouchFx = "press" | "repeats" | "loop" | "slice" | "glitch" | "tape" | "melt" | "chop" | "build" | "steps" | "band" | "crush" | "phase" | "flange" | "spin" | "far" | "ice" | "tune" | "strum";

export interface Play {
  /** An effect on the whole mix with its two controls, and the notes that it can play. */
  touch?: { fx: TouchFx; a: number; b: number; notes?: number[] };
  /** Holds parts back: a factor for each one. */
  lean?: number[];
  /** Changes the notes themselves. */
  vary?: Vary;
}

/** Number of strings in a picture that can be plucked. */
export const CORDS = 8;
/** Under a finger that rests, a string is plucked again in this rhythm of sixteenths. */
export const PLUCKS = "x..x..x.x..x..x.";

/** Rhythms of the chopper over one bar: "x" opens for a sixteenth, "-" keeps it open. The last one runs at double speed. */
export const CHOPS = [
  { name: "Quarters", cut: "x-..x-..x-..x-..", quick: 1 },
  { name: "Off-beats", cut: "..x-..x-..x-..x-", quick: 1 },
  { name: "3-3-2", cut: "x-.x-.x.x-.x-.x.", quick: 1 },
  { name: "Eighths", cut: "x.x.x.x.x.x.x.x.", quick: 1 },
  { name: "Gallop", cut: "x.xxx.xxx.xxx.xx", quick: 1 },
  { name: "Sixteenths", cut: "xxxxxxxxxxxxxxxx", quick: 1 },
  { name: "Thirty-seconds", cut: "xxxxxxxxxxxxxxxx", quick: 2 },
] as const;

/** How much of a step a single "x" stays open. */
export const OPEN = 0.62;

/** Where the jumping filter lands on each step, 0 closed to 1 open. It comes round every sixteen steps. */
export const JUMPS = [0.95, 0.3, 0.6, 0.15, 0.8, 0.45, 1, 0.2, 0.7, 0.1, 0.9, 0.35, 0.55, 0.25, 0.85, 0.4];
