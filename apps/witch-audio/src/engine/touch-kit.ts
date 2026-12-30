/// <reference path="./worklet-env.d.ts" />
// What the effects under a finger share: how they are held, what they hear, and a tape of the last seconds.
import { BLOCK, SR, clamp, onePole, weigh } from "./hand.ts";
import { CHOPS, OPEN } from "./touches.ts";
import type { TouchFx } from "./touches.ts";

export const TAU = 2 * Math.PI;
export const mod = (x: number, m: number) => ((x % m) + m) % m;
export const hzOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export const noise = () => Math.random() * 2 - 1;
export const scale = (l: Float32Array, r: Float32Array, gain: number) => { for (let n = 0; n < BLOCK; n++) { l[n] *= gain; r[n] *= gain; } };

/** How a finger holds an effect. */
export interface Grip {
  fx: TouchFx;
  effect: Effect;
  held: boolean;
  /** Fades the effect in and out. */
  mix: number;
  /** The two controls. They glide to where the finger is. */
  a: number;
  b: number;
  goalA: number;
  goalB: number;
  notes: number[];
  /** Frames since the finger came down. */
  since: number;
  /** The frame where this block starts, where the bar started, and how many frames a sixteenth has. */
  now: number;
  bar: number;
  sixteenth: number;
  /** The peaks of the mix, and how loud it is on average, as ears hear it. */
  top: number;
  loud: number;
  /** Lets some of a sound into the hall. */
  pour: (l: Float32Array, r: Float32Array, amount: number) => void;
}

export interface Effect {
  /** Seconds until it is gone when the finger lets go. */
  out?: number;
  /** A finger comes down. */
  start?: (g: Grip) => void;
  /** Turns the sound into what the finger wants. */
  play?: (l: Float32Array, r: Float32Array, g: Grip) => void;
  /** Adds what rings on by itself, with or without a finger. Says whether there is still something. */
  ring?: (l: Float32Array, r: Float32Array, g: Grip) => boolean;
}

/** The mix as it came in, for what an effect takes in while it rings. */
export const IN_L = new Float32Array(BLOCK), IN_R = new Float32Array(BLOCK);
export const WET_L = new Float32Array(BLOCK), WET_R = new Float32Array(BLOCK);
export const FEED_L = new Float32Array(BLOCK), FEED_R = new Float32Array(BLOCK);

/** Prepares what goes into an echo or a string while the finger is there. */
export const feed = (amount: number) => { for (let n = 0; n < BLOCK; n++) { FEED_L[n] = IN_L[n] * amount; FEED_R[n] = IN_R[n] * amount; } };

/** Keeps what an effect makes about as loud as what came in. */
export class Even {
  private readonly ears = [new Float32Array(4), new Float32Array(4)];
  private readonly sum = [0, 0];
  private gain = 1;

  start() {
    this.sum.fill(0);
    this.gain = 0;
  }

  /** `more` is a factor on top. The level is never raised further than by `most`. */
  run(l: Float32Array, r: Float32Array, more = 1, most = 4) {
    const { ears, sum } = this;
    sum[0] += (weigh(IN_L, IN_R, ears[0]) - sum[0]) * 0.02;
    sum[1] += (weigh(l, r, ears[1]) - sum[1]) * 0.02;
    const goal = Math.min(most, more * Math.sqrt((sum[0] + 1e-9) / (sum[1] + 1e-9)));
    this.gain ||= goal;
    const step = (goal - this.gain) / BLOCK;
    for (let n = 0; n < BLOCK; n++) {
      this.gain += step;
      l[n] *= this.gain;
      r[n] *= this.gain;
    }
  }
}

// ---------------------------------------------------------------- memory

/** The last seconds of a sound, by frame number. */
export class Tape {
  readonly l: Float32Array;
  readonly r: Float32Array;
  private readonly mask: number;

  /** `size` is a power of two. */
  constructor(size: number) {
    this.l = new Float32Array(size);
    this.r = new Float32Array(size);
    this.mask = size - 1;
  }

  write(l: Float32Array, r: Float32Array, now: number) {
    for (let n = 0; n < BLOCK; n++) {
      const at = (now + n) & this.mask;
      this.l[at] = l[n];
      this.r[at] = r[n];
    }
  }

  read(side: Float32Array, frame: number) {
    const i = Math.floor(frame), x = side[i & this.mask];
    return x + (side[(i + 1) & this.mask] - x) * (frame - i);
  }
}

/** The mix, about 11 s of it at 48 kHz, and the tuned parts alone. */
export const TAPE = 1 << 19, MUSIC = 1 << 17;
/** Nothing older than this is played, because it is about to be written over. */
export const KEEP = TAPE - SR;
/** A piece starts a little early, so the fade at its beginning is over when the drum comes. */
export const EARLY = Math.round(SR * 0.0015);
export const SEAM = Math.round(SR * 0.002);

/** Plays the tape at any speed. Where it jumps it fades over, so nothing clicks. */
export class Head {
  at = 0;
  l = 0;
  r = 0;
  private was = 0;
  private pace = 1;
  private left = 0;
  private readonly tape: Tape;

  constructor(tape: Tape) { this.tape = tape; }

  jump(to: number) {
    if (this.left < SEAM / 2) {
      this.was = this.at;
      this.left = SEAM;
    }
    this.at = to;
  }

  /** Reads one frame and moves on. */
  step(pace: number) {
    const { tape } = this;
    this.l = tape.read(tape.l, this.at);
    this.r = tape.read(tape.r, this.at);
    if (this.left > 0) {
      const old = this.left-- / SEAM;
      this.l += (tape.read(tape.l, this.was) - this.l) * old;
      this.r += (tape.read(tape.r, this.was) - this.r) * old;
      this.was += this.pace;
    } else this.pace = pace;
    this.at += pace;
  }
}

/** Takes a frame that is too old some bars forward. There the song plays much the same. */
export const fresh = (from: number, g: Grip) => {
  const old = g.now + BLOCK - from - KEEP;
  return old > 0 ? from + Math.ceil(old / (16 * g.sixteenth)) * 16 * g.sixteenth : from;
};

// ---------------------------------------------------------------- speeds

/** How fast a gate opens and closes. Quick enough for a rhythm, slow enough to be free of clicks. */
export const SNAP = onePole(260), EASE = onePole(70);
/** Everything below stays out of effects that would make it boom. */
export const SUB = onePole(140);

/** Whether the rhythm of a chopper lets sound through at a frame. It opens a moment early, so that the drum gets through whole. */
export function chopOpen(rhythm: number, frame: number, g: Grip): boolean {
  const { cut, quick } = CHOPS[clamp(Math.round(rhythm), 0, CHOPS.length - 1)];
  const x = (mod(frame + EARLY - g.bar, 16 * g.sixteenth) / g.sixteenth) * quick, i = Math.floor(x);
  return cut[i & 15] !== "." && (cut[(i + 1) & 15] === "-" || x - i < OPEN);
}
