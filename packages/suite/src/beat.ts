// How a track fits the tempo and the beat of a song. Plain math, no sound.
import type { Bar } from "./link.ts";

/** The beats of a track: how many per minute, and where the first one lies in seconds. */
export interface Grid {
  bpm: number;
  first: number;
}

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** The tempo of the track counted so that it is closest to the song: 87 and 174 are the same beat. */
export function countedFor(bpm: number, songBpm: number): number {
  return bpm * 2 ** Math.round(Math.log2(songBpm / bpm));
}

/** Song time in beats. Null between bars that nobody knows. */
export function songBeat(bars: Bar[], t: number): number | null {
  const bar = bars.find((b) => t >= b.start && t < b.start + b.dur);
  return bar ? (bar.cycle + (t - bar.start) / bar.dur) * 4 : null;
}

/** How far the track is behind the song's beat, from -0.5 to 0.5 beats. */
export function lag(grid: Grid, pos: number, beat: number): number {
  return mod(beat - ((pos - grid.first) * grid.bpm) / 60 + 0.5, 1) - 0.5;
}

/** The speed that keeps the track on the beat: the right tempo, and a little more or less until it lies right. */
export function speedFor(songBpm: number, grid: Grid, behind: number): number {
  const pull = Math.max(-0.04, Math.min(0.04, behind * 0.4));
  return (songBpm / grid.bpm) * (1 + pull);
}

/** The beat of the track closest to a position, but never before its start. */
export function onBeat(grid: Grid, pos: number): number {
  const beat = 60 / grid.bpm;
  return grid.first + Math.max(0, Math.round((pos - grid.first) / beat)) * beat;
}

/** When the next bar of the song begins, at least `ahead` seconds from now. */
export function nextBar(bars: Bar[], now: number, ahead = 0.06): number | null {
  const last = bars[bars.length - 1];
  if (!last) return null;
  const known = bars.find((b) => b.start >= now + ahead);
  if (known) return known.start;
  let t = last.start + last.dur;
  while (t < now + ahead) t += last.dur;
  return t;
}
