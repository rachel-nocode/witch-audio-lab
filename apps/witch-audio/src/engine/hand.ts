/// <reference path="./worklet-env.d.ts" />
// Effects that play with a sound while it passes, one block at a time on the audio thread.
// The mixing desk uses them for the whole mix and for single parts.
import type { PerfFx, StemFx } from "./console-types.ts";

export const SR = sampleRate;
export const BLOCK = 128;
export const TINY = 1e-20;

export const onePole = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / SR);
export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
/** Cheap tanh, good to a fraction of a dB below clipping. */
export const soft = (x: number) => (x < -3 ? -1 : x > 3 ? 1 : (x * (27 + x * x)) / (27 + 9 * x * x));

/** The energy of a block as ears hear it: less sub, a little more presence. `s` keeps the filters from one block to the next. */
export function weigh(l: Float32Array, r: Float32Array, s: Float32Array): number {
  const cut = 0.0062, up = 0.2;
  let sum = 0;
  for (let n = 0; n < BLOCK; n++) {
    s[0] += cut * (l[n] - s[0]);
    s[1] += cut * (r[n] - s[1]);
    const a = l[n] - s[0], b = r[n] - s[1];
    s[2] += up * (a - s[2]);
    s[3] += up * (b - s[3]);
    const x = a + (a - s[2]) * 0.55, y = b + (b - s[3]) * 0.55;
    sum += x * x + y * y;
  }
  return sum;
}

// ---------------------------------------------------------------- filters

/** What a filter lets through. */
type Pass = "low" | "band" | "high";

/** Stereo state variable filter whose settings are updated once per block. */
export class Sweep {
  private g = 0;
  private k = 1.2;
  private a1 = 1;
  private a2 = 0;
  private a3 = 0;
  private readonly s = new Float64Array(4);

  set(hz: number, q: number) {
    this.g = Math.tan(Math.PI * Math.min(hz / SR, 0.47));
    this.k = 1 / q;
    this.a1 = 1 / (1 + this.g * (this.g + this.k));
    this.a2 = this.g * this.a1;
    this.a3 = this.g * this.a2;
  }

  run(buf: Float32Array, side: number, pass: Pass) {
    const { a1, a2, a3, k, s } = this, whole = pass === "high" ? 1 : 0, band = pass === "low" ? 0 : pass === "band" ? k : -k, low = pass === "low" ? 1 : pass === "band" ? 0 : -1;
    let s1 = s[side * 2], s2 = s[side * 2 + 1];
    for (let n = 0; n < BLOCK; n++) {
      const x = buf[n] + TINY;
      const v3 = x - s2;
      const v1 = a1 * s1 + a2 * v3;
      const v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      buf[n] = x * whole + v1 * band + v2 * low;
    }
    s[side * 2] = s1;
    s[side * 2 + 1] = s2;
  }
}

/** Turns one 0..1 control into a low pass (left half) or high pass (right half). */
export class DjFilter {
  value = 0.5;
  target = 0.5;
  coeff = 0.08;
  private readonly sweep = new Sweep();
  private idle = true;

  run(l: Float32Array, r: Float32Array, q = 1.05) {
    this.value += (this.target - this.value) * this.coeff;
    const off = this.value - 0.5;
    if (Math.abs(off) < 0.006) {
      this.idle = true;
      return;
    }
    const high = off > 0, pass = high ? "high" : "low";
    const x = Math.min(1, Math.abs(off) * 2);
    const hz = high ? 20 * 420 ** x : 19000 * (70 / 19000) ** x;
    this.sweep.set(hz, q);
    if (this.idle) this.idle = false;
    this.sweep.run(l, 0, pass);
    this.sweep.run(r, 1, pass);
  }
}

// ---------------------------------------------------------------- echo

export const ECHO_MAX = Math.ceil(SR * 2.2);

/** Ping-pong tape echo: every repeat is darker, thinner and a little dirtier. */
export class Echo {
  time = 0.35 * SR;
  target = 0.35 * SR;
  feedback = 0.45;
  damp = onePole(3800);
  private readonly cut = onePole(210);
  private l: Float32Array | null = null;
  private r: Float32Array | null = null;
  private pos = 0;
  private readonly s = new Float32Array(4);
  private quiet = 1e9;
  private wob = Math.random();

