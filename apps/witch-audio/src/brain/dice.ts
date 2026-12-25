// Seeded choices. Every decision draws from its own named stream, so changing one thing
// (a slider, one track) never reshuffles the rest of the song.
import { rand } from "../sound/dsp.ts";

export type Weighted<T> = readonly (readonly [T, number])[];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The number behind something new. */
export const anySeed = () => 1 + Math.floor(Math.random() * 999999);

export class Dice {
  private readonly next: () => number;
  private readonly seed: number;

  constructor(seed: number, stream = "") {
    this.seed = (seed ^ hash(stream)) >>> 0;
    this.next = rand(this.seed);
    this.next();
  }

  /** An independent set of dice for a sub-decision. */
  of(stream: string): Dice {
    return new Dice(this.seed, stream);
  }

  /** 0..1 */
  roll(): number {
    return this.next();
  }

  between(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }

  /** Whole number from lo to hi, both included. */
  int(lo: number, hi: number): number {
    return Math.floor(this.between(lo, hi + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(from: readonly T[]): T {
    return from[Math.min(from.length - 1, Math.floor(this.next() * from.length))];
  }

  weigh<T>(options: Weighted<T>): T {
    let total = 0;
    for (const [, w] of options) total += Math.max(0, w);
    let x = this.next() * total;
    for (const [value, w] of options) {
      x -= Math.max(0, w);
      if (x < 0) return value;
    }
    return options[options.length - 1][0];
  }

  shuffle<T>(from: readonly T[]): T[] {
    const out = [...from];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
}
