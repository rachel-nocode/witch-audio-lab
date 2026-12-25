// Finds the spot in the shown code that a playing note came from. The engine runs every
// sound of a part on its own, so its positions have to be carried over to the full listing.
import { TRACKS } from "../types.ts";
import type { Song, TrackId } from "../types.ts";
import { liveLayers, songLabel, trackCode, trackProgram } from "./code.ts";
import { literals } from "./parse.ts";

type Span = { start: number; end: number };

interface Part {
  /** Where the part's code starts in the listing. */
  at: number;
  /** For hand-written code: how far its text moved. */
  shift?: number;
  /** For each sound: its quoted patterns as the engine saw them, and the same ones in the listing. */
  layers: { ran: Span[]; shown: Span[] }[];
}

export type Tracer = (track: TrackId, part: number | undefined, src: Span) => Span | null;

export function tracer(song: Song, listing: string): Tracer {
  const parts = new Map<TrackId, Part>();
  for (const id of TRACKS) {
    const body = trackCode(song, id);
    if (!body.trim()) continue;
    const label = `\n${songLabel(song, id)}`, found = listing.indexOf(label);
    if (found < 0) continue;
    const at = found + label.length;
    if (song.tracks[id].code !== undefined) {
      parts.set(id, { at, shift: trackProgram(song, id).indexOf(body), layers: [] });
      continue;
    }
    const shown = literals(body).map((s) => ({ start: s.start + at, end: s.end + at }));
    const ran = liveLayers(song.tracks[id]).map((l) => literals(trackProgram(song, id, l)));
    // The last quoted pieces belong to the whole part and repeat in every sound's own program.
    const own = ran.map((r) => r.length), common = ran.length > 1 ? (own.reduce((a, b) => a + b, 0) - shown.length) / (ran.length - 1) : 0;
    let from = 0;
    const layers = ran.map((r) => {
      const n = r.length - common, mine = shown.slice(from, from + n);
      from += n;
      return { ran: r.slice(0, n), shown: mine };
    });
    parts.set(id, { at, layers });
  }
  const place = (p: Part, part: number, src: Span): Span | null => {
    if (p.shift !== undefined) return { start: src.start - p.shift + p.at, end: src.end - p.shift + p.at };
    const layer = p.layers[part];
    const k = layer?.ran.findIndex((s) => src.start >= s.start && src.end <= s.end) ?? -1;
    if (k < 0 || !layer.shown[k]) return null;
    const by = layer.shown[k].start - layer.ran[k].start;
    return { start: src.start + by, end: src.end + by };
  };
  return (track, part, src) => {
    const p = parts.get(track), at = p ? place(p, part ?? 0, src) : null;
    // A name on its own, like the bank of a drum, never moves. Lighting it up would only distract.
    return at && /["'`]/.test(listing[at.start - 1] ?? "") && /["'`]/.test(listing[at.end] ?? "") ? null : at;
  };
}