  run(inL: Float32Array, inR: Float32Array, outL: Float32Array, outR: Float32Array) {
    let energy = 0;
    for (let n = 0; n < BLOCK; n += 8) energy += Math.abs(inL[n]) + Math.abs(inR[n]);
    this.quiet = energy > 1e-6 ? 0 : this.quiet + BLOCK;
    if (this.quiet > SR * 9 || (this.quiet > 0 && !this.l)) return false;
    // Buffers are made on first use: most songs echo two or three stems.
    this.l ??= new Float32Array(ECHO_MAX);
    this.r ??= new Float32Array(ECHO_MAX);
    const { l, r, s, damp, cut, feedback } = this;
    this.wob += (BLOCK * 0.55) / SR;
    const wow = Math.sin(this.wob * 2 * Math.PI) * SR * 0.00009;
    const step = (this.target - this.time) * 0.02;
    for (let n = 0; n < BLOCK; n++) {
      this.time += step / BLOCK;
      let p = this.pos - this.time - wow;
      if (p < 0) p += ECHO_MAX;
      const p0 = p | 0, p1 = p0 + 1 >= ECHO_MAX ? 0 : p0 + 1, f = p - p0;
      const a = l[p0] + (l[p1] - l[p0]) * f;
      const b = r[p0] + (r[p1] - r[p0]) * f;
      s[0] += damp * (a - s[0]);
      s[1] += damp * (b - s[1]);
      s[2] += cut * (s[0] - s[2]);
      s[3] += cut * (s[1] - s[3]);
      const ya = s[0] - s[2], yb = s[1] - s[3];
      outL[n] += ya;
      outR[n] += yb;
      const mid = (inL[n] + inR[n]) * 0.5;
      l[this.pos] = soft(mid * 0.85 + inL[n] * 0.15 + yb * feedback) + TINY;
      r[this.pos] = soft(inR[n] * 0.15 + ya * feedback * 1.02) + TINY;
      if (++this.pos >= ECHO_MAX) this.pos = 0;
    }
    return true;
  }

  clear() {
    this.l?.fill(0);
    this.r?.fill(0);
    this.s.fill(0);
    this.quiet = 1e9;
  }
}

// ---------------------------------------------------------------- the hand

interface Fader {
  from: number;
  to: number;
  panL: number;
  panR: number;
}

/** The last seconds of a sound, in a ring. Its length in frames is a power of two. */
class Memory {
  readonly size: number;
  private readonly l: Float32Array;
  private readonly r: Float32Array;
  /** How loud the fader let each block in, left and right in turn. */
  private readonly levels: Float32Array;

  constructor(size: number) {
    this.size = size;
    this.l = new Float32Array(size);
    this.r = new Float32Array(size);
    this.levels = new Float32Array((size / BLOCK) * 2).fill(1);
  }

  /** Writes one block and returns the place of the next. */
  write(pos: number, l: Float32Array, r: Float32Array, fader: Fader): number {
    const { levels } = this, next = (pos + BLOCK) & (this.size - 1);
    this.l.set(l, pos);
    this.r.set(r, pos);
    for (const [at, level] of [[pos, fader.from], [next, fader.to]]) {
      levels[(at / BLOCK) * 2] = level * fader.panL;
      levels[(at / BLOCK) * 2 + 1] = level * fader.panR;
    }
    return next;
  }

  /** A remembered sample, as loud as the fader stands `n` frames into this block. */
  read(at: number, n: number, side: 0 | 1, { from, to, panL, panR }: Fader): number {
    const now = (from + ((to - from) * n) / BLOCK) * (side ? panR : panL);
    if (now <= 0) return 0;
    const { levels } = this, i = at & (this.size - 1), block = Math.floor(i / BLOCK), next = (block + 1) % (levels.length / 2);
    const a = levels[block * 2 + side], then = a + ((levels[next * 2 + side] - a) * (i % BLOCK)) / BLOCK;
    // What came in while the fader was down is only echo, so it is lifted to double at most.
    return ((side ? this.r : this.l)[i] * now) / Math.max(then, now / 2);
  }

