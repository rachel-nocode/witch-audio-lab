// Puts a whole song together, and changes one part of it without touching the rest.
import { GENRES, NO_KNOBS, TRACKS } from "../types.ts";
import type { Chord, Genre, Layer, Macros, Quality, Song, Track, TrackId } from "../types.ts";
import { countIn, denser } from "./density.ts";
import { Dice, anySeed } from "./dice.ts";
import { planForm, tidy } from "./form.ts";
import type { SongLength } from "./form.ts";
import { FIGURES, PERC } from "./grooves.ts";
import { PROGRESSIONS, pace, pickProgression, readProgression, voiceAll } from "./harmony.ts";
import { inventChords, inventForm } from "./invent.ts";
import { nameSong } from "./names.ts";
import { MAKERS, harmonyOf, makeLayer } from "./parts.ts";
import type { Ctx } from "./parts.ts";
import { beat, syncopation } from "./rhythm.ts";
import { HAT_KITS, STYLES, stylesOf, weights } from "./styles.ts";
import type { Style } from "./styles.ts";
import { SCALES } from "./theory.ts";
import { VOICES, isShort, isSlow, kindOf } from "./voices.ts";

/** A chord before it is voiced. */
export type ChordShape = Pick<Chord, "deg" | "acc" | "q" | "bars">;

/** What someone asks for. Everything left out is decided by the seed. */
export interface Wish {
  genre?: Genre;
  style?: string;
  bpm?: number;
  root?: number;
  scale?: string;
  macros?: Partial<Macros>;
  /** Faster or slower than the style usually is, in steps. */
  pace?: number;
  /** Which kind of key it takes, when the scale itself does not matter. */
  minor?: boolean;
  /** Parts that must stay silent. */
  without?: TrackId[];
  /** Parts of the open song that a new one takes over. */
  keep?: TrackId[];
  /** Voices to use for a part. */
  sounds?: Partial<Record<TrackId, string>>;
  chords?: string;
  /** A style to take the chords from, when it is not the song's own: "jazzy techno". */
  harmony?: string;
  /** Chords and parts that are already written, by hand or by Claude. */
  shapes?: ChordShape[];
  parts?: Partial<Record<TrackId, Layer[]>>;
  form?: string;
  length?: SongLength;
  drift?: number;
  name?: string;
  prompt?: string;
}

export const MIDDLE: Macros = { energy: 0.5, mood: 0.5, density: 0.5, groove: 0.5, space: 0.5, grit: 0.5, weird: 0.5 };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Centred sliders mean "as the style wants it". Moving one bends the style that way. */
export function feelOf(style: Style, macros: Macros): Macros {
  return Object.fromEntries(Object.entries(style.feel).map(([k, v]) => [k, clamp01(v + (macros[k as keyof Macros] - 0.5) * 1.1)])) as unknown as Macros;
}

/** Keys whose low notes sit where a club system and a kick drum want them. */
const HOUSE_ROOTS: [number, number][] = [[9, 5], [5, 4], [7, 4], [2, 3], [0, 3], [4, 3], [10, 2], [11, 2], [6, 1], [8, 1]];
/** Low enough for the sub, high enough for a phone to play it. */
const BREAK_ROOTS: [number, number][] = [[5, 5], [4, 4], [7, 4], [6, 3], [9, 3], [2, 2], [10, 2], [0, 2]];
const ROOTS: Record<Genre, [number, number][]> = {
  techno: [[5, 5], [6, 3], [7, 4], [8, 2], [9, 5], [4, 4], [2, 2], [10, 1], [3, 1], [0, 1]],
  house: HOUSE_ROOTS,
  garage: HOUSE_ROOTS,
  lofi: [[0, 4], [2, 3], [3, 3], [5, 5], [7, 3], [8, 3], [9, 3], [10, 4]],
  ambient: [[0, 3], [2, 4], [4, 3], [5, 4], [7, 4], [9, 4], [10, 2], [3, 2], [8, 2]],
  jungle: BREAK_ROOTS,
  dnb: BREAK_ROOTS,
  trance: [[9, 5], [6, 4], [7, 3], [4, 4], [11, 3], [2, 3], [5, 2], [1, 1]],
  amapiano: HOUSE_ROOTS,
};

