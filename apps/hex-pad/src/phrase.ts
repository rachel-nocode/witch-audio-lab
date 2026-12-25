// Where twists lie in the phrase. Plain math on sixteenths.
import type { Part } from "@repo/suite/link";
import type { Twist, TwistFx, Twists } from "@repo/suite/twists";

/** Painted twists snap to eighths. */
const SNAP = 2;
/** How long a twist gets from a single tap. */
const TAP: Record<TwistFx, number> = { stutter: 4, reverse: 8, echo: 8, sweep: 16, chop: 8, stop: 8, crush: 8, gap: 4 };

export type Brush = Pick<Twist, "fx" | "size">;
export const stepsOf = ({ bars }: Pick<Twists, "bars">) => bars * 16;

/** A twist from one place to another. In the same place it was only a tap. */
export function painted(part: Part, { fx, size }: Brush, a: number, b: number, steps: number): Twist {
  const cell = (x: number) => Math.floor(Math.max(0, Math.min(steps - SNAP, x)) / SNAP) * SNAP;
  const s = cell(Math.min(a, b)), d = cell(Math.max(a, b)) + SNAP - s;
  return { part, fx, size, s, d: d > SNAP ? d : Math.min(steps - s, TAP[fx]) };
}

/** Pushes a twist along, but not out of the phrase. */
export const moved = (t: Twist, by: number, steps: number): Twist => ({ ...t, s: Math.max(0, Math.min(steps - t.d, t.s + Math.round(by / SNAP) * SNAP)) });

/** A move that was held from one sixteenth of the song to another, as a piece of the phrase. What goes past the end is cut off. */
export function held(from: number, to: number, steps: number): Pick<Twist, "s" | "d"> {
  const s = to - from >= steps ? 0 : from % steps;
  return { s, d: Math.min(to - from, steps - s) };
}

export const at = (list: readonly Twist[], part: Part, step: number) => list.find((t) => t.part === part && step >= t.s && step < t.s + t.d);

/** Another length of the phrase. Twists that no longer fit fall out. */
export const resized = (twists: Twists, bars: number): Twists => ({ ...twists, bars, list: twists.list.filter((t) => t.s + t.d <= bars * 16) });

/** Sixteenths the way musicians say it. */
export function sizeName(sixteenths: number): string {
  if (sixteenths >= 16) return sixteenths === 16 ? "1 bar" : `${sixteenths / 16} bars`;
  let [top, bottom] = [sixteenths * 2, 32];
  while (top % 2 === 0) [top, bottom] = [top / 2, bottom / 2];
  return `${top}/${bottom}`;
}

/** Names in a sentence: "hats, keys and lead". */
export const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
