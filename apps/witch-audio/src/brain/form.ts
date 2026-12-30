// Song shapes: which parts play when, and how one section hands over to the next.
import { TRACKS, isOff } from "../types.ts";
import type { Ending, Genre, Section, SectionKind, Song, Track, TrackId } from "../types.ts";
import type { Dice } from "./dice.ts";
import { layerId } from "./parts.ts";

/** kind*bars>ending */
export const FORMS: Record<string, { name: string; plan: string }> = {
  club: { name: "Club", plan: "intro*8>fill groove*16>fill lift*16>cut break*16>swell build*8>roll drop*32>fill groove*16>fill drop*16>fill outro*8" },
  double: { name: "Two drops", plan: "intro*8>fill groove*16>roll drop*16>cut break*8>swell build*8>roll drop*32>fill outro*8" },
  tunnel: { name: "Tunnel", plan: "intro*8>none groove*16>fill lift*16>fill drop*24>cut break*8>swell lift*8>fill drop*24>fill outro*8" },
  slow: { name: "Slow burn", plan: "intro*8>none groove*16>fill lift*16>swell break*16>swell lift*16>fill drop*24>none outro*16" },
  journey: { name: "Journey", plan: "intro*8>fill groove*16>fill lift*16>swell break*24>swell build*8>roll drop*32>fill lift*8>none outro*8" },
  dubplate: { name: "Dubplate", plan: "intro*8>fill groove*16>cut break*8>roll drop*24>cut lift*8>fill break*8>roll drop*24>fill outro*8" },
  tape: { name: "Beat tape", plan: "intro*4>none groove*16>fill lift*16>cut break*8>none drop*24>none outro*4" },
  loop: { name: "Long loop", plan: "intro*8>none groove*16>none lift*16>fill break*8>none drop*16>fill lift*8>none outro*8" },
  bloom: { name: "Bloom", plan: "intro*8>none still*16>none still*16>swell still*16>none still*16>none outro*16" },
  rise: { name: "Rise and fall", plan: "intro*8>none still*16>swell lift*16>none drop*24>swell break*16>none still*16>none outro*8" },
};

const LENGTHS: Record<string, number> = { short: 0.5, normal: 1, long: 1.5 };
export type SongLength = "short" | "normal" | "long";

type State = 0 | 1 | 2;

type Shapes = Record<SectionKind, string>;
/** kick clap hats perc bass keys lead air. A letter means "roll for it". */
const SHAPES_CLUB: Shapes = {
  intro: "20h10002",
  groove: "2221200a",
  lift: "222221ba",
  break: "00c0d222",
  build: "01110222",
  drop: "22222221",
  outro: "20110002",
  still: "eeeeeeee",
};

/** The chords carry the loop from the start, and the beat drops in under them. */
const SHAPES_LOFI: Shapes = {
  intro: "00c00202",
  groove: "222b2202",
  lift: "22222212",
  break: "00c00222",
  build: "01110222",
  drop: "22222222",
  outro: "00c00202",
  still: "eeeeeeee",
};

const SHAPES_AMBIENT: Shapes = {
  intro: "00000102",
  groove: "11111212",
  lift: "21112212",
  break: "00000222",
  build: "00110222",
  drop: "22222222",
  outro: "00000102",
  still: "eeeeeeee",
};

/** The breakdown belongs to the chords and the melody, without drums or bass. */
const SHAPES_TRANCE: Shapes = { ...SHAPES_CLUB, groove: "2221210a", break: "00c00222" };

/** Shakers and chords open the song, and the log drum stays away until the groove. */
const SHAPES_AMAPIANO: Shapes = { ...SHAPES_CLUB, intro: "20220102", groove: "2222220a", break: "00c20222" };

/** The chords set the scene, then the break and the sub come in together. */
const SHAPES_BREAKS: Shapes = { ...SHAPES_CLUB, intro: "00c10202", groove: "2221220a" };

const SHAPES: Record<Genre, Shapes> = { techno: SHAPES_CLUB, house: SHAPES_CLUB, garage: { ...SHAPES_CLUB, groove: "2221210a" }, lofi: SHAPES_LOFI, ambient: SHAPES_AMBIENT, jungle: SHAPES_BREAKS, dnb: SHAPES_BREAKS, trance: SHAPES_TRANCE, amapiano: SHAPES_AMAPIANO };

export const SECTION_NAMES: Record<SectionKind, string> = { intro: "Intro", groove: "Groove", lift: "Lift", break: "Break", build: "Build", drop: "Drop", outro: "Outro", still: "Still" };

function statesFor(kind: SectionKind, genre: Genre, dice: Dice, index = 0): Record<TrackId, State> {
  const shape = SHAPES[genre][kind];
  const out = {} as Record<TrackId, State>;
  TRACKS.forEach((id, i) => {
    const c = shape[i];
    let v: State = 0;
    if (c === "h") v = dice.chance(0.6) ? 1 : 0;
    else if (c === "a") v = dice.chance(0.6) ? 1 : 2;
    else if (c === "b") v = dice.chance(0.5) ? 1 : 0;
    else if (c === "c") v = dice.chance(0.4) ? 1 : 0;
    else if (c === "d") v = dice.chance(0.35) ? 1 : 0;
    else if (c === "e") v = still(id, dice, index);
    else v = Number(c) as State;
    out[id] = v;
  });
  return out;
}