/** How often a happy or a sad song takes each scale, whatever its style prefers. */
const FEELING_SCALES = weights("major mixolydian*0.3 lydian*0.3 minor harmonic*0.35 dorian*0.35 phrygian*0.1");

function pickScale(style: Style, mood: number, dice: Dice, minor?: boolean): string {
  // The mood slider leans toward brighter or darker scales inside the style, and past it.
  let options = weights(style.scales);
  const push = Math.abs(mood - style.feel.mood);
  if (push > 0.18) for (const [id, s] of Object.entries(SCALES)) options[id] = (options[id] ?? 0) + Math.max(0, 1 - Math.abs(s.bright - mood) * 3.4) * push * 9;
  if (minor !== undefined) options = Object.fromEntries(Object.entries(FEELING_SCALES).filter(([id]) => SCALES[id].minor === minor).map(([id, w]) => [id, w + (options[id] ?? 0) * 0.05]));
  return dice.weigh(Object.entries(options).map(([id, w]) => [id, w * Math.exp(-(((SCALES[id].bright - mood) * 1.6) ** 2))] as const));
}

function makeChords(style: Style, root: number, scale: string, feel: Macros, dice: Dice, invent = false, wish: Pick<Wish, "chords" | "shapes"> = {}): Chord[] {
  const id = wish.chords && wish.chords in PROGRESSIONS ? (wish.chords as keyof typeof PROGRESSIONS) : pickProgression(dice, weights(style.chords), SCALES[scale].minor);
  let plans = wish.shapes?.length ? wish.shapes.map((s) => ({ ...s, acc: s.acc ?? 0 })) : readProgression(PROGRESSIONS[id]);
  // Chords that were asked for stay as they are.
  if (invent && !wish.shapes?.length && !wish.chords) plans = inventChords(plans, scale, dice.of("invent"));
  // Sevenths on the harmonic minor scale turn sour, plain triads do not.
  if (scale === "harmonic" || scale === "locrian") plans = plans.map((p) => ({ ...p, q: "7 9 11 add9".split(" ").includes(p.q) ? ("tri" as Quality) : p.q }));
  if (!wish.shapes?.length) {
    if (feel.density > 0.72 && dice.chance(0.4)) plans = pace(plans, 0.5);
    if (feel.density < 0.32 && dice.chance(0.4)) plans = pace(plans, 2);
  }
  const count = Math.max(2, Math.min(5, style.voices + (dice.chance(0.25) ? 1 : 0)));
  return voiceAll(root, scale, plans, { count, center: 62 + (feel.mood - 0.5) * 5, span: 13 + feel.space * 7 });
}

/** The settings that follow directly from the sliders, without writing any new notes. */
function settings(style: Style, macros: Macros, lean: number): Pick<Song, "swing" | "space" | "pump"> {
  const feel = feelOf(style, macros);
  const [straight, lazy] = style.swing, [depth, beats] = style.pump;
  return {
    pump: { depth: depth ? clamp01(depth + (macros.energy - 0.5) * 0.33) : 0, beats, tracks: ["bass", "keys", "lead", "air"] },
    swing: Math.round(clamp01(straight + (lazy - straight) * lean + (macros.groove - 0.5) * 0.34) * 100) / 100,
    space: { room: style.space.room * (0.7 + feel.space * 0.6), hall: style.space.hall * (0.7 + feel.space * 0.6), tone: style.space.tone * (0.75 + feel.mood * 0.5), shimmer: style.space.shimmer },
  };
}

const leanOf = (seed: number) => new Dice(seed, "song").of("swing").roll();

