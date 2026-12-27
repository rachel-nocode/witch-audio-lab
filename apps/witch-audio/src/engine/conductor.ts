// Decides what every bar contains. Live playback and saving to a file both use it, so a
// saved song is the song that was heard.
import type { Pattern } from "@strudel/core";
import { liveLayers, trackProgram, voiced } from "../brain/code.ts";
import { layersOn } from "../brain/form.ts";
import { actsIn, withoutMoves } from "../brain/moves.ts";
import { perform } from "../brain/performer.ts";
import type { Heard, Place } from "../brain/performer.ts";
import { stepToMidi } from "../brain/theory.ts";
import { DESK_FX, pieceOf, twistsIn } from "../brain/twists.ts";
import type { Placed } from "../brain/twists.ts";
import { vary } from "../brain/vary.ts";
import { VOICES } from "../brain/voices.ts";
import { needFor, pitchOf, ringsOut, soundName } from "../sound/names.ts";
import type { Owners } from "../brain/blend.ts";
import type { Need } from "../sound/names.ts";
import type { Act, Cue } from "./console-types.ts";
import type { Play } from "./touches.ts";
import { INSTRUMENTS } from "../sound/tones.ts";
import { TRACKS, trackIndex } from "../types.ts";
import type { Layer, Song, TrackId } from "../types.ts";
import { eventsIn, ringingAt, run } from "./strudel.ts";
import type { Ev } from "./strudel.ts";

/** A song whose code has been run and is ready to play. */
export interface Loaded {
  song: Song;
  /** One pattern per layer, or a single one for hand-written code. */
  parts: Record<TrackId, Pattern[]>;
}

export interface Item {
  track: TrackId;
  ev: Ev;
}

/** The patterns of each track that play in a bar. */
export type Playing = Record<TrackId, Pattern[]>;

export interface BarPlan {
  list: Item[];
  filters: Record<TrackId, number>;
  line: string;
  twists: Placed[];
  /** What recorded hands do, with times in bars. */
  acts: Act[];
  playing: Playing;
  /** Tracks where layers from before stop, each with the first one that does. The long notes they still hold end at this bar line. */
  over: [track: TrackId, part: number][];
}

const cache = new Map<string, Promise<Pattern[]>>();

/** Runs one program. The same text always gives the same pattern, so results are kept. */
function patterns(program: string): Promise<Pattern[]> {
  let have = cache.get(program);
  if (!have) {
    have = run(program).then(({ tracks }) => [...tracks.values()]);
    have.catch(() => cache.delete(program));
    if (cache.size > 400) cache.delete(cache.keys().next().value as string);
    cache.set(program, have);
  }
  return have;
}

/** A mistake in someone's code, with the track it belongs to. */
export class CodeError extends Error {
  readonly track: TrackId;
  constructor(track: TrackId, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.track = track;
  }
}

export async function load(song: Song): Promise<Loaded> {
  const parts = await Promise.all(TRACKS.map(async (id) => {
    const track = song.tracks[id];
    const programs = track.code !== undefined ? [trackProgram(song, id)] : liveLayers(track).map((l) => trackProgram(song, id, l));
    const loaded = await Promise.all(programs.filter(Boolean).map(patterns)).catch((e) => { throw new CodeError(id, e); });
    return [id, loaded.flat()];
  }));
  return { song, parts: Object.fromEntries(parts) as Loaded["parts"] };
}

/** First cycle of a section when the song runs from its start. */
export const sectionStart = (song: Song, index: number) => song.sections.slice(0, index).reduce((n, s) => n + s.bars, 0);

export const placeAt = (song: Song, section: number, fresh = true): Place => ({ cycle: sectionStart(song, section), section, bar: 0, next: song.sections[section + 1], fresh });

/** One section as it goes round in a loop. Fills, drops and what hands have played belong to the song, not to a loop. */
export function loopOf(song: Song, section: number, bars: number): Song {
  const plain = withoutMoves(song);
  return { ...plain, drift: 0, twists: plain.twists && { ...plain.twists, change: 0 }, sections: plain.sections.map((s, i) => (i === section ? { ...s, bars, end: "none" as const } : s)) };
}

