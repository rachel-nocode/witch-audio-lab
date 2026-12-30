// The words the screens use for things in a song.
import { SECTION_NAMES } from "../brain/form.ts";
import { STYLES } from "../brain/styles.ts";
import { keyName } from "../brain/theory.ts";
import { GENRE_NAMES } from "../types.ts";
import type { Ending, KnobId, MacroId, SectionKind, Song, TrackId } from "../types.ts";

export const TRACK_NAMES: Record<TrackId, string> = { kick: "Kick", clap: "Clap", hats: "Hats", perc: "Perc", bass: "Bass", keys: "Keys", lead: "Lead", air: "Air" };

/** Name of each feel slider, and what its two ends mean. */
export const MACRO_WORDS: Record<MacroId, [name: string, low: string, high: string]> = {
  energy: ["Energy", "calmer", "harder"],
  mood: ["Mood", "darker", "brighter"],
  density: ["Density", "emptier", "busier"],
  groove: ["Groove", "straighter", "looser"],
  space: ["Space", "drier", "wider"],
  grit: ["Grit", "cleaner", "dirtier"],
  weird: ["Weird", "safer", "stranger"],
};

export const KNOB_WORDS: Record<KnobId, [name: string, low: string, high: string]> = {
  tone: ["Tone", "darker", "brighter"],
  length: ["Length", "shorter", "longer"],
  drive: ["Drive", "clean", "driven"],
  room: ["Room", "drier", "wetter"],
  echo: ["Echo", "less", "more"],
};

export const ENDINGS: Record<Ending, string> = { none: "Nothing", fill: "Fill", roll: "Roll", cut: "Cut", swell: "Swell" };
export const KINDS = Object.keys(SECTION_NAMES) as SectionKind[];
export const sectionName = (kind: SectionKind) => SECTION_NAMES[kind];
/** Three letters, for where the name has no room. */
export const sectionShort = (kind: SectionKind) => ({ intro: "Int", groove: "Grv", lift: "Lft", break: "Brk", build: "Bld", drop: "Drp", outro: "Out", still: "Stl" })[kind];

/** "Hard techno": the style as the wish box understands it. */
export const styleInFull = (id: string) => { const { name, genre } = STYLES[id]; return name.toLowerCase().includes(genre) ? name : `${name} ${GENRE_NAMES[genre]}`; };

export const bpmText = (bpm: number) => String(Math.round(bpm * 10) / 10);
export const songLine = (song: Song) => `${STYLES[song.style].name} · ${bpmText(song.bpm)} · ${keyName(song.root, song.scale)}`;

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
export const signed = (x: number, digits = 0) => `${x > 0 ? "+" : ""}${x.toFixed(digits)}`;
