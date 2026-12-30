// Performs the loop bar by bar: sections, fills, risers and the small liberties a live
// player would take. Works on events, so it also performs hand-written code.
import { TRACKS, trackIndex } from "../types.ts";
import type { Genre, Section, Song, TrackId } from "../types.ts";
import type { Ev } from "../engine/strudel.ts";
import { Dice } from "./dice.ts";
import { layersOn } from "./form.ts";
import { VOICES, levelOf } from "./voices.ts";

/** Genres whose drums fill with their own snare. */
const OWN_FILLS = new Set<Genre>(["lofi", "jungle", "dnb"]);

/** Where a bar sits in the song. */
export interface Place {
  /** Bar number the patterns are read at. */
  cycle: number;
  section: number;
  /** Bar inside the section, from 0. */
  bar: number;
  /** The section that follows, if this is not the end. */
  next?: Section;
  /** True on the first bar after play was pressed: nothing leads into it. */
  fresh?: boolean;
}

export interface Performed {
  events: Record<TrackId, Ev[]>;
  /** DJ filter of each track at the end of the bar, 0.5 = open. */
  filters: Record<TrackId, number>;
  /** What the player does with this bar, in a few words. */
  line: string;
}

/** Events of each layer of each track for one bar. */
export type Heard = Record<TrackId, Ev[][]>;

const lin = (db: number) => 10 ** (db / 20);
const DRUMS: TrackId[] = ["kick", "clap", "hats", "perc"];

/** An event that plays a library voice directly. */
function shot(voiceId: string, at: number, len: number, gain: number, extra: Record<string, unknown> = {}, track?: TrackId): Ev {
  const v = VOICES[voiceId];
  return {
    at, len, src: [],
    value: { s: v.bank ? `${v.bank}_${v.s}` : v.s, n: v.n ?? 0, gain, postgain: lin(levelOf(voiceId)), orbit: trackIndex(track ?? v.track) + 1, ...extra },
  };
}

const step = (e: Ev) => Math.round(e.at * 16);

