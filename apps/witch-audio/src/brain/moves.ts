// Moves: what hands have played on the pads while the song ran, kept in its sections. Which effects
// a bar gets from them, and how one move is found or taken out again.
import type { Act, Lane } from "../engine/console-types.ts";
import type { Play } from "../engine/touches.ts";
import { PADS } from "../pictures/pads.ts";
import type { Pad } from "../pictures/pads.ts";
import type { Move, Section, Song, Tool } from "../types.ts";
import { chordAt } from "./harmony.ts";
import type { Place } from "./performer.ts";

const LANES: Lane[] = ["picture", "fx", "filter"];

/** Each hand plays on one lane. In a lane only one move is heard at a time, the one that was played last. */
export const laneOf = (tool: Tool): Lane => ("picture" in tool ? "picture" : "fx" in tool ? "fx" : "filter");

/** Parts of a sixteenth between two looks at where the finger is. */
const FINE = 8;

/** Points closer together than this, in sixteenths, are left out of a path. */
const GAP = 0.25;

const rounded = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits;

/** Adds where the finger is to a path: time, x and y, one after the other. A finger that rests adds nothing until it moves on. */
export function trace(path: number[], t: number, x: number, y: number) {
  const [wasT, wasX, wasY] = path.slice(-3), point = [rounded(t, 2), rounded(x, 3), rounded(y, 3)];
  if (path.length) {
    if ((point[1] === wasX && point[2] === wasY) || t - wasT < GAP) return;
    if (t - wasT > 2 * GAP) path.push(rounded(t - GAP, 2), wasX, wasY);
  }
  path.push(...point);
}

/** Where the finger was. On a round picture it takes the short way across the top. */
export function pointAt(path: number[], t: number, round = false): [x: number, y: number] {
  let i = 0;
  while (i + 3 < path.length && path[i + 3] <= t) i += 3;
  const [t0, x0, y0, t1, x1, y1] = path.slice(i, i + 6);
  if (t1 === undefined || t <= t0) return [x0, y0];
  const k = (t - t0) / (t1 - t0), turn = x1 - x0, way = round && Math.abs(turn) > 0.5 ? turn - Math.sign(turn) : turn;
  return [round ? (x0 + way * k + 1) % 1 : x0 + way * k, y0 + (y1 - y0) * k];
}

/** What a picture does at a moment of a move. */
function playOf(song: Song, picture: keyof typeof PADS, path: number[], t: number, step: number): Play {
  const pad: Pad = PADS[picture], { says: _, ...play } = pad.play(...pointAt(path, t, pad.round), { song, chord: song.chords.length ? chordAt(song.chords, Math.floor(step)) : undefined });
  return play;
}

/** Everything that recorded hands do in a bar, from its first moment on. Times are in bars. */
export function actsIn(song: Song, { section, bar, cycle }: Place): Act[] {
  const moves = song.sections[section]?.moves ?? [], start = bar * 16, end = start + 16, out: Act[] = [];
  for (const lane of LANES) {
    const mine = moves.filter((m) => laneOf(m.tool) === lane && m.from < end && m.to > start);
    if (!mine.length) continue;
    const edges = new Set([start, ...mine.flatMap((m) => [m.from, m.to]).filter((t) => t > start && t < end)]);
    const times = lane === "fx" ? edges : new Set([...edges, ...Array.from({ length: 16 * FINE }, (_, k) => start + k / FINE)]);
    let last = "";
    for (const t of [...times].sort((a, b) => a - b)) {
      const move = mine.findLast((m) => m.from <= t && t < m.to), from = (t - start) / 16;
      let act: Act;
      if (!move) act = { from, lane, does: null } as Act;
      else if ("picture" in move.tool) {
        const does = playOf(song, move.tool.picture, move.path, t, cycle * 16 + t - start);
        // Notes are written on sixteenths, so they need no closer look.
        if (does.vary && t % 1 && !edges.has(t)) continue;
        act = { from, lane: "picture", does };
      } else if ("fx" in move.tool) act = { from, lane: "fx", does: { id: move.id, ...move.tool } };
      else act = { from, lane: "filter", does: pointAt(move.path, t) };
      const same = JSON.stringify(act.does);
      if (same === last) continue;
      last = same;
      out.push(act);
    }
  }
  return out;
}

/** A move with all its pieces, for the list. */
export interface Played {
  id: string;
  tool: Tool;
  /** Where it starts: the section, and bars since the start of the song. */
  section: number;
  bar: number;
}

/** All moves of a song, the latest first. */
export function movesOf(song: Song): Played[] {
  const found = new Map<string, Played>();
  let bars = 0;
  song.sections.forEach((s, section) => {
    for (const { id, tool, from } of s.moves ?? []) if (!found.has(id)) found.set(id, { id, tool, section, bar: bars + from / 16 });
    bars += s.bars;
  });
  // Names begin with the time when they were played.
  return [...found.values()].sort((a, b) => (a.id < b.id ? 1 : -1));
}

/** Puts pieces of a move into the sections where they were played. */
export const withMove = (song: Song, pieces: { section: string; move: Move }[]): Song => ({
  ...song,
  sections: song.sections.map((s): Section => {
    const mine = pieces.filter((p) => p.section === s.id).map((p) => p.move);
    return mine.length ? { ...s, moves: [...(s.moves ?? []), ...mine] } : s;
  }),
});

/** The song without one of its moves, or without any. */
export const withoutMoves = (song: Song, id?: string): Song => ({
  ...song,
  sections: song.sections.map(({ moves, ...s }): Section => {
    const rest = id === undefined ? [] : moves?.filter((m) => m.id !== id) ?? [];
    return rest.length ? { ...s, moves: rest } : s;
  }),
});
