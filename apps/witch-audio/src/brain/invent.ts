// Turns written grooves, chords and song shapes into ones that nobody wrote down, so a new song is more than a new mix of known pieces.
import type { Quality, Section } from "../types.ts";
import type { Dice } from "./dice.ts";
import type { Plan } from "./harmony.ts";
import { SCALES } from "./theory.ts";

/** A note of a written line: where it starts, how long it is held, and the letter or digit it was written with. */
export interface Stroke {
  s: number;
  d: number;
  c: string;
}

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Semitones from one step of a scale up to another one above it. */
const gap = (scale: string, deg: number, up: number) => {
  const { steps } = SCALES[scale];
  return mod(steps[mod(deg + up, 7)] - steps[mod(deg, 7)], 12);
};

/** Colors that a chord can take in the place of its own. */
const COLORS: Partial<Record<Quality, Quality[]>> = { "7": ["9", "add9"], "9": ["7", "add9"], add9: ["7", "tri"], tri: ["add9"], sus4: ["sus2"], sus2: ["sus4"] };
/** These have a note right above the root, which bites when it is only a semitone away. */
const NINTHS: Quality[] = ["9", "add9", "sus2"];

/** Other chords in the same places: relatives that share two notes, other colors, and other lengths. The first one stays home, and the loop stays as long. */
export function inventChords(plans: Plan[], scale: string, dice: Dice): Plan[] {
  const out = plans.map((p) => ({ ...p }));
  // Triads of these scales are touchy enough as they are.
  const plain = scale === "harmonic" || scale === "locrian";
  out.forEach((p, i) => {
    if (p.acc) return;
    const near = [out[mod(i - 1, out.length)], out[(i + 1) % out.length]];
    if (i && !plain && dice.chance(0.4)) {
      const kin = [-2, 2].map((by) => mod(p.deg + by, 7)).filter((deg) => gap(scale, deg, 4) === 7 && !near.some((n) => n.deg === deg));
      if (kin.length) p.deg = dice.pick(kin);
    }
    const colors = plain ? [] : (COLORS[p.q] ?? []);
    if (colors.length && dice.chance(0.35)) p.q = dice.pick(colors);
    if (NINTHS.includes(p.q) && gap(scale, p.deg, 1) === 1) p.q = p.q === "9" ? "7" : p.q === "sus2" ? "sus4" : "tri";
  });
  if (out.length > 1 && dice.chance(0.4)) {
    const i = dice.int(0, out.length - 1), from = out[i], to = out[(i + 1) % out.length], by = from.bars > 2 ? 1 : 0.5;
    if (from.bars > by) {
      from.bars -= by;
      to.bars += by;
    }
  }
  return out;
}

/** A written line with a few notes moved, added, left out or, for basses, sent to another role. The first note stays, because it carries the groove. */
export function inventLine(line: Stroke[], steps: number, dice: Dice, { soft, roles }: { soft: string; roles?: string }): Stroke[] {
  if (line.length < 2) return line;
  let out = line.map((n) => ({ ...n }));
  const free = (s: number) => s > 0 && s < steps && !out.some((n) => n.s === s);
  for (let i = dice.int(1, 3); i > 0; i--) {
    const n = dice.pick(out.slice(1)), what = dice.weigh<"move" | "add" | "drop" | "role">([["move", 3], ["add", 2], ["drop", out.length > 3 ? 1 : 0], ["role", roles ? 3 : 0]]);
    if (what === "move") {
      const to = n.s + dice.pick([-1, 1]);
      if (free(to)) n.s = to;
    } else if (what === "add") {
      const s = dice.int(1, steps - 1);
      if (free(s)) out.push({ s, d: 1, c: soft });
    } else if (what === "drop") out = out.filter((x) => x !== n);
    else if (roles) {
      const role = dice.pick([...roles]);
      n.c = n.c === n.c.toLowerCase() ? role.toLowerCase() : role;
    }
    out.sort((a, b) => a.s - b.s);
  }
  return out.map((n, i) => ({ ...n, d: Math.min(n.d, (out[i + 1]?.s ?? steps) - n.s) }));
}

/** Another pace for the same story: long sections get shorter or longer, always in phrases of eight bars. */
export const inventForm = (sections: Section[], dice: Dice): Section[] =>
  sections.map((s) => (s.bars < 16 || s.bars % 8 || !dice.chance(0.45) ? s : { ...s, bars: s.bars + dice.pick([-8, 8]) }));