  /** A memory of at least `room` frames that begins with the `frames` from this block on. */
  copy(from: number, frames: number, room = frames): Memory {
    const next = new Memory(2 ** Math.ceil(Math.log2(Math.max(BLOCK, room)))), blocks = Math.min(this.size, next.size, Math.ceil(frames / BLOCK) * BLOCK);
    const move = (old: Float32Array, to: Float32Array, at: number, count: number) => {
      const head = old.subarray(at, at + count);
      to.set(head);
      to.set(old.subarray(0, count - head.length), head.length);
    };
    move(this.l, next.l, from, blocks);
    move(this.r, next.r, from, blocks);
    move(this.levels, next.levels, (from / BLOCK) * 2, (blocks / BLOCK) * 2);
    return next;
  }

  clear() {
    this.l.fill(0);
    this.r.fill(0);
  }
}

/** A held effect. `mix` fades it in and out. */
export interface Held {
  fx: PerfFx | StemFx;
  start: number;
  frames: number;
  from: number;
  /** Where its sound is remembered. */
  memory: Memory;
  read: number;
  rate: number;
  mix: number;
  off: boolean;
}

/** Four milliseconds are quick enough for the hand and slow enough to be free of clicks. */
const FADE = 1 / (SR * 0.004);
export const fade = (p: Held) => (p.mix = clamp(p.mix + (p.off ? -FADE : FADE), 0, 1));

const whole = (length: number) => Math.max(64, Math.round(length));
const delay = (frames: number) => clamp(frames, 64, ECHO_MAX - 200);

/** Plays with a sound while it passes: repeats it, turns it around, stops it. It remembers the last seconds for that. */
export class Hand {
  held: Held | null = null;
  /** The loudest that this sound gets. Its rough steps are cut to fit. */
  top = 1;
  private memory: Memory;
  private readonly fader: Fader = { from: 1, to: 1, panL: 1, panR: 1 };
  private pos = 0;
  private stepL = 0;
  private stepR = 0;
  private stepN = 0;
  private readonly echo = new Echo();
  private readonly sweep = new DjFilter();

  /** `size` is the length of the memory in frames, a power of two. */
  constructor(size: number) {
    this.memory = new Memory(size);
  }

  /** Makes the memory long enough for this many frames. What it holds stays, and so does its size while an effect plays. */
  room(frames: number) {
    const was = this.memory.size;
    if (this.held || frames <= was) return;
    this.memory = this.memory.copy(this.pos, was, frames);
    this.pos = was;
  }

  /** Tells how loud the sound of the next block was let in, so that what is remembered follows the fader too. */
  follow(from: number, to: number, panL: number, panR: number) {
    Object.assign(this.fader, { from, to, panL, panR });
  }

  start(fx: Held["fx"], length: number) {
    const frames = whole(length);
    this.held = null;
    // Playing backwards ends up two pieces behind.
    if (fx === "reverse") this.room(frames * 2 + BLOCK);
    this.held = { fx, start: currentFrame, frames, from: this.pos, memory: this.memory, read: this.pos, rate: 1, mix: 0, off: false };
    this.stepN = 0;
    if (fx === "sweep") this.sweep.value = 0.5;
    if (fx !== "echo" && fx !== "throw") return;
    this.echo.clear();
    this.echo.time = this.echo.target = delay(frames);
    this.echo.feedback = fx === "echo" ? 0.78 : 0.68;
  }

  /** Gives the held effect another length. It goes on from where it began. */
  resize(length: number) {
    if (!this.held) return;
    this.held.frames = whole(length);
    this.echo.target = delay(this.held.frames);
  }

  finish(p: Held) {
    if (p.off && p.mix <= 0) this.held = null;
  }

  clear() {
    this.held = null;
    this.echo.clear();
    this.memory.clear();
  }

