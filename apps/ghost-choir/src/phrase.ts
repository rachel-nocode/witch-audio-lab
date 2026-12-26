// The phrase that the choir sings: where its notes lie, how they follow the chords, and how a new
// one is written. Plain math, no sound.
import { chordAt, classesOf, loopBars, notesBetween } from "@repo/suite/chords";
import type { OpenSong } from "@repo/suite/link";
import { midiOf, stepOf } from "@repo/suite/scale";

/** What the phrase needs to know about the song. */
export type Harmony = Pick<OpenSong, "steps" | "root" | "chords" | "bpm">;

/** A note as it was sung. */
export interface Sung {
  /** Place and length in sixteenths. */
  s: number;
  d: number;
  /** Steps of the scale above the key note, and semitones beside it. */
  p: number;
  a: number;
  v: number;
  /** Which mouth, see MOUTHS. */
  mouth: number;
  /** The voice came from below (-1) or from above (1). */
  slide: number;
  /** A note of the key that does not have to fit the chord. */
  free?: true;
  /** The sixteenth of the song where it was sung. It has been heard in that round already. */
  born?: number;
}

/** A note as it is heard. */
export interface Heard {
  s: number;
  d: number;
  midi: number;
  v: number;
  mouth: number;
  slide: number;
  born?: number;
}

export const MOUTHS = ["oo", "ah", "ee"] as const;
/** The octave the phrase is written in. Choirs that sing higher or lower move all of it. */
const OCT = 3;
/** The lowest note of the stage, and how far it goes up from there. */
export const LOW = 50, SPAN = 24;
/** How far the voices under a finger may go below the stage. */
export const BELOW = 7;
/** How long a voice can sing before it needs air, in seconds. */
export const BREATH = 4.6;

const home = ({ steps, root }: Harmony) => ({ steps, root, oct: OCT });
export const placeOf = (song: Harmony, midi: number) => stepOf(home(song), midi);
/** The mouth closest to a place between 0 and 1. */
export const mouthAt = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * (MOUTHS.length - 1));

const nearest = (notes: number[], midi: number) => notes.reduce((a, b) => (Math.abs(b - midi) < Math.abs(a - midi) ? b : a));

/** The notes a finger can reach at a place in the song: those of the chord, or all of the key. */
export function reach(song: Harmony, bar: number, free: boolean, low = LOW, high = LOW + SPAN): number[] {
  const chord = chordAt(song.chords, bar), key = song.steps.map((n) => (n + song.root) % 12);
  return notesBetween(free || !chord ? key : classesOf(chord), low, high);
}

/** The note under a finger. It lets go of the one it has only when another one is clearly closer. */
export function grab(notes: number[], at: number, had?: number): number {
  const next = nearest(notes, at);
  return had !== undefined && notes.includes(had) && Math.abs(had - at) < Math.abs(next - at) + 0.6 ? had : next;
}

/** The voices that sing along under a note, every second note of the chord, so that they lie wide. */
export function under(song: Harmony, bar: number, top: number, count: number): number[] {
  const below = reach(song, bar, false, LOW - BELOW, top - 1).reverse();
  return Array.from({ length: count - 1 }, (_, i) => below[1 + i * 2]).filter((n) => n !== undefined);
}

/** Length of the phrase in sixteenths: once around the chords, or more often when that is short. */
export function lengthOf(song: Harmony): number {
  const once = loopBars(song.chords);
  let bars = once;
  while (bars < 4 || (bars % 1 && bars < 16)) bars += once;
  return bars * 16;
}

/** Puts a note into the phrase, in the place of the same note there. */
export const write = (notes: Sung[], note: Sung): Sung[] => [...notes.filter((n) => n.p !== note.p || n.a !== note.a || n.s >= note.s + note.d || n.s + n.d <= note.s), note];

/** The phrase as it is heard: on the chords the song has now, with a new breath where a note is too long for one. */
export function hear(song: Harmony, notes: Sung[]): Heard[] {
  const steps = lengthOf(song), out = new Map<string, Heard>();
  const breath = [32, 16, 8].find((n) => (n * 15) / song.bpm <= BREATH) ?? 4;
  for (const { s, d, p, a, v, mouth, slide, free, born } of notes) {
    if (s >= steps) continue;
    const sung = midiOf(home(song), p, a), midi = free ? sung : nearest(reach(song, s / 16, false, sung - 12, sung + 12), sung), end = Math.min(steps, s + d);
    for (let at = s; at < end; at += breath) {
      const key = `${at}/${midi}`, had = out.get(key);
      if (!had || had.v < v) out.set(key, { s: at, d: Math.min(breath, end - at), midi, v, mouth, slide: at === s ? slide : 0, ...(born === undefined ? {} : { born: born + at - s }) });
    }
  }
  return [...out.values()].sort((a, b) => a.s - b.s || a.midi - b.midi);
}

/** Whether a note was sung in this very round. Then it has been heard already. */
export const justSung = ({ born }: Pick<Heard, "born">, step: number, steps: number) => born !== undefined && step >= born && step < born + steps;

/** Rhythms for the held chords, and for the voice above them, in shares of a chord. */
const PADS = [[[0, 1]], [[0, 0.75]], [[0, 0.5], [0.5, 0.5]], [[0.25, 0.75]]];
const TOPS = [[[0.5, 0.25], [0.75, 0.25]], [[0.25, 0.25], [0.5, 0.125], [0.625, 0.375]], [[0, 0.375], [0.375, 0.125], [0.5, 0.5]], [[0.75, 0.25]]];

/** Writes a new phrase over the chords: three quiet voices that move as little as they can, and one above them that wanders. */
export function compose(song: Harmony, random: () => number = Math.random): Sung[] {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const steps = lengthOf(song), pad = pick(PADS), tops = [pick(TOPS), pick(TOPS)], mouths = pick([[0, 1], [1, 0], [0, 2], [0, 0, 1], [1, 1, 0, 2]]);
  const out: Sung[] = [];
  let voices = [LOW + 2, LOW + 8, LOW + 13], top = LOW + 16 + Math.floor(random() * 6), turn = 0;
  for (let from = 0; from < steps; turn++) {
    const chord = chordAt(song.chords, from / 16), long = Math.min(steps - from, (chord?.bars ?? 2) * 16);
    // A chord that stays for long is sung again every two bars.
    const d = long > 32 ? 32 : long, mouth = mouths[turn % mouths.length]!, at = (share: number) => Math.round(share * d);
    const add = (midi: number, [start, length]: number[], v: number, slide = 0) => out.push({ s: from + at(start!), d: Math.max(1, at(length!)), ...placeOf(song, midi), v, mouth, slide });
    const low = reach(song, from / 16, false, LOW - 2, LOW + 17), high = reach(song, from / 16, false, LOW + 12, LOW + SPAN);
    const free = [...low];
    voices = voices.map((n) => {
      const next = nearest(free, n);
      if (free.length > 1) free.splice(free.indexOf(next), 1);
      return next;
    });
    for (const n of new Set(voices)) for (const part of pad) add(n, part, 0.55);
    if (turn % 4 !== 3 || random() < 0.4) {
      for (const [i, part] of tops[turn % 2]!.entries()) {
        const near = high.filter((n) => n !== top && Math.abs(n - top) <= 7), next = near.length ? pick(near) : nearest(high, top);
        add(next, part, 0.8, i ? Math.sign(top - next) : 0);
        top = next;
      }
    }
    from += d;
  }
  return out;
}