/** The bar after this one, or null at the end of the song. `hold` keeps repeating the section. */
export function follow(song: Song, p: Place, hold: boolean): Place | null {
  const section = song.sections[p.section] ?? song.sections[0];
  if (p.bar + 1 < section.bars) return { ...p, cycle: p.cycle + 1, bar: p.bar + 1, next: hold ? section : song.sections[p.section + 1], fresh: false };
  if (hold) return { ...p, cycle: p.cycle + 1, bar: 0, next: section, fresh: false };
  if (p.section + 1 < song.sections.length) return placeAt(song, p.section + 1, false);
  return null;
}

/** Long notes that began earlier and are still held, at a point of a bar. Drums only ring out, so nobody picks them up midway. */
const held = (p: Pattern, cycle: number, at: number, cps: number): Ev[] => ringingAt(p, cycle, at, cps).filter(({ value }) => !ringsOut(soundName(value), value));
/** Marks what a sound plays with its place in the track, because a section that holds back lets go of the upper sounds alone. */
const from = (part: number) => (ev: Ev): Ev => ({ ...ev, part });
/** The same for all sounds of a track. */
export const holding = (patterns: Pattern[], cycle: number, at: number, cps: number): Ev[] => patterns.flatMap((p, part) => held(p, cycle, at, cps).map(from(part)));

/** `was` is what played in the bar before, if this one follows it. All others pick up their long notes midway. Without it nothing goes on. */
export function planBar({ song, parts }: Loaded, place: Place, was?: Playing): BarPlan {
  const cps = song.bpm / 240, section = song.sections[place.section];
  const playing = {} as Playing, heard = {} as Heard, over: BarPlan["over"] = [];
  for (const id of TRACKS) {
    const now = playing[id] = parts[id].slice(0, layersOn(parts[id].length, section.on[id]));
    // Another song may have had this part before.
    if (!was || (now.length > 0 && !now.some((p) => was[id].includes(p)))) over.push([id, 0]);
    else if (was[id].length > now.length) over.push([id, now.length]);
    heard[id] = parts[id].map((p, part) => (now.includes(p) ? [...(was?.[id].includes(p) ? [] : held(p, place.cycle, 0, cps)), ...eventsIn(p, place.cycle, cps)].map(from(part)) : []));
  }
  const { events, filters, line } = perform(song, place, heard);
  const list = TRACKS.flatMap((track) => events[track].map((ev) => ({ track, ev })));
  list.sort((a, b) => a.ev.at - b.ev.at);
  return { list, filters, line, twists: twistsIn(song, place.cycle), acts: actsIn(song, place), playing, over };
}

/** The twists of a bar on the clock of the mixing desk. */
export const cuesOf = ({ twists }: BarPlan, start: number, dur: number): Cue[] =>
  twists.map(({ track, at, len, fx, size }) => ({ i: trackIndex(track), fx: DESK_FX[fx], from: start + at * dur, to: start + (at + len) * dur, piece: (pieceOf(fx, size) * dur) / 16 }));

/** How far a finger holds each part back. While it changes the notes they all stay, but the automatic level has to rest then too. */
export const gainsOf = ({ lean, vary: how }: Play) => lean ?? (how ? TRACKS.map(() => 1) : null);

/** The recorded hands of a bar on the clock of the mixing desk. */
export const actsOf = ({ acts }: BarPlan, start: number, dur: number): Act[] =>
  acts.map((act) => {
    const from = start + act.from * dur;
    return act.lane === "picture" && act.does ? { ...act, from, does: { ...act.does, lean: gainsOf(act.does) ?? undefined } } : { ...act, from };
  });

/** The notes of a bar the way that recorded hands want them. */
export function heardIn({ list, acts }: BarPlan, cycle: number, swing: number): Item[] {
  const turns = acts.filter((act) => act.lane === "picture");
  if (!turns.some(({ does }) => does?.vary)) return list;
  return turns.flatMap(({ from, does }, i) => {
    const to = turns[i + 1]?.from ?? Infinity;
    return (does?.vary ? vary(list, does.vary, cycle, swing) : list).filter(({ ev }) => ev.at >= from && ev.at < to);
  });
}

/**
 * The place of a song that comes in while another one still plays. It goes round in one section.
 * `left` counts the bars until it is alone, so that its fill leads right there. Zero means that nobody knows yet, and `at` counts from the start.
 */
