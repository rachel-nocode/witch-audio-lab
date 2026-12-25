// Scales, chords and voice leading.
import { midiOf, stepOf } from "@repo/suite/scale";
import type { Quality } from "../types.ts";

export interface Scale {
  steps: number[];
  /** Name as Strudel spells it. */
  code: string;
  label: string;
  /** 0 darkest .. 1 brightest */
  bright: number;
  minor: boolean;
  /** Semitones up to the major key with the same notes. It decides between sharps and flats. */
  major: number;
}

export const SCALES: Record<string, Scale> = {
  locrian: { steps: [0, 1, 3, 5, 6, 8, 10], code: "locrian", label: "locrian", bright: 0, minor: true, major: 1 },
  phrygian: { steps: [0, 1, 3, 5, 7, 8, 10], code: "phrygian", label: "phrygian", bright: 0.15, minor: true, major: 8 },
  harmonic: { steps: [0, 2, 3, 5, 7, 8, 11], code: "harmonic:minor", label: "harmonic minor", bright: 0.28, minor: true, major: 3 },
  minor: { steps: [0, 2, 3, 5, 7, 8, 10], code: "minor", label: "minor", bright: 0.38, minor: true, major: 3 },
  dorian: { steps: [0, 2, 3, 5, 7, 9, 10], code: "dorian", label: "dorian", bright: 0.55, minor: true, major: 10 },
  mixolydian: { steps: [0, 2, 4, 5, 7, 9, 10], code: "mixolydian", label: "mixolydian", bright: 0.72, minor: false, major: 5 },
  major: { steps: [0, 2, 4, 5, 7, 9, 11], code: "major", label: "major", bright: 0.84, minor: false, major: 0 },
  lydian: { steps: [0, 2, 4, 6, 7, 9, 11], code: "lydian", label: "lydian", bright: 1, minor: false, major: 7 },
};

const mod = (n: number, m: number) => ((n % m) + m) % m;

const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** The twelve notes as musicians write them in a key: F# in E minor, but Gb in Eb minor. */
export const notesIn = (root: number, scale: string) => (["D", "E", "G", "A", "B"].includes(FLATS[mod(root + SCALES[scale].major, 12)]) ? SHARPS : FLATS);
export const rootName = (root: number, scale: string) => notesIn(root, scale)[root];
export const keyName = (root: number, scale: string) => `${rootName(root, scale)} ${SCALES[scale].label}`;
/** "F#3" */
export const pitchName = (midi: number, root: number, scale: string) => `${notesIn(root, scale)[mod(midi, 12)]}${Math.floor(midi / 12) - 1}`;

/** MIDI note of a scale step. `oct` 3 puts step 0 in the octave of C3 (48). */
export const stepToMidi = (root: number, scale: string, oct: number, p: number, a = 0): number => midiOf({ steps: SCALES[scale].steps, root, oct }, p, a);

/** Scale step (and accidental) of a MIDI note, seen from octave `oct`. */
export const midiToStep = (root: number, scale: string, oct: number, midi: number): { p: number; a: number } => stepOf({ steps: SCALES[scale].steps, root, oct }, midi);

/** Nearest note of the scale. */
export function snap(root: number, scale: string, midi: number): number {
  const { p } = midiToStep(root, scale, 0, midi);
  return stepToMidi(root, scale, 0, p);
}

// ---------------------------------------------------------------- chords

/** Chord tones as scale thirds above the root, most telling tones first. */
const STACK: Partial<Record<Quality, number[]>> = {
  tri: [0, 2, 4],
  "7": [2, 6, 0, 4],
  "9": [2, 6, 8, 4, 0],
  "11": [2, 6, 10, 8, 0],
  sus2: [0, 1, 4],
  sus4: [0, 3, 4, 6],
  add9: [2, 8, 4, 0],
  "5": [0, 4],
  "6": [2, 5, 0, 4],
};
/** Fixed shapes that slide around in parallel, the Detroit and deep house way. */
const SHAPE: Partial<Record<Quality, number[]>> = { m7: [3, 10, 0, 7], m9: [3, 10, 14, 7, 0], m11: [3, 10, 17, 14, 0], maj9: [4, 11, 14, 7, 0] };

