// The chord loop of a song: which chord sounds where, and which notes belong to it.
import type { OpenSong } from "./link.ts";

const mod = (n: number, m: number) => ((n % m) + m) % m;

export type Chord = OpenSong["chords"][number];

/** Length of the chord loop in bars. */
export const loopBars = (chords: Chord[]): number => chords.reduce((n, c) => n + c.bars, 0) || 1;

/** The chord at a place in the song, counted in bars. */
export function chordAt(chords: Chord[], bar: number): Chord | undefined {
  let at = mod(bar, loopBars(chords));
  return chords.find((c) => (at -= c.bars) < 0) ?? chords[0];
}

/** The pitch classes of a chord, from low to high. */
export const classesOf = (chord: Chord): number[] => [...new Set([chord.bass, ...chord.notes].map((n) => mod(n, 12)))].sort((a, b) => a - b);

/** All notes between two MIDI notes that have one of these pitch classes. */
export const notesBetween = (classes: number[], low: number, high: number): number[] =>
  Array.from({ length: Math.max(0, high - low + 1) }, (_, i) => low + i).filter((n) => classes.includes(mod(n, 12)));
