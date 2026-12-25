// Pitched instruments and textures, rendered from scratch and played back as samples.
// That keeps the phone cool: a lush pad costs one buffer per note instead of thirty oscillators.
import { Pole, Svf, TAU, clamp, fall, finish, lerp, loopable, midiHz, modal, noise, pink, rand, rise } from "./dsp.ts";
import type { Channels, Partial, Rand } from "./dsp.ts";

export interface Take {
  sr: number;
  ch: Channels;
  /** The whole take repeats without a seam. */
  loop: boolean;
}

export interface Instrument {
  /** Note range and spacing of the rendered zones. */
  lo: number;
  hi: number;
  step: number;
  make: (sr: number, midi: number) => Take;
}

/** Makes both sides equally loud: they may differ in color, but no note hangs to one side. */
function centred(ch: Channels): Channels {
  const [left, right] = ch.map((c) => c.reduce((sum, x) => sum + x * x, 0));
  return right ? [ch[0], ch[1].map((x) => x * Math.sqrt(left / right))] : ch;
}

const shot = (sr: number, ch: Channels, peak = 0.9): Take => ({ sr, ch: finish(sr, centred(ch), peak, 40), loop: false });

// ---------------------------------------------------------------- struck and plucked

/** Adds a pair of slightly different channels so struck notes have width without phasing. */
function widen(sr: number, seconds: number, partials: Partial[], r: Rand, spread = 0.3): Channels {
  const side = () => modal(sr, seconds, partials.map((p) => ({ ...p, a: p.a * (1 - spread + r() * spread * 2), phase: p.phase ?? 0 })));
  return [side(), side()];
}

function thud(ch: Channels, sr: number, hz: number, level: number, t60: number, seed: number) {
  ch.forEach((c, side) => {
    const w = noise(seed + side);
    const lp = new Svf(sr, hz, 0.8);
    const n = Math.min(c.length, Math.round(sr * t60 * 1.2));
    for (let i = 0; i < n; i++) c[i] += lp.run(w()).lp * level * fall(i / sr, t60) * rise(i / sr, 0.001);
  });
}

/** Electric piano: a tine and tone bar heard through a pickup that bites harder when hit harder. */
function rhodes(sr: number, midi: number): Take {
  const f = midiHz(midi);
  const n = Math.ceil(sr * 3.6);
  const long = lerp(5.5, 2.6, clamp((midi - 36) / 48, 0, 1));
  const r = rand(midi);
  const bark = lerp(1.15, 0.55, clamp((midi - 40) / 45, 0, 1));
  const out = new Float32Array(n);
  const still = new Pole(sr, 20);
  const drift = 1 + (r() - 0.5) * 0.0012;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const body = fall(t, long) * (0.8 + 0.2 * fall(t, 0.35));
    const w = TAU * f * t;
    const tine = Math.sin(w * drift) * body;
    const bar = 0.22 * Math.sin(w * 2.003) * fall(t, long * 0.5);
    const bell = 0.17 * Math.sin(w * 7.07 + 0.6 * Math.sin(w)) * fall(t, 0.55) + 0.05 * Math.sin(w * 14.2) * fall(t, 0.22);
    const x = tine + bar;
    // Off-centre pickup: adds even harmonics while the tine still swings wide.
    const picked = Math.tanh(x * bark * 1.25 + 0.42) - Math.tanh(0.42);
    // A pickup only hears movement, so the offset itself stays out.
    out[i] = rise(t, 0.0018) * ((picked - still.run(picked)) * 0.85 + bell);
  }
  const ch: Channels = [out];
  thud(ch, sr, 420, 0.25, 0.03, midi);
  return shot(sr, ch);
}

interface PianoTone {
  bright: number;
  hammer: number;
  long: number;
  tilt: number;
}