/** Moves the sliders without rewriting the parts, so it can follow a finger. */
export function tune(song: Song, macros: Macros): Song {
  const style = STYLES[song.style], lean = leanOf(song.seed);
  const was = settings(style, song.macros, lean), now = settings(style, macros, lean);
  // Only the difference counts, so whatever was set by hand in the mixer stays.
  const { room, hall, tone, shimmer } = song.space;
  return {
    ...song, macros,
    swing: Math.round(clamp01(song.swing + now.swing - was.swing) * 100) / 100,
    space: { room: (room * now.space.room) / was.space.room, hall: (hall * now.space.hall) / was.space.hall, tone: (tone * now.space.tone) / was.space.tone, shimmer },
    pump: { ...song.pump, depth: clamp01(song.pump.depth + now.pump.depth - was.pump.depth) },
  };
}

const emptyTrack = (seed: number): Track => ({ layers: [], seed, lock: false, mute: false, solo: false, level: 0, pan: 0, knobs: { ...NO_KNOBS } });

/** Later parts listen to earlier ones, so the order matters. */
const ORDER: TrackId[] = ["kick", "clap", "bass", "hats", "perc", "keys", "lead", "air"];

function context(song: Song, made: Ctx["made"], macros = song.macros): Ctx {
  const style = STYLES[song.style];
  return { style, feel: feelOf(style, macros), root: song.root, scale: song.scale, chords: song.chords, made, tried: { n: 0 }, invent: song.invented };
}

/** Writes one part, for certain sounds if there is a choice. */
function write(song: Song, ctx: Ctx, id: TrackId, seed: number, keep?: string[]): Layer[] {
  ctx.keep = keep?.length ? keep : undefined;
  const layers = MAKERS[id](ctx, new Dice(seed, id));
  ctx.keep = undefined;
  song.ideas += ctx.tried.n;
  ctx.tried.n = 0;
  return layers;
}

/** Writes a part from its own seed, with the sound that was asked for. */
const writeOwn = (song: Song, ctx: Ctx, id: TrackId, { seed, sound, kit }: Track): Layer[] => withKit(write(song, ctx, id, seed, sound ? [sound] : undefined), kit);

/** What sets a style apart from the others of its genre. */
function character(id: string): number[] {
  const { genre, feel } = STYLES[id], peers = stylesOf(genre);
  return (Object.keys(feel) as (keyof Macros)[]).map((k) => feel[k] - peers.reduce((sum, s) => sum + STYLES[s].feel[k], 0) / peers.length);
}
const apart = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0);
/**
 * The other style of a genre that is most like this one: calm house becomes calm ambient, and dark techno dark ambient.
 * Some styles leave a part out, and `id` asks for one that always has it.
 */
export const nearest = (from: string, genre: Genre, id?: TrackId): string =>
  stylesOf(genre).filter((s) => s !== from && (!id || !("none" in weights(STYLES[s][id])))).sort((a, b) => apart(character(a), character(from)) - apart(character(b), character(from)))[0];

/** Writes a part until `take` finds something in it. What the style itself does not have is borrowed from the nearest one that has it. */
function insist<T>(song: Song, ctx: Ctx, id: TrackId, seed: number, keep: string[] | undefined, take: (layers: Layer[]) => T | undefined, figure: Partial<Style> = {}): T | undefined {
  for (const style of [ctx.style, STYLES[nearest(song.style, song.genre, id)]].map((s) => ({ ...s, ...figure }))) for (let i = 0; i < 12; i++) {
    const found = take(write(song, { ...ctx, style }, id, seed + i * 7919, keep));
    if (found) return found;
  }
}

/** What a new song takes over from the one before. */
interface Kept {
  tracks: Partial<Record<TrackId, Track>>;
  chords?: Chord[];
}

