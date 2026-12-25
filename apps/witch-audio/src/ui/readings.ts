// The sums behind the head-up display. They know nothing of the screen, so they can be tested.
import { TRACKS, songBars } from "../types.ts";
import type { Section, Song } from "../types.ts";
import { sectionName, sectionShort } from "./words.ts";

/** Width of one bar on the song tape, and of one letter, in units of the display. */
export const BAR = 7, LETTER = 6.6;

/** The way from one place to another on a round track, the shorter one. */
export function wayRound(from: number, to: number, length: number): number {
  const d = (((to - from) % length) + length) % length;
  return d > length / 2 ? d - length : d;
}

export interface Leg {
  /** Number of the section. */
  i: number;
  /** Bar where it begins. Below 0 and past the end the song goes round. */
  at: number;
  bars: number;
  /** Its name, as much as fits. */
  name: string;
  /** How much plays in it, 0..1. */
  full: number;
}

const nameFor = ({ kind, bars }: Section) => [sectionName(kind), sectionShort(kind)].find((name) => name.length * LETTER + 8 <= bars * BAR) ?? "";

const has = (song: Pick<Song, "tracks">, id: (typeof TRACKS)[number]) => song.tracks[id].layers.length > 0 || !!song.tracks[id].code;

/** The song as a tape: its sections in a row, going on for `more` bars on both sides. */
export function legsOf(song: Pick<Song, "sections" | "tracks">, more: number): Leg[] {
  const long = songBars(song), parts = TRACKS.filter((id) => has(song, id)), out: Leg[] = [];
  let at = -Math.ceil(more / long) * long;
  for (; at < long + more; at += long) {
    let from = at;
    song.sections.forEach((s, i) => {
      if (from + s.bars > -more && from < long + more) out.push({ i, at: from, bars: s.bars, name: nameFor(s), full: parts.reduce((n, id) => n + s.on[id], 0) / (TRACKS.length * 2) });
      from += s.bars;
    });
  }
  return out;
}

/** How long the target frame stays on a part at least, in seconds. */
const DWELL = 1.4;

/** Picks the part that the target frame marks: the loudest one, or one that has just come in. */
export class Aim {
  /** Number of the part, or -1 when nothing sounds. */
  on = -1;
  private readonly slow = new Float32Array(TRACKS.length);
  private readonly fresh = new Float32Array(TRACKS.length);
  private held = 0;

  /** `level` is 0..1 for each part. Only the parts in `seen` can be marked. `wish` is a part that somebody works on. */
  follow(level: ArrayLike<number>, dt: number, seen: (i: number) => boolean, wish = -1): number {
    for (let i = 0; i < TRACKS.length; i++) {
      if (level[i] > 0.25 && this.slow[i] < 0.05) this.fresh[i] = 1;
      this.slow[i] += (level[i] - this.slow[i]) * (1 - Math.exp(-dt * 1.6));
      this.fresh[i] *= Math.exp(-dt * 0.5);
    }
    this.held += dt;
    const score = (i: number) => (i >= 0 && seen(i) && this.slow[i] > 0.03 ? this.slow[i] + this.fresh[i] * 0.8 : 0);
    let best = -1;
    for (let i = 0; i < TRACKS.length; i++) if (score(i) > (best < 0 ? 0 : score(best))) best = i;
    if (score(wish) > 0) best = wish;
    // It moves on when its part is gone, or when another one is clearly stronger for a while.
    if (best !== this.on && (score(this.on) === 0 || best === wish || (this.held > DWELL && score(best) > score(this.on) + 0.08))) {
      this.on = best;
      this.held = 0;
    }
    return this.on;
  }
}

export interface Notes {
  /** What the player does, and where the song is. */
  now: [small: string, text: string];
  /** Where it goes from here. */
  next: [small: string, text: string];
}

/** The two notes at the foot of the display. `bar` counts from 0 inside the section. */
export function notesOf(song: Pick<Song, "sections">, here: number, bar: number, o: { says: string; jump: number | null; hold: boolean; endless: boolean }): Notes {
  const { sections } = song, section = sections[here], left = section.bars - bar, last = here === sections.length - 1;
  const name = (i: number) => sectionName(sections[i].kind);
  const now: Notes["now"] = [o.says, `${name(here)} ${bar + 1}/${section.bars}`];
  if (o.jump !== null && sections[o.jump]) return { now, next: ["jump to", name(o.jump)] };
  if (o.hold) return { now, next: ["repeat", `${name(here)} in ${left}`] };
  return { now, next: ["next", `${last && o.endless ? "New song" : name(last ? 0 : here + 1)} in ${left}`] };
}
