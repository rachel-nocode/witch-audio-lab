// What the DAW and a plugin say to each other. A plugin opens in a frame inside the DAW's own
// page, so it plays straight into the mixer, on the same audio clock, and the music never stops.
import type { Played, Twist, TwistFx, Twists } from "./twists.ts";

/** The eight parts of a song. Each one is a channel of the mixer. */
export const PARTS = ["kick", "clap", "hats", "perc", "bass", "keys", "lead", "air"] as const;
export type Part = (typeof PARTS)[number];

/** What a plugin may know about the open song. */
export interface OpenSong {
  id: string;
  name: string;
  bpm: number;
  /** Pitch class of the key note, 0 = C. */
  root: number;
  scale: string;
  /** The notes of the scale, in semitones above the key note. */
  steps: number[];
  /** Delay of every second sixteenth, as a share of a sixteenth. */
  swing: number;
  /** The chord loop: length in bars, MIDI notes from low to high, and the pitch class of the bass. */
  chords: { bars: number; notes: number[]; bass: number }[];
  /** The sounds from the shared store that play in it, see sounds.ts. */
  sounds: string[];
}

/** One bar on the audio clock, in seconds. */
export interface Bar {
  start: number;
  dur: number;
  /** Number of the bar in the song. */
  cycle: number;
}

/** A stretch of time that has to be filled with notes now. Stretches follow each other without a gap. */
export interface Tick {
  from: number;
  to: number;
  bars: Bar[];
  swing: number;
}

/** The parts that are played with drum hits. */
export const DRUMS = ["kick", "clap", "hats", "perc"] as const satisfies Part[];
export type Drum = (typeof DRUMS)[number];

/** The parts that are played with notes. */
export const TUNED = ["bass", "keys", "lead", "air"] as const satisfies Part[];
export type Tuned = (typeof TUNED)[number];

/** A note of a melody. It is written in steps of the scale, so it follows when the song changes key. */
export interface TuneNote {
  /** Place and length on the sixteenth grid. */
  s: number;
  d: number;
  /** Steps of the scale above the key note, and semitones beside it for notes outside the scale. */
  p: number;
  a?: number;
  /** Strength from 0 to 1. */
  v: number;
}

interface Given {
  /** A sound from the shared store, see sounds.ts. */
  sound: string;
  /** Length of the pattern in sixteenths. */
  steps: number;
}

export interface Beat extends Given {
  part: Drum;
  /** Place on the sixteenth grid and strength from 0 to 1. */
  hits: { s: number; v: number }[];
}

export interface Tune extends Given {
  part: Tuned;
  /** Octave of the key note: 3 is the one from C3. */
  oct: number;
  notes: TuneNote[];
  /** The other sounds of the part are switched off, until a gift without this comes. */
  alone?: boolean;
  /** How much goes to the room and to the echo of the mixer, 0 to 1, and the time of the echo in sixteenths. */
  room?: number;
  echo?: number;
  echoTime?: number;
  /** Every note begins this many semitones away and slides to its place. */
  slide?: number;
}

/** A pattern that moves into the song and stays there when the plugin is closed. */
export type Gift = Beat | Tune;

type Off = () => void;

/** The twists of the open song, see twists.ts. */
export interface Twisting {
  readonly now: Twists;
  /** Puts them into the song. Changes of the same `gesture` are one step back. */
  set(twists: Twists, gesture?: string): void;
  /** What really plays in the round of the phrase that this bar belongs to. */
  round(cycle: number): Played[];
  /** A few new ones that suit the song. */
  invent(): Twist[];
  /** The sixteenths of the phrase where a part starts a sound. Null when the song has nothing for it. */
  beats(part: Part): number[] | null;
  /** How loud each part is right now, 0 to 1. */
  level(part: Part): number;
  /** Twists parts by hand from the next sixteenth on. Call it again to change the size. Answers with that sixteenth of the song, or null while the song stands still. */
  hold(parts: Part[], fx: TwistFx, size: number): number | null;
  /** Lets go on the next sixteenth, but after `least` of them at the earliest. Answers with the one where it ends. */
  release(least?: number): number | null;
}

/** The DAW, as a plugin sees it. */
export interface Link {
  readonly ac: AudioContext;
  readonly song: OpenSong;
  readonly playing: boolean;
  /** The colors of the DAW as CSS variables, so that a plugin can dress like it. */
  readonly look: Record<string, string>;
  /** Where the sound of a part goes in. Faders, effects and recordings then include it. */
  input(part: Part): AudioNode;
  /** Starts the song. Call it straight from a tap. */
  play(): void;
  stop(): void;
  /** Opens the sound for a tap while the song stands still. Call it straight from the tap. */
  wake(): void;
  /** Puts patterns into the open song, in the place of recorded ones that a part had before. One step back takes all of them out again. */
  give(gifts: Gift[]): void;
  /** The plugin takes over these sounds of the song, or whole parts, for as long as it is open. So every knob is heard at once. An empty list hands them back. */
  cover(what: (string | Part)[]): void;
  readonly twists: Twisting;
  /** Runs a little ahead of the sound for as long as the song plays, also when the screen is off. */
  onTick(fn: (tick: Tick) => void): Off;
  /** Tells when the song, the look, or playing has changed. */
  onChange(fn: () => void): Off;
}

declare global {
  interface Window {
    witchLink?: Link;
  }
}

/** The DAW around this page. Null when the plugin was opened on its own. */
export function findLink(): Link | null {
  try {
    return window.parent !== window ? window.parent.witchLink ?? null : null;
  } catch {
    return null; // framed by some other site
  }
}

export interface Step {
  /** Audio time in seconds. */
  t: number;
  /** Sixteenth inside the bar, 0..15. */
  s: number;
  cycle: number;
  /** Length of a sixteenth in seconds. */
  dur: number;
}

/** The sixteenths that begin inside a stretch, with the swing of the song. */
export function stepsIn({ from, to, bars, swing }: Tick): Step[] {
  return bars.flatMap(({ start, dur, cycle }) => {
    const step = dur / 16;
    return Array.from({ length: 16 }, (_, s) => ({ t: start + (s + (s % 2) * swing) * step, s, cycle, dur: step }));
  }).filter(({ t }) => t >= from && t < to);
}