function pianoNote(p: PianoTone, seed: number) {
  return (sr: number, midi: number): Take => {
    const f = midiHz(midi);
    const r = rand(seed + midi * 7);
    const stiff = 0.00028 * 2 ** ((midi - 60) / 14);
    const long = p.long * lerp(1.35, 0.35, clamp((midi - 30) / 66, 0, 1));
    const partials: Partial[] = [];
    for (let k = 1; k <= 40; k++) {
      const fk = f * k * Math.sqrt(1 + stiff * k * k);
      if (fk > 11000) break;
      // Struck at about an eighth of the string: every eighth partial is weak.
      const strike = Math.abs(Math.sin((k * Math.PI) / 8.2)) + 0.05;
      const a = (strike / k ** p.tilt) * Math.exp(-(fk / p.bright));
      const t60 = long / (1 + (k - 1) * 0.22);
      const beat = 0.18 + r() * 0.4;
      partials.push({ f: fk - beat / 2, a: a * 0.6, t60: t60 * 0.55, phase: r() * 0.4 });
      partials.push({ f: fk + beat / 2, a: a * 0.4, t60: t60 * 1.35, phase: r() * 0.4 });
    }
    const ch = widen(sr, Math.min(4.2, long * 0.9), partials, r, 0.35);
    thud(ch, sr, 900 * (p.hammer + 0.4), p.hammer * 0.6, 0.025, seed + midi);
    thud(ch, sr, 130, 0.25 * p.hammer + 0.05, 0.07, seed + midi + 5);
    for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= rise(i / sr, 0.0012 + (1 - p.hammer) * 0.004);
    return shot(sr, ch);
  };
}

interface Bar {
  /** Ratio to the note, level, seconds to -60 dB at middle C. */
  modes: [number, number, number][];
  mallet: number;
  tremolo?: number;
  width?: number;
}

/** Bars, tines, bells and glass: a handful of ringing modes and a mallet. */
function bar(p: Bar, seed: number) {
  return (sr: number, midi: number): Take => {
    const f = midiHz(midi);
    const r = rand(seed + midi);
    const shorter = 2 ** ((60 - midi) / 26);
    const partials = p.modes.map(([ratio, a, t]) => ({ f: f * ratio, a, t60: t * shorter, phase: r() * 0.3 }));
    const len = Math.min(4.5, Math.max(...partials.map((x) => x.t60)) * 0.85);
    const ch = widen(sr, len, partials, r, p.width ?? 0.25);
    thud(ch, sr, Math.min(6000, f * 5), p.mallet, 0.012, seed + midi);
    const depth = p.tremolo ?? 0;
    if (depth) {
      ch.forEach((c, side) => {
        for (let i = 0; i < c.length; i++) c[i] *= 1 - depth * (0.5 + 0.5 * Math.sin(TAU * 4.6 * (i / sr) + side * 1.2));
      });
    }
    return shot(sr, ch);
  };
}

/** Plucked string (Karplus-Strong) with a soft pick. */
function pluck(damp: number, pick: number, seed: number) {
  return (sr: number, midi: number): Take => {
    const f = midiHz(midi);
    const seconds = lerp(3.4, 1.6, clamp((midi - 36) / 48, 0, 1));
    const one = (side: number) => {
      const n = Math.ceil(sr * seconds);
      const out = new Float32Array(n);
      // The string's length in samples. The damping filter takes `damp` of it, the line the whole
      // samples and an all-pass the rest, which keeps short, high strings in tune too.
      const period = sr / (f * (1 + (side - 0.5) * 0.0009)) - damp;
      const size = Math.floor(period - 0.3);
      const rest = period - size;
      const pass = (1 - rest) / (1 + rest);
      const line = new Float32Array(size);
      const w = noise(seed + midi * 3 + side);
      const soft = new Pole(sr, pick);
      for (let i = 0; i < size; i++) line[i] = soft.run(w());
      const middle = line.reduce((sum, x) => sum + x, 0) / size;
      for (let i = 0; i < size; i++) line[i] -= middle; // a string swings around its place
      const loss = Math.exp(-6.9078 / (f * seconds * 1.15));
      let pos = 0, prev = 0, ap = 0;
      for (let i = 0; i < n; i++) {
        const x = line[pos];
        const y = (x * (1 - damp) + prev * damp) * loss;
        prev = x;
        const tuned = pass * y + ap;
        ap = y - pass * tuned;
        line[pos] = tuned;
        pos = (pos + 1) % size;
        out[i] = x;
      }
      return out;
    };
    return shot(sr, [one(0), one(1)]);
  };
}

