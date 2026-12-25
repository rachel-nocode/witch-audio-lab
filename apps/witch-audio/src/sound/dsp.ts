// Small offline DSP toolkit. Every sound in the app is rendered from scratch with these
// helpers, so nothing here may touch the DOM: it also runs inside a worker and in tests.

export const TAU = Math.PI * 2;

/** One rendered sound: one channel (mono) or two (stereo). */
export type Channels = Float32Array<ArrayBuffer>[];

export type Rand = () => number;

/** Seeded random numbers in 0..1 (mulberry32). */
export function rand(seed: number): Rand {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded white noise in -1..1. */
export function noise(seed: number): Rand {
  const r = rand(seed);
  return () => r() * 2 - 1;
}

/** Pink noise from white, Paul Kellet's filter. */
export function pink(seed: number): Rand {
  const w = noise(seed);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  return () => {
    const x = w();
    b0 = 0.99886 * b0 + x * 0.0555179;
    b1 = 0.99332 * b1 + x * 0.0750759;
    b2 = 0.969 * b2 + x * 0.153852;
    b3 = 0.8665 * b3 + x * 0.3104856;
    b4 = 0.55 * b4 + x * 0.5329522;
    b5 = -0.7616 * b5 - x * 0.016898;
    const y = b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362;
    b6 = x * 0.115926;
    return y * 0.11;
  };
}

/** Exponential fall that reaches -60 dB after `t60` seconds. */
export const fall = (t: number, t60: number) => (t < 0 ? 0 : Math.exp((-6.9078 * t) / t60));

/** Rises from 0 to 1 over `a` seconds with a soft start. */
export const rise = (t: number, a: number) => (t >= a ? 1 : t <= 0 ? 0 : Math.sin((t / a) * Math.PI * 0.5) ** 2);

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** State variable filter (trapezoidal), stable while its cutoff moves. */
export class Svf {
  lp = 0;
  bp = 0;
  hp = 0;
  private g = 0;
  private k = 1;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private s1 = 0;
  private s2 = 0;
  private sr: number;

  constructor(sr: number, freq: number, q = 0.707) {
    this.sr = sr;
    this.set(freq, q);
  }

  set(freq: number, q: number) {
    this.g = Math.tan(Math.PI * Math.min(freq / this.sr, 0.49));
    this.k = 1 / q;
    this.a1 = 1 / (1 + this.g * (this.g + this.k));
    this.a2 = this.g * this.a1;
    this.a3 = this.g * this.a2;
  }

  run(x: number) {
    const v3 = x - this.s2;
    const v1 = this.a1 * this.s1 + this.a2 * v3;
    const v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * v1 - this.s1;
    this.s2 = 2 * v2 - this.s2;
    this.bp = v1 * this.k;
    this.lp = v2;
    this.hp = x - this.bp - v2;
    return this;
  }
}

/** One pole low pass; `x - run(x)` gives the matching high pass. */
export class Pole {
  private y = 0;
  private c: number;

  constructor(sr: number, freq: number) {
    this.c = 1 - Math.exp((-TAU * freq) / sr);
  }

  run(x: number) {
    this.y += this.c * (x - this.y);
    return this.y;
  }
}

/** Renders `seconds` of mono sound from a function of time. */
export function mono(sr: number, seconds: number, fn: (t: number, i: number) => number): Channels {
  const out = new Float32Array(Math.ceil(sr * seconds));
  for (let i = 0; i < out.length; i++) out[i] = fn(i / sr, i);
  return [out];
}

/** Renders two independent takes of `make` as left and right. */
export function stereo(make: (side: number) => Channels): Channels {
  return [make(0)[0], make(1)[0]];
}

/** Band-limited sum of partials. Each one is a decaying sine, run as a cheap recurrence. */
export interface Partial {
  f: number;
  a: number;
  /** Seconds to -60 dB. */
  t60: number;
  phase?: number;
  /** Seconds before it starts. */
  at?: number;
}

export function modal(sr: number, seconds: number, partials: Partial[]): Float32Array<ArrayBuffer> {
  const n = Math.ceil(sr * seconds);
  const out = new Float32Array(n);
  for (const p of partials) {
    if (p.f <= 0 || p.f > sr * 0.47 || p.a === 0) continue;
    const from = Math.round((p.at ?? 0) * sr);
    const w = (TAU * p.f) / sr;
    const r = Math.exp(-6.9078 / (p.t60 * sr));
    const c = 2 * r * Math.cos(w);
    const rr = r * r;
    const ph = p.phase ?? 0;
    // Two seed samples of r^n sin(wn + ph), then the recurrence carries on.
    let y1 = p.a * Math.sin(ph - w) / r;
    let y2 = p.a * Math.sin(ph - 2 * w) / rr;
    const to = Math.min(n, from + Math.ceil(p.t60 * sr * 1.3));
    for (let i = from; i < to; i++) {
      const y = c * y1 - rr * y2;
      out[i] += y;
      y2 = y1;
      y1 = y;
    }
  }
  return out;
}

/** Soft saturation, unity gain for small signals. */
export const sat = (x: number, drive: number) => Math.tanh(x * drive) / Math.tanh(Math.max(drive, 0.001));

/** Scales to `peak`, trims silence below -72 dB from the end and fades the last few ms. */
export function finish(sr: number, ch: Channels, peak = 0.95, fadeMs = 6): Channels {
  let max = 1e-9;
  for (const c of ch) for (let i = 0; i < c.length; i++) max = Math.max(max, Math.abs(c[i]));
  const floor = max * 0.00025;
  let end = 0;
  for (const c of ch) {
    let i = c.length - 1;
    while (i > end && Math.abs(c[i]) < floor) i--;
    end = Math.max(end, i);
  }
  end = Math.min(ch[0].length, end + 1);
  const fade = Math.min(end, Math.round((sr * fadeMs) / 1000));
  return ch.map((c) => {
    const out = c.slice(0, end);
    const g = peak / max;
    for (let i = 0; i < end; i++) out[i] *= g;
    for (let i = 0; i < fade; i++) out[end - 1 - i] *= i / fade;
    return out;
  });
}

/** Turns a rendered sound into a seamless loop by folding its tail over its start. */
export function loopable(ch: Channels, foldFrames: number): Channels {
  return ch.map((c) => {
    const n = c.length - foldFrames;
    const out = c.slice(0, n);
    for (let i = 0; i < foldFrames; i++) {
      const x = i / foldFrames;
      out[i] = c[i] * Math.sqrt(x) + c[n + i] * Math.sqrt(1 - x);
    }
    return out;
  });
}

/** Mixes b into a, in place, starting at `at` frames. */
export function mixIn(a: Float32Array, b: Float32Array, gain = 1, at = 0) {
  const n = Math.min(a.length - at, b.length);
  for (let i = 0; i < n; i++) a[at + i] += b[i] * gain;
  return a;
}