export function compose(seed: number, wish: Wish = {}, kept: Kept = { tracks: {} }): Song {
  const dice = new Dice(seed, "song");
  const genre = wish.style ? STYLES[wish.style].genre : wish.genre ?? dice.pick(GENRES);
  const styleId = wish.style ?? dice.of("style").pick(stylesOf(genre));
  const style = STYLES[styleId];
  const macros: Macros = { ...MIDDLE, ...wish.macros };
  const feel = feelOf(style, macros);
  const [slow, fast] = style.bpm;
  const push = clamp01(0.5 + (feel.energy - style.feel.energy) * 0.9 + (dice.of("bpm").roll() - 0.5) * 0.9);
  const reach = 1 + Math.abs(macros.energy - 0.5) * 0.7;
  const mid = (slow + fast) / 2;
  const bpm = wish.bpm ?? Math.round((mid + (push - 0.5) * (fast - slow) * reach) * (1 + 0.08 * (wish.pace ?? 0)));
  const scale = wish.scale ?? pickScale(style, feel.mood, dice.of("scale"), wish.minor);
  const root = wish.root ?? dice.of("root").weigh(ROOTS[genre]);
  const song: Song = {
    v: 1, id: `s${seed.toString(36)}${Date.now().toString(36)}`, name: wish.name ?? nameSong(genre, dice.of("name")),
    genre, style: styleId, seed, macros, bpm, root, scale, ...settings(style, macros, leanOf(seed)), ideas: 0,
    chords: kept.chords ?? makeChords(STYLES[wish.harmony ?? styleId], root, scale, feel, dice.of("chords"), true, wish),
    tracks: Object.fromEntries(TRACKS.map((id) => [id, kept.tracks[id] ?? emptyTrack(dice.of(`track-${id}`).int(1, 999999))])) as Record<TrackId, Track>,
    sections: [], drift: wish.drift ?? 0.4,
    ...(wish.prompt ? { prompt: wish.prompt } : {}), invented: true, made: Date.now(),
  };
  const heard = (track: Track) => (track.mute ? [] : track.layers);
  // Kept parts are there from the start, so all the others are written around them.
  const ctx = context(song, Object.fromEntries(Object.entries(kept.tracks).map(([id, track]) => [id, heard(track)])));
  for (const id of ORDER) {
    if (kept.tracks[id]) continue;
    const given = wish.parts?.[id], track = song.tracks[id];
    if (wish.sounds?.[id]) track.sound = wish.sounds[id];
    track.layers = given ?? writeOwn(song, ctx, id, track);
    if (given) track.written = true;
    // An unwanted part is written but muted: one tap brings it in. The others do not wait for it.
    track.mute = !!wish.without?.includes(id);
    ctx.made[id] = heard(track);
  }
  const forms = weights(style.form);
  const form = wish.form ?? dice.of("form").weigh(Object.entries(forms));
  const plan = planForm(form, genre, dice.of("sections"), wish.length);
  song.sections = tidy(wish.form ? plan : inventForm(plan, dice.of("pace")), song.tracks);
  return song;
}

const copy = (song: Song): Song => ({ ...song, tracks: { ...song.tracks }, ideas: 0 });

const madeWithout = (song: Song, skip: TrackId): Ctx["made"] => Object.fromEntries(TRACKS.filter((id) => id !== skip).map((id) => [id, song.tracks[id].layers]));

/** True when two versions of a part sound the same. */
const alike = (a: Layer[], b: Layer[]) => a.length === b.length && a.every((l, i) => (["voice", "steps", "hits", "notes"] as const).every((k) => JSON.stringify(l[k]) === JSON.stringify(b[i][k])));

/** Sounds that swell in cannot play a rhythm. A quick one takes over. */
const quicken = (song: Song, id: TrackId) => (voice: string) =>
  (isSlow(voice) ? [...likes(song, id), ...Object.keys(VOICES)].find((v) => VOICES[v].track === id && VOICES[v].play === VOICES[voice].play && !isSlow(v)) ?? voice : voice);

/**
 * New notes, a new sound, or both, for one track, also the way another style would play it, or with a rhythm from FIGURES.
 * The very same song comes back when there is only one way to play it.
 */
