// The pictures behind the glass. Some are instruments, some are scenery, and the music draws them all.
import type { Dice } from "../brain/dice.ts";
import { trackCode } from "../brain/code.ts";
import { styleTitle } from "../brain/styles.ts";
import { SCALES, keyName, notesIn, pitchName } from "../brain/theory.ts";
import { TRACKS, songBars } from "../types.ts";
import { GENRES } from "../types.ts";
import type { Song, TrackId } from "../types.ts";
import { mix } from "../ui/palettes.ts";
import type { Rgb } from "../ui/palettes.ts";
import { TRACK_NAMES, sectionName, sectionShort } from "../ui/words.ts";
import { vary } from "../brain/vary.ts";
import type { Vary } from "../brain/vary.ts";
import type { Item } from "../engine/conductor.ts";
import { CHOPS, CORDS, JUMPS, OPEN, PLUCKS } from "../engine/touches.ts";
import type { Play } from "../engine/touches.ts";
import { BANDS, PAST, WAVE, feed } from "./feed.ts";
import type { Mark } from "./feed.ts";
import { HEAT, cords } from "./pads.ts";
import type { PadId } from "./pads.ts";
import type { Field, Pen, Rect } from "./pen.ts";
import type { View } from "./views.ts";

export interface Colors {
  ground: Rgb;
  ink: Rgb;
  deep: Rgb;
  main: Rgb;
  light: Rgb;
  dim: Rgb;
  grey: Rgb;
  hot: Rgb;
  warm: Rgb;
  /** One colour per track. */
  part: Rgb[];
}

/** The finger that plays the picture. After it has left it stays where it was and fades. */
export interface Finger {
  /** Where it is in the picture, in pixels. */
  x: number;
  y: number;
  /** The same as a share of the pad, from left to right and from the bottom to the top. */
  u: number;
  v: number;
  /** How much it counts, 0..1. It comes and goes softly. */
  on: number;
  /** It is there right now, or its effect is held. */
  held: boolean;
  /** Sixteenths since the start when it came down. */
  step: number;
  /** What it does to the music. */
  play: Play;
}

export interface Scene {
  pen: Pen;
  w: number;
  h: number;
  c: Colors;
  /** Size of small text here. */
  u: number;
  /** The part that no reading covers. Scenery goes on behind the readings, but keeps what matters in here. */
  room: Rect;
  /** Nothing floats on top right now, so the picture may name things itself. */
  bare: boolean;
  finger: Finger;
}

export type Spot = readonly [x: number, y: number];
/** Where parts can be seen in a picture, by number of the track. The target frame goes there. */
export type Spots = readonly (Spot | undefined)[];

export interface Panel extends View {
  /** Every picture can be played, so each one has a pad. */
  id: PadId;
  name: string;
  /** Its live reading, shown next to the name. */
  tag?: () => string;
  make: (dice: Dice) => (s: Scene) => Spots | void;
}

const TAU = Math.PI * 2;
const PARTS = TRACKS.length;
const NAMES = TRACKS.map((id) => TRACK_NAMES[id].toUpperCase());
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const fract = (x: number) => x - Math.floor(x);
const mod = (x: number, m: number) => ((x % m) + m) % m;
/** The effect that the finger plays, with its two controls. */
const played = ({ play }: Finger) => play.touch ?? { a: 1, b: 0 };
const pad = (n: number, k = 2) => String(n).padStart(k, "0");
const hash = (n: number) => fract(Math.sin(n * 127.1) * 43758.5453);

/** Dark to bright, for anything that shows an amount. */
function ramp(c: Colors, v: number): Rgb {
  if (v < 0.35) return mix(c.ground, c.deep, v / 0.35);
  if (v < 0.65) return mix(c.deep, c.main, (v - 0.35) / 0.3);
  if (v < 0.88) return mix(c.main, c.light, (v - 0.65) / 0.23);
  return mix(c.light, c.ink, (v - 0.88) / 0.12);
}

const board = { song: null as Song | null, how: undefined as Vary | undefined, bars: new Map<number, Float32Array>() };

/** How hard every track plays on every sixteenth of a bar, straight from the grid, or as a finger has changed it. */
function grid(bar: number, how?: Vary): Float32Array {
  const { song } = feed;
  if (board.song !== song || board.how !== how || board.bars.size > 40) {
    Object.assign(board, { song, how });
    board.bars.clear();
  }
  const have = board.bars.get(bar);
  if (have) return have;
  const cells = new Float32Array(PARTS * 16), list: Item[] = [];
  for (const track of TRACKS) for (const l of song.tracks[track].layers) {
    if (!l.on || !l.steps) continue;
    for (const n of [...l.hits, ...l.notes]) for (let s = 0; s < 16; s++) if ((bar * 16 + s) % l.steps === n.s) list.push({ track, ev: { at: s / 16, len: ("d" in n ? n.d : 1) / 16, value: { gain: n.v }, src: [] } });
  }
  for (const { track, ev } of how ? vary(list, how, feed.cycle + bar - Math.floor(feed.bar)) : list) {
    const at = TRACKS.indexOf(track) * 16 + (Math.floor(ev.at * 16 + 0.01) % 16);
    cells[at] = Math.max(cells[at], Number(ev.value.gain));
  }
  board.bars.set(bar, cells);
  return cells;
}

const alive = (i: number) => feed.song.tracks[TRACKS[i]].layers.length > 0 || feed.song.tracks[TRACKS[i]].code !== undefined;

/** For a picture that shows a single part. */
const only = (id: TrackId, at: Spot): Spots => TRACKS.map((t) => (t === id ? at : undefined));

/** A smooth random line, for hills and drifting things. */
function wander(x: number, seed: number): number {
  const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f);
  return hash(i + seed * 57.3) * (1 - k) + hash(i + 1 + seed * 57.3) * k;
}

const WEATHER: Field = {
  id: "weather",
  // Eight pressure areas, one per track, and one more under the finger. v[0..7] are their heights, v[8] the kick.
  code: `
float high(vec2 p) {
  vec2 f = p - vec2(v[11], v[12]);
  float s = .32 * fbm(p * 2.2 + vec2(time * .02, v[9])) + .06 * fbm(p * 7. - time * .03) + v[13] * (.25 + .5 * v[15]) * exp(-dot(f, f) * 15.);
  for (int i = 0; i < 8; i++) { vec2 d = p - spot[i]; s += v[i] * .62 * exp(-dot(d, d) * (13. + float(i) * 2.5)); }
  return s;
}
vec3 paint(vec2 p) {
  float e = 1.5 / size.y, a = high(p), dx = (high(p + vec2(e, 0)) - a) / e, dy = (high(p + vec2(0, e)) - a) / e, slope = length(vec2(dx, dy));
  // Light from the upper left gives every hill a bright and a dark side.
  float lit = (dx - dy) * .71 / sqrt(1. + slope * slope * .8);
  vec3 c = mix(mix(col[0], col[4], .07), col[1] * .8, smoothstep(.1, .5, a)); c = mix(c, col[2], smoothstep(.45, .95, a));
  c *= .8 + .75 * lit; c *= 1. - .5 * smoothstep(1., 1.7, a);
  c += col[3] * pow(max(lit, 0.), 1.4) * smoothstep(.35, .85, a) * .85;
  float w = max(slope / dpr / size.y * 2.2, .0004), n = 15. + 18. * v[13] * (v[14] - .5), k = a * n, l = abs(fract(k - .5) - .5) / n, fine = 1. - smoothstep(0., w, l);
  float bold = 1. - smoothstep(0., w * 1.7, abs(fract(a * 3. - .5) - .5) / 3.);
  vec3 chalk = mix(col[3], vec3(1), .35);
  c += chalk * fine * (.1 + .2 * a) + mix(chalk, col[5], smoothstep(.95, 1.25, a) * v[8]) * bold * .55;
  return c;
}`,
};

