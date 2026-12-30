// What the pictures share: how one is made, and what it is drawn from.
import type { Dice } from "../brain/dice.ts";
import { vary } from "../brain/vary.ts";
import type { Vary } from "../brain/vary.ts";
import type { Item } from "../engine/conductor.ts";
import type { Play } from "../engine/touches.ts";
import { GENRES, TRACKS } from "../types.ts";
import type { Genre, Song } from "../types.ts";
import type { Rgb } from "../ui/palettes.ts";
import { feed } from "./feed.ts";
import type { PadId } from "./pads.ts";
import type { Field, Pen, Rect } from "./pen.ts";
import type { View } from "./views.ts";

export interface Colors {
  ground: Rgb;
  ink: Rgb;
  deep: Rgb;
  main: Rgb;
  light: Rgb;
  dim: Rgb;
  grey: Rgb;
  hot: Rgb;
  warm: Rgb;
  /** One colour per track. */
  part: Rgb[];
}

/** The finger that plays the picture. After it has left it stays where it was and fades. */
export interface Finger {
  /** Where it is in the picture, in pixels. */
  x: number;
  y: number;
  /** The same as a share of the pad, from left to right and from the bottom to the top. */
  u: number;
  v: number;
  /** How much it counts, 0..1. It comes and goes softly. */
  on: number;
  /** It is there right now, or its effect is held. */
  held: boolean;
  /** Sixteenths since the start when it came down. */
  step: number;
  /** What it does to the music. */
  play: Play;
}

export interface Scene {
  pen: Pen;
  w: number;
  h: number;
  c: Colors;
  /** Size of small text here. */
  u: number;
  /** The part that no reading covers. Scenery goes on behind the readings, but keeps what matters in here. */
  room: Rect;
  /** Nothing floats on top right now, so the picture may name things itself. */
  bare: boolean;
  finger: Finger;
}

export type Spot = readonly [x: number, y: number];
/** Where parts can be seen in a picture, by number of the track. The target frame goes there. */
export type Spots = readonly (Spot | undefined)[];

export interface Panel extends View {
  /** Every picture can be played, so each one has a pad. */
  id: PadId;
  name: string;
  /** Its live reading, shown next to the name. */
  tag?: () => string;
  make: (dice: Dice) => (s: Scene) => Spots | void;
}

export const PARTS = TRACKS.length;
export const all = GENRES;
/** Genres that suit the same pictures. */
export const soft: Genre[] = ["ambient", "house", "lofi", "amapiano"], hard: Genre[] = ["techno", "garage", "jungle", "dnb", "trance"];
export const beats = all.filter((genre) => genre !== "ambient"), club = beats.filter((genre) => genre !== "lofi");
/** The effect that the finger plays, with its two controls. */
export const played = ({ play }: Finger) => play.touch ?? { a: 1, b: 0 };

const board = { song: null as Song | null, how: undefined as Vary | undefined, bars: new Map<number, Float32Array>() };

/** How hard every track plays on every sixteenth of a bar, straight from the grid, or as a finger has changed it. */
export function grid(bar: number, how?: Vary): Float32Array {
  const { song } = feed;
  if (board.song !== song || board.how !== how || board.bars.size > 40) {
    Object.assign(board, { song, how });
    board.bars.clear();
  }
  const have = board.bars.get(bar);
  if (have) return have;
  const cells = new Float32Array(PARTS * 16), list: Item[] = [];
  for (const track of TRACKS) for (const l of song.tracks[track].layers) {
    if (!l.on || !l.steps) continue;
    for (const n of [...l.hits, ...l.notes]) for (let s = 0; s < 16; s++) if ((bar * 16 + s) % l.steps === n.s) list.push({ track, ev: { at: s / 16, len: ("d" in n ? n.d : 1) / 16, value: { gain: n.v }, src: [] } });
  }
  for (const { track, ev } of how ? vary(list, how, feed.cycle + bar - Math.floor(feed.bar)) : list) {
    const at = TRACKS.indexOf(track) * 16 + (Math.floor(ev.at * 16 + 0.01) % 16);
    cells[at] = Math.max(cells[at], Number(ev.value.gain));
  }
  board.bars.set(bar, cells);
  return cells;
}

export const alive = (i: number) => feed.song.tracks[TRACKS[i]].layers.length > 0 || feed.song.tracks[TRACKS[i]].code !== undefined;

const loose = new Float32Array(16);
export function paintField(s: Scene, field: Field, seed: number, spots?: Float32Array, more?: Float32Array) {
  const { c, finger } = s;
  loose.set(feed.level);
  // The place of the finger counts from the bottom, in heights of the picture. Then follow its strength and its controls.
  loose.set([feed.pulse[0], seed, feed.energy, finger.x / s.h, 1 - finger.y / s.h, finger.on, finger.u, finger.v], 8);
  s.pen.field(field, { time: feed.now, v: loose, colors: [c.ground, c.deep, c.main, c.light, c.warm, c.hot], bands: feed.bands, spots, more });
}