export function reroll(song: Song, id: TrackId, what: "all" | "notes" | "sound" = "all", seed = anySeed(), { style = song.style, figure }: { style?: string; figure?: string } = {}): Song {
  const next = copy(song);
  const old = song.tracks[id];
  const ctx: Ctx = { ...context(next, madeWithout(song, id)), style: STYLES[style], feel: feelOf(STYLES[style], song.macros), exact: !!figure };
  let layers: Layer[];
  if (what === "sound") {
    // Swap every voice for one that plays the same way, so the notes still make sense.
    const dice = new Dice(seed, "sound");
    const fresh = write(next, ctx, id, seed);
    layers = old.layers.map((l, i) => {
      const { play, oct, label } = VOICES[l.voice];
      const offer = fresh[i]?.voice;
      const same = Object.keys(VOICES).filter((v) => VOICES[v].track === id && VOICES[v].play === play && VOICES[v].oct === oct && VOICES[v].label !== label && kindOf(l.voice) === kindOf(v));
      const voice = offer && offer !== l.voice && same.includes(offer) ? offer : same.length ? dice.pick(same) : l.voice;
      return { ...l, voice };
    });
  } else {
    const voices = old.layers.map((l) => l.voice), keep = what === "notes" && voices.length ? voices.map(figure ? quicken(song, id) : (v) => v) : undefined;
    // Nothing at all, or the same once more, would feel like a broken button.
    layers = insist(next, ctx, id, seed, keep, (found) => (found.length && !alike(found, old.layers) ? found : undefined), figure ? FIGURES[figure] : {}) ?? old.layers;
  }
  if (layers === old.layers) return song;
  const { sound, kit } = what === "notes" ? old : {};
  // The song's own style would play it differently, so a slider must not write it again.
  const written = style !== song.style || !!figure || (what === "sound" && old.written) || undefined;
  next.tracks[id] = { ...old, layers, seed, code: undefined, written, sound, kit };
  return next;
}

/** More sounds than this in one part are too much. */
export const MOST = 5;

/** Lays one more sound over a part, with a rhythm or a tune of its own. `alone` leaves out what was there. */
export function addSound(song: Song, voice: string, alone = false, seed = anySeed()): Song {
  const next = copy(song), id = VOICES[voice].track, old = song.tracks[id], hits = VOICES[voice].play === "hit", dice = new Dice(seed, "extra");
  // Congas and bells have grooves that were made for them. Any other drum plays what its own kind plays.
  const own = Object.values(PERC).filter((group) => group.some(([v]) => v === voice));
  const extra = own.length
    ? dice.pick(own).map(([v, pattern]) => makeLayer(v, dice, { steps: 16 * pattern.split("|").length, hits: beat(pattern) }))
    : insist(next, context(next, madeWithout(song, id)), id, seed, hits ? undefined : [voice], (layers) => {
      const like = layers.find((l) => l.voice === voice) ?? layers.find((l) => kindOf(l.voice) === kindOf(voice));
      return like && [revoice(like, voice)];
    }) ?? [];
  next.tracks[id] = { ...old, layers: alone ? extra : [...old.layers, ...extra], code: undefined, written: true };
  return next;
}

/** How far the notes of a part sit from the beat. */
const swayOf = (layers: Layer[]) => syncopation(layers.flatMap((l) => [...l.hits, ...l.notes].map((e) => e.s)));

/** Sounds that a style likes for a part, with those of its neighbour behind them. */
function likes(song: Song, id: TrackId): string[] {
  const listOf = (s: Style): Record<string, string> => ({ hats: Object.keys(weights(s.hatKit)).map((kit) => HAT_KITS[kit].closed).join(" "), keys: s.keySound, lead: s.leadSound, air: s.air });
  return [song.style, nearest(song.style, song.genre, id)].flatMap((style) => Object.keys(weights(listOf(STYLES[style])[id] ?? ""))).filter((v) => v in VOICES);
}