/** Quiet sections breathe: parts come and go, but the bed under them always stays. */
function still(id: TrackId, dice: Dice, index: number): State {
  if (id === "keys") return 2;
  if (id === "air") return dice.chance(0.7) ? 2 : 1;
  if (id === "lead") return index === 0 ? 1 : index === 2 && dice.chance(0.4) ? 0 : 2;
  if (id === "bass") return index === 0 ? 0 : dice.chance(0.75) ? 2 : 1;
  return index > 0 && dice.chance(0.55) ? 1 : 0;
}

const RISE: Partial<Record<SectionKind, number>> = { intro: 0.6, build: 1, outro: -0.6, break: 0.3 };

/** What makes a section an intro, a drop and so on. */
export const character = (kind: SectionKind, genre: Genre, dice: Dice, index?: number): Pick<Section, "kind" | "on" | "rise"> => ({ kind, on: statesFor(kind, genre, dice, index), rise: RISE[kind] ?? 0 });

export function planForm(id: string, genre: Genre, dice: Dice, length: SongLength = "normal"): Section[] {
  let stills = 0;
  return FORMS[id].plan.split(" ").map((token) => {
    const m = /^(\w+)\*(\d+)(?:>(\w+))?$/.exec(token);
    if (!m) throw new Error(`bad section ${token}`);
    const kind = m[1] as SectionKind;
    const bars = Math.max(4, Math.round((Number(m[2]) * LENGTHS[length]) / 4) * 4);
    return { id: layerId(), bars, ...character(kind, genre, dice, kind === "still" ? stills++ : 0), end: (m[3] ?? "none") as Ending };
  });
}

/** The first section worth hearing: where playback starts for a new song. */
/** A stretch of a song that can stand alone. */
export interface Cut { section: number; bar: number; bars: number }

/** The best stretch of about so many seconds, in whole bars: the last moments before the peak, and then the peak. */
export function bestCut({ sections, bpm }: Pick<Song, "sections" | "bpm">, seconds: number): Cut {
  const peak = firstPeak(sections), before = sections[peak - 1];
  const wanted = Math.max(2, 2 * Math.round((seconds * bpm) / 480)), lead = before ? Math.min(before.bars, Math.max(1, Math.floor(wanted / 4))) : 0;
  const left = lead + sections.slice(peak).reduce((n, s) => n + s.bars, 0);
  return { section: lead ? peak - 1 : peak, bar: lead ? before.bars - lead : 0, bars: Math.min(wanted, left) };
}

export function firstPeak(sections: Section[]): number {
  for (const kind of ["drop", "lift"]) {
    const at = sections.findIndex((s) => s.kind === kind);
    if (at >= 0) return at;
  }
  // Without a drop it is the fullest section, and the melody counts most.
  const fullness = sections.map(({ on }) => on.keys + on.air + on.bass + on.lead * 2 + (on.kick + on.hats) / 2);
  return fullness.indexOf(Math.max(...fullness));
}

/** Makes sure every part that exists is heard somewhere, and that no section is silent. */
export function tidy(sections: Section[], tracks: Record<TrackId, Track>): Section[] {
  const has = (id: TrackId) => !isOff(tracks[id]) && (!!tracks[id].code || tracks[id].layers.length > 0);
  return sections.map((s) => {
    const on = { ...s.on };
    const loud = TRACKS.some((id) => has(id) && on[id] > 0);
    if (!loud) for (const id of TRACKS) if (has(id)) on[id] = 1;
    return { ...s, on };
  });
}

// ---------------------------------------------------------------- changing the shape of a song

/** Sections that a wish points at: "in the break", "before the drop", "until the drop". */
export interface Where {
  kind: SectionKind;
  side: "in" | "before" | "after" | "until";
  /** The first or second one only, or the last one: -1. */
  nth?: number;
  /** "In the intro and the outro". */
  or?: Where;
  /** Only in a section that the same wish adds: "add a break without drums". */
  fresh?: boolean;
}

/** Where the sections of a kind are, or one of them. */
export function placesOf(sections: Section[], kind: SectionKind, nth?: number): number[] {
  const all = sections.flatMap((s, i) => (s.kind === kind ? [i] : []));
  return nth ? all.slice(nth > 0 ? nth - 1 : nth).slice(0, 1) : all;
}

/** @param was The sections before the wish, to tell the new ones. */
export function sectionsAt(sections: Section[], { kind, side, nth, or, fresh }: Where, was: Section[] = []): number[] {
  const own = placesOf(sections, kind, nth), next = (by: number) => own.map((i) => i + by).filter((i) => sections[i] && sections[i].kind !== kind);
  const at = side === "in" ? own : side === "until" ? sections.map((_, i) => i).slice(0, own[0] ?? 0) : next(side === "before" ? -1 : 1);
  if (fresh) return at.filter((i) => !was.some((s) => s.id === sections[i].id));
  return or ? [...at, ...sectionsAt(sections, or)] : at;
}

