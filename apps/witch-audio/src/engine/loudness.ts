// How loud a song should be. The desk works toward these numbers while it plays, and files are made at them.
import { TRACKS, isOpen } from "../types.ts";
import type { Genre, Section, Song, TrackId } from "../types.ts";

/** Loudness of a full mix, in dB against full scale. Ambient sits back. */
export const AIM: Record<Genre, number> = { techno: -11, house: -11, garage: -11, lofi: -13, ambient: -14, jungle: -11, dnb: -11, trance: -11, amapiano: -12 };

/** How much each part adds to the loudness of the full mix, in dB. */
const SHARE: Record<TrackId, number> = { kick: 0, clap: -7, hats: -9, perc: -11, bass: -3, keys: -6, lead: -7, air: -15 };

/** The energy of some parts together in a section. */
const fullness = (song: Song, { on }: Section, ids: readonly TrackId[]) => ids.reduce((sum, id) => {
  const { layers, code } = song.tracks[id];
  return sum + (layers.length || code ? 10 ** (SHARE[id] / 10) * [0, 0.4, 1][on[id]] : 0);
}, 0);

/** How loud a section should be with the mixer at rest. The fullest one is as loud as the genre asks, a break stays quieter. */
export function aimFor(song: Song, section: Section): number {
  const now = fullness(song, section, TRACKS), full = Math.max(...song.sections.map((s) => fullness(song, s, TRACKS)));
  return AIM[song.genre] + (now ? Math.max(-14, 10 * Math.log10(now / full)) : 0);
}

/** The section where the most comes through the mixer. */
export function fullest(song: Song): number {
  const open = TRACKS.filter((id) => isOpen(song, id)), all = song.sections.map((s) => fullness(song, s, open));
  return all.indexOf(Math.max(...all));
}