/** "Busier hats", "funkier bass", "weirder melody": the same sounds, and as much of the same idea as possible. */
export function bend(song: Song, id: TrackId, { density = 0, groove = 0, weird = 0 }: Partial<Macros>): Song {
  const next = copy(song), old = song.tracks[id], dice = new Dice(anySeed(), "bend"), keep = old.layers.map((l) => l.voice);
  let { layers } = old;
  if (groove || weird) {
    const { macros } = song, ctx = context(next, madeWithout(song, id), { ...macros, groove: clamp01(macros.groove + groove), weird: clamp01(macros.weird + weird) });
    let top = groove ? swayOf(layers) * Math.sign(groove) + 0.02 : 0;
    // Of many drafts, the one that leans most to the side that was asked for.
    const found = insist(next, ctx, id, dice.int(1, 999999), keep, (draft) => {
      if (!draft.length || alike(draft, layers)) return;
      if (!groove) return draft;
      const sway = swayOf(draft) * Math.sign(groove);
      if (sway > top) [layers, top] = [draft, sway];
    });
    if (found) layers = found;
    // A sound that is only held has no notes to be weird with. It takes another sound.
    else if (weird) return reroll(song, id, "sound");
    // New notes land between the beats, and those are the first to leave as well.
    if (groove && layers === old.layers && countIn(layers)) density += groove;
  }
  if (density) {
    const now = denser(id, layers, density, dice);
    // A pad that swells in cannot get busier by itself. Something that moves joins it.
    const extra = density > 0 && now === layers && keep.length < MOST && likes(song, id).filter((v) => !keep.includes(v)).sort((a, b) => Number(isSlow(a)) - Number(isSlow(b)))[0];
    if (extra) return addSound(song, extra);
    layers = now;
  }
  if (alike(layers, old.layers)) return song;
  next.tracks[id] = { ...old, layers, code: undefined, written: true };
  return next;
}

/** Puts another voice into a layer and keeps the notes. */
export const revoice = (layer: Layer, voice: string): Layer => (voice === layer.voice ? layer : { ...layer, voice, oct: VOICES[voice].oct ?? layer.oct });

/** Gives a part another main sound, or puts it in for `over`. Nothing changes when that sound cannot play what is there: a pad has no hits for a hi-hat. */
export function withSound(track: Track, voice: string, over?: (voice: string) => boolean): Track {
  const { play } = VOICES[voice], can = track.layers.filter((l) => VOICES[l.voice].play === play);
  const like = can.find((l) => over?.(l.voice)) ?? can.find((l) => kindOf(l.voice) === kindOf(voice)) ?? can[0];
  return like ? { ...track, layers: track.layers.map((l) => (l === like ? revoice(l, voice) : l)), sound: voice, mute: false, code: undefined } : track;
}

/** True when a sound can play the notes of a layer: one that swells in needs long ones, and one that is over at once needs a rhythm. */
const canPlay = (voice: string, { voice: old, notes }: Layer) => isSlow(voice) === isSlow(old) && (notes.length > 0 || !isShort(voice));

/** Makes a sound the main one of its part, or puts it in for `over`. It gets notes of its own when it cannot play the old ones, or when nothing is there that it could replace. */
export function useSound(song: Song, voice: string, over?: (voice: string) => boolean): Song {
  const id = VOICES[voice].track, old = song.tracks[id], track = withSound(old, voice, over);
  if (track === old) return addSound(song, voice, old.code === undefined && !old.layers.length);
  const at = track.layers.findIndex((l, i) => l !== old.layers[i]);
  if (at < 0 || canPlay(voice, old.layers[at])) return { ...song, tracks: { ...song.tracks, [id]: track } };
  const own = addSound(song, voice, true).tracks[id].layers;
  return { ...song, tracks: { ...song.tracks, [id]: { ...track, layers: track.layers.flatMap((l, i) => (i === at ? own : [l])), written: true } } };
}