/** The place of a section after the list has changed. One that is gone leaves its place to what follows. */
export function stillAt(was: Section[], now: Section[], index: number): number {
  const at = now.findIndex((s) => s.id === was[index]?.id);
  return at < 0 ? Math.min(index, now.length - 1) : at;
}

/** How long a section usually is, and how it hands over to the next. */
const USUAL: Record<SectionKind, [bars: number, end: Ending]> = {
  intro: [8, "fill"], groove: [16, "fill"], lift: [16, "cut"], break: [16, "swell"], build: [8, "roll"], drop: [16, "fill"], outro: [8, "none"], still: [16, "none"],
};
/** These lead somewhere. A second one right next to them would only stand still. */
const LEADS: SectionKind[] = ["break", "build"];

/** Where one more section fits best: right before a drop if it leads into one, and as far as possible from the others like it. Undefined where it has nothing to add. */
function placeFor(kind: SectionKind, sections: Section[], where?: Where): number | undefined {
  if (kind === "intro") return 0;
  if (kind === "outro") return sections.length;
  const kinds = sections.map((s) => s.kind), last = kinds.length - 1, starts = sections.map((_, i) => sections.slice(0, i).reduce((n, s) => n + s.bars, 0));
  // A break belongs in front of the build that leads out of it.
  const back = (i: number) => (kind === "break" && kinds[i - 1] === "build" ? i - 1 : i);
  const free = (i: number) => i > 0 && kinds[i - 1] !== kind && kinds[i] !== kind;
  const before = (...next: SectionKind[]) => kinds.flatMap((k, i) => (next.includes(k) ? [back(i)] : [])).filter(free);
  const wanted = where ? placesOf(sections, where.kind, where.nth).map((i) => (where.side === "after" ? i + 1 : back(i))) : [];
  const usual = LEADS.includes(kind) ? [before("drop"), before("lift", "groove", "still")].find((list) => list.length) : [kinds[last] === "outro" ? last : kinds.length];
  const places = wanted.length ? wanted.filter((i) => !LEADS.includes(kind) || free(i)) : usual ?? [];
  const room = (at: number) => Math.min(...sections.flatMap((s, i) => (s.kind === kind || !i ? [Math.abs((starts[at] ?? 1e4) - starts[i])] : [])));
  return places.length ? places.reduce((best, i) => (room(i) > room(best) ? i : best)) : undefined;
}

/** One more section of a kind. The very same list comes back when it would add nothing, such as a second intro. */
export function withSection(sections: Section[], kind: SectionKind, genre: Genre, dice: Dice, { times = 1, bars, where }: { times?: number; bars?: number; where?: Where } = {}): Section[] {
  const like = sections.find((s) => s.kind === kind), at = placeFor(kind, sections, where);
  if (at === undefined || (like && (kind === "intro" || kind === "outro"))) return sections;
  const one = (what: SectionKind, long: number): Section => {
    const end = genre !== "ambient" ? USUAL[what][1] : LEADS.includes(what) ? "swell" : "none";
    return { id: layerId(), bars: long, ...character(what, genre, dice), end };
  };
  // Two drops in a row are one long drop. A break between them makes the second one count.
  const lead = kind === "drop" && sections[at - 1]?.kind === "drop" ? [one("break", 8)] : [];
  return [...sections.slice(0, at), ...lead, one(kind, bars ?? inFours((like?.bars ?? USUAL[kind][0]) * times)), ...sections.slice(at)];
}

const inFours = (bars: number) => Math.max(4, Math.min(64, Math.round(bars / 4) * 4));

/** Makes some sections longer or shorter, at least by one step. */
export const sizeSections = (sections: Section[], which: number[], { times = 1, bars }: { times?: number; bars?: number }): Section[] => sections.map((s, i) => {
  if (!which.includes(i)) return s;
  const to = bars ?? inFours(s.bars * times);
  return { ...s, bars: to !== s.bars || bars ? to : Math.max(1, Math.min(64, times > 1 ? s.bars + 4 : s.bars > 4 ? s.bars - 4 : Math.ceil(s.bars / 2))) };
});

/** Lets sections hand over with a fill, a riser, a roll or a gap, or takes that out again. When nobody says where, a riser leads into the drops, and fills go where nothing happens yet. */
export function endSections(sections: Section[], how: Ending, on: boolean, where?: Where, was?: Section[]): Section[] {
  // A roll rises as well.
  const has = ({ end }: Section) => end === how || (how === "swell" && end === "roll");
  const drops = on && how !== "fill" ? sectionsAt(sections, { kind: "drop", side: "before" }) : [];
  const at = where ? sectionsAt(sections, where, was) : drops.length ? drops : sections.flatMap((s, i) => (!on || s.end === "none" ? [i] : []));
  return sections.map((s, i) => (at.includes(i) && i < sections.length - 1 && has(s) !== on ? { ...s, end: on ? how : "none" } : s));
}

/** Which layers of a track play at a given state: the first half when it is held back. */
export const layersOn = (count: number, state: number) => (state >= 2 ? count : state === 1 ? Math.ceil(count / 2) : 0);
