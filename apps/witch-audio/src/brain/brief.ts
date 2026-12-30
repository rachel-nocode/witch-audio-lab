// What Claude is told when a wish goes beyond the built-in reader, and how its answer is
// checked. Only things this app knows get through, so a strange answer can never break a song.
import { TRACKS } from "../types.ts";
import type { Layer, MacroId, Quality, Song, TrackId } from "../types.ts";
import type { ChordShape, Wish } from "./compose.ts";
import { Dice } from "./dice.ts";
import { FORMS } from "./form.ts";
import { makeLayer } from "./parts.ts";
import { KNOBS } from "./tasks.ts";
import type { Task } from "./tasks.ts";
import { STYLES, styleTitle } from "./styles.ts";
import { SCALES, keyName } from "./theory.ts";
import { VOICES, voicesFor } from "./voices.ts";
import type { Reading } from "./wish.ts";

const QUALITIES: Quality[] = ["tri", "7", "9", "11", "sus2", "sus4", "add9", "5", "6"];
const LONGEST = 64;

const layerNow = (l: Layer) => {
  const notes = l.notes.slice(0, 24).map((n) => [n.s, n.d, n.p]), hits = l.hits.slice(0, 24).map((x) => x.s);
  return `${l.voice}, ${l.steps} steps${notes.length ? `, notes ${JSON.stringify(notes)}` : hits.length ? `, hits ${JSON.stringify(hits)}` : ""}`;
};

function partNow(song: Song, id: TrackId): string {
  const { layers, code, lock } = song.tracks[id];
  const now = code === undefined ? layers.map(layerNow).join("; ") : code && `typed in Strudel: ${code.slice(0, 600)}`;
  return `${id}${lock ? " (locked)" : ""}: ${now || "silent"}`;
}

/** The whole task in one message. */
export function briefFor(text: string, song: Song): string {
  const voices = TRACKS.map((id) => `${id}: ${voicesFor(id).map((v) => `${v}=${VOICES[v].label} (${VOICES[v].play})`).join(", ")}`).join("\n");
  return `You compose for a phone music app that makes techno, house, UK garage, jungle, drum and bass, trance, amapiano, lofi and ambient. Someone typed a wish. Answer with one JSON object and nothing else.

WISH: ${JSON.stringify(text)}

THE SONG THAT IS OPEN
${styleTitle(song.style)}, ${song.bpm} BPM, ${keyName(song.root, song.scale)}, chords ${song.chords.map((c) => `${c.name} (${c.bars} bars)`).join(", ")}
sliders ${JSON.stringify(song.macros)}
${TRACKS.map((id) => partNow(song, id)).join("\n")}
A locked part stays as it is, also in a new song. Write it or change its sound only when the wish asks for that very part. Next to a locked part with notes, leave out chords, so that it still fits.

FIELDS, all optional except mode and say
mode: "new" for a different song, "change" to keep this one and alter it
say: one short plain sentence about what you did, no jargon
name: a two-word title, only with mode new
style: one of ${Object.entries(STYLES).map(([id, s]) => `${id} (${styleTitle(id)}: ${s.blurb})`).join("; ")}
bpm: 40 to 200
key: 0 to 11, where 0 is C
scale: one of ${Object.keys(SCALES).join(", ")}
sliders: {energy, mood, density, groove, space, grit, weird}, each 0 to 1. 0.5 is what the style wants. Low mood is dark.
without: parts to leave silent
keep: parts of the open song that a new one takes over, or that a change must not touch
with: parts that should be heard, in case they are silent now
sounds: {part: sound id} to swap the main sound of a part
add: sound ids to lay over what a part plays, such as a piano over pads
turn: {part: {level, tone, length, drive, room, echo, pan}} to move the fader of a part by up to 12 dB and its knobs by up to 1. Minus is quieter, darker, shorter, cleaner, drier, further left.
chords: up to 8 of [scale step 0 to 6, quality, bars], quality one of ${QUALITIES.join(" ")}, bars 0.5 to 8
length: "short", "normal" or "long"
form: one of ${Object.keys(FORMS).join(", ")}
parts: {part: [{sound, steps, notes or hits}]} to write a part yourself. Do this when the wish asks for a certain melody, rhythm or feeling the styles cannot give. Leave out every part that needs no change.
  steps: loop length in sixteenth notes, 16 is one bar, ${LONGEST} at most
  hits: for (hit) sounds, a list of [step, loudness 0 to 1]
  notes: for (note) sounds, a list of [step, length in whole steps, pitch, loudness 0 to 1]. Pitch counts scale steps from the key note: 0 is the key note, 7 is one octave up, -3 is below. For (chord) sounds pitch is ignored and each note strikes the current chord.
  (bed) sounds are textures and need no notes.

SOUNDS
${voices}

Write music that a good producer would keep: a clear motif, rests, repetition with one small change, and room for the kick.`;
}

const number = (x: unknown, lo: number, hi: number): number | undefined => {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : undefined;
};
/** For things that go round, such as keys: one past the last is the first again. */
const wrapped = (x: unknown, size: number) => { const n = number(x, -99, 99); return n === undefined ? undefined : ((Math.round(n) % size) + size) % size; };
const word = (x: unknown, allowed: readonly string[]) => (typeof x === "string" && allowed.includes(x) ? x : undefined);
const line = (x: unknown, most: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, most) : "");
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const map = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