  /** `grid` is where the beat starts, and `sixteenth` how long a step of it is. */
  run(l: Float32Array, r: Float32Array, grid: number, sixteenth: number) {
    const { held: p, memory, fader } = this;
    // A long stutter puts its piece aside before the memory comes round to it. It may still change its size.
    if (p?.fx === "roll" && p.memory === memory && currentFrame - p.start + 2 * BLOCK > memory.size) {
      p.memory = memory.copy(p.from, Math.max(p.frames, sixteenth * 4) + BLOCK);
      p.from = 0;
    }
    this.pos = memory.write(this.pos, l, r, fader);
    if (!p || p.fx === "wash") {
      this.echo.run(SILENT, SILENT, l, r);
      return;
    }
    const throws = p.fx === "echo" || p.fx === "throw";
    if (p.fx === "sweep") {
      const x = ((currentFrame - p.start) % p.frames) / p.frames;
      this.sweep.target = 0.5 - 0.2 * (1 - Math.cos(2 * Math.PI * x));
      this.sweep.coeff = 0.2;
      WORK_L.set(l);
      WORK_R.set(r);
      this.sweep.run(WORK_L, WORK_R, 2.2);
    } else {
      WORK_L.fill(0);
      WORK_R.fill(0);
    }
    const rough = p.fx === "crush" ? Math.max(2, Math.round((9 * p.frames) / sixteenth)) : 1, unit = 14 / this.top;
    for (let n = 0; n < BLOCK; n++) {
      const mix = fade(p);
      const t = currentFrame + n - p.start;
      let wl = 0, wr = 0;
      switch (p.fx) {
        case "roll": {
          const x = t % p.frames, first = t < p.frames;
          const at = p.from + x;
          // A short fade at each seam keeps the repeats free of clicks.
          const edge = first ? 1 : Math.min(1, Math.min(x, p.frames - x) / 90);
          wl = first ? l[n] : p.memory.read(at, n, 0, fader) * edge;
          wr = first ? r[n] : p.memory.read(at, n, 1, fader) * edge;
          break;
        }
        case "reverse": {
          // Every piece turns around what was heard just before it.
          const x = t % p.frames, at = p.from + t - 2 * x;
          const edge = t < p.frames ? 1 : Math.min(1, x / 90);
          wl = p.memory.read(at, n, 0, fader) * edge;
          wr = p.memory.read(at, n, 1, fader) * edge;
          break;
        }
        case "stop": {
          p.rate = Math.max(0, 1 - t / p.frames);
          p.read += p.rate;
          const i0 = Math.floor(p.read), f = p.read - i0;
          const glide = (side: 0 | 1) => p.memory.read(i0, n, side, fader) * (1 - f) + p.memory.read(i0 + 1, n, side, fader) * f;
          const g = Math.min(1, p.rate * 4);
          wl = glide(0) * g;
          wr = glide(1) * g;
          break;
        }
        case "gate": {
          const x = ((((currentFrame + n - grid) % p.frames) + p.frames) % p.frames) / p.frames;
          const g = x < 0.5 ? Math.min(1, x * 60) : Math.max(0, 1 - (x - 0.5) * 40);
          wl = l[n] * g;
          wr = r[n] * g;
          break;
        }
        case "crush": {
          if (this.stepN++ % rough === 0) {
            this.stepL = Math.round(l[n] * unit) / unit;
            this.stepR = Math.round(r[n] * unit) / unit;
          }
          wl = this.stepL;
          wr = this.stepR;
          break;
        }
        case "sweep":
          wl = WORK_L[n];
          wr = WORK_R[n];
          break;
        case "echo":
        case "throw":
          if (t >= p.frames) break;
          WORK_L[n] = l[n] * mix;
          WORK_R[n] = r[n] * mix;
          if (p.fx === "echo") break;
          wl = l[n];
          wr = r[n];
          break;
      }
      l[n] += (wl - l[n]) * mix;
      r[n] += (wr - r[n]) * mix;
    }
    this.echo.run(throws ? WORK_L : SILENT, throws ? WORK_R : SILENT, l, r);
    this.finish(p);
  }
}

const WORK_L = new Float32Array(BLOCK), WORK_R = new Float32Array(BLOCK);
const SILENT = new Float32Array(BLOCK);