/** A short sung syllable: pulse train through moving vowel formants, for chopped vocal hooks. */
const VOWELS: Record<string, [number, number, number][]> = {
  a: [[800, 1, 90], [1180, 0.55, 100], [2850, 0.16, 140], [3700, 0.08, 170]],
  e: [[480, 1, 70], [1950, 0.42, 110], [2700, 0.28, 140], [3600, 0.08, 170]],
  o: [[460, 1, 70], [820, 0.5, 80], [2700, 0.07, 140], [3500, 0.05, 170]],
  u: [[340, 1, 60], [700, 0.22, 80], [2600, 0.04, 140], [3400, 0.03, 170]],
};

function syllable(from: string, to: string, seconds: number, seed: number) {
  return (sr: number, midi: number): Take => {
    const f = midiHz(midi);
    const n = Math.ceil(sr * seconds);
    const one = (side: number) => {
      const out = new Float32Array(n);
      const r = rand(seed + side * 19);
      const w = noise(seed + 3 + side);
      const filters = VOWELS[from].map(([hz, , bw]) => new Svf(sr, hz, hz / bw));
      const breath = new Svf(sr, 3400, 0.9);
      const a = VOWELS[from];
      const b = VOWELS[to];
      let ph = r();
      let wob = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const x = clamp((t / seconds) * 2.2 - 0.35, 0, 1);
        if (i % 32 === 0) {
          filters.forEach((s, j) => {
            const hz = lerp(a[j][0], b[j][0], x);
            s.set(hz, hz / lerp(a[j][2], b[j][2], x));
          });
          wob += (r() - 0.5) * 0.0016;
          wob *= 0.96;
        }
        const glide = 1 - 0.055 * Math.exp(-t / 0.035) + 0.006 * Math.sin(TAU * 5.4 * t) * clamp(t * 4 - 0.6, 0, 1) + wob;
        ph += (f * glide * (1 + side * 0.0016)) / sr;
        ph -= Math.floor(ph);
        // Rounded glottal pulse: opens slowly, shuts fast.
        const pulse = ph < 0.6 ? Math.sin((ph / 0.6) * Math.PI * 0.5) ** 2 : ph < 0.72 ? 1 - (ph - 0.6) / 0.12 : 0;
        const air = breath.run(w()).bp * 0.05;
        const src = pulse - 0.38 + air;
        let y = 0;
        filters.forEach((s, j) => { y += s.run(src).bp * lerp(a[j][1], b[j][1], x); });
        out[i] = y * rise(t, 0.022) * rise(seconds - t, seconds * 0.45);
      }
      return out;
    };
    return shot(sr, [one(0), one(1)]);
  };
}

// ---------------------------------------------------------------- pads (spectral synthesis)

function ifft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = TAU / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

interface Pad {
  /** Level of harmonic h at frequency hz. */
  amp: (h: number, hz: number) => number;
  /** Ratio of harmonic h, 1..count. Defaults to a plain harmonic series. */
  ratio?: (h: number) => number;
  count: number;
  /** Width of the first harmonic in cents, and how it grows with h. */
  cents: number;
  grow?: number;
  air?: number;
}

const PAD_SR = 32000;
const PAD_N = 1 << 17;

/**
 * Smears every harmonic into a narrow band of random-phase partials and turns the whole
 * spectrum into sound at once. The result sounds like a large ensemble and loops perfectly.
 */