const RIPPLES: Field = {
  id: "ripples",
  code: `
vec3 paint(vec2 p) {
  float r = size.x / size.y; vec2 m = vec2(r * .5, .5);
  vec2 a = m + vec2(sin(time * .13 + v[9]) * (.12 + .3 * v[4]), cos(time * .11) * (.08 + .2 * v[5])), b = m - vec2(cos(time * .09 + v[9]) * (.14 + .3 * v[6]), sin(time * .15) * (.1 + .2 * v[4]));
  // The finger takes hold of one of the two sources.
  a = mix(a, vec2(v[11], v[12]), v[13]);
  float f = 34. + 8. * v[7] - 20. * v[13] * v[14], da = length(p - a) - v[8] * .012, db = length(p - b);
  float x = sin(da * f * 6.283) * .5 + .5, y = sin(db * (f + 1.5) * 6.283) * .5 + .5;
  float beat = x * y + (1. - x) * (1. - y), slow = .5 + .5 * cos((da - db) * 40. + time * .2);
  float ink = smoothstep(.45, .75 - .2 * v[13] * v[15], beat);
  vec3 c = mix(col[0], mix(col[1], col[2], slow), ink * (.35 + .65 * slow));
  c += mix(col[3], col[5], step(.5, v[8])) * smoothstep(.02, 0., abs(da - fract(-time * .0 + (1. - v[8])) * .9)) * v[8] * .9;
  return c;
}`,
};

const LIQUID: Field = {
  id: "liquid",
  code: `
vec3 paint(vec2 p) {
  // The finger stirs it.
  vec2 d = p - vec2(v[11], v[12]); float turn = v[13] * (1. + 3. * v[14]) * exp(-dot(d, d) * 9.);
  p = vec2(v[11], v[12]) + mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * d * (1. - .25 * turn);
  float t = time * .05; vec2 q = p * 1.5 + v[9];
  vec2 w = vec2(fbm(q + t), fbm(q - t + 4.7)); w = vec2(fbm(q + 3.2 * w + vec2(1.7, 9.2) + t * .7), fbm(q + 3.2 * w + vec2(8.3, 2.8) - t * .6));
  float f = fbm(q + (3. + v[4]) * w); vec2 g = vec2(dFdx(f), dFdy(f)) * size.y * dpr;
  float lit = clamp((g.x - g.y) * .16, -1., 1.), deep = smoothstep(.3, .62, f), high = smoothstep(.5, .74, w.x);
  vec3 c = mix(col[0], col[1], deep); c = mix(c, col[2], smoothstep(.5, .78, f + v[4] * .08)); c = mix(c, col[4], smoothstep(.6, .8, w.y) * .3);
  c *= (.5 + .28 * v[10] + .5 * max(lit, -.6)) * (1. - .5 * v[13] * v[15]);
  c += col[3] * (pow(max(lit, 0.), 1.6) * (.45 + .6 * v[10]) + high * deep * .22 * v[10]);
  float vein = smoothstep(.012, .0, abs(f - .5)); c += mix(col[3], col[5], step(.57, w.y)) * vein * (.12 + .7 * v[8] + .3 * v[6]);
  return c;
}`,
};

const loose = new Float32Array(16);
function paintField(s: Scene, field: Field, seed: number, spots?: Float32Array) {
  const { c, finger } = s;
  loose.set(feed.level);
  // The place of the finger counts from the bottom, in heights of the picture. Then follow its strength and its controls.
  loose.set([feed.pulse[0], seed, feed.energy, finger.x / s.h, 1 - finger.y / s.h, finger.on, finger.u, finger.v], 8);
  s.pen.field(field, { time: feed.now, v: loose, colors: [c.ground, c.deep, c.main, c.light, c.warm, c.hot], bands: feed.bands, spots });
}

/** The current chord's notes as pitch classes, and which of them sound now. */
function sounding(): Float32Array {
  const lit = new Float32Array(12);
  for (const m of feed.marks) {
    const age = feed.now - m.t;
    if (m.midi && age >= 0 && age < m.dur + 0.5) lit[((Math.round(m.midi) % 12) + 12) % 12] = Math.max(lit[((Math.round(m.midi) % 12) + 12) % 12], m.gain * clamp(1.2 - age * 0.9));
  }
  return lit;
}

const all = GENRES;