export interface ChordPlan {
  /** Scale step of the chord root, plus semitones for borrowed roots. */
  deg: number;
  acc?: number;
  q: Quality;
}

/** Pitch classes of a chord, most telling first, and its bass pitch class. */
export function chordTones(root: number, scale: string, c: ChordPlan): { pcs: number[]; bass: number; name: string } {
  const base = stepToMidi(root, scale, 4, c.deg, c.acc ?? 0);
  const shape = SHAPE[c.q];
  const notes = shape ? shape.map((x) => base + x) : (STACK[c.q] ?? [0, 2, 4]).map((t) => stepToMidi(root, scale, 4, c.deg + t, c.acc ?? 0));
  const pcs = [...new Set(notes.map((n) => mod(n, 12)))];
  return { pcs, bass: mod(base, 12), name: chordName(notesIn(root, scale), mod(base, 12), pcs, c.q) };
}

function chordName(notes: string[], bass: number, pcs: number[], q: Quality): string {
  const has = (semi: number) => pcs.includes(mod(bass + semi, 12));
  const third = has(4) ? "" : has(3) ? (has(6) && !has(7) ? "dim" : "m") : "";
  const seventh = has(11) ? "maj7" : has(10) ? "7" : "";
  const base = notes[bass];
  if (q === "5") return `${base}5`;
  if (q === "sus2" || q === "sus4") return `${base}${q}`;
  if (q === "add9") return `${base}${third}add9`;
  if (q === "6") return `${base}${third}6`;
  if (q === "tri") return `${base}${third}`;
  const top = q === "9" || q === "m9" || q === "maj9" ? "9" : q === "11" || q === "m11" ? "11" : "7";
  return `${base}${third}${seventh === "maj7" ? `maj${top}` : top}`;
}

export interface VoicingWish {
  /** How many notes, around which note, and how far apart the outer notes may be. */
  count: number;
  center: number;
  span: number;
  prev?: number[];
}

/**
 * Places chord tones so each chord flows into the next: small moves, no mud in the low
 * register, no cluster at the bottom, and a top line that does not jump about.
 */
export function voiceChord(pcs: number[], wish: VoicingWish): number[] {
  const use = pcs.slice(0, Math.max(2, Math.min(wish.count, pcs.length)));
  const lo = Math.round(wish.center - wish.span * 0.62);
  const hi = Math.round(wish.center + wish.span * 0.62);
  const spots = use.map((pc) => {
    const out: number[] = [];
    for (let m = lo; m <= hi; m++) if (mod(m, 12) === pc) out.push(m);
    return out.length ? out : [lo + mod(pc - lo, 12)];
  });
  let best: number[] = spots.map((s) => s[0]);
  let bestCost = Infinity;
  const walk = (i: number, picked: number[]) => {
    if (i === spots.length) {
      const v = [...picked].sort((a, b) => a - b);
      const cost = voicingCost(v, wish);
      if (cost < bestCost) {
        bestCost = cost;
        best = v;
      }
      return;
    }
    for (const m of spots[i]) walk(i + 1, [...picked, m]);
  };
  walk(0, []);
  return best;
}

function voicingCost(v: number[], wish: VoicingWish): number {
  let cost = 0;
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  cost += Math.abs(mean - wish.center) * 0.8;
  const span = v[v.length - 1] - v[0];
  cost += Math.max(0, span - wish.span) * 2 + Math.max(0, wish.span * 0.45 - span) * 0.7;
  for (let i = 1; i < v.length; i++) {
    const gap = v[i] - v[i - 1];
    if (gap === 0) cost += 40;
    if (gap === 1) cost += v[i] > 62 ? 3 : 9;
    if (gap < 5 && v[i - 1] < 50) cost += (5 - gap) * 3;
  }
  if (wish.prev?.length) {
    for (const m of v) cost += Math.min(...wish.prev.map((p) => Math.abs(p - m))) * 1.1;
    cost += Math.abs(v[v.length - 1] - wish.prev[wish.prev.length - 1]) * 0.9;
  }
  return cost;
}

/** Puts a pitch class into the octave that starts at `from`. */
export const inOctave = (pc: number, from: number) => from + mod(pc - from, 12);
