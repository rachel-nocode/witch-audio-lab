// The song model. Everything on screen edits this, and it compiles to Strudel code.
import type { Twists } from "@repo/suite/twists";
import type { PerfFx } from "./engine/console-types.ts";
import type { PadId } from "./pictures/pads.ts";

export const TRACKS = ["kick", "clap", "hats", "perc", "bass", "keys", "lead", "air"] as const;
export type TrackId = (typeof TRACKS)[number];

export const GENRES = ["techno", "house", "garage", "lofi", "ambient", "jungle", "dnb", "trance", "amapiano"] as const;
export type Genre = (typeof GENRES)[number];
/** Genres as they are written on screen. */
export const GENRE_NAMES: Record<Genre, string> = { techno: "techno", house: "house", garage: "UK garage", lofi: "lofi", ambient: "ambient", jungle: "jungle", dnb: "drum and bass", trance: "trance", amapiano: "amapiano" };

/** The seven feel sliders, all 0..1. */
export interface Macros {
  energy: number;
  mood: number;
  density: number;
  groove: number;
  space: number;
  grit: number;
  weird: number;
}
export type MacroId = keyof Macros;

/** A drum hit on the sixteenth grid. */
export interface Hit {
  s: number;
  v: number;
  /** Splits the hit into a quick run of this many. */
  r?: number;
}

/** A note on the sixteenth grid, pitched in scale steps so the whole song can change key. */
export interface Note {
  s: number;
  d: number;
  /** Scale step above the layer's root note, plus semitones outside the scale. */
  p: number;
  a?: number;
  v: number;
  /** Slides in from the note before. */
  g?: boolean;
}

export interface Layer {
  id: string;
  /** Key into the voice library. */
  voice: string;
  /** Length in sixteenths. 16 is one bar; odd lengths drift against the bar. */
  steps: number;
  hits: Hit[];
  notes: Note[];
  /** Octave of scale step 0 for note layers. */
  oct: number;
  /** Level inside its track, 1 = as designed. */
  level: number;
  on: boolean;
  /** Switched off by a plugin that has the part to itself, and on again when it leaves. */
  hushed?: true;
  /** Drummed on the Tap Kit. */
  tapped?: true;
  /** Settings on top of those of the voice, from the plugin that made the layer. */
  fx?: Record<string, number | string>;
  /** Small seeded differences in the sound, 0..1 each. */
  vary: number[];
}

/** Sound knobs. Zero means "as designed", so a fresh track has them all at zero. */
export interface Knobs {
  tone: number;
  length: number;
  drive: number;
  room: number;
  echo: number;
}
export type KnobId = keyof Knobs;

export interface Track {
  layers: Layer[];
  seed: number;
  /** A locked track keeps its notes when the rest is made again. */
  lock: boolean;
  /** Made to order for the open song. Sliders leave it alone, but a new song starts without it. */
  written?: boolean;
  /** The sound and the drum machine that were asked for. They stay when the notes are written again. */
  sound?: string;
  kit?: string;
  mute: boolean;
  solo: boolean;
  /** Fader in dB, 0 = as mixed. */
  level: number;
  pan: number;
  knobs: Knobs;
  /** Hand-written Strudel that replaces the generated pattern. Empty text means silence. */
  code?: string;
}

export type SectionKind = "intro" | "groove" | "lift" | "break" | "build" | "drop" | "outro" | "still";
/** How a section hands over to the next one. */
export type Ending = "none" | "fill" | "roll" | "cut" | "swell";

/** What a hand can play on: a picture, one of the FX pads with its length in sixteenths, or the filter pad. */
export type Tool = { picture: PadId } | { fx: PerfFx; size: number } | { filter: true };

/** Something that was played on a pad while the song ran. Times are in sixteenths from the start of the section. */
export interface Move {
  /** The same for all pieces of a move that went on into other sections. */
  id: string;
  tool: Tool;
  from: number;
  to: number;
  /** Where the finger was: time, x and y, one point after the other. */
  path: number[];
}

export interface Section {
  id: string;
  kind: SectionKind;
  bars: number;
  /** 0 silent, 1 held back (softer and filtered), 2 full. */
  on: Record<TrackId, 0 | 1 | 2>;
  /** Filter movement over the section: -1 closes, 1 opens. */
  rise: number;
  end: Ending;
  /** What was played on the pads here, the latest last. */
  moves?: Move[];
}

export type Quality = "tri" | "7" | "9" | "11" | "sus2" | "sus4" | "add9" | "5" | "6" | "m7" | "m9" | "m11" | "maj9";

export interface Chord {
  /** Length in bars, in halves. */
  bars: number;
  /** Scale step of the root, plus semitones for borrowed roots. */
  deg: number;
  acc?: number;
  q: Quality;
  /** MIDI notes as voiced, low to high. */
  notes: number[];
  /** Pitch class of the bass note. */
  bass: number;
  name: string;
}

export interface Song {
  v: 1;
  id: string;
  name: string;
  genre: Genre;
  style: string;
  seed: number;
  macros: Macros;
  bpm: number;
  /** Pitch class of the key note, 0 = C. */
  root: number;
  scale: string;
  /** Delay of every second sixteenth, as a share of a sixteenth. */
  swing: number;
  chords: Chord[];
  tracks: Record<TrackId, Track>;
  sections: Section[];
  /** How freely the performer varies the loop, 0..1. */
  drift: number;
  /** Timed changes to the sound of single parts, from the Hex Pad. */
  twists?: Twists;
  /** Shared rooms: seconds of tail, brightness in Hz, octave shimmer. */
  space: { room: number; hall: number; tone: number; shimmer: number };
  /** How hard the kick pushes the other tracks down, and for how long (in beats). */
  pump: { depth: number; beats: number; tracks: TrackId[] };
  /** Drafts the critic compared to get here. */
  ideas: number;
  /** Shared code above the tracks, for hand-written helpers. */
  extra?: string;
  prompt?: string;
  /** Its lines and chords go beyond the written ones. Songs from before that was possible are written again the way they were. */
  invented?: true;
  made: number;
}

export const STEPS = 16;
export const NO_KNOBS: Knobs = { tone: 0, length: 0, drive: 0, room: 0, echo: 0 };
export const trackIndex = (id: TrackId) => TRACKS.indexOf(id);
/** The lowest place of a fader, in dB. Nothing comes through there. */
export const OFF = -40;
/** Whether a part is switched off itself, and not only silent because others are heard alone. */
export const isOff = ({ mute, level }: Track) => mute || level <= OFF;
/** Whether the mixer lets a part through. Solo counts more than mute. */
export const isOpen = ({ tracks }: Pick<Song, "tracks">, id: TrackId) => tracks[id].level > OFF && (TRACKS.some((t) => tracks[t].solo) ? tracks[id].solo : !tracks[id].mute);
export const songBars = (song: Pick<Song, "sections">) => song.sections.reduce((n, s) => n + s.bars, 0);
