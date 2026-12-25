// Rhythm tools: written grooves, Euclidean rings and a feel for syncopation.
import type { Hit } from "../types.ts";

/**
 * Reads a written groove. Digits are loudness (9 = strong, 1 = ghost), X is an accent,
 * a dot or a space is a rest.
 */
export function beat(pattern: string): Hit[] {
  const hits: Hit[] = [];
  let s = 0;
  for (const c of pattern) {
    if (c === "|" || c === " ") continue;
    if (c === "X") hits.push({ s, v: 1 });
    else if (c >= "1" && c <= "9") hits.push({ s, v: Number(c) / 10 });
    s++;
  }
  return hits;
}

/** `k` hits spread as evenly as possible over `n` steps, turned by `turn`. */
export function euclid(k: number, n: number, turn = 0): boolean[] {
  return Array.from({ length: n }, (_, i) => {
    const x = (((i - turn) % n) + n) % n;
    return Math.floor((x * k) / n) !== Math.floor(((x - 1) * k) / n);
  }).map((on) => k > 0 && on);
}

/** Weight of each sixteenth in 4/4: how "expected" a hit is there. */
const METER = [5, 1, 2, 1, 3, 1, 2, 1, 4, 1, 2, 1, 3, 1, 2, 1];
export const strength = (step: number) => METER[((step % 16) + 16) % 16];

/** 0 = square on the beat, 1 = everything sits between the beats. */
export function syncopation(steps: number[]): number {
  if (!steps.length) return 0;
  return steps.reduce((sum, s) => sum + (5 - strength(s)) / 4, 0) / steps.length;
}

/** Repeats a hit list to fill `steps`. */
export function tile(hits: Hit[], from: number, steps: number): Hit[] {
  const out: Hit[] = [];
  for (let base = 0; base < steps; base += from) for (const h of hits) if (base + h.s < steps) out.push({ ...h, s: base + h.s });
  return out;
}

/** Joins one-bar patterns into one long pattern. */
export function chain(...bars: Hit[][]): Hit[] {
  return bars.flatMap((bar, i) => bar.map((h) => ({ ...h, s: h.s + i * 16 })));
}