/** Raises or lowers a note by semitones, whatever form it has. */
function lift(e: Ev, semis: number): Ev {
  const { note, freq } = e.value;
  if (typeof freq === "number") return { ...e, value: { ...e.value, freq: freq * 2 ** (semis / 12) } };
  if (typeof note === "number") return { ...e, value: { ...e.value, note: note + semis } };
  const m = /^([A-Ga-g][#b]*)(-?\d+)$/.exec(String(note));
  if (!m || semis % 12) return e;
  return { ...e, value: { ...e.value, note: `${m[1]}${Number(m[2]) + semis / 12}` } };
}

const mul = (e: Ev, key: string, k: number): Ev => ({ ...e, value: { ...e.value, [key]: Number(e.value[key] ?? 1) * k } });

// ---------------------------------------------------------------- drift

interface Move {
  track: TrackId;
  /** How often it is chosen, and how much drift it takes to be allowed at all. */
  weight: number;
  from: number;
  say: string;
  run: (events: Ev[], dice: Dice, song: Song) => Ev[];
}

/** What the performer may do. Each move is small, and always returns to the written loop. */
const MOVES: Move[] = [
  { track: "hats", weight: 3, from: 0, say: "hats thin out", run: (ev, d) => ev.filter((e) => step(e) % 4 === 2 || d.chance(0.45)) },
  { track: "hats", weight: 2, from: 0.15, say: "a quick hat double", run: (ev, d) => { const e = ev.length ? d.pick(ev) : undefined; return e ? [...ev, { ...mul(e, "gain", 0.7), at: e.at + 1 / 32 }] : ev; } },
  { track: "hats", weight: 1.4, from: 0.4, say: "hats shift by a step", run: (ev) => ev.map((e) => ({ ...e, at: (e.at + 1 / 16) % 1 })) },
  { track: "perc", weight: 3, from: 0, say: "percussion turns around", run: (ev, d) => { const by = d.pick([2, 4, 6, 10]) / 16; return ev.map((e) => ({ ...e, at: (e.at + by) % 1 })); } },
  { track: "perc", weight: 1.6, from: 0.1, say: "percussion takes a bar off", run: () => [] },
  { track: "perc", weight: 1.6, from: 0.3, say: "percussion doubles up", run: (ev) => ev.flatMap((e) => (e.at < 0.5 ? [e] : [e, { ...mul(e, "gain", 0.55), at: Math.min(0.985, e.at + 1 / 32) }])) },
  { track: "kick", weight: 1.4, from: 0.2, say: "an extra kick", run: (ev, d) => { const last = ev[ev.length - 1]; const at = d.pick([11, 14, 15]) / 16; return last && !ev.some((e) => Math.abs(e.at - at) < 0.01) ? [...ev, { ...mul(last, "gain", 0.72), at }] : ev; } },
  { track: "kick", weight: 1, from: 0.45, say: "the kick skips a beat", run: (ev) => ev.filter((e) => e.at < 0.74) },
  { track: "clap", weight: 1.4, from: 0.15, say: "the clap throws an echo", run: (ev) => ev.map((e, i) => (i === ev.length - 1 ? { ...e, value: { ...e.value, delay: 0.55, delaysync: 3 / 16, delayfeedback: 0.6 } } : e)) },
  { track: "clap", weight: 1, from: 0.35, say: "a clap comes early", run: (ev) => { const last = ev[ev.length - 1]; return last ? [...ev, { ...mul(last, "gain", 0.55), at: Math.max(0, last.at - 1 / 16) }] : ev; } },
  { track: "bass", weight: 2, from: 0.1, say: "bass jumps an octave", run: (ev) => ev.map((e, i) => (i >= ev.length - 2 && e.at > 0.5 && e.len < 0.5 ? lift(e, 12) : e)) },
  { track: "bass", weight: 1.6, from: 0.25, say: "bass leaves a gap", run: (ev) => ev.filter((e) => e.at < 0.75 || e.len > 0.5) },
  { track: "keys", weight: 1.6, from: 0.1, say: "chords melt into echo", run: (ev) => ev.map((e) => ({ ...e, value: { ...e.value, delay: Math.max(0.45, Number(e.value.delay ?? 0)), delaysync: 3 / 16, delayfeedback: 0.62 } })) },
  { track: "keys", weight: 1.4, from: 0.2, say: "chords open up", run: (ev) => ev.map((e) => (e.value.cutoff ? mul(e, "cutoff", 1.8) : e)) },
  { track: "lead", weight: 2, from: 0.1, say: "the lead answers higher", run: (ev, d) => ev.map((e) => (d.chance(0.45) ? lift(e, 12) : e)) },
  { track: "lead", weight: 1.8, from: 0.1, say: "the lead takes a breath", run: (ev) => ev.filter((e) => e.at < 0.5) },
  { track: "lead", weight: 1.2, from: 0.35, say: "the lead turns around", run: (ev) => ev.map((e) => ({ ...e, at: (((1 - e.at - e.len) % 1) + 1) % 1 })) },
];

/** Which moves are made in this bar. The first bar of every phrase is always as written. */
function movesFor(song: Song, cycle: number, playing: (id: TrackId) => boolean): Move[] {
  const inPhrase = cycle % 4;
  if (inPhrase === 0 || song.drift <= 0.01) return [];
  const dice = new Dice(song.seed, `drift${cycle}`);
  const slow = song.genre === "ambient" ? 0.6 : song.genre === "lofi" ? 0.7 : 1;
  const count = [0, 0.9, 0.7, 1.7][inPhrase] * song.drift * 1.5 * slow;
  const total = Math.floor(count) + (dice.chance(count % 1) ? 1 : 0);
  const out: Move[] = [];
  for (let i = 0; i < total; i++) {
    const open = MOVES.filter((m) => m.from <= song.drift && playing(m.track) && !out.some((o) => o.track === m.track));
    if (!open.length) break;
    out.push(dice.weigh(open.map((m) => [m, m.weight] as const)));
  }
  return out;
}

// ---------------------------------------------------------------- fills and transitions

const RUNS = [[12, 14, 15], [13, 14, 15], [12, 13, 14, 15], [10, 12, 13, 15], [8, 11, 14], [10, 13, 14, 15]];

function drumFill(song: Song, dice: Dice): Ev[] {
  const run = dice.pick(RUNS);
  const own = song.tracks.clap.layers[0]?.voice;
  // Loud toms and snares would tear a hole into a dusty beat, and a break fills with its own snare.
  const kind = OWN_FILLS.has(song.genre) && own ? "own" : dice.weigh<"own" | "toms" | "snare">([["own", own ? 3 : 0], ["toms", 2], ["snare", 2]]);
  const toms = song.genre === "house" || song.genre === "amapiano" ? ["conga808hi", "tommid", "tomlo"] : ["tomhi", "tommid", "tomlo"];
  return run.map((s, i) => {
    const gain = 0.45 + (0.45 * (i + 1)) / run.length;
    const voice = kind === "toms" ? toms[Math.min(2, Math.floor((i / run.length) * 3))] : kind === "own" && own && !own.includes("dub") ? own : "sd909snap";
    return shot(voice, s / 16, 1 / 16, gain, { room: 0.16 }, "clap");
  });
}

/** A snare roll that doubles its speed as the drop comes closer. */
function roll(barsLeft: number, total: number): Ev[] {
  const every = barsLeft > total / 2 ? 4 : barsLeft > 1 ? 2 : 1;
  const out: Ev[] = [];
  for (let s = 0; s < 16; s += every) {
    const x = (total - barsLeft + s / 16) / total;
    out.push(shot("sd909snap", s / 16, 1 / 16, 0.18 + 0.6 * x, { room: 0.22, hcutoff: 150 + 700 * x }, "clap"));
    if (barsLeft === 1 && s >= 12) out.push(shot("sd909snap", (s + 0.5) / 16, 1 / 32, 0.16 + 0.55 * x, { room: 0.22, hcutoff: 900 }, "clap"));
  }
  return out;
}

/** Noise that climbs for `bars` bars. */
const riser = (bars: number, gain: number): Ev => ({
  at: 0, len: bars, src: [],
  value: { s: "white", gain, orbit: trackIndex("air") + 1, attack: 1e3, sustain: 1, release: 0.05, rise: bars, bandf: 500, bandq: 1.1, bpenv: 4, room: 0.3, roomsize: 5 },
});

const backwards = (dice: Dice): Ev => ({ at: 0.5, len: 0.5, src: [], value: { s: "tr909_cr", n: dice.int(0, 1), speed: -1, landing: 1, clip: 1, gain: 0.5, postgain: lin(levelOf("crash")), orbit: trackIndex("hats") + 1, room: 0.25 } });

const chanceOf = (song: Song, cycle: number, what: string, p: number) => new Dice(song.seed, `${what}${cycle}`).chance(p);

/** Performs one bar. */
export function perform(song: Song, place: Place, heard: Heard): Performed {
  const section = song.sections[place.section];
  const { cycle, bar } = place;
  const left = section.bars - bar;
  const dice = new Dice(song.seed, `bar${cycle}`);
  const events = {} as Record<TrackId, Ev[]>;
  const filters = {} as Record<TrackId, number>;
  const ambient = song.genre === "ambient", gentle = ambient || song.genre === "lofi";
  const progress = (bar + 1) / section.bars;
  const said: string[] = [];

  for (const id of TRACKS) {
    const state = section.on[id];
    const layers = heard[id];
    events[id] = layers.slice(0, layersOn(layers.length, state)).flat();
    filters[id] = 0.5;
    const drum = DRUMS.includes(id);
    // A held-back part with nothing to take away sounds further off instead.
    if (state === 1 && layers.length < 2 && !drum) filters[id] = 0.37;
    if (state === 1 && layers.length < 2 && drum) events[id] = events[id].map((e) => mul(e, "gain", 0.7));
    if (section.rise > 0 && section.kind === "build") filters[id] = drum ? 0.5 + 0.17 * progress * section.rise : 0.38 + 0.12 * progress;
    else if (section.rise > 0 && !drum) filters[id] = Math.min(filters[id], 0.5 - 0.2 * section.rise * (1 - progress));
    else if (section.rise < 0 && !drum) filters[id] = 0.5 + 0.24 * section.rise * progress;
  }

  for (const move of movesFor(song, cycle, (id) => events[id].length > 0)) {
    events[move.track] = move.run(events[move.track], dice.of(move.say), song);
    said.push(move.say);
  }

  const beatful = events.kick.length > 0 || events.clap.length > 0 || events.hats.length > 0;
  if (section.end === "roll" && place.next) {
    const total = Math.min(section.bars, 8);
    if (left <= total) {
      events.clap = [...events.clap, ...roll(left, total)];
      said.push(left === 1 ? "hold on" : "the roll speeds up");
    }
    if (left === total) events.air = [...events.air, riser(total, 0.3)];
    if (left === 1) {
      events.kick = [];
      events.bass = [];
    }
  }
  if (left === 1 && place.next) {
    if (section.end === "fill" && beatful && !ambient) {
      events.kick = events.kick.filter((e) => e.at < 0.74);
      events.clap = [...events.clap.filter((e) => e.at < 0.6), ...drumFill(song, dice)];
      said.push(`fill into the ${place.next.kind}`);
    }
    if (section.end === "cut") {
      for (const id of ["kick", "bass", "hats", "perc"] as TrackId[]) events[id] = events[id].filter((e) => e.at < (id === "kick" ? 0.49 : 0.74));
      events.hats = [...events.hats, backwards(dice)];
      said.push("the floor drops out");
    }
  }
  if (section.end === "swell" && place.next && left === Math.min(2, section.bars)) {
    events.air = [...events.air, riser(left, gentle ? 0.1 : 0.22)];
    said.push(`swelling into the ${place.next.kind}`);
  }
  // Every eighth bar gets a small punctuation mark of its own.
  if (left > 1 && bar % 8 === 7 && beatful && !ambient && section.end !== "roll" && chanceOf(song, cycle, "mini", 0.35 + song.drift * 0.4)) {
    events.kick = events.kick.filter((e) => e.at < 0.86);
    events.clap = [...events.clap, ...drumFill(song, dice).slice(-2)];
  }
  if (bar === 0 && !place.fresh && !gentle && (section.kind === "drop" || section.kind === "lift" || section.kind === "groove") && place.section > 0) {
    events.hats = [...events.hats, shot("crash", 0, 1, section.kind === "drop" ? 0.75 : 0.5, { room: 0.2 })];
    if (section.kind === "drop") events.kick = [...events.kick, { at: 0, len: 0.5, src: [], value: { s: "sine", note: 28 + ((song.root + 8) % 12), penv: 24, pdecay: 0.09, decay: 1.1, sustain: 0, distort: 0.6, gain: 0.5, orbit: 1 } }];
  }

  const line = said.length ? said.slice(0, 2).join(", ") : cycle % 4 === 0 || song.drift < 0.02 ? "as written" : "settling in";
  for (const id of TRACKS) events[id].sort((a, b) => a.at - b.at);
  return { events, filters, line };
}