function pad(p: Pad, seed: number) {
  return (_sr: number, midi: number): Take => {
    const f = midiHz(midi);
    const mag = new Float64Array(PAD_N / 2);
    const hzPerBin = PAD_SR / PAD_N;
    for (let h = 1; h <= p.count; h++) {
      const hz = f * (p.ratio ? p.ratio(h) : h);
      if (hz > PAD_SR * 0.44) break;
      const a = p.amp(h, hz);
      if (a < 0.0002) continue;
      const bw = (2 ** (p.cents / 1200) - 1) * f * h ** (p.grow ?? 1);
      const sigma = Math.max(0.6, bw / 2 / hzPerBin);
      const mid = hz / hzPerBin;
      const reach = Math.ceil(sigma * 4);
      const norm = a / Math.sqrt(sigma);
      for (let b = Math.max(1, Math.floor(mid - reach)); b <= mid + reach && b < mag.length; b++) {
        const x = (b - mid) / sigma;
        mag[b] += norm * Math.exp(-0.5 * x * x);
      }
    }
    if (p.air) for (let b = 1; b < mag.length; b++) mag[b] += p.air * 0.02 * Math.exp(-(((Math.log2((b * hzPerBin) / 3200)) / 1.1) ** 2));
    const side = (s: number): Float32Array<ArrayBuffer> => {
      const r = rand(seed + midi * 101 + s * 7919);
      const re = new Float64Array(PAD_N), im = new Float64Array(PAD_N);
      for (let b = 1; b < mag.length; b++) {
        const ph = r() * TAU;
        re[b] = mag[b] * Math.cos(ph);
        im[b] = mag[b] * Math.sin(ph);
        re[PAD_N - b] = re[b];
        im[PAD_N - b] = -im[b];
      }
      ifft(re, im);
      const out = new Float32Array(PAD_N);
      let sum = 0;
      for (let i = 0; i < PAD_N; i++) sum += re[i] * re[i];
      const g = 0.16 / Math.sqrt(sum / PAD_N);
      for (let i = 0; i < PAD_N; i++) out[i] = clamp(re[i] * g, -1, 1);
      return out;
    };
    return { sr: PAD_SR, ch: [side(0), side(1)], loop: true };
  };
}

const bump = (hz: number, at: number, octaves: number) => Math.exp(-0.5 * (Math.log2(hz / at) / octaves) ** 2);

// ---------------------------------------------------------------- textures

const BED_SR = 24000;

/** A long stereo loop of noise or tiny events. */
function bed(seconds: number, make: (sr: number, n: number, side: number) => Float32Array<ArrayBuffer>, peak = 0.8): Instrument {
  const make1 = (): Take => {
    const fold = Math.round(BED_SR * 1.2);
    const n = Math.round(BED_SR * seconds) + fold;
    // Slow noise sways far below hearing, which would only eat up the room for the rest.
    const audible = (side: number) => {
      const cut = new Svf(BED_SR, 30, 0.7);
      return make(BED_SR, n, side).map((x) => cut.run(x).hp);
    };
    const ch = loopable([audible(0), audible(1)], fold);
    let max = 1e-6;
    for (const c of ch) for (const v of c) max = Math.max(max, Math.abs(v));
    for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= peak / max;
    return { sr: BED_SR, ch, loop: true };
  };
  return { lo: 60, hi: 60, step: 12, make: make1 };
}

function vinyl(sr: number, n: number, side: number) {
  const out = new Float32Array(n);
  const shared = rand(4);
  const own = rand(40 + side);
  const hiss = pink(50 + side);
  const low = new Pole(sr, 120);
  for (let i = 0; i < n; i++) out[i] = hiss() * 0.035 + Math.sin((TAU * 50 * i) / sr) * 0.004 + low.run(own() - 0.5) * 0.02;
  const pops = Math.round((n / sr) * 13);
  for (let j = 0; j < pops; j++) {
    const at = Math.floor(shared() * (n - 400));
    const big = shared() < 0.06;
    const level = (big ? 0.55 : 0.05 + shared() ** 3 * 0.3) * (0.4 + own() * 0.6);
    const hz = 900 + shared() * 5200;
    const t = big ? 0.0016 : 0.0005;
    for (let i = 0; i < 380; i++) out[at + i] += level * Math.sin((TAU * hz * i) / sr) * Math.exp(-i / sr / t);
  }
  return out;
}

