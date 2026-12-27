// Messages between the app and the mixing desk that runs on the audio thread.
import type { Play, TouchFx } from "./touches.ts";

export const STEMS = 8;

/** Input groups of the desk: each stem has a dry, a room and an echo input. */
export const INPUTS = STEMS * 3;

export type PerfFx = "roll" | "reverse" | "stop" | "gate" | "crush" | "echo" | "wash";
/** The ones for single parts. A "throw" is an echo that lets the first sound through, "sweep" closes and opens a filter, "gap" is silence. */
export type StemFx = Exclude<PerfFx, "echo" | "wash"> | "throw" | "sweep" | "gap";

/** An effect on one part, between two audio times. */
export interface Cue {
  i: number;
  fx: StemFx;
  from: number;
  to: number;
  /** Length of one piece in seconds: a slice, a repeat, a sweep. */
  piece: number;
}

/** The big picture, the FX pads and the filter pad can be played at the same time. */
export type Lane = "picture" | "fx" | "filter";

/** What a recorded hand does from a time on, until the next act on its lane. Null lets go. */
export type Act = { from: number } & (
  | { lane: "picture"; does: Play | null }
  /** `size` is the length in sixteenths. While the id stays the same it is held on. */
  | { lane: "fx"; does: { id: string; fx: PerfFx; size: number } | null }
  | { lane: "filter"; does: [x: number, y: number] | null }
);

/** Any message can carry `at`, the audio time when it should take effect. */
export type DeskIn = { at?: number } & DeskMsg;

type DeskMsg =
  /**
   * `wide` spreads a stem to the sides in a way that vanishes when played in mono.
   * `speak` adds overtones to deep notes, so that small speakers can play them.
   */
  | { type: "stem"; i: number; gain?: number; pan?: number; on?: boolean; wide?: number; speak?: number }
  /** DJ style filter: 0 closed low pass, 0.5 open, 1 closed high pass. `glide` in seconds. */
  | { type: "filter"; i: number; value: number; glide?: number }
  | { type: "duck"; mask: number; at: number; depth: number; release: number }
  /** Which tank a stem feeds: 0 the short room, 1 the long hall. */
  | { type: "tank"; i: number; tank: number }
  | { type: "room"; tank: number; seconds?: number; tone?: number; shimmer?: number; level?: number }
  | { type: "echo"; i: number; time?: number; feedback?: number; tone?: number }
  /** `aim` is the loudness in dB that the automatic level works toward. */
  | { type: "master"; aim?: number; volume?: number; drive?: number; tilt?: number; glue?: number; auto?: boolean; trim?: number }
  | { type: "xy"; x: number; y: number; held: boolean }
  | { type: "perf"; fx: PerfFx; on: boolean; frames: number }
  /** A finger plays a picture: what it does to the mix, and its two controls (see touch.ts). `notes` are the strings that it can pluck. Null lets go. */
  | { type: "touch"; fx: TouchFx | null; a?: number; b?: number; notes?: number[] }
  /** Holds single parts back for the moment: a factor for each one. Null gives all of them back. */
  | { type: "lean"; gains: number[] | null }
  /** All effects of single parts from now on. One that runs already and is still in the list goes on. */
  | { type: "cues"; list: Cue[] }
  /** One of them by hand, on top of the list. It comes a second time with an end when the hand lets go. */
  | { type: "hold"; i: number; fx: StemFx; piece: number; to: number }
  /** From now on a part remembers what it played, so that an effect can start at any time. */
  | { type: "listen"; i: number }
  /** What recorded hands do from now on, in order. A hand that plays right now comes before them. */
  | { type: "acts"; list: Act[] }
  | { type: "grid"; frames: number; from: number }
  | { type: "record"; on: boolean }
  | { type: "sync"; id: number }
  | { type: "panic" };

export type DeskOut =
  | { type: "meter"; levels: Float32Array; at: number }
  | { type: "chunk"; left: Float32Array; right: Float32Array }
  | { type: "synced"; id: number };

/** Layout of the meter array: stems first, then the master readings. The loudness is an average over some seconds. */
export const METER = { left: STEMS, right: STEMS + 1, squeeze: STEMS + 2, loudness: STEMS + 3, trim: STEMS + 4, size: STEMS + 5 } as const;

export interface DeskOptions {
  /** Offline renders switch the slow auto level off and start from a known trim. */
  auto: boolean;
  trim: number;
  /** Every stem also leaves by an output of its own, before the master chain. */
  stems?: boolean;
}
