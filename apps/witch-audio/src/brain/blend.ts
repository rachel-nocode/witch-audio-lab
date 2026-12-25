// The way from one song into the next, bar by bar: a plan that runs by itself, hands that reach in, or both.
import { keyShift, planBlend } from "@repo/suite/set";
import type { Owner, SetSong } from "@repo/suite/set";
import { feelOf, transpose } from "./compose.ts";
import { STYLES } from "./styles.ts";
import { SCALES } from "./theory.ts";
import { VOICES } from "./voices.ts";
import { TRACKS } from "../types.ts";
import type { Song, TrackId } from "../types.ts";

export type Owners = Record<TrackId, Owner>;

const all = (owner: Owner) => Object.fromEntries(TRACKS.map((id) => [id, owner])) as Owners;
const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** By hand the tempo follows the parts, by this much per bar at most. */
const STEP = 0.015;

/** What the set has to know about a song. */
export const setSong = (song: Song): SetSong => ({
  id: song.id, bpm: song.bpm, key: mod12(song.root + SCALES[song.scale].major), energy: feelOf(STYLES[song.style], song.macros).energy,
});

/** Moves a song by a few semitones at most, so that it goes with another. Hand-written code names its own notes, so such a song stays where it is. */
export function inKeyWith(song: Song, other: Song): Song {
  if (song.extra || TRACKS.some((id) => song.tracks[id].code !== undefined)) return song;
  const root = song.root + keyShift(setSong(other).key, setSong(song).key), over = Math.floor(root / 12), moved = transpose(song, mod12(root));
  if (!over) return moved;
  // The key went past C, where the octaves are counted from. The notes should not leap because of that.
  const tracks = Object.fromEntries(TRACKS.map((id) => {
    const track = moved.tracks[id];
    return [id, { ...track, layers: track.layers.map((l) => (VOICES[l.voice].play === "note" ? { ...l, oct: l.oct + over } : l)) }];
  })) as Song["tracks"];
  return { ...moved, tracks };
}

export class Blending {
  /** Who plays what right now. */
  owner = all("from");
  bpm: number;
  /** Bars done, and how many there are. Without a plan there is no end in sight. */
  at = 0;
  length = 0;
  /** The next song takes over on the next bar line. */
  taking = false;
  private plan: ReturnType<typeof planBlend>["bars"] = [];
  /** Parts that a finger has decided on. The plan leaves them alone. */
  private readonly hands: Partial<Owners> = {};
  readonly from: SetSong;
  readonly to: SetSong;

  constructor(from: SetSong, to: SetSong) {
    this.from = from;
    this.to = to;
    this.bpm = from.bpm;
  }

  /** Lets the plan do the rest. */
  run(length?: number) {
    this.plan = planBlend({ ...this.from, bpm: this.bpm }, this.to, length).bars;
    this.length = this.plan.length;
    this.at = 0;
  }

  /** Gives a part to one of the songs. Asking twice for the same silences it. */
  give(id: TrackId, to: Owner) {
    const owner = (id in this.hands ? this.hands[id] : this.owner[id]) === to ? null : to;
    this.hands[id] = owner;
    this.owner = { ...this.owner, [id]: owner };
  }

  /** The next bar, or null when the next song plays alone from here. */
  next(): { owner: Owners; bpm: number; left: number } | null {
    const planned = this.plan[this.at];
    const owner = { ...this.owner, ...planned?.owner, ...this.hands };
    if (this.taking || (this.length ? !planned : TRACKS.every((id) => owner[id] === "to"))) return null;
    this.at++;
    if (planned) this.bpm = planned.bpm;
    else {
      const share = TRACKS.filter((id) => owner[id] === "to").length / TRACKS.length;
      const way = Math.log((this.from.bpm * (this.to.bpm / this.from.bpm) ** share) / this.bpm);
      this.bpm *= Math.exp(Math.max(-STEP, Math.min(STEP, way)));
    }
    this.owner = owner;
    return { owner, bpm: this.bpm, left: this.length ? this.length - this.at + 1 : 0 };
  }
}