function rain(sr: number, n: number, side: number) {
  const out = new Float32Array(n);
  const r = rand(70 + side);
  const w = pink(80 + side);
  const hp = new Svf(sr, 900, 0.7);
  for (let i = 0; i < n; i++) out[i] = hp.run(w()).hp * 0.14;
  for (let j = 0; j < (n / sr) * 190; j++) {
    const at = Math.floor(r() * (n - 900));
    const hz = 1400 + r() ** 2 * 7000;
    const level = 0.02 + r() ** 4 * 0.5;
    const t = 0.0012 + r() * 0.004;
    for (let i = 0; i < 700; i++) out[at + i] += level * Math.sin((TAU * hz * (1 + i * 0.00012) * i) / sr) * Math.exp(-i / sr / t);
  }
  return out;
}

function sea(sr: number, n: number, side: number) {
  const out = new Float32Array(n);
  const w = pink(90 + side);
  const lp = new Svf(sr, 900, 0.6);
  const period = n / sr / 2;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const x = ((t / period + side * 0.06) % 1 + 1) % 1;
    const wave = x < 0.42 ? (x / 0.42) ** 2.2 : Math.exp(-(x - 0.42) * 5);
    if (i % 32 === 0) lp.set(300 + 3600 * wave, 0.6);
    out[i] = lp.run(w()).lp * (0.18 + wave);
  }
  return out;
}

function wind(sr: number, n: number, side: number) {
  const out = new Float32Array(n);
  const w = pink(100 + side);
  const r = rand(110);
  const a = new Svf(sr, 400, 5);
  const b = new Svf(sr, 900, 7);
  let gust = 0.5, aim = 0.5;
  for (let i = 0; i < n; i++) {
    if (i % 4800 === 0) aim = 0.15 + r() * 0.85;
    gust += (aim - gust) * 0.00004;
    if (i % 32 === 0) {
      a.set(230 + 420 * gust, 4.5);
      b.set(620 + 900 * gust * gust + side * 30, 7);
    }
    const x = w();
    out[i] = (a.run(x).bp + b.run(x).bp * 0.5 * gust) * (0.25 + gust * gust);
  }
  return out;
}

function hall(sr: number, n: number, side: number) {
  const out = new Float32Array(n);
  const w = pink(120 + side);
  const lp = new Svf(sr, 210, 0.7);
  const band = new Svf(sr, 74, 6);
  for (let i = 0; i < n; i++) {
    const x = w();
    out[i] = lp.run(x).lp * 0.8 + band.run(x).bp * 0.5 * (0.7 + 0.3 * Math.sin((TAU * 2 * i) / n + side));
  }
  return out;
}

function birds(sr: number, n: number, side: number) {
  const out = new Float32Array(n);
  const r = rand(130);
  const w = pink(131 + side);
  const hp = new Svf(sr, 1800, 0.7);
  for (let i = 0; i < n; i++) out[i] = hp.run(w()).hp * 0.01;
  const calls = Math.round((n / sr) * 0.9);
  for (let c = 0; c < calls; c++) {
    let at = Math.floor(r() * (n - sr * 1.3));
    const base = 2300 + r() * 2900;
    const pan = r();
    const level = (0.06 + r() * 0.2) * (side ? pan : 1 - pan);
    const count = 2 + Math.floor(r() * 6);
    const bend = (r() - 0.4) * 1500;
    const trill = r() < 0.4 ? 30 + r() * 30 : 0;
    for (let k = 0; k < count; k++) {
      const len = Math.floor(sr * (0.035 + r() * 0.075));
      let ph = 0;
      for (let i = 0; i < len && at + i < n; i++) {
        const x = i / len;
        ph += (base + bend * x + (trill ? 260 * Math.sin((TAU * trill * i) / sr) : 0)) / sr;
        out[at + i] += Math.sin(TAU * ph) * Math.sin(Math.PI * x) ** 1.5 * level;
      }
      at += len + Math.floor(sr * (0.02 + r() * 0.07));
    }
  }
  return out;
}