export const PANELS: Panel[] = [
  {
    id: "weather", bleed: true, name: "Pressure map", likes: all, tag: () => `${Math.round(980 + feed.energy * 60)} hPa`,
    make: (dice) => {
      const seed = dice.between(0, 6), hills = new Float32Array(PARTS * 2);
      return (s) => {
        const { pen, w, h, c, u, room, bare } = s, t = feed.now;
        const spots = TRACKS.map((_, i): Spot => [
          room.x + room.w * (0.5 + 0.42 * Math.sin(i * 2.4 + seed + t * 0.021 * (1 + i * 0.13))),
          room.y + room.h * (0.5 - 0.38 * Math.cos(i * 1.7 + seed * 1.3 + t * 0.017 * (1.4 - i * 0.1))),
        ]);
        // The shader counts from the bottom, in heights of the picture.
        spots.forEach(([x, y], i) => hills.set([x / h, 1 - y / h], i * 2));
        paintField(s, WEATHER, seed, hills);
        if (!bare) {
          // The target frame of the display names the loudest one. The others get a small diamond.
          spots.forEach(([x, y], i) => {
            const d = u * 0.42, a = alive(i) ? 0.25 + 0.65 * feed.level[i] : 0;
            for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) pen.line(x + dx * d, y, x, y + dy * d, 1.2, c.light, a);
          });
          return spots;
        }
        // Labels that would cover each other move down a line.
        const placed: { from: number; to: number; y: number }[] = [];
        const heard = spots.map(([x, y], i) => ({ x, y, i })).filter(({ i }) => alive(i) && feed.level[i] >= 0.04).sort((a, b) => a.y - b.y);
        for (const { i, x, y } of heard) {
          const text = `${NAMES[i]} ${Math.round(feed.level[i] * 100)}`, right = x > w * 0.7, len = text.length * u * 0.56 + 6, from = right ? x - 7 - len : x + 7;
          let at = y;
          for (const p of placed) if (from < p.to + 4 && from + len > p.from - 4 && Math.abs(at - p.y) < u * 1.4) at = p.y + u * 1.4;
          placed.push({ from, to: from + len, y: at });
          pen.line(x - 3, y + 2.5, x + 3, y + 2.5, 1.2, c.ink);
          pen.line(x - 3, y + 2.5, x, y - 3, 1.2, c.ink);
          pen.line(x + 3, y + 2.5, x, y - 3, 1.2, c.ink);
          if (at !== y) pen.line(x, y + 3, right ? x - 7 : x + 7, at, 1, c.ink, 0.5);
          pen.box(from, at - u * 0.62, len, u * 1.3, c.ground, 0.72);
          pen.text(text, right ? x - 10 : x + 10, at + u * 0.36, u, mix(c.ink, c.part[i], 0.4), 1, { align: right ? "right" : "left" });
        }
      };
    },
  },
  {
    id: "river", bleed: true, name: "Note river", likes: all, tag: () => `${feed.marks.filter((m) => m.midi && feed.now - m.t < m.dur).length} notes`,
    make: () => {
      const last: number[] = [];
      return (s) => {
        const { pen, h, c, u, room, finger } = s, { a, b } = played(finger), beat = 60 / feed.bpm, came = feed.now - ((feed.step - finger.step) * beat) / 4, head = room.x + room.w * 0.84, px = head / (beat * 8), phase = fract(feed.bar * 4);
        for (let b = 0; b < 9; b++) {
          const x = head - (phase + b) * beat * px, strong = (Math.floor(feed.bar * 4) - b) % 4 === 0;
          pen.line(x, 0, x, h, 1, c.ink, strong ? 0.13 : 0.05);
        }
        const lane = room.h * 0.052, top = room.y + room.h * 0.07;
        const y = (m: { midi: number; i: number }) => (m.midi ? room.y + room.h * (0.97 - clamp((m.midi - 26) / 74) * 0.66) : top + m.i * lane);
        const named: number[] = [];
        for (const m of feed.marks) {
          const age = feed.now - m.t;
          if (age < 0) continue;
          const x0 = head - age * px, len = Math.min(age, m.dur) * px, on = age < m.dur;
          if (x0 + len < 0) continue;
          const col = c.part[m.i], tall = m.midi ? Math.max(2, h * 0.014) : Math.max(1.5, lane * 0.42), old = clamp(x0 / head) * 0.6 + 0.4;
          if (m.midi) pen.box(x0, y(m) - tall / 2, Math.max(2, len), tall, col, (on ? 1 : 0.55 * old) * (0.45 + 0.55 * m.gain));
          else pen.box(x0, y(m) - tall / 2, 2, tall, col, old * (0.35 + 0.65 * m.gain));
          // Its echoes follow, each one paler.
          if (finger.on && m.t > came) for (let k = 1, x = x0; k < 7; k++) {
            x += (a * beat * px) / 4;
            if (x > head) break;
            pen.frame(x, y(m) - tall / 2 - 1, Math.max(4, Math.min(head - x, m.dur * px)), tall + 2, 1.2, col, finger.on * b * 0.8 ** k);
          }
          if (on || age < 0.14) {
            last[m.i] = y(m);
            pen.disc(head, y(m), tall * 1.9 * (0.5 + m.gain), col, clamp(1 - age * 3) * 0.9, true);
            if (!m.midi || h < 110 || named.some((at) => Math.abs(at - y(m)) < u)) continue;
            named.push(y(m));
            pen.text(pitchName(Math.round(m.midi), feed.song.root, feed.song.scale), head + 9, y(m) + u * 0.35, u * 0.92, mix(col, c.ink, 0.5), 0.9);
          }
        }
        pen.line(head, 0, head, h, 1.2, c.hot, 0.55 + 0.45 * feed.pulse[0]);
        return last.map((at) => [head, at] as const);
      };
    },
  },
  {
    id: "clock", name: "Step clock", likes: ["techno", "house", "garage"], tag: () => `${pad((Math.floor(feed.step) % 16) + 1)}/16`,
    make: () => (s) => {
      const { pen, w, h, c, finger } = s, { a: long, b: lift } = played(finger), { on } = finger, R = Math.min(w, h) * 0.47;
      // The piece that comes again and again is pulled out of the clock, and the hand stays in it.
      const unit = Math.max(4, long), first = mod(Math.floor((finger.step - long) / unit) * unit, 16), pull = ((first + long / 2) / 16) * TAU, inside = (st: number) => st >= Math.floor(first) && st < first + long;
      const cx = w / 2 + Math.sin(pull) * on * lift * R * 0.14, cy = h / 2 - Math.cos(pull) * on * lift * R * 0.14;
      const cells = grid(Math.floor(feed.bar)), part = finger.held ? (first + (feed.step % long)) / 16 : fract(feed.bar), now = Math.floor(part * 16);
      const rows = [...Array(PARTS).keys()].filter(alive), gap = (R * 0.68) / Math.max(5, rows.length);
      rows.forEach((i, k) => {
        const r = R - gap * (k + 0.5);
        for (let st = 0; st < 16; st++) {
          const v = cells[i * 16 + st], here = st === now, stay = inside(st) ? 1 : 1 - 0.75 * on;
          const a0 = (st + 0.08) / 16, a1 = (st + 0.92) / 16, [x, y] = inside(st) ? [cx, cy] : [w / 2, h / 2];
          pen.ring(x, y, r, gap * (v ? 0.62 : 0.16), v ? c.part[i] : c.dim, stay * (v ? (here ? 1 : 0.28 + 0.5 * v) : st % 4 === 0 ? 0.9 : 0.5), a0, a1);
          if (v && here) pen.ring(cx, cy, r, gap * 0.8, c.part[i], feed.pulse[i] * 0.8, a0, a1, true);
        }
      });
      pen.ring(cx, cy, R * 1.03, 2.5, c.hot, on, first / 16, (first + long) / 16);
      const a = part * TAU, x = Math.sin(a), y = -Math.cos(a), r0 = R * 0.3;
      pen.line(cx + x * r0, cy + y * r0, cx + x * R * 1.03, cy + y * R * 1.03, 1.4, c.ink, 0.95);
      for (let k = 1; k < 7; k++) pen.ring(cx, cy, R * 0.65, R * 0.7, c.ink, 0.018, Math.max(0, part - k * 0.014), part, true);
      const size = R * 0.44;
      pen.text(String(now + 1), w / 2, h / 2 + size * 0.33, size, c.ink, 1, { align: "center", font: "thin" });
    },
  },
  {
    id: "columns", name: "Eight columns", likes: all, tag: () => `${Math.round(feed.energy * 100)}% full`,
    make: () => (s) => {
      const { pen, w, h, c, u, finger } = s, foot = u * 1.7, tall = h - foot, cw = w / PARTS, seg = Math.max(3, Math.round(tall / 34)), n = Math.floor(tall / seg);
      const lean = finger.play.lean ?? [], alone = lean.indexOf(Math.max(...lean));
      for (let i = 0; i < PARTS; i++) {
        const x = i * cw + cw * 0.12, bw = cw * 0.76, lit = feed.level[i] * n, col = c.part[i];
        const dark = i === alone ? 1 : 1 - 0.75 * finger.on * finger.v;
        if (i === alone) pen.box(i * cw, 0, cw, h, col, finger.on * (0.06 + 0.12 * finger.v), true);
        for (let k = 0; k < n; k++) {
          const y = tall - (k + 1) * seg, on = k < lit, hotEnd = k > n * 0.86;
          pen.box(x, y + 1, bw, seg - 1.6, on ? (hotEnd ? c.hot : col) : c.dim, dark * (on ? 0.5 + (0.5 * k) / n : 0.2));
        }
        const p = tall - feed.peak[i] * n * seg;
        pen.box(x, p - 1.5, bw, 1.6, c.ink, dark * (feed.peak[i] > 0.03 ? 0.95 : 0.2));
        if (feed.pulse[i] > 0.05) pen.box(x, tall - lit * seg, bw, lit * seg, col, feed.pulse[i] * 0.22, true);
        pen.text(cw > u * 2.6 ? NAMES[i] : NAMES[i][0], x + bw / 2, h - u * 0.5, u * 0.92, mix(c.grey, col, clamp(feed.pulse[i] * 1.4)), 1, { align: "center" });
      }
      return TRACKS.map((_, i): Spot => [(i + 0.5) * cw, tall - feed.peak[i] * n * seg]);
    },
  },
  {
    id: "wheel", name: "Key wheel", likes: ["house", "ambient", "lofi"], tag: () => feed.chord?.name ?? "",
    make: () => (s) => {
      const { pen, w, h, c, u, finger } = s, R = Math.min(w, h) * 0.41, cx = w / 2, cy = h / 2, { song, chord } = feed;
      const lit = sounding(), names = notesIn(song.root, song.scale), inScale = new Set(SCALES[song.scale].steps.map((x) => (x + song.root) % 12)), at = (pc: number) => ((((pc - song.root) * 7) % 12) + 12) % 12;
      const spot = (pc: number, r = R): [number, number] => { const a = (at(pc) / 12) * TAU; return [cx + Math.sin(a) * r, cy - Math.cos(a) * r]; };
      pen.ring(cx, cy, R, 1, c.dim, 0.9);
      pen.ring(cx, cy, R * 0.72, 1, c.dim, 0.5);
      const pcs = [...new Set((chord?.notes ?? []).map((n) => n % 12))].sort((a, b) => at(a) - at(b));
      pcs.forEach((pc, i) => {
        const [x0, y0] = spot(pc), [x1, y1] = spot(pcs[(i + 1) % pcs.length]), glow = Math.max(lit[pc], feed.level[5]);
        pen.line(x0, y0, x1, y1, 1.6, c.light, 0.55 + 0.45 * glow);
        pen.line(x0, y0, x1, y1, 5, c.main, 0.35 * glow, true);
        pen.line(x0, y0, cx, cy, 1, c.main, 0.3);
      });
      if (finger.on) {
        // A string from the middle to the note that rings.
        const { a: note, b: ring } = played(finger), [x, y] = spot(note % 12), far = R * (0.03 + 0.14 * ring) * Math.sin(feed.now * 46) * (0.3 + 0.7 * feed.pulse[0]);
        let from = [cx, cy];
        for (let k = 1; k <= 20; k++) {
          const t = k / 20, out = Math.sin(t * Math.PI) * far, to = [cx + (x - cx) * t + ((y - cy) / R) * out, cy + (y - cy) * t - ((x - cx) / R) * out];
          pen.line(from[0], from[1], to[0], to[1], 2, c.hot, finger.on);
          from = to;
        }
        pen.disc(x, y, u * (1.3 + ring), c.hot, finger.on * 0.55, true);
      }
      for (let pc = 0; pc < 12; pc++) {
        const [x, y] = spot(pc), member = pcs.includes(pc), scale = inScale.has(pc), r = member ? u * 0.95 : u * 0.72;
        pen.disc(x, y, r, member ? c.light : scale ? c.deep : c.ground, 1);
        pen.ring(x, y, r, 1, scale ? c.main : c.dim, 1);
        if (lit[pc] > 0.02) pen.disc(x, y, r * (1 + lit[pc] * 0.9), pc === chord?.bass ? c.hot : c.light, lit[pc] * 0.6, true);
        pen.text(names[pc], x, y + u * 0.32, u * 0.88, member ? c.ground : scale ? c.ink : c.grey, 1, { align: "center" });
      }
      const size = Math.min(R * 0.42, (R * 1.7) / Math.max(3, (chord?.name.length ?? 3) * 0.62));
      pen.text(chord?.name ?? "–", cx, cy + size * 0.3, size, c.ink, 1, { align: "center", font: "thin" });
    },
  },
  {
    id: "scope", name: "Scope", likes: all, tag: () => (feed.playing ? "live" : "dry run"),
    make: () => {
      const trails: Float32Array[] = Array.from({ length: 5 }, () => new Float32Array(WAVE));
      let tick = 0;
      return (s) => {
        const { pen, w, h, c, finger } = s, mid = h / 2;
        for (let i = 0; i <= 8; i++) pen.line((w * i) / 8, 0, (w * i) / 8, h, 1, c.ink, i === 4 ? 0.14 : 0.05);
        for (let i = 0; i <= 4; i++) pen.line(0, (h * i) / 4, w, (h * i) / 4, 1, c.ink, i === 2 ? 0.14 : 0.05);
        if (tick++ % 3 === 0) {
          const old = trails.pop() as Float32Array;
          old.set(feed.wave);
          trails.unshift(old);
        }
        // The finger breaks the wave into steps, sideways and up.
        const grain = 1 + finger.on * finger.u ** 2 * 22, steps = finger.on > 0.05 ? 3 + 40 * (1 - finger.on * finger.v) ** 2 : 0;
        const level = (d: Float32Array, k: number) => { const y = Math.tanh(d[Math.floor(Math.floor(k / grain) * grain)] * 1.6); return mid - (steps ? Math.round(y * steps) / steps : y) * mid * 0.92; };
        const trace = (d: Float32Array, col: Rgb, width: number, alpha: number, add = false) => {
          for (let k = 2; k < WAVE; k += 2) pen.line(((k - 2) / WAVE) * w, level(d, k - 2), (k / WAVE) * w, level(d, k), width, col, alpha, add);
        };
        for (let i = trails.length - 1; i > 0; i--) trace(trails[i], c.main, 1, 0.34 * (1 - i / trails.length), true);
        trace(feed.wave, mix(c.light, c.hot, clamp(feed.pulse[0] * 1.2)), 1.7, 1);
        trace(feed.wave, c.light, 5, 0.12, true);
      };
    },
  },
  {
    id: "heat", name: "Heat", likes: ["techno", "house", "garage"], tag: () => "32 Hz – 14 kHz",
    make: () => {
      const { rows, cols } = PAST, past = new Float32Array(rows * cols);
      let at = 0, old = 0;
      return (s) => {
        const { pen, w, h, c, u, finger } = s, { a: back, b: tone } = played(finger);
        // While the finger takes the music back, time stands still here.
        if (!finger.held) {
          past.set(feed.past.cells);
          ({ at, old } = feed.past);
        }
        const cw = w / HEAT, ch = h / rows, slide = old * cw;
        // The eighth that plays again, and what the filter lets through of it.
        const from = w - (fract(finger.step / 2) * 2 + back) * 2 * cw, open = (r: number) => (tone < 0.47 ? r / rows < tone * 2 : tone > 0.53 ? r / rows > tone * 2 - 1.05 : true);
        for (let k = 0; k <= HEAT; k++) for (let r = 0; r < rows; r++) {
          const v = past[((at - k + cols) % cols) * rows + r] ** 1.4, x = w - (k + 1) * cw - slide + cw, now = x > from - cw / 2 && x < from + cw * 3.5 && open(r);
          if (v > 0.05) pen.box(x, h - (r + 1) * ch, cw - 0.7, ch - 0.7, v > 0.86 ? c.hot : ramp(c, v * 1.12), clamp(0.25 + v) * (now ? 1 : 1 - 0.65 * finger.on));
        }
        if (finger.on) {
          pen.frame(from, 0, cw * 4, h, 1.4, c.hot, finger.on);
          pen.box(from + ((feed.step % 2) / 2) * cw * 4, 0, 1.6, h, c.ink, finger.on);
        }
        if (h > 100) for (const [hz, b] of [["100", 12], ["1k", 36], ["10k", 60]] as const) pen.text(hz, 4, h - (b / BANDS) * h, u * 0.85, c.ink, 0.5);
      };
    },
  },
  {
    id: "count", name: "Count", likes: all, tag: () => `${Math.round(feed.bpm)} bpm`,
    make: () => (s) => {
      const { pen, w, h, c, u, finger } = s, { a: roll, b: up } = played(finger), { section, song } = feed, n = Math.floor(feed.sectionAt * section.bars) + 1, next = song.sections[feed.sectionIndex + 1];
      const size = Math.min(h * 0.82, w * 0.52), text = pad(n), base = h * 0.5 + size * 0.3;
      // Every beat of the roll throws the number up.
      if (finger.on) for (let k = 5; k > 0; k--) {
        const rise = k - 1 + fract(feed.step / roll);
        pen.text(text, w * 0.05, base - rise * size * (0.05 + 0.13 * up), size * (1 + rise * 0.06 * up), mix(c.hot, c.warm, rise / 5), finger.on * (0.2 + 0.5 * up) * (1 - rise / 5), { font: "thin", add: true });
      }
      const used = pen.text(text, w * 0.05, base, size, c.ink, 1, { font: "thin" });
      pen.text(`/${section.bars}`, w * 0.05 + used + 4, base, size * 0.3, c.grey, 1, { font: "thin" });
      const x = w - 6;
      pen.text(sectionName(section.kind).toUpperCase(), x, u * 1.4, Math.max(u, Math.min(size * 0.2, w * 0.1)), c.hot, 1, { align: "right", font: "bold" });
      if (next && h > 70) pen.text(`then ${sectionName(next.kind).toLowerCase()}`, x, u * 2.9, u, c.grey, 1, { align: "right" });
      const bars = section.bars, bw = (w - 12) / bars;
      for (let i = 0; i < bars; i++) pen.box(6 + i * bw, h - 6, bw - 1.5, 3, i < n - 1 ? c.main : i === n - 1 ? c.hot : c.dim, i === n - 1 ? 0.4 + 0.6 * (1 - feed.beat) : 1);
      for (let b = 0; b < 4; b++) {
        const on = Math.floor(feed.bar * 4) % 4 === b, d = Math.min(9, h * 0.07);
        pen.box(x - (4 - b) * (d + 4) + 4, h - 14 - d, d, d, on ? c.hot : c.dim, on ? 1 - feed.beat * 0.5 : 0.8);
      }
    },
  },
  {
    id: "ticket", name: "Ticket", likes: ["techno", "house", "garage", "lofi"], tag: () => `no. ${pad(feed.song.seed, 6)}`,
    make: () => (s) => {
      const { pen, w, h, c, u, finger } = s, { a: rhythm, b: deep } = played(finger), { song } = feed, foot = u * 3.1, tall = h - foot, steps = 48, sw = w / steps, now = Math.floor(feed.step);
      for (let k = 0; k < steps; k++) {
        const st = now - steps + 1 + k;
        if (st < 0) continue;
        const cells = grid(Math.floor(st / 16));
        let x = 0;
        for (let i = 0; i < PARTS; i++) {
          const v = cells[i * 16 + (st % 16)];
          if (!v) continue;
          const bw = sw * (0.12 + 0.2 * v), fresh = st === now;
          pen.box(k * sw + x, 0, bw, tall * (i === 0 ? 1 : 0.94), fresh ? c.part[i] : i === 0 ? c.hot : c.ink, fresh ? 1 : 0.35 + 0.6 * (k / steps));
          x += bw + sw * 0.1;
        }
        // The chopper cuts through the code.
        if (!finger.on) continue;
        const { cut, quick } = CHOPS[rhythm] ?? CHOPS[0];
        for (let q = 0; q < quick; q++) {
          const mark = cut[(st * quick + q) % 16], shut = mark === "." ? 0 : mark === "x" && cut[(st * quick + q + 1) % 16] !== "-" ? OPEN : 1, part = sw / quick;
          pen.box((k * quick + q + shut) * part, 0, (1 - shut) * part, tall, c.ground, finger.on * deep);
        }
      }
      pen.text(song.name.toUpperCase(), 0, h - foot + u * 1.4, u * 1.15, c.ink);
      pen.text(`${styleTitle(song.style)} / ${keyName(song.root, song.scale)} / ${Math.round(song.bpm)}`, 0, h - u * 0.4, u * 0.9, c.grey);
      pen.text(`${pad(Math.floor(feed.cycle) + 1, 3)}`, w, h - u * 0.4, u * 1.9, c.hot, 1, { align: "right", font: "thin" });
    },
  },
  {
    id: "rosette", name: "Rosette", likes: ["house", "ambient", "lofi"], tag: () => `${feed.chord?.notes.length ?? 0} petals`,
    make: (dice) => {
      const fold = dice.pick([5, 6, 7, 8]), twist = dice.between(-1, 1);
      let wind = 0;
      return (s) => {
        const { pen, w, h, c, finger } = s, R = Math.min(w, h) * 0.46, cx = w / 2, cy = h / 2, n = 120;
        // The finger winds the petals up, faster or slower.
        wind += feed.dt * (0.6 + 9 * finger.u ** 2);
        const bend = finger.on * finger.v * 0.17;
        for (let k = 0; k < 6; k++) {
          const col = mix(c.part[[7, 5, 4, 6, 2, 0][k]], c.ink, 0.08), turn = feed.now * 0.05 * (k % 2 ? -1 : 1) + feed.bar * 0.06 * twist, base = R * (0.2 + 0.12 * k);
          let px = 0, py = 0;
          for (let j = 0; j <= n; j++) {
            const a = j / n, y = Math.abs(fract(a * fold) * 2 - 1), v = feed.bands[Math.min(63, Math.floor(y * 13 + k * 9))];
            const r = base + R * (0.32 * v + 0.05 * Math.sin(a * TAU * fold + feed.now * 0.7 + k)) * (0.5 + 0.5 * y);
            const t = (a + turn + bend * Math.sin(wind + y * 2.6 + k * 0.5)) * TAU, x = cx + Math.sin(t) * r, yy = cy - Math.cos(t) * r;
            if (j) pen.line(px, py, x, yy, 1.3, col, 0.5 + 0.5 * v, true);
            px = x;
            py = yy;
          }
        }
        pen.disc(cx, cy, R * (0.06 + 0.07 * feed.pulse[0]), c.hot, 0.9, true);
      };
    },
  },
  { id: "ripples", bleed: true, name: "Interference", likes: ["techno", "ambient"], tag: () => `${feed.chord?.name ?? ""}`, make: (dice) => { const seed = dice.between(0, 6); return (s) => paintField(s, RIPPLES, seed); } },
  { id: "liquid", bleed: true, name: "Slow liquid", likes: ["ambient", "house", "garage", "lofi"], tag: () => (feed.energy > 0.5 ? "boiling" : "still"), make: (dice) => { const seed = dice.between(0, 40); return (s) => paintField(s, LIQUID, seed); } },
  {
    id: "board", name: "Pattern board", likes: ["techno", "house", "garage"], tag: () => `bar ${feed.cycle + 1}`,
    make: () => (s) => {
      const { pen, w, h, c, u, finger } = s, how = finger.held ? finger.play.vary : undefined, left = w > 170 ? u * 3.2 : 0, cols = w > 300 ? 32 : 16, cw = (w - left) / cols, rh = h / PARTS, from = Math.floor(feed.bar / (cols / 16)) * (cols / 16), now = Math.floor(feed.step) - from * 16;
      const size = Math.min(cw, rh) * 0.42;
      pen.box(left + now * cw, 0, cw, h, c.ink, 0.07);
      const bars = Array.from({ length: cols / 16 }, (_, b) => grid(from + b, how)), written = Array.from(bars, (_, b) => (how ? grid(from + b) : bars[b]));
      for (let i = 0; i < PARTS; i++) {
        const y = (i + 0.5) * rh;
        if (how?.way === "fill" && how.track === TRACKS[i]) pen.box(0, i * rh, w, rh, c.part[i], finger.on * 0.16);
        if (left) pen.text(NAMES[i], 0, y + u * 0.35, u * 0.92, mix(c.grey, c.part[i], alive(i) ? 0.4 + feed.pulse[i] * 0.6 : 0), alive(i) ? 1 : 0.5);
        for (let k = 0; k < cols; k++) {
          const v = bars[k >> 4][i * 16 + (k & 15)], x = left + (k + 0.5) * cw, here = k === now, was = written[k >> 4][i * 16 + (k & 15)];
          // Where the finger has added a note or taken one away stands a ring.
          if (!v !== !was) pen.ring(x, y, size * (v ? 1.25 : 0.7), 1.2, v ? c.ink : c.part[i], v ? 0.9 : 0.6);
          if (!v) pen.disc(x, y, size * 0.2, c.dim, k % 4 ? 0.6 : 1);
          else {
            pen.disc(x, y, size * (0.4 + 0.6 * v), c.part[i], here ? 1 : k < now ? 0.45 : 0.75);
            if (here) pen.disc(x, y, size * (1.2 + feed.pulse[i]), c.part[i], feed.pulse[i] * 0.7, true);
          }
        }
      }
    },
  },
  {
    id: "skyline", bleed: true, name: "Skyline", likes: ["house", "techno", "garage", "lofi"], tag: () => `${feed.song.sections.length - feed.sectionIndex} to go`,
    make: (dice) => {
      const seed = dice.between(1, 90);
      return (s) => {
        const { pen, w, h, c, room, finger } = s, { a: every, b: range } = played(finger), step = Math.floor(feed.step / every);
        // On every step the finger lets each house jump to another height.
        const jump = (id: number) => 1 + finger.on * (0.15 + 0.85 * range) * (JUMPS[mod(id * 5 + step, JUMPS.length)] * 1.5 - 0.7);
        const mx = room.x + room.w * (0.12 + 0.76 * feed.sectionAt), my = room.y + room.h * (0.32 - 0.16 * Math.sin(feed.sectionAt * Math.PI)), mr = Math.min(w, h) * 0.085;
        pen.disc(mx, my, mr, c.warm, 0.95);
        pen.ring(mx, my, mr * (1.35 + feed.pulse[6] * 0.5), 1, c.warm, 0.35);
        [[12, 0.5, c.deep, 0.35], [17, 0.7, c.deep, 0.75], [24, 1, c.main, 0.55]].forEach((row, z) => {
          const [bw, scale, col, alpha] = row as [number, number, Rgb, number], drift = feed.now * (1.2 + z * 1.6), first = Math.floor(drift / bw), n = Math.ceil(w / bw) + 1;
          for (let k = 0; k < n; k++) {
            const id = first + k, r = hash(id * 1.7 + seed + z * 31), band = Math.floor(hash(id * 3.1 + z) * 44) + z * 4;
            const tall = h * scale * (0.1 + 0.26 * r + 0.36 * feed.bands[Math.min(63, band)]) * jump(id), x = k * bw - (drift % bw), width = bw * (0.7 + 0.25 * r);
            pen.box(x, h - tall, width, tall, mix(c.ground, col, alpha), 1);
            pen.box(x, h - tall, width, 1.2, z === 2 ? c.light : c.main, 0.3 + 0.7 * feed.bands[Math.min(63, band)]);
            if (z === 2) for (let q = 0; q < Math.floor((tall - 6) / 7); q++) for (let e = 0; e < 3; e++) {
              const on = hash(id * 13.7 + q * 7.1 + e * 3.3 + Math.floor(feed.step / 8) * 0.618);
              if (on > 0.62) pen.box(x + 3 + (e * (width - 8)) / 2.4, h - tall + 5 + q * 7, 2.6, 2.6, on > 0.95 ? c.hot : c.warm, 0.25 + 0.75 * clamp(feed.pulse[2] + (on > 0.8 ? 0.4 : 0)));
            }
          }
        });
        return only("lead", [mx, my]);
      };
    },
  },
  {
    id: "tunnel", bleed: true, name: "Hex tunnel", likes: ["techno", "garage"], tag: () => `${feed.cycle % 8 + 1}/8`,
    make: (dice) => {
      const turn = dice.between(-0.35, 0.35);
      const rings: { born: number; i: number; v: number }[] = [];
      /** The tunnel has a clock of its own. It goes as fast as the tape under the finger, and backwards too. */
      let last = -1, clock = 0, pace = 1;
      return (s) => {
        const { pen, w, h, c, room, finger } = s, { a: tape, b: echo } = played(finger), toward = (from: number, to: number) => from + (to - from) * finger.on * 0.6;
        const cx = toward(room.x + room.w / 2 + Math.sin(feed.now * 0.21) * w * 0.06, finger.x), cy = toward(room.y + room.h / 2 + Math.cos(feed.now * 0.17) * h * 0.06, finger.y), R = Math.hypot(w, h) * 0.56;
        pace += ((finger.held ? tape : 1) - pace) * (1 - Math.exp(-feed.dt * 9));
        clock += feed.dt * pace;
        const st = Math.floor(feed.step);
        if (st !== last) {
          last = st;
          const cells = grid(Math.floor(st / 16));
          if (pace > 0.05) for (let i = 0; i < PARTS; i++) if (cells[i * 16 + (st % 16)]) rings.push({ born: clock, i, v: cells[i * 16 + (st % 16)] });
          if (rings.length > 90) rings.splice(0, rings.length - 90);
        }
        for (const r of rings) {
          const age = (clock - r.born) * (feed.bpm / 120), x = Math.exp(age * 1.15) - 1, rad = x * R * 0.085;
          if (rad > R || rad <= 0) continue;
          const a = turn * age + (r.i === 0 ? 0 : 0.5 / 6), near = rad / R;
          for (let k = 0; k < 6; k++) {
            const a0 = (a + k / 6) * TAU, a1 = (a + (k + (r.i === 0 ? 1 : 0.5)) / 6) * TAU, bright = clamp(near * 5) * (0.3 + 0.7 * r.v) * (1 - near * 0.5);
            const hex = (rad: number, alpha: number) => pen.line(cx + Math.sin(a0) * rad, cy - Math.cos(a0) * rad, cx + Math.sin(a1) * rad, cy - Math.cos(a1) * rad, 0.8 + near * (r.i === 0 ? 5 : 2.4), c.part[r.i], alpha, r.i !== 0);
            hex(rad, bright);
            if (finger.on * echo > 0.05) hex(rad * 0.86, bright * finger.on * echo * 0.6);
          }
        }
        pen.disc(cx, cy, 2 + 5 * feed.pulse[0], c.ink, 0.9, true);
      };
    },
  },
  {
    id: "strings", name: "Strings", likes: ["ambient", "house", "lofi"], tag: () => `${[...feed.pulse].filter((x) => x > 0.2).length} ringing`,
    make: () => {
      /** How much each string still swings from the finger, and the one that it touches. */
      const swing = new Float32Array(CORDS);
      let touched = -1, last = 0;
      return (s) => {
        const { pen, w, h, c, u, finger } = s, { b } = played(finger), n = 44, left = u * 3.1, names = finger.on > 0.4 ? cords(feed).map((note) => pitchName(note, feed.song.root, feed.song.scale)) : [];
        const now = finger.held ? CORDS - 1 - b : -1, at = clamp((finger.x - left) / (w - left), 0.05, 0.95), step = Math.floor(feed.step);
        if (now >= 0 && (now !== touched || (step !== last && PLUCKS[step % 16] === "x"))) swing[now] = 1;
        touched = now;
        last = step;
        for (let i = 0; i < PARTS; i++) {
          const y0 = ((i + 0.6) / PARTS) * h, amp = feed.pulse[i] * h * 0.075 + feed.level[i] * h * 0.012, mode = [1, 2, 5, 3, 1, 2, 3, 1][i], quick = 14 + i * 5, glow = swing[i];
          swing[i] *= Math.exp(-feed.dt * (0.7 + 4 * (1 - finger.u)));
          pen.text(names[CORDS - 1 - i] ?? NAMES[i], 0, y0 + u * 0.35, u * 0.9, mix(mix(c.grey, c.part[i], clamp(0.25 + feed.pulse[i])), c.hot, glow), alive(i) || names.length ? 1 : 0.4);
          let py = y0;
          for (let k = 1; k <= n; k++) {
            // A plucked string bends where the finger was.
            const x = k / n, pluck = glow * h * 0.05 * (x < at ? x / at : (1 - x) / (1 - at)) * Math.sin(feed.now * (31 + i * 6));
            const y = y0 + amp * Math.sin(x * Math.PI * mode) * Math.sin(feed.now * quick) * Math.sin(x * Math.PI) + pluck;
            const x0 = left + ((k - 1) / n) * (w - left), x1 = left + x * (w - left);
            pen.line(x0, py, x1, y, 1 + (feed.pulse[i] + glow) * 1.2, mix(c.part[i], c.hot, glow), Math.max(glow, alive(i) ? 0.35 + 0.65 * clamp(feed.level[i] + feed.pulse[i]) : 0.12));
            if (feed.pulse[i] > 0.08) pen.line(x0, y0 * 2 - py, x1, y0 * 2 - y, 1, c.part[i], feed.pulse[i] * 0.5, true);
            py = y;
          }
        }
      };
    },
  },
  {
    id: "map", name: "Song map", likes: all, tag: () => `${feed.cycle + 1} of ${songBars(feed.song)}`,
    make: () => (s) => {
      const { pen, w, h, c, u, finger } = s, { song } = feed, bars = songBars(song), top = h > 90 ? u * 1.5 : 0, rh = (h - top) / PARTS;
      /** What the finger leaves of a part. */
      const left = (i: number) => 1 - finger.on * (1 - (finger.play.lean?.[i] ?? 1)) * 0.9;
      let x = 0;
      song.sections.forEach((sec, k) => {
        const sw = (sec.bars / bars) * w, here = k === feed.sectionIndex;
        if (here) pen.box(x, 0, sw, h, c.ink, 0.06);
        const fits = (text: string) => sw > text.length * u * 0.5 + 4, name = [sectionName(sec.kind), sectionShort(sec.kind)].find(fits);
        if (top && name) pen.text(name.toUpperCase(), x + 2, u, u * 0.85, here ? c.hot : c.grey);
        TRACKS.forEach((id, i) => {
          const state = sec.on[id];
          if (!state || !alive(i)) return;
          const lit = here ? 0.55 + 0.45 * feed.pulse[i] : 0.5, thin = (rh - 2) * (1 - left(i)) * 0.45;
          pen.box(x + 1, top + i * rh + 1 + thin, sw - 2, rh - 2 - thin * 2, c.part[i], (state === 2 ? 1 : 0.34) * lit * left(i));
          if (state === 2 && sec.bars >= 4) for (let b = 4; b < sec.bars; b += 4) pen.box(x + (b / sec.bars) * sw, top + i * rh + 1, 1, rh - 2, c.ground, 0.7);
        });
        if (here) pen.line(x + feed.sectionAt * sw, 0, x + feed.sectionAt * sw, h, 1.6, c.ink, 1);
        x += sw;
      });
    },
  },
  {
    id: "spectrum", name: "Spectrum", likes: all, tag: () => { let k = 0; feed.bands.forEach((b, i) => { if (b > feed.bands[k]) k = i; }); const hz = 32 * 430 ** (k / BANDS); return hz > 999 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`; },
    make: () => {
      const hold = new Float32Array(BANDS);
      return (s) => {
        const { pen, w, h, c, u, finger } = s, base = h * 0.8, bw = w / BANDS;
        // The band that the finger lets through.
        const pass = (x: number) => 1 / (1 + ((x - finger.u) * (3.5 + 22 * finger.v)) ** 2), curve = (x: number) => base - pass(x) * base * 0.9;
        for (const [hz, text] of [[100, "100"], [1000, "1k"], [10000, "10k"]] as const) {
          const x = (Math.log(hz / 32) / Math.log(430)) * w;
          pen.line(x, 0, x, h, 1, c.ink, 0.09);
          pen.text(text, x + 3, u, u * 0.88, c.grey, 0.9);
        }
        let py = base;
        for (let b = 0; b < BANDS; b++) {
          const v = feed.bands[b], tall = v * base * 0.96;
          hold[b] = Math.max(v, hold[b] - feed.dt * 0.28);
          pen.box(b * bw + 0.5, base - tall, bw - 1, tall, ramp(c, 0.35 + v * 0.6), 0.9 - 0.65 * finger.on * (1 - pass(b / BANDS)));
          if (finger.on) for (const x of [b / BANDS, (b + 0.5) / BANDS]) pen.line(x * w, curve(x), (x + 0.5 / BANDS) * w, curve(x + 0.5 / BANDS), 2, c.hot, finger.on);
          pen.box(b * bw + 0.5, base + 2, bw - 1, tall * 0.24, ramp(c, 0.3 + v * 0.4), 0.28);
          const y = base - hold[b] * base * 0.96;
          if (b) pen.line((b - 0.5) * bw, py, (b + 0.5) * bw, y, 1.2, b < 10 ? c.hot : c.ink, 0.75);
          py = y;
        }
      };
    },
  },
  {
    id: "orbits", name: "Orbits", likes: ["ambient", "techno"], tag: () => { const n = new Set(TRACKS.flatMap((id) => feed.song.tracks[id].layers.map((l) => l.steps))).size; return `${n} loop length${n > 1 ? "s" : ""}`; },
    make: () => (s) => {
      const { pen, w, h, c, u, finger } = s, { a: long, b: far } = played(finger), wide = clamp(w / h, 0.7, 1.7);
      // The finger swings the whole system round your head: left, near, right, away.
      const turn = (feed.step / long) * TAU, out = finger.on * (0.15 + 0.85 * far), R = Math.min(w / wide, h) * 0.47 * (1 - out * (0.3 - 0.14 * Math.cos(turn))), cx = w / 2 + Math.sin(turn) * out * w * 0.24, cy = h / 2 + Math.cos(turn) * out * h * 0.06;
      const loops = TRACKS.flatMap((id, i) => feed.song.tracks[id].layers.filter((l) => l.on && l.steps).map((l) => ({ i, l }))).slice(0, 12);
      pen.disc(cx, cy, R * (0.09 + 0.05 * feed.pulse[0]), c.hot, 0.95);
      pen.disc(cx, cy, R * (0.13 + 0.2 * feed.pulse[0]), c.hot, 0.4 * feed.pulse[0], true);
      loops.forEach(({ i, l }, k) => {
        const r = R * (0.24 + (0.76 * (k + 1)) / loops.length), at = (feed.step % l.steps) / l.steps, col = c.part[i];
        const spot = (x: number): [number, number] => [cx + Math.sin(x * TAU) * r * wide, cy - Math.cos(x * TAU) * r];
        let [px, py] = spot(0);
        for (let q = 1; q <= 48; q++) {
          const [x, y] = spot(q / 48);
          pen.line(px, py, x, y, 1, c.dim, 0.75);
          [px, py] = [x, y];
        }
        for (const n of [...l.hits, ...l.notes]) {
          const [x, y] = spot(n.s / l.steps), gone = fract(at - n.s / l.steps) * l.steps;
          pen.disc(x, y, 1.4 + n.v * 1.6, col, 0.35 + 0.65 * clamp(1 - gone / 3));
          if (gone < 1.6) pen.disc(x, y, (3 + 6 * n.v) * (0.5 + gone / 2), col, (1 - gone / 1.6) * 0.8, true);
        }
        const [x, y] = spot(at);
        pen.disc(x, y, 3.4, c.ink, 1);
        for (let q = 1; q < 9; q++) { const [tx, ty] = spot(at - (q * 0.35) / l.steps); pen.disc(tx, ty, 2.6 - q * 0.22, col, 0.6 - q * 0.06, true); }
      });
      if (h > 150) pen.text(`${loops.length} loops`, cx, h - 2, u * 0.9, c.grey, 0.8, { align: "center" });
    },
  },
  {
    id: "listing", name: "Listing", likes: all, tag: () => "strudel",
    make: () => {
      let from: Song | null = null, lines: { text: string; i: number }[] = [];
      return (s) => {
        const { pen, w, h, c, u, finger } = s, { a: slice, b: often } = played(finger), { song } = feed, now = Math.floor(feed.step / slice);
        if (song !== from) {
          from = song;
          lines = TRACKS.flatMap((id, i) => { const code = trackCode(song, id); return code ? `${id}: ${code}`.split("\n").map((text) => ({ text, i })) : []; });
        }
        if (!lines.length) return;
        const lh = u * 1.42, view = Math.ceil(h / lh) + 1, at = (feed.bar * 2) % lines.length, top = Math.floor(at), size = u;
        for (let k = 0; k < view; k++) {
          const line = (top + k) % lines.length, luck = hash(line * 3.7 + now * 1.31), broken = finger.held && luck < 0.2 + 0.7 * often;
          const { i } = lines[line], text = broken && luck < often * 0.45 ? [...lines[line].text].reverse().join("") : lines[line].text, y = (k - (at - top) + 0.8) * lh, lit = broken ? 1 : feed.pulse[i], edge = clamp(Math.min(y, h - y + lh) / (lh * 1.5));
          pen.text(pad(((top + k) % lines.length) + 1), 0, y, size, c.dim, edge);
          if (lit > 0.05) pen.box(u * 1.7, y - size * 0.8, 2, size, c.part[i], lit * edge);
          let x = u * (2.2 + (broken ? hash(luck * 91) * 9 : 0));
          for (const part of text.match(/"[^"]*"|^\w+:|\.\w+|-?\d*\.?\d+|[^\s"]|\s+/g) ?? []) {
            const col = part[0] === '"' ? mix(c.light, c.ink, lit) : /^\w+:$/.test(part) ? mix(c.part[i], c.ink, lit * 0.5) : /^-?[\d.]/.test(part) && part !== "." ? c.warm : part[0] === "." ? c.ink : c.grey;
            // In the mono font every letter is as wide. What would run out of the room is left out.
            if (x + part.length * size * 0.54 > w) break;
            x += pen.text(part, x, y, size, col, edge * (0.62 + 0.38 * lit));
          }
        }
      };
    },
  },
  {
    id: "molecule", name: "Molecule", likes: all, tag: () => "C₈",
    make: (dice) => {
      const SYMBOLS = ["Kk", "Cp", "Hh", "Pc", "Bs", "Ky", "Ld", "Ar"];
      const near: [number, number][] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
      /** Eight atoms on a honeycomb, each touching at least one other. */
      const arrange = () => {
        const spots: [number, number][] = [[0, 0]];
        while (spots.length < PARTS) {
          const [q, r] = dice.pick(spots), [dq, dr] = dice.pick(near), next: [number, number] = [q + dq, r + dr];
          const touching = spots.filter(([a, b]) => near.some(([x, y]) => a + x === next[0] && b + y === next[1])).length;
          if (!spots.some(([a, b]) => a === next[0] && b === next[1]) && touching < 3) spots.push(next);
        }
        const flat = dice.shuffle(spots).map(([q, r]) => [q + r / 2, r * 0.866] as [number, number]);
        const mx = flat.reduce((n, p) => n + p[0], 0) / PARTS, my = flat.reduce((n, p) => n + p[1], 0) / PARTS;
        return flat.map(([x, y]) => [x - mx, y - my] as [number, number]);
      };
      let goal = arrange(), now = goal.map((p) => [...p] as [number, number]), since = -1, scale = 1;
      return (s) => {
        const { pen, w, h, c, u, finger } = s, { trade, split } = finger.play.vary?.way === "break" ? finger.play.vary : { trade: 0, split: 0 }, phrase = Math.floor(feed.bar / 8);
        if (phrase !== since) {
          if (since >= 0) goal = arrange();
          since = phrase;
        }
        const ease = 1 - Math.exp(-feed.dt * 2.2);
        now.forEach((p, i) => { p[0] += (goal[i][0] - p[0]) * ease; p[1] += (goal[i][1] - p[1]) * ease; });
        const ex = Math.max(...now.map((p) => Math.abs(p[0]))) + 0.55, ey = Math.max(...now.map((p) => Math.abs(p[1]))) + 0.5;
        scale += (Math.min(w / 2 / ex, h / 2 / ey, 90) - scale) * Math.min(1, ease * 3);
        // The finger makes pairs of atoms trade places on every other beat, and pulls each one apart.
        const over = finger.on * trade * (0.5 - 0.5 * Math.cos(feed.bar * 2 * TAU)), apart = finger.on * split;
        const at = (i: number): [number, number] => { const [a, b] = [now[i], now[(i + 4) % PARTS]]; return [w / 2 + (a[0] + (b[0] - a[0]) * over) * scale, h / 2 + (a[1] + (b[1] - a[1]) * over) * scale]; };
        for (let a = 0; a < PARTS; a++) for (let b = a + 1; b < PARTS; b++) {
          const d = Math.hypot(now[a][0] - now[b][0], now[a][1] - now[b][1]);
          if (d > 1.35) continue;
          const [x0, y0] = at(a), [x1, y1] = at(b), both = Math.min(feed.pulse[a], feed.pulse[b]), k = clamp((1.35 - d) * 3), nx = ((y1 - y0) / (d * scale)) * 2.4, ny = ((x0 - x1) / (d * scale)) * 2.4;
          pen.line(x0, y0, x1, y1, 1.4, c.grey, 0.55 * k);
          if (both > 0.12) {
            pen.line(x0 + nx, y0 + ny, x1 + nx, y1 + ny, 1.6, c.ink, both * k);
            pen.line(x0, y0, x1, y1, 7, mix(c.part[a], c.part[b], 0.5), both * 0.5 * k, true);
          }
        }
        for (let i = 0; i < PARTS; i++) {
          const [x, y] = at(i), on = alive(i), r = scale * (0.2 + 0.1 * feed.level[i] + 0.05 * feed.pulse[i]);
          for (const side of apart > 0.04 ? [-1, 1] : [0]) {
            const half = r * (1 - 0.35 * apart), to = x + side * apart * r * 0.95;
            pen.disc(to, y, half, mix(c.ground, c.part[i], on ? 0.22 + 0.6 * feed.pulse[i] : 0.04), 1);
            pen.ring(to, y, half, 1.3, c.part[i], on ? 1 : 0.25);
          }
          if (feed.pulse[i] > 0.05) pen.ring(x, y, r * (1.15 + (1 - feed.pulse[i]) * 0.9), 1.2, c.part[i], feed.pulse[i] * 0.8, 0, 1, true);
          const size = Math.max(8, r * 0.95);
          pen.text(SYMBOLS[i], x, y + size * 0.32, size, on ? c.ink : c.grey, 1, { align: "center", font: "bold" });
          if (r > 15) pen.text(String(feed.song.tracks[TRACKS[i]].layers.length), x + r * 0.62, y + r * 0.62, u * 0.8, c.grey);
        }
        return now.map((_, i) => at(i));
      };
    },
  },
  {
    id: "dunes", bleed: true, name: "Dunes", likes: ["ambient"], tag: () => `${Math.round(feed.energy * 12)} knots`,
    make: (dice) => {
      const seed = dice.between(1, 50);
      return (s) => {
        // The finger moves it all away, and the wider the hall, the longer the waves.
        const { pen, w, h, c, room, finger } = s, far = finger.on * finger.v, calm = 1 - finger.on * finger.u * 0.55, rows = 20, n = 40, sun = Math.min(w, h) * 0.15 * (1 - 0.55 * far), at: Spot = [room.x + room.w * 0.72, room.y + room.h * 0.28];
        pen.disc(...at, sun, mix(c.warm, c.hot, 0.35), 0.35 + 0.5 * feed.level[5]);
        for (let r = 0; r < rows; r++) {
          const z = r / rows, y0 = h * (0.32 + 0.7 * z ** (1.6 + 1.7 * far)), col = mix(c.deep, c.light, z * (1 - 0.35 * far)), amp = h * (0.05 + 0.14 * z) * (1 - 0.6 * far), speed = feed.now * (0.05 + z * 0.1);
          let py = 0;
          for (let k = 0; k <= n; k++) {
            const x = k / n, wave = wander(x * (5 - z * 2.4) * calm + speed + r * 0.23, seed) - 0.5, y = y0 - amp * (wave * 1.5 + feed.bands[Math.min(63, Math.floor(6 + r * 2 + x * 10))] * 0.75);
            if (k) {
              // The strip below each crest hides the lines behind it.
              pen.box(((k - 1) / n) * w, Math.min(py, y), w / n + 0.6, h * 0.05 * (1 + z), c.ground, 0.8);
              pen.line(((k - 1) / n) * w, py, x * w, y, 0.9 + z, col, (0.35 + 0.6 * z) * (1 - 0.45 * far));
            }
            py = y;
          }
        }
        return only("keys", at);
      };
    },
  },
  {
    id: "pond", bleed: true, name: "Pond", likes: ["ambient", "house", "lofi"], tag: () => `${feed.marks.filter((m) => feed.now - m.t < 3).length} drops`,
    make: () => {
      /** The water has a clock of its own, which stands still in the ice. */
      const fell = new WeakMap<Mark, number>();
      let clock = 0;
      return (s) => {
        const { pen, w, h, c, room, finger } = s, { a: pitch } = played(finger), last: Spot[] = [], ice = finger.on * finger.v, small = 2 ** ((-pitch / 18) * finger.on);
        clock += feed.dt * (1 - ice);
        for (let k = 0; k < 9; k++) {
          const y = ((k + 0.5) / 9) * h, sway = Math.sin(feed.now * 0.3 + k * 1.3) * w * 0.08;
          pen.line(w * 0.12 + sway + k * 5, y, w * 0.5 + sway * 1.5 + k * 9, y, 1, c.main, 0.12 + 0.1 * feed.level[7]);
        }
        for (const m of feed.marks) {
          const real = feed.now - m.t;
          if (real < 0) continue;
          if (!fell.has(m)) fell.set(m, clock - real);
          // In the ice nothing melts, so the new drops push out the old.
          const age = clock - (fell.get(m) ?? clock), left = 1 - ice * clamp(real / 5);
          if (age > 4.2) continue;
          const x = room.x + room.w * (m.midi ? 0.06 + 0.88 * clamp((m.midi - 28) / 66) : 0.1 + 0.8 * hash(m.i * 7.7 + Math.floor(m.t * 3) * 0.37)), y = room.y + room.h * (0.14 + 0.72 * hash(m.i * 3.1 + m.midi * 0.71)), big = Math.min(w, h) * (m.midi ? 0.13 : 0.07) * (0.5 + m.gain) * small;
          // Frozen drops grow the six arms of a snowflake.
          if (ice > 0.05) for (let k = 0; k < 6; k++) {
            const turn = (k / 6 + hash(m.t) / 6) * TAU, [dx, dy] = [Math.sin(turn), -Math.cos(turn)], arm = big * (0.1 + age), pale = ice * left * clamp(1 - age / 3.4) ** 2 * 0.8;
            pen.line(x, y, x + dx * arm, y + dy * arm, 1.2, c.ink, pale);
            for (const side of [-1, 1]) pen.line(x + dx * arm * 0.6, y + dy * arm * 0.6, x + dx * arm * 0.85 - side * dy * arm * 0.2, y + dy * arm * 0.85 + side * dx * arm * 0.2, 1, c.ink, pale * 0.8);
          }
          for (let k = 0; k < 3; k++) {
            const a = age - k * 0.22;
            if (a > 0) pen.ring(x, y, big * (0.1 + a), 1.5 - k * 0.3, c.part[m.i], left * clamp(1 - a / 3.4) ** 2 * (0.9 - k * 0.25));
          }
          if (age < 0.5) pen.disc(x, y, big * 0.24 * (1 - age * 2), mix(c.part[m.i], c.ink, 0.5), left * (1 - age * 2), true);
          last[m.i] = [x, y];
        }
        return last;
      };
    },
  },
  {
    id: "loom", name: "Loom", likes: ["house", "techno", "garage"], tag: () => `row ${Math.floor(feed.step)}`,
    make: () => (s) => {
      const { pen, w, h, c, finger } = s, how = finger.held ? finger.play.vary : undefined, late = how?.way === "weave" ? how.swing * finger.on : 0, threads = PARTS * 3, tw = w / threads, rh = Math.max(4, h / 30), rows = Math.ceil(h / rh) + 1, now = Math.floor(feed.step), slide = fract(feed.step) * rh;
      for (let r = 0; r < rows; r++) {
        // Every second row comes late, so it hangs back.
        const st = now - r, y = r * rh + slide - rh - (st % 2 ? late * rh * 0.55 : 0);
        if (st < 0) continue;
        const cells = grid(Math.floor(st / 16), how), age = r / rows;
        for (let k = 0; k < threads; k++) {
          const i = Math.floor(k / 3), v = cells[i * 16 + (st % 16)], over = (k + st) % 2 === 0;
          if (v) pen.box(k * tw + 0.6, y + 0.6, tw - 1.2, rh - 1.2, c.part[i], (r === 0 ? 1 : 0.85 - age * 0.55) * (over ? 1 : 0.62));
          else if (over) pen.box(k * tw + tw * 0.32, y, tw * 0.36, rh, c.dim, 0.75 - age * 0.4);
          else pen.box(k * tw, y + rh * 0.36, tw, rh * 0.28, c.dim, 0.4 - age * 0.2);
        }
      }
      pen.box(0, 0, w, rh, c.ink, 0.1 + 0.25 * feed.pulse[0], true);
      return TRACKS.map((_, i): Spot => [(i * 3 + 1.5) * tw, rh * 2.5]);
    },
  },
];

