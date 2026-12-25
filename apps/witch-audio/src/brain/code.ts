// Turns a song into Strudel code. What you hear is this code, nothing is hidden behind it.
import { TRACKS, trackIndex } from "../types.ts";
import type { Chord, Knobs, Layer, Note, Song, Track, TrackId } from "../types.ts";
import { loop, num, values } from "./notation.ts";
import { STYLES } from "./styles.ts";
import type { Token } from "./notation.ts";
import { SCALES, keyName, pitchName, rootName, stepToMidi } from "./theory.ts";
import { CHORD_OCT, VOICES, isSlow, levelOf } from "./voices.ts";
import type { Fx, Sweep, Val, Voice } from "./voices.ts";

const isSweep = (v: Val): v is Sweep => typeof v === "object";
const scaled = (v: Val, k: number): Val => (isSweep(v) ? { ...v, lo: v.lo * k, hi: v.hi * k } : typeof v === "number" ? v * k : v);
const lin = (db: number) => 10 ** (db / 20);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function printVal(v: Val): string {
  if (typeof v === "string") return v;
  if (typeof v === "number") return num(v);
  const body = `${v.wave}.range(${num(v.lo)},${num(v.hi)})`;
  return v.bars === 1 ? (v.wave === "rand" ? body : `${body}.segment(16)`) : `${body}.slow(${v.bars})`;
}

/** Applies the sliders and the track's knobs to a voice's settings. */
function shape(song: Song, voice: Voice, knobs: Knobs, own: Layer["fx"]): { fx: Fx; trim: number } {
  const { macros } = song;
  const fx: Fx = { ...voice.fx, ...own };
  const pitched = voice.play !== "hit";
  // Centred sliders leave the sound as designed. More energy means punchier drums, wider filter
  // sweeps and harder starts. Less means rounder drums and notes that fade in.
  const push = macros.energy - 0.5;
  let trim = pitched ? 1 : 1 + push * 0.5;
  if (fx.lpenv !== undefined) fx.lpenv = scaled(fx.lpenv, 1 + push * 0.9);
  if (push < -0.02 && (voice.play === "note" || voice.play === "chord")) fx.attack = Number(fx.attack ?? 0.001) - push * 0.06;

  const bright = 2 ** (knobs.tone * 2.2 + (pitched ? (macros.mood - 0.5) * 1.6 : Math.min(0, push) * 1.2));
  if (fx.lpf !== undefined) fx.lpf = clampHz(scaled(fx.lpf, bright));
  else if (bright < 0.97) fx.lpf = clampHz(14000 * bright ** 2.6);
  if (knobs.tone > 0.02) fx.hpf = clampHz(scaled(fx.hpf ?? 60, 2 ** (knobs.tone * 2.4)));

  if (Math.abs(knobs.length) > 0.02) {
    const k = 2 ** (knobs.length * 1.6);
    for (const key of ["decay", "lpdecay", "fmdecay", "release"]) if (fx[key] !== undefined) fx[key] = scaled(fx[key], k);
    if (voice.play === "hit" && fx.decay === undefined && knobs.length < 0) fx.decay = 0.42 * 2 ** (knobs.length * 3.4);
    if (voice.play !== "hit" && fx.decay === undefined) fx.clip = clamp(k, 0.15, 2);
  }

  if (macros.grit < 0.5 && fx.distort !== undefined) fx.distort = scaled(fx.distort, 0.4 + macros.grit * 1.2);
  const drive = knobs.drive * 2 + (pitched && voice.play !== "bed" ? Math.max(0, macros.grit - 0.5) * 1.6 : 0) + (voice.track === "kick" ? Math.max(0, push) * 1.1 : 0);
  if (drive > 0.02) {
    fx.distort = Number(fx.distort ?? 0) + drive;
    trim /= 1 + drive * 0.55;
  }

  const wet = 0.35 + 1.3 * macros.space;
  const send = (base: number, knob: number, top: number) => clamp(knob < 0 ? base * (1 + knob) : base + knob * (top - base), 0, 1);
  const room = send(Number(fx.room ?? 0) * wet, knobs.room, 0.9);
  const echo = send(Number(fx.delay ?? 0) * wet, knobs.echo, 0.75);
  for (const key of ["room", "roomsize", "delay", "delaysync", "delayfeedback"]) {
    const v = fx[key];
    delete fx[key];
    if (key === "room" && room > 0.01) fx.room = room;
    if (key === "roomsize" && room > 0.01 && v !== undefined) fx.roomsize = v;
    if (key === "delay" && echo > 0.01) fx.delay = echo;
    if (key === "delaysync" && echo > 0.01) fx.delaysync = v ?? "3/16";
    if (key === "delayfeedback" && echo > 0.01) fx.delayfeedback = v ?? 0.5;
  }
  return { fx, trim };
}

const clampHz = (v: Val): Val => (isSweep(v) ? { ...v, lo: clamp(v.lo, 40, 18000), hi: clamp(v.hi, 60, 18000) } : clamp(Number(v), 40, 18000));

