// Every picture is a pad too: what a finger on it does to the music, sideways and up.
import { inOctave, notesIn, pitchName, SCALES } from "../brain/theory.ts";
import { CHOPS, CORDS, TURNS } from "../engine/touches.ts";
import type { Play, TouchFx } from "../engine/touches.ts";
import { TRACKS, trackIndex } from "../types.ts";
import type { Chord, Song, TrackId } from "../types.ts";
import { TRACK_NAMES } from "../ui/words.ts";

/** What plays while the finger is there. */
export interface Around {
  song: Song;
  chord?: Chord;
}

/** Both controls in words, for the eye. */
type Says = [across: string, up: string];

export interface Pad {
  /** What the finger changes sideways, and up. */
  names: Says;
  /** It goes round the middle and away from it, not sideways and up. `x` is then the direction, clockwise from the top. */
  round?: true;
  /** Up and down points at something in the picture, so it counts from edge to edge. */
  exact?: true;
  /** Both go from 0 to 1, from left to right and from the bottom to the top. */
  play: (x: number, y: number, now: Around) => Play & { says: Says };
}

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
/** The one of a list that lies there. */
const pick = <T>(list: readonly T[], x: number): T => list[whole(x, list.length)];
/** The number of the one that lies there, from 0. */
const whole = (x: number, count: number) => clamp(Math.floor(x * count), 0, count - 1);
const percent = (x: number) => `${Math.round(x * 100)}%`;
const hertz = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(hz < 9950 ? 1 : 0)} kHz` : `${Math.round(hz / (hz < 100 ? 1 : 10)) * (hz < 100 ? 1 : 10)} Hz`);

/** Lengths in sixteenths, and what musicians call them. */
const LENGTHS = new Map([[0.5, "1/32"], [1, "1/16"], [2, "1/8"], [3, "3/16"], [4, "1/4"], [6, "3/8"], [8, "1/2"], [16, "1 bar"], [32, "2 bars"]]);
const long = (sixteenths: number) => LENGTHS.get(sixteenths) ?? "";

/** From -1 to 1 with some room in the middle where nothing happens. */
const lean = (x: number, room = 0.08) => { const d = x * 2 - 1; return Math.abs(d) < room ? 0 : (d - Math.sign(d) * room) / (1 - room); };

/** A filter that is open in the middle: darker on one side, thinner on the other, and never silent. */
function tone(x: number): [value: number, says: string] {
  const d = lean(x), v = 0.5 + d * (d < 0 ? 0.43 : 0.36), off = Math.abs(v - 0.5) * 2;
  return [v, d === 0 ? "Open" : d < 0 ? `Below ${hertz(19000 * (70 / 19000) ** off)}` : `Above ${hertz(20 * 420 ** off)}`];
}

const effect = (fx: TouchFx, a: number, b: number, across: string, up = percent(b), notes?: number[]): Play & { says: Says } => ({ touch: { fx, a, b, notes }, says: [across, up] });

const hasPart = (song: Song, id: TrackId) => song.tracks[id].layers.length > 0 || !!song.tracks[id].code;
/** The part at a place from 0 to 1, or the nearest one that this song has. */
function partAt(x: number, song: Song): TrackId {
  const at = x * TRACKS.length - 0.5, all = TRACKS.filter((id) => hasPart(song, id));
  return (all.length ? all : [...TRACKS]).reduce((best, id) => (Math.abs(trackIndex(id) - at) < Math.abs(trackIndex(best) - at) ? id : best));
}
const factor = (db: number) => 10 ** (db / 20);

/** Notes for the strings, from low to high: the bass of the chord, then its notes again and again. */
export function cords({ song, chord }: Around): number[] {
  const pcs = new Set(chord?.notes.map((n) => n % 12) ?? [0, 7].map((n) => (song.root + n) % 12)), out = [inOctave(chord?.bass ?? song.root, 41)];
  for (let n = out[0] + 5; out.length < CORDS; n++) if (pcs.has(n % 12)) out.push(n);
  return out;
}

/** The notes of the wheel stand a fifth apart. This finds the one of the scale that is nearest to a direction. */
export function wheelNote(turn: number, { song }: Around): number {
  const own = new Set(SCALES[song.scale].steps.map((s) => (s * 7) % 12)), far = (at: number) => { const d = Math.abs(turn * 12 - at) % 12; return Math.min(d, 12 - d); };
  const at = [...own].reduce((best, k) => (far(k) < far(best) ? k : best));
  return (song.root + at * 7) % 12;
}

/** Where each part stands on the song map: drums to the left, notes to the right, low ones at the bottom. */
const PLACES: Record<TrackId, [across: number, up: number]> = { kick: [-1, -1], perc: [-1, 0.3], clap: [-1, 0.4], hats: [-1, 1], bass: [1, -1], keys: [1, 0.2], lead: [1, 0.8], air: [1, 1] };

/** Steps of the heat picture that are on screen, in thirty-seconds. A finger on them takes the music back to there. */
export const HEAT = 64;
/** Speeds of the tunnel from left to right. */
const SPEEDS: [x: number, pace: number][] = [[0.1, -1], [0.28, 0], [0.34, 0], [0.55, 0.5], [0.62, 0.5], [0.86, 1]];
function paceAt(x: number): number {
  const i = SPEEDS.findIndex(([at]) => x < at);
  if (i < 0) return 1;
  if (i === 0) return -1;
  const [x0, p0] = SPEEDS[i - 1], [x1, p1] = SPEEDS[i];
  return p0 + ((x - x0) / (x1 - x0)) * (p1 - p0);
}

export const PADS = {
  weather: { names: ["Tone", "Pressure"], play: (x, y) => { const [v, says] = tone(x); return effect("press", v, y, says); } },
  river: { names: ["Echo time", "Echo"], play: (x, y) => { const a = pick([1, 2, 3, 4, 6, 8], x); return effect("repeats", a, y, long(a)); } },
  clock: { names: ["Repeat", "Lift"], play: (x, y) => { const a = pick([8, 4, 2, 1, 0.5], x); return effect("loop", a, y, long(a)); } },
  columns: {
    names: ["Part", "Alone"],
    play: (x, y, { song }) => {
      const id = partAt(x, song), rest = factor(-34 * y);
      return { lean: TRACKS.map((t) => (t === id ? 1 + 0.2 * y : rest)), says: [TRACK_NAMES[id], percent(y)] };
    },
  },
  wheel: { names: ["Note", "Ring"], round: true, play: (x, y, now) => { const pc = wheelNote(x, now), { root, scale } = now.song; return effect("tune", inOctave(pc, 43), y, notesIn(root, scale)[pc]); } },
  scope: { names: ["Grain", "Crush"], play: (x, y) => effect("crush", x, y, hertz(48000 / (1 + 45 * x * x)), `${Math.round(7 - 5.6 * y)} bit`) },
  heat: {
    names: ["Rewind", "Tone"], exact: true,
    play: (x, y) => {
      const back = clamp(Math.floor(((1 - x) * HEAT) / 4), 0, HEAT / 4 - 1) * 2, [v, says] = tone(y);
      return effect("slice", back, v, back ? `${back / 4} beat${back === 4 ? "" : "s"}` : "Now", says);
    },
  },
  count: { names: ["Roll", "Build up"], play: (x, y) => { const a = pick([4, 2, 1, 0.5], x); return effect("build", a, y, long(a)); } },
  ticket: { names: ["Chop", "Depth"], play: (x, y) => { const a = whole(x, CHOPS.length); return effect("chop", a, y, CHOPS[a].name); } },
  rosette: { names: ["Speed", "Swirl"], play: (x, y) => effect("phase", x, y, percent(x)) },
  ripples: { names: ["Size", "Flange"], play: (x, y) => effect("flange", x, y, `${(11 * 0.012 ** x).toFixed(1)} ms`) },
  liquid: { names: ["Melt", "Under water"], play: (x, y) => effect("melt", x, y, percent(x)) },
  board: {
    names: ["Notes", "Part"], exact: true,
    play: (x, y, { song }) => {
      const track = partAt(1 - y, song), amount = lean(x), says = amount === 0 ? "As written" : amount < 0 ? `${percent(-amount)} fewer` : `${percent(amount)} more`;
      // Long notes go on after the last one was taken away, so the part fades there.
      return { vary: { way: "fill", track, amount }, lean: TRACKS.map((t) => (t === track ? clamp((amount + 1) * 5) : 1)), says: [says, TRACK_NAMES[track]] };
    },
  },
  skyline: { names: ["Steps", "Jumps"], play: (x, y) => { const a = pick([4, 2, 1, 0.5], x); return effect("steps", a, y, long(a)); } },
  tunnel: {
    names: ["Speed", "Echo"],
    play: (x, y) => { const a = paceAt(x); return effect("tape", a, y, a >= 1 ? "Normal" : Math.abs(a) < 0.03 ? "Stop" : a < 0 ? "Backwards" : a === 0.5 ? "Half" : percent(a)); },
  },
  strings: {
    names: ["Ring", "String"], exact: true,
    play: (x, y, now) => { const notes = cords(now), b = whole(y, CORDS), { root, scale } = now.song; return effect("strum", x, b, `${(0.35 * 14 ** x).toFixed(1)} s`, pitchName(notes[b], root, scale), notes); },
  },
  map: {
    names: ["Parts", "Range"],
    play: (x, y) => {
      const u = lean(x), v = lean(y), cut = (at: number, place: number) => (at * place < 0 ? Math.abs(at * place) : 0);
      const word = (at: number, low: string, high: string) => (at === 0 ? "All" : `${at < 0 ? low : high} ${percent(Math.abs(at))}`);
      return { lean: TRACKS.map((id) => factor(-40 * (cut(u, PLACES[id][0]) + cut(v, PLACES[id][1])))), says: [word(u, "Drums", "Notes"), word(v, "Low", "High")] };
    },
  },
  spectrum: { names: ["Band", "Narrow"], play: (x, y) => effect("band", x, y, hertz(32 * 430 ** x)) },
  orbits: { names: ["Turn", "Spin"], play: (x, y) => { const a = pick([32, 16, 8, 4, 2, 1], x); return effect("spin", a, y, long(a)); } },
  listing: { names: ["Slices", "Glitch"], play: (x, y) => { const a = pick([4, 2, 1], x); return effect("glitch", a, y, long(a)); } },
  molecule: { names: ["Shuffle", "Split"], play: (x, y) => ({ vary: { way: "break", trade: x, split: y }, says: [percent(x), percent(y)] }) },
  dunes: { names: ["Hall", "Far away"], play: (x, y) => effect("far", x, y, `${(1.4 * 7 ** x).toFixed(1)} s`) },
  pond: { names: ["Pitch", "Freeze"], play: (x, y) => { const [a, says] = pick([[-12, "Octave down"], [0, "As it is"], [7, "Fifth up"], [12, "Octave up"]] as const, x); return effect("ice", a, y, says); } },
  loom: {
    names: ["Shift", "Swing"],
    play: (x, y) => { const shift = clamp(Math.round((x - 0.5) * 9), -4, 4); return { vary: { way: "weave", shift, swing: y }, says: [`${shift > 0 ? "+" : ""}${shift} step${Math.abs(shift) === 1 ? "" : "s"}`, percent(y)] }; },
  },
  // The chains: several effects in a row, see engine/chains.ts.
  cathedral: { names: ["Gate", "Hall"], play: (x, y) => { const a = whole(x, CHOPS.length); return effect("vault", a, y, CHOPS[a].name); } },
  prism: { names: ["Turns", "Split"], play: (x, y) => { const a = whole(x, TURNS.length); return effect("prism", a, y, TURNS[a].name); } },
  hole: { names: ["Echo time", "Pull"], play: (x, y) => { const a = pick([2, 3, 4, 6, 8], x); return effect("hole", a, y, long(a)); } },
  spiral: { names: ["Each pass", "Passes"], play: (x, y) => { const [a, says] = pick([[-12, "Octave down"], [-5, "Fourth down"], [7, "Fifth up"], [12, "Octave up"]] as const, x); return effect("climb", a, y, says); } },
  glass: { names: ["Gate", "Smash"], play: (x, y) => { const a = pick([0.5, 1, 2, 3, 4], x); return effect("smash", a, y, long(a)); } },
  lights: { names: ["Swell", "Undertow"], play: (x, y) => { const a = pick([4, 8, 16], x); return effect("tide", a, y, long(a)); } },
} satisfies Record<string, Pad>;

/** A picture that can be played. */
export type PadId = keyof typeof PADS;