export function guestPlace(song: Song, section: number, at: number, left: number): Place {
  const { bars } = song.sections[section], bar = (((left ? -left : at) % bars) + bars) % bars;
  return { ...placeAt(song, section, false), cycle: sectionStart(song, section) + bar, bar, next: song.sections[section] };
}

/** One bar in which every part comes from one of two songs. `was` is what played before. */
export function planShared(from: BarPlan, to: BarPlan, owner: Owners, was: Playing): BarPlan {
  const plans = { from, to }, of = (id: TrackId) => { const o = owner[id]; return o && plans[o]; };
  const each = <T>(get: (id: TrackId) => T) => Object.fromEntries(TRACKS.map((id) => [id, get(id)])) as Record<TrackId, T>;
  return {
    list: [from, to].flatMap((plan) => plan.list.filter(({ track }) => of(track) === plan)).sort((a, b) => a.ev.at - b.ev.at),
    filters: each((id) => of(id)?.filters[id] ?? 0.5),
    line: from.line,
    twists: [from, to].flatMap((plan) => plan.twists.filter(({ track }) => of(track) === plan)),
    // Hands play on the whole mix, and that belongs to the song that was there first.
    acts: from.acts,
    playing: each((id) => of(id)?.playing[id] ?? []),
    over: TRACKS.flatMap((id) => of(id)?.over.filter(([track]) => track === id) ?? (was[id].length ? [[id, 0] as [TrackId, number]] : [])),
  };
}

/** The rendered sound behind a set of controls. Strudel's own synths need none. */
function needOf(value: Record<string, any>, lift = 0): Need | null {
  const s = soundName(value);
  return s in INSTRUMENTS ? needFor(s, 0, (pitchOf(value) ?? 60) + lift) : needFor(s, Number(value.n ?? 0), undefined);
}

const found = (needs: (Need | null)[]) => needs.filter((n): n is Need => n !== null);

/** The rendered sounds that these events play. */
export const needsIn = (events: Ev[]): Need[] => found(events.map((e) => needOf(e.value)));

/** What the performer adds: rolls, fills and cymbals. It also lifts single notes of two parts by an octave. */
const EXTRAS = found([...["sd909snap", "tomhi", "tommid", "tomlo", "conga808hi", "crash"].map((id) => needOf(VOICES[id])), needOf({ s: "tr909_cr", n: 1 })]);
const lifts = (id: TrackId) => (id === "bass" || id === "lead" ? [0, 12] : [0]);

const read = new WeakMap<Pattern, Map<number, Need[]>>();

/** What hand-written code plays in one bar, and what it still holds from before. Reading a bar takes a while, so the answer is kept. */
function needsInCode(id: TrackId, p: Pattern, cycle: number, cps: number): Need[] {
  const bars = read.get(p) ?? new Map<number, Need[]>();
  read.set(p, bars);
  const needs = bars.get(cycle) ?? found([...held(p, cycle, 0, cps), ...eventsIn(p, cycle, cps)].flatMap((e) => lifts(id).map((by) => needOf(e.value, by))));
  bars.set(cycle, needs);
  return needs;
}

/** What a part from the grid plays, known for all bars at once and without running any code. */
function needsInLayer(song: Song, id: TrackId, layer: Layer): Need[] {
  const voice = VOICES[layer.voice];
  const notes = voice.play === "chord" ? song.chords.flatMap((c) => voiced(c, voice, layer.oct)) : voice.play === "note" ? layer.notes.map((n) => stepToMidi(song.root, song.scale, layer.oct, n.p, n.a)) : [60];
  return found(notes.flatMap((note) => lifts(id).map((by) => needOf({ ...voice, note }, by))));
}

/** The rendered sounds a song asks for in one bar, so they can be made before it comes. */
export function needsOf({ song, parts }: Loaded, cycle: number): Need[] {
  return TRACKS.flatMap((id) => {
    const track = song.tracks[id];
    if (song.extra || track.code !== undefined) return parts[id].flatMap((p) => needsInCode(id, p, cycle, song.bpm / 240));
    return liveLayers(track).flatMap((l) => needsInLayer(song, id, l));
  }).concat(EXTRAS);
}