/** Moves a chord by octaves so it sits around `center`. */
export function place(notes: number[], center: number): number[] {
  const mean = notes.reduce((a, b) => a + b, 0) / notes.length;
  const shift = 12 * Math.round((center - mean) / 12);
  return notes.map((n) => n + shift);
}

/** The notes of a chord as a voice plays them. The air stays thin: only the top three. */
export function voiced(chord: Chord, voice: Voice, oct: number): number[] {
  const notes = place(chord.notes, (voice.center ?? 62) + 12 * (oct - CHORD_OCT));
  return voice.track === "air" ? notes.slice(-3) : notes;
}

function chordLoop(song: Song, voice: Voice, oct: number): string {
  const cells: { text: string; bars: number }[] = [];
  for (const c of song.chords) {
    const text = `[${voiced(c, voice, oct).map((midi) => pitchName(midi, song.root, song.scale).toLowerCase()).join(",")}]`;
    const last = cells[cells.length - 1];
    if (last && last.text === text) last.bars += c.bars;
    else cells.push({ text, bars: c.bars });
  }
  if (cells.length === 1) return cells[0].text.slice(1, -1);
  return `<${cells.map((c) => (c.bars === 1 ? c.text : `${c.text}@${c.bars}`)).join(" ")}>`;
}

/** Sorts notes into lines of one note at a time, so that notes can sound together. */
function apart(notes: Note[]): Note[][] {
  const lines: Note[][] = [[]];
  for (const n of [...notes].sort((a, b) => a.s - b.s)) {
    const free = lines.find((l) => !l.length || l[l.length - 1].s + l[l.length - 1].d <= n.s);
    if (free) free.push(n);
    else lines.push([n]);
  }
  return lines;
}

/** One loudness per step. Notes that start together share the strongest. */
const gains = (list: { s: number; v: number }[]): Token[] => [...list].sort((a, b) => a.v - b.v).map((h) => ({ s: h.s, d: 1, text: num(h.v, 2) }));

function head(song: Song, voice: Voice, layer: Layer): string[] {
  const { steps } = layer;
  if (voice.play === "bed") return [`s("${voice.s}")`, `.slow(${Math.max(1, steps / 16)})`];
  if (voice.play === "chord") {
    const base = `note("${chordLoop(song, voice, layer.oct)}")`;
    const held = layer.notes.length === 0;
    const struct = loop(layer.notes.map((n) => ({ s: n.s, d: n.d, text: "x" })), steps, true);
    return [base, ...(held ? [] : [`.struct("${struct}")`]), `.s("${voice.s}")`, ...(held ? [] : [`.gain(${values(gains(layer.notes), steps)})`])];
  }
  if (voice.play === "note") {
    const lines = apart(layer.notes);
    const text = (p: number, a = 0) => `${p}${a > 0 ? "#".repeat(a) : "b".repeat(-a)}`;
    const out = [
      `n("${lines.map((l) => loop(l.map((n) => ({ s: n.s, d: n.d, text: text(n.p, n.a) })), steps, true)).join(", ")}")`,
      `.scale("${rootName(song.root, song.scale).toLowerCase()}${layer.oct}:${SCALES[song.scale].code}")`,
      `.s("${voice.s}")`,
      `.gain(${values(gains(layer.notes), steps)})`,
    ];
    if (voice.glide) {
      const midi = (n: Note) => stepToMidi(song.root, song.scale, layer.oct, n.p, n.a);
      const each = (fn: (n: Note, before: Note | undefined, after: Note) => string) =>
        lines.flatMap((l) => l.map((n, i) => ({ s: n.s, d: 1, text: fn(n, l[i - 1], l[(i + 1) % l.length]) })));
      const slides = each((n, before) => String(n.g && before ? midi(before) - midi(n) : 0));
      out.push(`.clip(${values(each((_, __, after) => (after.g ? "1.05" : ".6")), steps)})`);
      if (slides.some((x) => x.text !== "0")) out.push(`.penv(${values(slides, steps)})`, ".pdecay(.07)");
    }
    return out;
  }
  const name = voice.s;
  return [
    `s("${loop(layer.hits.map((h) => ({ s: h.s, d: 1, text: h.r && h.r > 1 ? `${name}*${h.r}` : name })), steps)}")`,
    ...(voice.bank ? [`.bank("${voice.bank}")`] : []),
    ...(voice.n ? [`.n(${voice.n})`] : []),
    `.gain(${values(gains(layer.hits), steps)})`,
  ];
}

/** The kick is tuned to the key, percussion gets a slightly different tuning and place each time. */
function character(song: Song, voice: Voice, layer: Layer): string[] {
  const out: string[] = [];
  if (voice.track === "kick" && voice.bank) {
    const semis = ((song.root - 9 + 18) % 12) - 6;
    const speed = 2 ** ((Math.abs(semis) <= 4 ? semis : semis - 7 * Math.sign(semis)) / 24);
    if (Math.abs(speed - 1) > 0.012) out.push(`.speed(${num(speed)})`);
  }
  if (voice.track === "perc" && voice.fx.note === undefined) {
    const speed = 2 ** (((layer.vary[1] ?? 0.5) - 0.5) * 0.5);
    if (Math.abs(speed - 1) > 0.02) out.push(`.speed(${num(speed)})`);
  }
  if ((voice.track === "perc" || (voice.track === "hats" && layer.vary[0] > 0.7)) && voice.fx.pan === undefined) out.push(`.pan(${num(0.5 + ((layer.vary[0] ?? 0.5) - 0.5) * 0.66, 2)})`);
  return out;
}