/** Plays drums on one machine: "808" swaps each sound for its closest relative from the 808. */
export function withKit(layers: Layer[], kit?: string): Layer[] {
  if (!kit) return layers;
  const words = (voice: string) => VOICES[voice].label.toLowerCase().split(" ");
  return layers.map((l) => {
    const { track } = VOICES[l.voice], alike = (v: string) => words(v).filter((w) => words(l.voice).includes(w)).length;
    // Any 808 hat can stand in for a hat, but an 808 clave is no conga.
    const twins = Object.keys(VOICES).filter((v) => VOICES[v].track === track && words(v)[0] === kit && kindOf(v) === kindOf(l.voice) && (track !== "perc" || alike(v)));
    return twins.length ? revoice(l, twins.sort((a, b) => alike(b) - alike(a))[0]) : l;
  });
}

/** Parts that were made on purpose. Moving a slider must not wipe them out. */
const onPurpose = (track: Track) => track.lock || track.written || track.code !== undefined;

/** New chords. A bass or a melody that has to stay gets those that go best with it. */
function otherChords(song: Song, style: Style, feel: Macros): Chord[] {
  const { root, scale } = song, fixed = TRACKS.flatMap((id) => (onPurpose(song.tracks[id]) ? song.tracks[id].layers : []));
  const names = (chords: Chord[]) => chords.map((c) => c.notes.join()).join(" ");
  // The same ones once more would feel like a broken button.
  const drafts = Array.from({ length: 12 }, () => makeChords(style, root, scale, feel, new Dice(anySeed(), "chords"), song.invented)).filter((chords) => names(chords) !== names(song.chords));
  const fits = new Map(drafts.map((chords) => [chords, harmonyOf({ root, scale, chords }, fixed)]));
  return drafts.sort((a, b) => (fits.get(b) as number) - (fits.get(a) as number))[0] ?? song.chords;
}

/** Rewrites every other part from its own seed, after a slider or the harmony changed. `harmony` is a style that new chords come from. */
export function refit(song: Song, change: Partial<Pick<Song, "macros" | "genre" | "style" | "root" | "scale" | "chords">>, harmony?: string): Song {
  const next = { ...copy(change.macros ? tune(song, change.macros) : song), ...change };
  const style = STYLES[next.style];
  const feel = feelOf(style, next.macros);
  if (harmony) next.chords = otherChords(next, STYLES[harmony], feel);
  const made: Ctx["made"] = {};
  for (const id of ORDER) if (onPurpose(next.tracks[id])) made[id] = next.tracks[id].layers;
  const ctx = context(next, made);
  for (const id of ORDER) {
    const track = next.tracks[id];
    if (onPurpose(track)) continue;
    const layers = writeOwn(next, ctx, id, track);
    ctx.made[id] = layers;
    next.tracks[id] = { ...track, layers };
  }
  if (change.style) Object.assign(next, settings(style, next.macros, leanOf(next.seed)));
  return next;
}

/** The song in another style, at a tempo that suits it. Another genre has another shape, too. */
export function restyle(song: Song, style: string, macros = song.macros, length: SongLength = "normal"): Song {
  const { genre, bpm: [slow, fast] } = STYLES[style];
  const next = refit(song, { style, genre, macros });
  if (next.bpm < slow || next.bpm > fast) next.bpm = Math.round((slow + fast) / 2);
  return genre === song.genre ? next : reshape(next, undefined, length);
}

/** The parts that a new song takes over: the locked ones, and those the wish names. A part that the wish brings along takes their place. */
export const staying = (song: Song, wish: Wish): TrackId[] => TRACKS.filter((id) => (song.tracks[id].lock || wish.keep?.includes(id)) && !wish.parts?.[id]);

/** True for parts that are bound to a key. Typed code could play anything. */
const isTuned = (track: Track) => track.code !== undefined || track.layers.some((l) => ["note", "chord"].includes(VOICES[l.voice].play));

