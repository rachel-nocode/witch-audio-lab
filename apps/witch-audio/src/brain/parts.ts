// Writes the eight parts. Every part is drafted several times and the best draft wins.
import type { Chord, Genre, Hit, Layer, Macros, Note, TrackId } from "../types.ts";
import { Dice } from "./dice.ts";
import type { Weighted } from "./dice.ts";
import { BASSES, CELLS, CHORDS, CLAPS, HATS, KICKS, OPENS, PERC, RIDES, SHAKERS } from "./grooves.ts";
import { chordAt, loopBars } from "./harmony.ts";
import { inventLine } from "./invent.ts";
import type { Stroke } from "./invent.ts";
import { beat, chain, euclid, strength, syncopation, tile } from "./rhythm.ts";
import { HAT_KITS, weights } from "./styles.ts";
import type { Style } from "./styles.ts";
import { SCALES, midiToStep, snap, stepToMidi } from "./theory.ts";
import { CHORD_OCT, VOICES, isShort, isSlow } from "./voices.ts";

export interface Ctx {
  style: Style;
  /** The style's own feel, bent by the sliders. */
  feel: Macros;
  root: number;
  scale: string;
  chords: Chord[];
  /** Parts already written, so the next one can leave room for them. */
  made: Partial<Record<TrackId, Layer[]>>;
  /** Counts every draft, for the "ideas tried" line on screen. */
  tried: { n: number };
  /** Keep the sound and rewrite only the notes. */
  keep?: string[];
  /** The rhythm was asked for by name, so it is played as written. */
  exact?: boolean;
  /** Written lines are only a start: every song bends them its own way. */
  invent?: boolean;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const mod = (n: number, m: number) => ((n % m) + m) % m;
const pick = (dice: Dice, text: string) => dice.weigh(Object.entries(weights(text)));
/** Picks a sound that speaks at once, if the list has one. */
const pickQuick = (dice: Dice, text: string) => {
  const quick = Object.entries(weights(text)).filter(([id]) => !isSlow(id));
  return quick.length ? dice.weigh(quick) : undefined;
};

function best<T>(ctx: Ctx, dice: Dice, count: number, make: (d: Dice) => T, score: (x: T) => number): T {
  let top: T | undefined;
  let topScore = -Infinity;
  for (let i = 0; i < count; i++) {
    const draft = make(dice.of(`draft${i}`));
    const s = score(draft);
    if (s > topScore) {
      topScore = s;
      top = draft;
    }
  }
  ctx.tried.n += count;
  return top as T;
}

let serial = 0;
export const layerId = () => `l${(serial++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

export function makeLayer(voice: string, dice: Dice, part: Partial<Layer>): Layer {
  return { id: layerId(), voice, steps: 16, hits: [], notes: [], oct: VOICES[voice].oct ?? CHORD_OCT, level: 1, on: true, vary: [dice.roll(), dice.roll(), dice.roll()], ...part };
}

const stepsOf = (pattern: string) => 16 * pattern.split("|").length;

/** Small differences in loudness, so no two hits are the same. */
const human = (hits: Hit[], dice: Dice, amount = 0.05) => hits.map((h) => ({ ...h, v: clamp(Math.round((h.v + dice.between(-amount, amount)) * 100) / 100, 0.08, 1) }));

/** Takes some hits out, but never all of them: then the strongest ones stay. */
function thin(hits: Hit[], stays: (h: Hit) => boolean): Hit[] {
  const left = hits.filter(stays), top = Math.max(...hits.map((h) => h.v));
  return left.length ? left : hits.filter((h) => h.v === top);
}

/** Fewer or more hits: weak ones go first, and new ones arrive as quiet ghosts between the beats. */
function density(hits: Hit[], steps: number, amount: number, dice: Dice): Hit[] {
  if (amount < 0) return thin(hits, (h) => !dice.chance(-amount * 1.5 * (1 - h.v) * (6 - strength(h.s)) * 0.3));
  const taken = new Set(hits.map((h) => h.s));
  const out = [...hits];
  for (let s = 0; s < steps; s++) if (!taken.has(s) && strength(s) <= 2 && dice.chance(amount * 0.4)) out.push({ s, v: dice.between(0.16, 0.34) });
  return out.sort((a, b) => a.s - b.s);
}

/** How often each sixteenth of a bar is already used by the given parts, weighted by loudness. */
function crowd(ctx: Ctx, tracks: TrackId[]): number[] {
  const out = Array<number>(16).fill(0);
  for (const t of tracks) {
    for (const l of ctx.made[t] ?? []) {
      const bars = Math.max(1, l.steps / 16);
      for (const h of [...l.hits, ...l.notes]) out[h.s % 16] += h.v / bars;
    }
  }
  return out;
}

// ---------------------------------------------------------------- drums

export function makeKick(ctx: Ctx, dice: Dice): Layer[] {
  const { style, feel } = ctx;
  const id = pick(dice, style.kick);
  if (id === "none") return [];
  const pattern = KICKS[id as keyof typeof KICKS];
  const voice = ctx.keep?.[0] ?? pick(dice.of("sound"), style.kickSound);
  const steps = stepsOf(pattern);
  // Low energy keeps the pattern plain, so the extra hits only come with some drive.
  const hits = thin(beat(pattern), (h) => h.v > 0.75 || dice.chance(0.35 + feel.energy * 0.8));
  return [makeLayer(voice, dice, { steps, hits: human(hits.map((h) => ({ ...h, v: h.s % 4 === 0 || h.v > 0.8 ? Math.max(h.v, 0.9) : h.v })), dice, 0.02) })];
}

export function makeClap(ctx: Ctx, dice: Dice): Layer[] {
  const { style, feel } = ctx;
  const id = pick(dice, style.clap);
  if (id === "none") return [];
  const pattern = CLAPS[id as keyof typeof CLAPS];
  const steps = stepsOf(pattern);
  const sound = dice.of("sound");
  let voice = ctx.keep?.[0] ?? pick(sound, style.clapSound);
  // Rim patterns need a rim: a clap on every one of those steps would be a mess.
  if (id.startsWith("rim") && !voice.startsWith("rim")) voice = sound.pick(["rim808", "rim909", "rimlinn"]);
  const out = [makeLayer(voice, dice, { steps, hits: human(density(beat(pattern), steps, ctx.exact ? 0 : Math.min(0, (feel.density - 0.5) * 1.6), dice), dice, 0.03) })];
  const backbeat = id === "two4" || id === "push" || id === "double" || id === "late" || id === "four";
  if (backbeat && ctx.keep?.length !== 1 && dice.chance(0.2 + feel.energy * 0.35)) {
    // A second sound on the same beats makes the backbeat wider.
    const pair = voice.startsWith("cp") ? sound.pick(["sd909snap", "sd808snap", "rim909"]) : sound.pick(["cp909", "cp808"]);
    out.push(makeLayer(ctx.keep?.[1] ?? pair, dice, { steps: 16, hits: beat(CLAPS.two4).filter((h) => id !== "four" || h.s === 12).map((h) => ({ ...h, v: 0.6 })), level: 0.7 }));
  }
  return out;
}

export function makeHats(ctx: Ctx, dice: Dice): Layer[] {
  const { style, feel } = ctx;
  const out: Layer[] = [];
  const kit = HAT_KITS[pick(dice.of("kit"), style.hatKit)];
  const keep = ctx.keep;
  const busy = ctx.exact ? 0 : (feel.density - 0.5) * 1.3;
  const id = pick(dice, style.hats);
  if (id !== "none") {
    const pattern = HATS[id as keyof typeof HATS];
    const steps = stepsOf(pattern);
    const many = beat(pattern).length / (steps / 16) > 11;
    const hits = human(density(beat(pattern), steps, busy, dice), dice, 0.06);
    // A quick double hit now and then gives the pattern a signature.
    if (dice.chance(feel.weird * 0.6 + feel.energy * 0.15) && hits.length > 3) {
      const h = dice.pick(hits.filter((x) => strength(x.s) <= 2));
      if (h) h.r = dice.chance(0.7) ? 2 : 3;
    }
    out.push(makeLayer(keep?.[0] ?? (many ? kit.short : kit.closed), dice, { steps, hits }));
  }
  const openId = pick(dice.of("open"), style.open);
  if (openId !== "none") {
    const pattern = OPENS[openId as keyof typeof OPENS];
    out.push(makeLayer(keep?.[out.length] ?? kit.open, dice, { steps: stepsOf(pattern), hits: human(beat(pattern), dice, 0.03) }));
  }
  if (dice.chance(style.shaker * (0.6 + feel.density * 0.8))) {
    const id = dice.pick(Object.keys(SHAKERS) as (keyof typeof SHAKERS)[]);
    out.push(makeLayer(keep?.[out.length] ?? dice.pick(["shaker", "shakerlong", "shakersmall"]), dice, { hits: human(beat(SHAKERS[id]), dice, 0.06), level: 0.9 }));
  }
  if (dice.chance(style.ride * (0.25 + feel.energy * 0.95))) {
    const id = dice.pick(Object.keys(RIDES) as (keyof typeof RIDES)[]);
    out.push(makeLayer(keep?.[out.length] ?? kit.ride, dice, { hits: human(beat(RIDES[id]), dice, 0.04) }));
  }
  return out;
}

/** Genres whose basses walk about, and whose chords like a pad behind them. */
const LIKE_HOUSE = new Set<Genre>(["house", "garage", "lofi", "jungle", "amapiano"]);

const EUCLID_SOUNDS: Record<Genre, string> = {
  techno: "rimperc*3 tomlo*2 tommid*2 metalhi*3 clave808*2 conga808hi*2 conga808lo*2 zap wood cowbell blip*2 tom808lo",
  house: "congahi*3 congalo*3 bongohi*3 bongolo*2 woodhi*2 wood*2 clave*2 rimperc*2 tom808hi agogolo cowbell707",
  garage: "woodhi*3 wood*3 rimperc*3 bongohi*2 bongolo*2 clave808*2 conga808hi cowbell blip",
  lofi: "wood*2 woodhi*2 rimperc*3 shakersmall*2 bongohi congahi clave",
  jungle: "bongohi*3 bongolo*2 congahi*3 congalo*2 rimperc*2 woodhi tamb",
  dnb: "rimperc*4 metalhi*3 blip*2 woodhi*2 tamb zap",
  trance: "rimperc*3 metalhi*2 tommid*2 tomhi blip*2 clave808 conga808hi",
  amapiano: "woodhi*3 wood*2 congahi*3 congalo*2 rimperc*3 clave808*2 conga808hi*2",
  ambient: "drip*3 wood*2 woodhi*2 glitch1 conga808hi clave808*2 rimperc*2 metalhi",
};

export function makePerc(ctx: Ctx, dice: Dice): Layer[] {
  const { style, feel } = ctx;
  const limit = ctx.keep?.length || (feel.density < 0.34 ? 1 : feel.density < 0.68 ? 2 : 3);
  const out: Layer[] = [];
  const base = crowd(ctx, ["clap", "hats", "bass"]);
  const used = new Set<string>();
  const names = weights(style.perc);
  if (feel.weird > 0.55) names.poly = (names.poly ?? 0) + feel.weird * 4;
  for (let round = 0; round < 6 && out.length < limit; round++) {
    const d = dice.of(`group${round}`);
    const id = d.weigh(Object.entries(names));
    if (id === "none") break;
    if (used.has(id)) continue;
    used.add(id);
    const busy = [...base];
    for (const l of out) for (const h of l.hits) busy[h.s % 16] += h.v;
    const voiceOf = (fallback: () => string) => ctx.keep?.[out.length] ?? fallback();
    if (id === "euclid" || id === "poly") {
      const voice = voiceOf(() => pick(d.of("sound"), EUCLID_SOUNDS[style.genre]));
      const draft = best(
        ctx, d, 14,
        (x) => {
          const steps = id === "euclid" ? 16 : x.weigh<number>([[3, 2], [5, 3], [6, 3], [7, 3], [10, 2], [11, 2], [12, 2], [13, 1], [14, 1]]);
          const most = Math.max(1, Math.round(steps * (0.18 + feel.density * 0.28)));
          const k = clamp(x.int(Math.max(1, most - 2), most), 1, steps);
          const ring = euclid(k, steps, x.int(0, steps - 1));
          const hits = ring.flatMap((on, s) => (on ? [{ s, v: s % 3 ? 0.55 : 0.75 }] : []));
          return { steps, hits };
        },
        (x) => {
          const n = x.hits.length;
          const clash = x.hits.reduce((sum, h) => sum + (x.steps === 16 ? busy[h.s] : 0.5), 0) / n;
          const downbeat = x.steps === 16 && x.hits.some((h) => h.s === 0) ? 0.5 : 0;
          return syncopation(x.hits.map((h) => h.s)) * 1.2 - clash * 0.7 - downbeat;
        },
      );
      out.push(makeLayer(voice, d, { steps: draft.steps, hits: human(draft.hits, d, 0.08) }));
    } else if (id === "glitch") {
      const steps = 32;
      const voice = voiceOf(() => d.pick(["glitch1", "glitch2", "glitch3", "glitch4"]));
      const hits: Hit[] = [];
      for (let s = 0; s < steps; s++) {
        const p = (0.06 + feel.density * 0.3) * (strength(s) <= 2 ? 1.2 : 0.35) * (1 - Math.min(0.8, busy[s % 16] * 0.4));
        if (d.chance(p)) hits.push({ s, v: d.between(0.35, 0.85), ...(d.chance(feel.weird * 0.25) ? { r: d.int(2, 4) } : {}) });
      }
      if (hits.length) out.push(makeLayer(voice, d, { steps, hits }));
    } else {
      for (const [voice, pattern] of PERC[id]) {
        if (out.length >= Math.max(limit, 2)) break;
        const steps = stepsOf(pattern);
        const hits = human(density(beat(pattern), steps, (feel.density - 0.5) * 0.8, d), d, 0.06);
        if (hits.length) out.push(makeLayer(voiceOf(() => voice), d, { steps, hits }));
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- pitch helpers

/** Octave that keeps the key note inside a comfortable range for basses. */
const bassOct = (root: number, oct: number) => (root < 4 ? oct + 1 : oct);
const leadOct = (root: number, oct: number) => (root > 8 ? oct - 1 : oct);

/** Scale steps a melody can always use: the five-note core of the scale. */
const core = (scale: string) => (SCALES[scale].minor ? [0, 2, 3, 4, 6] : [0, 1, 2, 4, 5]);

/** Step for a position on the five-note ladder, any octave. */
function ladder(scale: string, i: number): number {
  const c = core(scale);
  return c[mod(i, 5)] + 7 * Math.floor(i / 5);
}

const isTone = (chord: Chord, midi: number) => chord.notes.some((n) => mod(n - midi, 12) === 0) || mod(chord.bass - midi, 12) === 0;

/** Moves a note to the nearest one of the chord. */
function toChord(chord: Chord, midi: number): number {
  for (let off = 0; off < 7; off++) for (const s of [-1, 1]) if (isTone(chord, midi + off * s)) return midi + off * s;
  return midi;
}

/** How well some chords go with a bass or a melody that is there already: the share of its notes that belong to them. */
export function harmonyOf(ctx: Pick<Ctx, "root" | "scale" | "chords">, layers: Layer[]): number {
  let fits = 0, all = 0;
  for (const { voice, notes, steps, oct } of layers) if (VOICES[voice].play === "note") for (let from = 0; from < Math.max(steps, loopBars(ctx.chords) * 16); from += steps) for (const n of notes) {
    all += n.d;
    if (isTone(chordAt(ctx.chords, from + n.s), midiOf(ctx, oct, n))) fits += n.d;
  }
  return all ? fits / all : 1;
}

/** Reads a written line: a letter or digit starts a note, "-" holds it. */
function readLine(pattern: string): Stroke[] {
  const out: Stroke[] = [];
  let s = 0;
  for (const c of pattern) {
    if (c === "|") continue;
    if (c === "-" && out.length) out[out.length - 1].d++;
    else if (c !== ".") out.push({ s, d: 1, c });
    s++;
  }
  return out;
}

const asNote = (ctx: Ctx, oct: number, midi: number, rest: { s: number; d: number; v: number }): Note => {
  const { p, a } = midiToStep(ctx.root, ctx.scale, oct, midi);
  return { ...rest, p, ...(a ? { a } : {}) };
};

const midiOf = (ctx: Pick<Ctx, "root" | "scale">, oct: number, n: Note) => stepToMidi(ctx.root, ctx.scale, oct, n.p, n.a);

/** Bars a melodic part needs: as long as the chords, but never endless. */
const partBars = (ctx: Ctx, atLeast = 1) => (ctx.chords.length === 1 ? atLeast : Math.max(atLeast, Math.min(8, loopBars(ctx.chords))));

// ---------------------------------------------------------------- bass

const ROLES: Record<string, [scale: number, semis: number]> = {
  r: [0, 0], o: [7, 12], f: [4, 7], l: [-3, -5], s: [-1, -2], v: [6, 10], t: [2, 3], u: [3, 5], e: [1, 2],
};

/** MIDI note of a bass role over a chord. */
function role(ctx: Ctx, oct: number, chord: Chord, c: string): number {
  const base = stepToMidi(ctx.root, ctx.scale, oct, chord.deg, chord.acc);
  const low = base > stepToMidi(ctx.root, ctx.scale, oct, 0) + 6 ? base - 12 : base;
  const [step, semis] = ROLES[c.toLowerCase()];
  if (chord.acc) return low + semis;
  const deg = low < base ? chord.deg - 7 : chord.deg;
  return stepToMidi(ctx.root, ctx.scale, oct, deg + step);
}

/** Bass parts that are one long note under each chord. */
const LONG_BASS = new Set(["drone", "root", "rootfifth", "none"]);

export function makeBass(ctx: Ctx, dice: Dice): Layer[] {
  const { style, feel } = ctx;
  let id = pick(dice, style.bass);
  if (id === "none" && !ctx.keep) return [];
  let voice = ctx.keep?.[0] ?? pick(dice.of("sound"), style.bassSound);
  if (isSlow(voice) && !LONG_BASS.has(id)) {
    const quick = ctx.keep ? undefined : pickQuick(dice.of("quick"), style.bassSound);
    if (quick) voice = quick;
    else id = "root";
  } else if (ctx.keep && isShort(voice) && LONG_BASS.has(id)) id = "heartbeat";
  const oct = bassOct(ctx.root, VOICES[voice].oct ?? 1);
  if (id === "acid" || (!ctx.exact && VOICES[voice].glide && dice.chance(0.8))) return [acidLine(ctx, dice, voice, oct)];
  if (LONG_BASS.has(id)) {
    const notes: Note[] = [];
    let s = 0;
    for (const c of ctx.chords) {
      const len = c.bars * 16;
      const low = role(ctx, oct, c, "r");
      if (id === "rootfifth" && len >= 32) {
        notes.push(asNote(ctx, oct, low, { s, d: len / 2, v: 0.8 }), asNote(ctx, oct, role(ctx, oct, c, "f"), { s: s + len / 2, d: len / 2, v: 0.6 }));
      } else notes.push(asNote(ctx, oct, low, { s, d: len, v: 0.8 }));
      s += len;
    }
    return [makeLayer(voice, dice, { steps: s, notes, oct })];
  }
  const kick = new Set((ctx.made.kick?.[0]?.hits ?? []).map((h) => h.s % 16));
  const pattern = BASSES[id as keyof typeof BASSES];
  const written = readLine(pattern);
  const bar = stepsOf(pattern);
  const invent = ctx.invent && !ctx.exact;
  // Now and then a second bar answers the first.
  const answers = invent && bar === 16 && dice.of("answers").chance(0.35);
  const per = answers ? 32 : bar;
  const steps = Math.max(per, partBars(ctx) * 16);
  const notes = best(
    ctx, dice, 16,
    (d) => {
      const bend = (from: Stroke[], stream: string) => inventLine(from, bar, d.of(stream), { soft: "r", roles: "OFS" });
      const own = invent ? bend(written, "bend") : written;
      const line = answers ? [...own, ...bend(own, "answer").map((n) => ({ ...n, s: n.s + bar }))] : own;
      // Every bar plays the same figure over its own chord. A few soft notes change role.
      const swap = new Map<number, string>();
      for (const n of line) if (n.s > 0 && n.c === n.c.toLowerCase() && d.chance(0.1 + feel.weird * 0.35)) swap.set(n.s, d.pick(["s", "o", "f", "r", "t"]));
      const drop = new Set(line.filter((n) => n.s > 0 && !ctx.exact && d.chance(Math.max(0, 0.5 - feel.density) * (n.c === n.c.toLowerCase() ? 0.9 : 0.3))).map((n) => n.s));
      const out: Note[] = [];
      for (let base = 0; base < steps; base += per) {
        for (const n of line) {
          if (drop.has(n.s) || base + n.s >= steps) continue;
          const c = swap.get(n.s) ?? n.c;
          const soft = c === c.toLowerCase();
          const midi = role(ctx, oct, chordAt(ctx.chords, base + n.s), c);
          out.push(asNote(ctx, oct, midi, { s: base + n.s, d: n.d, v: Math.round((soft ? 0.62 : 0.86) * 100 + d.between(-4, 4)) / 100 }));
        }
      }
      return out;
    },
    (x) => {
      const clash = x.filter((n) => kick.has(n.s % 16) && n.d < 4).length / Math.max(1, x.length);
      const colors = new Set(x.map((n) => mod(n.p, 7))).size;
      const want = 1.5 + feel.weird * 2 + (LIKE_HOUSE.has(style.genre) ? 1.2 : 0);
      return -clash * (style.genre === "techno" ? 1.4 : 0.6) - Math.abs(colors / Math.sqrt(ctx.chords.length) - want) * 0.4 + x.length / steps;
    },
  );
  return [makeLayer(voice, dice, { steps, notes, oct })];
}

/** A 303 line: root heavy, accents and slides, with one or two notes that sting. */
function acidLine(ctx: Ctx, dice: Dice, voice: string, oct: number): Layer {
  const { feel } = ctx;
  const steps = dice.chance(0.3) ? 32 : 16;
  const sting = SCALES[ctx.scale].bright < 0.3 ? 1 : 6;
  const pool: Weighted<number> = [[0, 6], [7, 2.4], [2, 1.6], [4, 1.2], [sting, 1 + feel.weird * 1.6], [-1, 0.9], [3, 0.7]];
  const notes = best(
    ctx, dice, 28,
    (d) => {
      const out: Note[] = [];
      const fill = 0.5 + feel.density * 0.42;
      const words = [0, 1, 2, 3].map(() => d.weigh(pool));
      for (let s = 0; s < steps; s++) {
        if (s % 16 !== 0 && !d.chance(fill)) continue;
        // Notes come from a short list, so the line repeats itself just enough.
        const p = s === 0 ? 0 : d.chance(0.6) ? d.pick(words) : d.weigh(pool);
        const accent = d.chance(0.3 + feel.energy * 0.12);
        out.push({ s, d: 1, p, v: accent ? 0.95 : d.between(0.5, 0.68), ...(out.length && d.chance(0.26) ? { g: true } : {}) });
      }
      return out.map((n) => ({ ...n, v: Math.round(n.v * 100) / 100 }));
    },
    (x) => {
      const distinct = new Set(x.map((n) => n.p)).size;
      let runs = 0, jumps = 0;
      for (let i = 1; i < x.length; i++) {
        if (x[i].p === x[i - 1].p && x[i - 1].p === x[i - 2]?.p && x[i].p === x[i - 3]?.p) runs++;
        if (Math.abs(x[i].p - x[i - 1].p) > 7) jumps++;
        if (x[i].g && x[i].p === x[i - 1].p) runs += 0.5;
      }
      const accents = x.filter((n) => n.v > 0.9).map((n) => n.s);
      return -Math.abs(distinct - 4.2) * 0.5 - runs * 0.5 - jumps * 0.25 + syncopation(accents) * 1.4 - Math.abs(accents.length / x.length - 0.3) * 2;
    },
  );
  return makeLayer(voice, dice, { steps, notes, oct });
}

// ---------------------------------------------------------------- chords

const PADS = new Set(["strings", "stringslow", "warm", "haze", "halo", "choir", "bowedpad", "airpad", "glass"]);

export function makeKeys(ctx: Ctx, dice: Dice): Layer[] {
  const { style, feel } = ctx;
  const id = pick(dice, style.keys);
  if (id === "none" && !ctx.keep) return [];
  const sound = dice.of("sound");
  let voice = ctx.keep?.[0] ?? pick(sound, style.keySound);
  let pattern: string = CHORDS[id as keyof typeof CHORDS] ?? "";
  if (pattern && isSlow(voice)) {
    const quick = ctx.keep ? undefined : pickQuick(dice.of("quick"), style.keySound);
    if (quick) voice = quick;
    else pattern = "";
  } else if (ctx.keep && isShort(voice) && !pattern) pattern = CHORDS[pick(dice, style.genre === "ambient" ? "dub*3 dub2*2 dub3*2 dub4" : "techno*3 stab2*2 dub3") as keyof typeof CHORDS];
  const out: Layer[] = [];
  if (!pattern) out.push(makeLayer(voice, dice, { steps: loopBars(ctx.chords) * 16 }));
  else {
    const steps = stepsOf(pattern);
    const base = readLine(pattern);
    const busy = crowd(ctx, ["clap", "perc", "bass"]);
    const notes = best(
      ctx, dice, 10,
      (d) => {
        const turn = !ctx.exact && d.chance(0.25 + feel.weird * 0.3) ? d.pick([-2, -1, 1, 2]) : 0;
        const line = ctx.invent && !ctx.exact ? inventLine(base, steps, d.of("bend"), { soft: "5" }) : base;
        return line
          .filter((n) => n.s === line[0].s || ctx.exact || !d.chance(Math.max(0, 0.55 - feel.density) * 0.7))
          .map((n) => ({ s: mod(n.s + turn, steps), d: n.d, p: 0, v: Math.round((Number(n.c) / 10 + d.between(-0.06, 0.06)) * 100) / 100 }))
          .sort((a, b) => a.s - b.s)
          .map((n, i, all) => ({ ...n, d: Math.min(n.d, (all[i + 1]?.s ?? steps) - n.s) }));
      },
      (x) => syncopation(x.map((n) => n.s)) - x.reduce((sum, n) => sum + busy[n.s % 16], 0) / x.length * 0.25,
    );
    out.push(makeLayer(voice, dice, { steps, notes }));
    const pad = ctx.keep?.[1] ?? (LIKE_HOUSE.has(style.genre) && !PADS.has(voice) && dice.chance(0.2 + feel.space * 0.35) ? sound.pick(["warm", "strings", "airpad", "haze"]) : undefined);
    if (pad) out.push(makeLayer(pad, dice, { steps: loopBars(ctx.chords) * 16, level: 0.55 }));
  }
  return out;
}

// ---------------------------------------------------------------- lead

export function makeLead(ctx: Ctx, dice: Dice): Layer[] {
  const { style, feel } = ctx;
  let id = pick(dice, style.lead);
  if (id === "none") {
    if (!ctx.keep) return [];
    id = "motif";
  }
  const voice = ctx.keep?.[0] ?? pick(dice.of("sound"), style.leadSound);
  const oct = leadOct(ctx.root, VOICES[voice].oct ?? 4);
  if (id === "acid" || (VOICES[voice].glide && id === "seq")) return [acidLine(ctx, dice, voice, bassOct(ctx.root, 2))];
  if (id === "loops") return driftLoops(ctx, dice, voice, oct);
  const write = { arp, seq, motif, bells, chop, call }[id] ?? motif;
  const drafts = id === "arp" ? 12 : 24;
  const layer = best(ctx, dice, drafts, (d) => write(ctx, d, oct), (x) => rateLine(ctx, x, oct, id));
  const out = [makeLayer(voice, dice, { ...layer, oct })];
  // A second, quieter voice answers in the gaps when there is room for it.
  if (ctx.keep ? ctx.keep.length > 1 : feel.density > 0.62 && (id === "motif" || id === "seq") && dice.chance(0.4)) {
    const second = ctx.keep?.[1] ?? pick(dice.of("second"), style.leadSound);
    if (!VOICES[second].glide) {
      const taken = new Set(layer.notes.map((n) => n.s % 16));
      const answer = best(ctx, dice.of("answer"), 16, (d) => seq(ctx, d, oct), (x) => -x.notes.filter((n) => taken.has(n.s % 16)).length);
      out.push(makeLayer(second, dice, { ...answer, oct: leadOct(ctx.root, VOICES[second].oct ?? 4), level: 0.6 }));
    }
  }
  return out;
}

type Line = Pick<Layer, "steps" | "notes">;

/** Broken chords in a pattern that keeps turning. */
function arp(ctx: Ctx, d: Dice, oct: number): Line {
  const steps = partBars(ctx) * 16;
  const slow = ctx.style.genre === "ambient" && ctx.feel.energy < 0.35;
  const every = slow ? 2 : d.weigh<number>([[1, 4], [2, 1.2]]);
  const shape = d.pick([[0, 1, 2, 3], [0, 2, 1, 3], [0, 1, 2, 3, 2, 1], [0, 2, 4, 1, 3, 5], [0, 1, 2], [0, 2, 4, 3, 1], [3, 2, 1, 0], [0, 3, 1, 4, 2, 5], [0, 4, 2, 0, 3, 1], [0, 0, 2, 1, 3, 2]]);
  const gate = d.pick(["xxxxxxxxxxxxxxxx", "x.xxx.xxx.xxx.xx", "xx.xx.xxxx.xx.xx", "x.xx.xx.x.xx.xx.", "xxx.xxx.xxx.xxx."]);
  const restart = d.chance(0.6);
  const accent = d.pick([3, 4, 4, 6, 8]);
  const low = 12 * (oct + 1) - 5;
  const notes: Note[] = [];
  let i = 0;
  for (let s = 0; s < steps; s += every) {
    if (restart && s % 16 === 0) i = 0;
    if (gate[(s / every) % 16] === "." || (s % 16 && d.chance(Math.max(0, 0.5 - ctx.feel.density) * 0.5))) {
      i++;
      continue;
    }
    const chord = chordAt(ctx.chords, s);
    const tones = [...new Set(chord.notes.map((n) => low + mod(n - low, 12)))].sort((a, b) => a - b);
    const k = shape[i % shape.length];
    const midi = tones[k % tones.length] + 12 * Math.floor(k / tones.length);
    notes.push(asNote(ctx, oct, midi, { s, d: every, v: (s / every) % accent === 0 ? 0.85 : 0.58 }));
    i++;
  }
  return { steps, notes };
}

/** A short machine riff on very few notes, often in an odd length. */
function seq(ctx: Ctx, d: Dice, _oct: number): Line {
  const { feel } = ctx;
  const odd = 0.25 + feel.weird * 0.7;
  const steps = d.chance(odd) ? d.pick([5, 6, 7, 9, 10, 11, 12, 14]) : d.chance(0.35) ? 32 : 16;
  const low = d.pick([-1, 0, 0, 0]);
  const color = SCALES[ctx.scale].bright < 0.3 && d.chance(0.5) ? 1 : 2;
  const set = d.shuffle([low, color, 4, 6, 3, 7]).slice(0, d.int(1, 2 + Math.round(feel.weird * 1.5)));
  const fill = 0.2 + feel.density * 0.4;
  const notes: Note[] = [];
  const word = [0, 1, 2, 3].map(() => (d.chance(0.55) ? 0 : d.pick(set)));
  for (let s = 0; s < steps; s++) {
    if (!d.chance(fill * (strength(s) <= 2 ? 1.25 : 0.7))) continue;
    notes.push({ s, d: 1, p: word[notes.length % 4], v: Math.round((d.chance(0.35) ? 0.88 : d.between(0.45, 0.68)) * 100) / 100 });
  }
  if (!notes.length) notes.push({ s: Math.min(steps - 1, 2), d: 1, p: 0, v: 0.8 });
  return { steps, notes };
}

const SHAPES = [[0, 1, 2, 1, 0], [2, 1, 0, -1, 0], [0, 2, 1, 3, 2], [0, 0, 1, 0, -1], [0, -1, 0, 2, 1], [0, 1, 3, 2, 0], [3, 2, 1, 2, 0], [0, 2, 4, 3, 1], [0, 3, 2, 1, 2], [1, 0, 1, 2, 4]];

/** A melody that states an idea, repeats it, bends it and comes home. */
function motif(ctx: Ctx, d: Dice, oct: number): Line {
  const { feel, style } = ctx;
  const bars = partBars(ctx, 2);
  const slow = style.genre === "ambient" ? 2 : 1;
  const cell = readLine(d.pick(CELLS)).filter((_, i) => i === 0 || !d.chance(Math.max(0, 0.6 - feel.density) * 0.7));
  const other = readLine(d.pick(CELLS)).slice(0, cell.length + 1);
  const shape = d.pick(SHAPES);
  const start = d.pick([0, 0, 1, 2, 3]);
  const notes: Note[] = [];
  const say = (rhythm: typeof cell, bar: number, bend: number, home: boolean) => {
    rhythm.forEach((n, i) => {
      const s = bar * 16 + n.s * slow;
      if (s >= bars * 16) return;
      const last = i === rhythm.length - 1;
      const at = start + shape[i % shape.length] + (last ? bend : 0);
      const chord = chordAt(ctx.chords, s);
      let midi = stepToMidi(ctx.root, ctx.scale, oct, ladder(ctx.scale, at));
      if (strength(s) >= 3 || n.d > 2 || (last && home)) midi = toChord(chord, midi);
      const next = rhythm[i + 1] ? rhythm[i + 1].s : 16;
      notes.push(asNote(ctx, oct, midi, { s, d: Math.max(1, Math.min(next - n.s, Math.max(n.d, d.chance(0.4) ? 2 : 1)) * slow), v: Number(n.c) / 10 }));
    });
  };
  const turn = d.pick([-1, 1, 2, -2]);
  const phrase = bars / slow;
  for (let i = 0; i < phrase; i++) {
    const at = i % 4;
    if (at === 3 || (phrase === 2 && i === 1 && d.chance(0.35))) say(other, i * slow, 0, true);
    else say(cell, i * slow, at === 1 ? turn : 0, at === 1);
  }
  const clean = notes.filter((n, i) => notes.findIndex((m) => m.s === n.s) === i).sort((a, b) => a.s - b.s);
  return { steps: bars * 16, notes: clean.map((n, i) => ({ ...n, d: Math.min(n.d, (clean[i + 1]?.s ?? bars * 16) - n.s) })) };
}

/** A few high notes with a lot of air around them. */
function bells(ctx: Ctx, d: Dice, oct: number): Line {
  const bars = partBars(ctx, 2);
  const steps = bars * 16;
  const count = Math.max(2, Math.round(bars * (0.8 + ctx.feel.density * 2)));
  const spots = d.shuffle(Array.from({ length: steps / 2 }, (_, i) => i * 2)).slice(0, count).sort((a, b) => a - b);
  let at = d.int(1, 5);
  const notes = spots.map((s, i) => {
    at = clamp(at + d.pick([-2, -1, 1, 2, 3]), 0, 8);
    const midi = toChord(chordAt(ctx.chords, s), stepToMidi(ctx.root, ctx.scale, oct, ladder(ctx.scale, at)));
    return asNote(ctx, oct, midi, { s, d: Math.min(4, (spots[i + 1] ?? steps) - s), v: Math.round(d.between(0.45, 0.85) * 100) / 100 });
  });
  return { steps, notes };
}

/** Voice snippets: a hook on two or three pitches. */
function chop(ctx: Ctx, d: Dice, oct: number): Line {
  const bars = Math.min(4, partBars(ctx, 2));
  const cell = readLine(d.pick(CELLS)).filter((_, i) => i === 0 || !d.chance(0.2));
  const set = [d.pick([0, 2, 4]), d.pick([0, 2, 3]), d.pick([4, 6, 2])];
  const notes: Note[] = [];
  for (let bar = 0; bar < bars; bar++) {
    if (bar % 2 && d.chance(0.45)) continue;
    cell.forEach((n, i) => {
      const s = bar * 16 + n.s;
      const midi = toChord(chordAt(ctx.chords, s), stepToMidi(ctx.root, ctx.scale, oct, set[(i + (bar % 4 === 2 ? 1 : 0)) % set.length]));
      notes.push(asNote(ctx, oct, midi, { s, d: Math.min(3, (cell[i + 1]?.s ?? 16) - n.s), v: Number(n.c) / 10 }));
    });
  }
  return { steps: bars * 16, notes };
}

/** Two or three notes, then a long silence that lets the echo speak. */
function call(ctx: Ctx, d: Dice, oct: number): Line {
  const steps = 16 * Math.max(4, partBars(ctx, 4));
  const notes: Note[] = [];
  let at = d.int(0, 4);
  for (let base = d.pick([0, 4, 6]); base < steps; base += d.pick([32, 48])) {
    let s = base;
    const count = d.int(1, 3);
    for (let i = 0; i < count && s < steps; i++) {
      const len = d.pick([2, 3, 4, 6]);
      const midi = toChord(chordAt(ctx.chords, s), stepToMidi(ctx.root, ctx.scale, oct, ladder(ctx.scale, at)));
      notes.push(asNote(ctx, oct, midi, { s, d: Math.min(len, steps - s), v: Math.round(d.between(0.6, 0.85) * 100) / 100 }));
      s += len;
      at = clamp(at + d.pick([-1, 1, 2, -2]), -1, 6);
    }
  }
  return { steps, notes };
}

/** Tape loops of different lengths. They meet in a new way every time and never repeat. */
function driftLoops(ctx: Ctx, dice: Dice, voice: string, oct: number): Layer[] {
  const { feel } = ctx;
  const count = ctx.keep?.length || 3 + Math.round(feel.density * 2);
  const lengths = dice.shuffle([20, 28, 36, 44, 52, 60, 68, 76]).slice(0, count);
  const others = [voice, voice, pick(dice.of("other"), ctx.style.leadSound), voice];
  const used: number[] = [];
  return lengths.map((steps, i) => {
    const d = dice.of(`loop${i}`);
    const v = ctx.keep?.[i] ?? others[i % others.length];
    const o = leadOct(ctx.root, VOICES[v].oct ?? oct);
    const layer = best(
      ctx, d, 12,
      (x) => {
        const n = x.int(1, 3);
        const spots = x.shuffle(Array.from({ length: steps / 4 }, (_, k) => k * 4)).slice(0, n).sort((a, b) => a - b);
        let at = x.int(-1, 7);
        return spots.map((s, k) => {
          at = clamp(at + x.pick([-2, -1, 1, 2]), -2, 8);
          return { s, d: Math.min(x.pick([4, 6, 8]), (spots[k + 1] ?? steps) - s), p: ladder(ctx.scale, at), v: Math.round(x.between(0.45, 0.8) * 100) / 100 };
        });
      },
      // Every loop gets its own notes, so together they open up into a chord.
      (x) => -x.filter((n) => used.includes(mod(n.p, 7))).length - Math.abs(x.length - 2) * 0.3,
    );
    used.push(...layer.map((n) => mod(n.p, 7)));
    return makeLayer(v, d, { steps, notes: layer, oct: o, level: i === 0 ? 1 : 0.8 });
  });
}

/** The critic: what makes a line worth hearing for four minutes. */
function rateLine(ctx: Ctx, line: Line, oct: number, kind: string): number {
  const { notes, steps } = line;
  if (!notes.length) return -10;
  const { feel, style } = ctx;
  const midi = notes.map((n) => midiOf(ctx, oct, n));
  let score = 0;
  // Notes on strong beats should belong to the chord.
  let strong = 0, right = 0;
  notes.forEach((n, i) => {
    if (steps % 16 || strength(n.s) < 3) return;
    strong++;
    if (isTone(chordAt(ctx.chords, n.s), midi[i])) right++;
  });
  if (strong) score += (right / strong) * 1.6;
  // Small steps with a leap here and there.
  let leaps = 0, same = 0;
  for (let i = 1; i < midi.length; i++) {
    const gap = Math.abs(midi[i] - midi[i - 1]);
    if (gap > 9 && gap !== 12) leaps++;
    if (gap === 0) same++;
  }
  if (kind !== "arp") score -= (leaps / midi.length) * 2;
  if (kind === "motif" || kind === "chop") score -= Math.max(0, same / midi.length - 0.35) * 2;
  const range = Math.max(...midi) - Math.min(...midi);
  score -= Math.max(0, range - 17) * 0.12 + (kind === "motif" ? Math.max(0, 5 - range) * 0.15 : 0);
  // Offbeats keep it moving, in the amount the groove slider asks for.
  score -= Math.abs(syncopation(notes.map((n) => n.s)) - (0.45 + feel.groove * 0.3)) * 1.2;
  const perBar = notes.length / (steps / 16);
  const want = kind === "arp" ? 9 + feel.density * 6 : kind === "seq" ? 3 + feel.density * 6 : kind === "bells" || kind === "call" ? 1.5 : 3 + feel.density * 3;
  score -= Math.abs(perBar - want) / want;
  // Stay out of the way of the chords and percussion.
  const busy = crowd(ctx, ["keys", "perc", "clap"]);
  if (steps % 16 === 0) score -= (notes.reduce((sum, n) => sum + busy[n.s % 16], 0) / notes.length) * 0.22;
  // Ending on the home note or the fifth feels finished.
  const end = mod(midi[midi.length - 1] - ctx.root, 12);
  if (kind === "motif" && (end === 0 || end === 7)) score += 0.4;
  if (style.genre === "ambient") score -= Math.max(0, perBar - 6) * 0.1;
  return score;
}

// ---------------------------------------------------------------- air

export function makeAir(ctx: Ctx, dice: Dice): Layer[] {
  const { style, feel } = ctx;
  const names = weights(style.air);
  const out: Layer[] = [];
  const count = ctx.keep?.length || (style.genre === "ambient" ? 2 : dice.chance(0.25 + feel.space * 0.4) ? 2 : 1);
  for (let i = 0; i < count; i++) {
    const d = dice.of(`air${i}`);
    const id = ctx.keep?.[i] ?? d.weigh(Object.entries(names));
    delete names[id];
    if (id === "none") break;
    const bed = VOICES[id].play === "bed";
    // Two layers of the same kind blur together, so the second one is of the other kind.
    if (!ctx.keep && out.length && bed === (VOICES[out[0].voice].play === "bed")) {
      if (i < 5 && Object.keys(names).length) continue;
      break;
    }
    out.push(makeLayer(id, d, { steps: bed ? 64 : loopBars(ctx.chords) * 16, level: i ? 0.8 : 1 }));
    if (!Object.keys(names).length) break;
  }
  return out;
}

export const MAKERS: Record<TrackId, (ctx: Ctx, dice: Dice) => Layer[]> = {
  kick: makeKick, clap: makeClap, hats: makeHats, perc: makePerc, bass: makeBass, keys: makeKeys, lead: makeLead, air: makeAir,
};

export { chain, snap, tile };