function station(sr: number, n: number, side: number) {
  const out = new Float32Array(n);
  const w = noise(140 + side);
  const r = rand(141);
  const bp = new Svf(sr, 1500, 1.4);
  let level = 0.3, aim = 0.3, hz = 700, ph = 0;
  for (let i = 0; i < n; i++) {
    if (i % 3000 === 0) { aim = r() ** 2; if (r() < 0.2) hz = 300 + r() * 1500; }
    level += (aim - level) * 0.0004;
    ph += (hz + 30 * Math.sin((TAU * 3 * i) / n)) / sr;
    out[i] = bp.run(w() * (0.2 + level) + Math.sin(TAU * ph) * 0.05 * (1 - level)).bp;
  }
  return out;
}

// ---------------------------------------------------------------- the library

const range = (lo: number, hi: number, step: number, make: Instrument["make"]): Instrument => ({ lo, hi, step, make });

/** Named like their closest relatives on strudel.cc, so exported code still finds a sound there. */
export const INSTRUMENTS: Record<string, Instrument> = {
  gm_epiano1: range(36, 84, 6, rhodes),
  piano: range(30, 96, 6, pianoNote({ bright: 3600, hammer: 0.9, long: 5.5, tilt: 0.95 }, 300)),
  gm_piano: range(30, 96, 6, pianoNote({ bright: 900, hammer: 0.25, long: 6.5, tilt: 1.25 }, 310)),
  gm_vibraphone: range(48, 90, 7, bar({ modes: [[1, 1, 4.6], [4, 0.22, 1.7], [10.1, 0.07, 0.5]], mallet: 0.12, tremolo: 0.3 }, 320)),
  gm_marimba: range(42, 90, 6, bar({ modes: [[1, 1, 1.1], [3.98, 0.32, 0.28], [9.6, 0.12, 0.09]], mallet: 0.4 }, 330)),
  gm_kalimba: range(48, 90, 6, bar({ modes: [[1, 1, 2.1], [2.01, 0.06, 0.8], [5.42, 0.24, 0.24], [11.6, 0.1, 0.08]], mallet: 0.5 }, 340)),
  gm_music_box: range(60, 102, 7, bar({ modes: [[1, 1, 2.8], [2.0, 0.12, 1.5], [6.27, 0.22, 0.5], [9.1, 0.07, 0.25]], mallet: 0.3 }, 350)),
  gm_celesta: range(54, 100, 7, bar({ modes: [[1, 1, 3], [2, 0.18, 1.7], [4.02, 0.2, 0.8], [6.8, 0.06, 0.3]], mallet: 0.16 }, 360)),
  gm_glockenspiel: range(66, 108, 7, bar({ modes: [[1, 1, 3], [2.76, 0.34, 1.6], [5.4, 0.16, 0.8], [8.93, 0.06, 0.4]], mallet: 0.3 }, 370)),
  gm_tubular_bells: range(42, 84, 7, bar({ modes: [[0.5, 0.3, 6], [1, 1, 6.4], [1.19, 0.42, 4.2], [1.5, 0.35, 3.6], [2, 0.6, 3.4], [2.52, 0.28, 2], [2.66, 0.2, 1.8], [3.01, 0.24, 1.6], [4.17, 0.18, 1], [5.43, 0.12, 0.6]], mallet: 0.2, width: 0.45 }, 380)),
  wineglass: range(54, 96, 7, bar({ modes: [[1, 1, 5.5], [2.32, 0.26, 3.2], [4.25, 0.14, 1.6], [6.63, 0.07, 0.8]], mallet: 0.06, width: 0.4 }, 390)),
  // A wet finger going round the rim: the same glass, but it never stops.
  wineglass_slow: range(54, 96, 7, pad({ count: 5, cents: 9, grow: 0.5, ratio: (h) => [1, 2, 2.32, 4.25, 6.63][h - 1], amp: (h) => [1, 0.16, 0.13, 0.09, 0.05][h - 1], air: 0.12 }, 395)),
  gm_koto: range(42, 84, 6, pluck(0.42, 5200, 400)),
  gm_acoustic_guitar_nylon: range(40, 84, 6, pluck(0.5, 2100, 410)),
  gm_voice_oohs: range(48, 78, 5, syllable("u", "a", 0.62, 420)),
  gm_synth_choir: range(48, 78, 5, syllable("e", "a", 0.42, 430)),
  gm_lead_6_voice: range(48, 78, 5, syllable("o", "u", 0.5, 440)),

  gm_string_ensemble_1: range(30, 90, 6, pad({ count: 90, cents: 34, grow: 0.9, amp: (h, hz) => (1 / h) * (0.35 + bump(hz, 420, 0.8) + 0.8 * bump(hz, 1600, 0.7) + 0.35 * bump(hz, 3000, 0.5)) * Math.exp(-hz / 6500), air: 0.1 }, 500)),
  gm_pad_warm: range(30, 90, 6, pad({ count: 60, cents: 42, grow: 0.85, amp: (h, hz) => (h % 2 ? 1 : 0.55) * h ** -1.55 * Math.exp(-hz / 2600) }, 510)),
  gm_choir_aahs: range(36, 84, 6, pad({ count: 80, cents: 38, grow: 0.95, amp: (h, hz) => h ** -0.7 * (0.05 + bump(hz, 760, 0.28) + 0.6 * bump(hz, 1180, 0.2) + 0.2 * bump(hz, 2850, 0.18) + 0.12 * bump(hz, 3700, 0.16)), air: 0.09 }, 520)),
  gm_pad_halo: range(42, 90, 6, pad({ count: 14, cents: 16, grow: 0.8, ratio: (h) => [1, 2, 3, 4, 5.02, 6, 8.04, 10.1, 12, 13.2, 16.1, 20, 24.2, 28][h - 1], amp: (h, hz) => [1, 0.5, 0.18, 0.3, 0.1, 0.09, 0.16, 0.06, 0.05, 0.05, 0.05, 0.03, 0.03, 0.02][h - 1] * Math.exp(-hz / 9000) }, 530)),
  gm_pad_new_age: range(36, 84, 6, pad({ count: 24, cents: 95, grow: 0.7, amp: (h, hz) => h ** -1.15 * Math.exp(-hz / 3400), air: 0.1 }, 540)),
  gm_pad_bowed: range(24, 72, 6, pad({ count: 9, cents: 30, grow: 0.75, ratio: (h) => [1, 1.5, 2.01, 2.83, 3.76, 5.12, 6.7, 8.4, 11.1][h - 1], amp: (h, hz) => [1, 0.35, 0.55, 0.42, 0.3, 0.26, 0.17, 0.1, 0.07][h - 1] * Math.exp(-hz / 5200) }, 550)),

  vinyl: bed(9, vinyl),
  gm_fx_rain: bed(8, rain, 0.7),
  gm_seashore: bed(17, sea),
  wind: bed(13, wind),
  space: bed(10, hall),
  gm_bird_tweet: bed(14, birds, 0.7),
  static: bed(8, station, 0.7),
};

/** The zone whose root is closest to a note. */
export function zoneFor(name: string, midi: number): number {
  const ins = INSTRUMENTS[name];
  // Code can ask for a note that is no number. It gets the lowest one.
  const i = clamp(Math.round((midi - ins.lo) / ins.step) || 0, 0, Math.floor((ins.hi - ins.lo) / ins.step));
  return ins.lo + i * ins.step;
}