/** A new song. Locked parts of the old one stay, and everything else is written around them. */
export function remake(old: Song | null, seed: number, wish: Wish): Song {
  const ids = old ? staying(old, wish) : [];
  if (!old || !ids.length) return compose(seed, wish);
  const parts = ids.map((id) => old.tracks[id]);
  const tracks = Object.fromEntries(parts.map((part, i) => {
    const id = ids[i], sound = wish.sounds?.[id], track: Track = { ...part, solo: false, written: part.lock ? part.written : true };
    return [id, wish.without?.includes(id) ? { ...track, mute: true } : sound && track.code === undefined ? withSound(track, sound) : track];
  }));
  const bpm = wish.bpm ?? old.bpm;
  // Drums go with any harmony. Notes stay with their own chords, and move along when the wish names a key.
  if (!parts.some(isTuned)) return compose(seed, { ...wish, bpm }, { tracks });
  const { root, scale, chords } = wish.root === undefined && !wish.scale ? old : transpose(old, wish.root ?? old.root, wish.scale);
  const song = compose(seed, { ...wish, bpm, root, scale }, { tracks, chords: wish.shapes ? undefined : chords });
  return parts.some((part) => part.code !== undefined) ? { ...song, extra: old.extra } : song;
}

/** Another arrangement for the same parts. */
export function reshape(song: Song, form: string | undefined, length: SongLength, seed = anySeed()): Song {
  const dice = new Dice(seed, "form");
  return { ...song, sections: tidy(planForm(form ?? dice.weigh(Object.entries(weights(STYLES[song.style].form))), song.genre, dice, length), song.tracks) };
}

function voiced(song: Song, shapes: ChordShape[], root: number, scale: string): Chord[] {
  const count = Math.max(...song.chords.map((c) => c.notes.length));
  const mean = song.chords.flatMap((c) => c.notes).reduce((a, b, _, all) => a + b / all.length, 0);
  return voiceAll(root, scale, shapes.map(({ deg, acc, q, bars }) => ({ deg, acc: acc ?? 0, q, bars })), { count, center: mean, span: 16 });
}

/** Moves the song to another key. Notes are stored as scale steps, so only the chords need new names. */
export function transpose(song: Song, root: number, scale = song.scale): Song {
  if (root === song.root && scale === song.scale) return song;
  // The chord on the last step is a warm one in a minor key and a sour one in a major key, where the fifth does its job.
  const sour = SCALES[song.scale].minor && !SCALES[scale].minor, shapes = song.chords.map((c) => (sour && c.deg % 7 === 6 && !c.acc ? { ...c, deg: c.deg - 2 } : c));
  return { ...song, root, scale, chords: voiced(song, shapes, root, scale) };
}

/** Other chords. The parts that are not locked are written again to go with them. */
export const setChords = (song: Song, shapes: ChordShape[]): Song => refit(song, { chords: voiced(song, shapes, song.root, song.scale) });

/** Small changes to what is there: a few hits move, a few notes bend. */
export function vary(song: Song, id: TrackId, amount = 0.25): Song {
  const dice = new Dice(anySeed());
  const track = song.tracks[id];
  const layers = track.layers.map((l): Layer => {
    const taken = new Set(l.hits.map((h) => h.s));
    const hits = l.hits.flatMap((h) => {
      if (id === "kick" && h.s % 4 === 0) return [h];
      if (dice.chance(amount * 0.35)) return [];
      if (dice.chance(amount * 0.5)) {
        const s = (h.s + dice.pick([-1, 1, 2]) + l.steps) % l.steps;
        if (!taken.has(s)) return [{ ...h, s }];
      }
      return [{ ...h, v: Math.max(0.1, Math.min(1, h.v + dice.between(-0.12, 0.12) * amount * 3)) }];
    });
    if (l.hits.length) for (let i = 0; i < 2; i++) if (dice.chance(amount)) {
      const s = dice.int(0, l.steps - 1);
      if (!hits.some((h) => h.s === s)) hits.push({ s, v: dice.between(0.25, 0.6) });
    }
    const notes = l.notes.map((n) => (VOICES[l.voice].play === "note" && n.s > 0 && dice.chance(amount) ? { ...n, p: n.p + dice.pick([-2, -1, 1, 2, 3]) } : n));
    return { ...l, hits: hits.sort((a, b) => a.s - b.s), notes };
  });
  return { ...song, tracks: { ...song.tracks, [id]: { ...track, layers, code: undefined } } };
}