/** Packs calls into lines that fit a phone. */
function wrap(parts: string[], indent: string, width = 46): string {
  const lines: string[] = [];
  let now = "";
  for (const p of parts) {
    if (now && now.length + p.length > width) {
      lines.push(now);
      now = indent + p;
    } else now += p;
  }
  lines.push(now);
  return lines.join("\n");
}

function layerParts(song: Song, track: Track, layer: Layer): string[] {
  const voice = VOICES[layer.voice];
  const { fx, trim } = shape(song, voice, track.knobs, layer.fx);
  // A sound that swells in would be over before it can be heard when all its notes are short.
  const longest = Math.max(0, ...layer.notes.map((n) => n.d)) * (15 / song.bpm);
  if (longest && isSlow(layer.voice)) fx.attack = Math.min(Number(fx.attack), longest / 2);
  const level = lin((levelOf(layer.voice)) + (STYLES[song.style]?.mix?.[voice.track] ?? 0)) * layer.level * trim;
  return [
    ...head(song, voice, layer),
    ...character(song, voice, layer),
    ...Object.entries(fx).map(([k, v]) => (typeof v === "string" && k === "ftype" ? `.ftype("${v}")` : `.${k}(${printVal(v)})`)),
    `.postgain(${num(level)})`,
  ];
}

function pumpParts(song: Song): string[] {
  const { pump } = song;
  const orbits = pump.tracks.map((t) => trackIndex(t) + 1);
  if (!orbits.length || pump.depth < 0.03) return [];
  return [`.duckorbit("${orbits.join(":")}")`, `.duckattack(${num((pump.beats * 60) / song.bpm)})`, `.duckdepth(${num(pump.depth, 2)})`];
}

/** The layers of a track that have something to play. */
export const liveLayers = (track: Track) => track.layers.filter((l) => l.on && (l.hits.length || l.notes.length || VOICES[l.voice].play === "bed" || VOICES[l.voice].play === "chord"));

/** What belongs to the whole track: the pump on the kick, and the mixer channel. */
const tailParts = (song: Song, id: TrackId) => [...(id === "kick" ? pumpParts(song) : []), `.orbit(${trackIndex(id) + 1})`];

/** Strudel code of one layer on its own, as the engine plays it. */
export const layerCode = (song: Song, id: TrackId, layer: Layer) => wrap([...layerParts(song, song.tracks[id], layer), ...tailParts(song, id)], "  ");

/** Strudel code of one track, without its label. Empty when the track has nothing to play. */
export function trackCode(song: Song, id: TrackId): string {
  const track = song.tracks[id];
  if (track.code !== undefined) return track.code;
  const live = liveLayers(track);
  if (!live.length) return "";
  if (live.length === 1) return layerCode(song, id, live[0]);
  const body = live.map((l) => `  ${wrap(layerParts(song, track, l), "    ")}`).join(",\n");
  return `stack(\n${body}\n)${tailParts(song, id).join("")}`;
}

/** Lines that apply to every track. */
export const sharedCode = (song: Song) => (song.swing > 0.015 ? `all(x => x.swingBy(${num(song.swing, 2)}, 8))` : "");

export const tempoCode = (song: Song) => `setcpm(${num(song.bpm, 4)}/4)`;

/** A runnable program for one track, or for one of its layers. */
export function trackProgram(song: Song, id: TrackId, layer?: Layer): string {
  const body = layer ? layerCode(song, id, layer) : trackCode(song, id);
  if (!body.trim()) return "";
  return [song.extra, `${id}: ${body}`, sharedCode(song)].filter(Boolean).join("\n");
}

/** A muted part gets an underscore, which is how Strudel mutes. */
export const songLabel = (song: Song, id: TrackId) => `${song.tracks[id].mute ? "_" : ""}${id}: `;

/** Puts statements below each other. A line that starts like these would go on with the one before, so that one gets a semicolon. */
export const inLines = (parts: string[], gap = "\n") => parts.map((s, i) => (/^[[(`+\-/]/.test(parts[i + 1] ?? "") ? `${s};` : s)).join(gap);

/** The whole song as one readable program. */
export function songCode(song: Song): string {
  const parts = [`// ${song.name}\n// ${song.genre} · ${keyName(song.root, song.scale)} · seed ${song.seed}\n${tempoCode(song)}`];
  if (song.extra) parts.push(song.extra);
  for (const id of TRACKS) {
    const body = trackCode(song, id);
    if (body.trim()) parts.push(`${songLabel(song, id)}${body}`);
  }
  const shared = sharedCode(song);
  if (shared) parts.push(shared);
  return `${inLines(parts, "\n\n")}\n`;
}
