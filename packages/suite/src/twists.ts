// Twists: short changes to the sound of one part, in time with the song. They belong to the
// song and come round with its phrase. The DAW plays them, a plugin lets people make them.
import type { Part } from "./link.ts";

/** What a twist can do. `sizes` are the four choices for how coarse it is, in sixteenths. */
export const TWISTS = {
  stutter: { name: "Stutter", about: "Repeats the last moment", sizes: [4, 2, 1, 0.5] },
  reverse: { name: "Reverse", about: "Plays what just sounded backwards", sizes: [16, 8, 4, 2] },
  echo: { name: "Echo", about: "Lets the part go and echoes it away", sizes: [4, 3, 2, 1] },
  sweep: { name: "Sweep", about: "Dives under water and comes back up", sizes: [32, 16, 8, 4] },
  chop: { name: "Chop", about: "Cuts the sound into even slices", sizes: [4, 2, 1, 0.5] },
  stop: { name: "Stop", about: "Winds down like a tape machine", sizes: [16, 8, 4, 2] },
  crush: { name: "Crush", about: "Breaks the sound into rough steps", sizes: [4, 2, 1, 0.5] },
  gap: { name: "Gap", about: "Takes the part away for a moment", sizes: [1, 1, 1, 1] },
} as const;
export type TwistFx = keyof typeof TWISTS;
export const TWIST_FX = Object.keys(TWISTS) as TwistFx[];

export interface Twist {
  part: Part;
  fx: TwistFx;
  /** Place in the phrase and length, in sixteenths. */
  s: number;
  d: number;
  /** Which of the four sizes, 0 to 3. */
  size: number;
}

export interface Twists {
  /** Length of the phrase that they come round with. */
  bars: number;
  list: Twist[];
  /** How often they are changed from one round to the next, 0 to 1. */
  change: number;
}

export const NO_TWISTS: Twists = { bars: 4, list: [], change: 0 };

/** Whether two twists want the same part at the same time. */
export const clash = (a: Twist, b: Twist) => a.part === b.part && a.s < b.s + b.d && b.s < a.s + a.d;

/** Adds a twist. A part can do one at a time, so the ones that it touches there make way. */
export const addTwist = <T extends Twist>(list: T[], twist: T): T[] => [...list.filter((t) => !clash(t, twist)), twist];

/** What a round of the phrase plays, when it is not what was written. */
export interface Played extends Twist {
  /** The performer made this one up for this round. */
  fresh?: true;
}
