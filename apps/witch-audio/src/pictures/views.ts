// Which picture belongs to which section of a song.
import { Dice } from "../brain/dice.ts";
import { GENRES } from "../types.ts";
import type { Genre, SectionKind, Song } from "../types.ts";

export interface View {
  id: string;
  /** Genres it suits best. */
  likes: readonly Genre[];
  /** Fills the windshield from edge to edge. The others are instruments that need room around them. */
  bleed?: boolean;
}

/** The big moments get one of the showpieces. */
const BIG: SectionKind[] = ["drop", "lift"];
const STARS = ["weather", "molecule", "river", "liquid", "clock", "skyline"];

/** One picture for every section, the same ones each time the song is opened. None comes back within three sections. */
export function viewsOf<V extends View>({ seed, genre, sections }: Pick<Song, "seed" | "genre" | "sections">, all: readonly V[]): V[] {
  const dice = new Dice(seed, "views"), out: V[] = [];
  const suits = (v: V) => (v.likes.includes(genre) ? (v.likes.length < GENRES.length - 1 ? 3 : 2) : 0.5) * (v.bleed ? 2.5 : 1);
  for (const { kind } of sections) {
    const free = all.filter((v) => !out.slice(-3).includes(v)), stars = BIG.includes(kind) ? free.filter((v) => STARS.includes(v.id) && v.likes.includes(genre)) : [];
    out.push(dice.weigh((stars.length ? stars : free).map((v) => [v, suits(v)] as const)));
  }
  return out;
}