function readLayer(id: TrackId, raw: unknown, dice: Dice): Layer | null {
  const { sound, steps: wanted, notes, hits } = map(raw);
  const voice = word(sound, voicesFor(id));
  if (!voice) return null;
  const { play } = VOICES[voice], steps = Math.round(number(wanted, 1, LONGEST) ?? 16);
  const step = (x: unknown) => { const s = number(x, 0, 999); return s === undefined || s >= steps ? undefined : Math.floor(s); };
  const layer = makeLayer(voice, dice, { steps });
  if (play === "hit") {
    const taken = new Set<number>();
    for (const h of list(hits)) {
      const [at, v] = Array.isArray(h) ? h : [h], s = step(at);
      if (s === undefined || taken.has(s)) continue;
      taken.add(s);
      layer.hits.push({ s, v: number(v, 0.1, 1) ?? 0.8 });
    }
    layer.hits.sort((a, b) => a.s - b.s);
    return layer.hits.length ? layer : null;
  }
  if (play === "bed") return layer;
  for (const n of list(notes).slice(0, 160)) {
    const [at, d, p, v] = list(n), s = step(at);
    if (s === undefined) continue;
    layer.notes.push({ s, d: Math.min(steps - s, Math.max(1, Math.round(number(d, 0, LONGEST) ?? 1))), p: play === "chord" ? 0 : Math.round(number(p, -14, 24) ?? 0), v: number(v, 0.1, 1) ?? 0.8 });
  }
  layer.notes.sort((a, b) => a.s - b.s || a.p - b.p);
  // A chord sound without notes holds the chord, which is a fair answer. A silent melody is not.
  return layer.notes.length || play === "chord" ? layer : null;
}

/** Turns the answer into the same shape the built-in reader makes. Returns null when nothing in it is usable. */
export function readAnswer(raw: unknown, song: Song, prompt: string): (Reading & { say: string }) | null {
  const a = map(raw), isNew = a.mode === "new", dice = new Dice(Date.now());
  const wish: Wish = { prompt };
  const style = word(a.style, Object.keys(STYLES));
  if (style) Object.assign(wish, { style, genre: STYLES[style].genre });
  const bpm = number(a.bpm, 40, 200), key = wrapped(a.key, 12), scale = word(a.scale, Object.keys(SCALES));
  if (bpm) wish.bpm = Math.round(bpm * 10) / 10;
  if (key !== undefined) wish.root = key;
  if (scale) wish.scale = scale;
  const macros = Object.fromEntries(Object.entries(map(a.sliders)).flatMap(([k, v]) => { const n = number(v, 0, 1); return k in song.macros && n !== undefined ? [[k, n]] : []; }));
  if (Object.keys(macros).length) wish.macros = macros;
  const ids = (x: unknown) => list(x).flatMap((y) => word(y, TRACKS) ?? []) as TrackId[];
  const without = ids(a.without), keep = ids(a.keep);
  if (without.length) wish.without = without;
  if (keep.length) wish.keep = keep;
  const sounds = Object.fromEntries(TRACKS.flatMap((id) => { const v = word(map(a.sounds)[id], voicesFor(id)); return v ? [[id, v]] : []; }));
  if (Object.keys(sounds).length) wish.sounds = sounds;
  const shapes = list(a.chords).slice(0, 8).flatMap((c): ChordShape[] => {
    const [step, q, bars] = list(c), deg = wrapped(step, 7), quality = word(String(q), QUALITIES);
    return deg === undefined || !quality ? [] : [{ deg, q: quality as Quality, bars: Math.round((number(bars, 0.5, 8) ?? 2) * 2) / 2 }];
  });
  if (shapes.length) wish.shapes = shapes;
  const parts = Object.fromEntries(TRACKS.flatMap((id) => {
    if (without.includes(id)) return [];
    const layers = [map(a.parts)[id]].flat().slice(0, 4).flatMap((l) => readLayer(id, l, dice) ?? []);
    return layers.length ? [[id, layers]] : [];
  }));
  if (Object.keys(parts).length) wish.parts = parts;
  const length = word(a.length, ["short", "normal", "long"]), form = word(a.form, Object.keys(FORMS));
  if (length) wish.length = length as Wish["length"];
  if (form) wish.form = form;
  const name = line(a.name, 32);
  if (isNew && name) wish.name = name;
  const tasks: Task[] = [
    ...ids(a.with).map((id): Task => ({ do: "show", id })),
    ...list(a.add).slice(0, 4).flatMap((x): Task[] => { const voice = word(x, Object.keys(VOICES)); return voice ? [{ do: "add", voice }] : []; }),
    ...TRACKS.flatMap((id) => KNOBS.flatMap((knob): Task[] => { const most = knob === "level" ? 12 : 1, by = number(map(map(a.turn)[id])[knob], -most, most); return by ? [{ do: "turn", id, knob, by }] : []; })),
  ];
  if (Object.keys(wish).length < 2 && !tasks.length) return null;
  const nudge = Object.fromEntries(Object.entries(macros).map(([k, v]) => [k, (v as number) - song.macros[k as MacroId]]));
  return { wish, nudge, push: 0, tasks, isNew, heard: [], missed: [], say: line(a.say, 160) };
}
