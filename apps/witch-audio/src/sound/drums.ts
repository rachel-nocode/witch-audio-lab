// Drum kits, synthesised from scratch. Each voice was tuned against measurements of the
// classic machines (pitch curve, decay times, band balance); no recordings are used.
import { Pole, Svf, TAU, clamp, fall, finish, lerp, modal, mono, noise, rand, rise, sat, stereo } from "./dsp.ts";
import type { Channels, Partial } from "./dsp.ts";

export type Voice = (sr: number) => Channels;

// ---------------------------------------------------------------- kicks

interface Kick {
  /** Resting pitch in Hz, and how far above it the hit starts. */
  hz: number;
  sweep: number;
  /** Seconds for the pitch to fall by 1/e, plus a faster second stage for the snap. */
  fall: number;
  snap: number;
  snapFall: number;
  /** Time at full level, then seconds to -60 dB. */
  hold: number;
  decay: number;
  drive: number;
  click: number;
  /** Extra dirt after the main drive, 0..1. */
  dirt?: number;
  len: number;
}

function kick(k: Kick): Voice {
  return (sr) => {
    const w = noise(77);
    const click = new Svf(sr, 3200, 0.8);
    const body = new Svf(sr, 9000, 0.6);
    const dc = new Pole(sr, 18);
    let ph = 0;
    return finish(
      sr,
      mono(sr, k.len, (t) => {
        const hz = k.hz + k.sweep * Math.exp(-t / k.fall) + k.snap * Math.exp(-t / k.snapFall);
        ph += hz / sr;
        const amp = rise(t, 0.0012) * (t < k.hold ? 1 : fall(t - k.hold, k.decay));
        // A touch of triangle keeps the body audible on small speakers.
        const s = Math.sin(TAU * ph) + 0.09 * Math.sin(TAU * 3 * ph) * Math.exp(-t / 0.06);
        const c = click.run(w()).lp * k.click * Math.exp(-t / 0.0028);
        let x = sat(s * amp + c, k.drive);
        if (k.dirt) {
          const hard = clamp(x * (1 + k.dirt * 7), -1, 1);
          x = lerp(x, sat(hard + 0.12 * k.dirt, 1.6), k.dirt);
        }
        x = body.run(x).lp;
        return (x - dc.run(x)) * (k.dirt ? fall(Math.max(0, t - k.hold), k.decay * 1.4) ** 0.35 : 1);
      }),
      0.97,
    );
  };
}

/** Kick with a filtered, dark room tail baked in: the sound under most warehouse techno. */
function rumbleKick(base: Kick, amount: number): Voice {
  return (sr) => {
    const dry = kick(base)(sr)[0];
    const n = Math.ceil(sr * 0.46);
    const out = new Float32Array(n);
    const lines = [0.0297, 0.0371, 0.0411, 0.0533].map((s) => new Float32Array(Math.round(s * sr)));
    const damp = lines.map(() => new Pole(sr, 260));
    const pos = lines.map(() => 0);
    const low = new Svf(sr, 95, 0.9);
    const cut = new Svf(sr, 38, 0.7);
    for (let i = 0; i < n; i++) {
      const x = i < dry.length ? dry[i] : 0;
      let sum = 0;
      const taps = lines.map((l, j) => l[pos[j]]);
      for (const y of taps) sum += y;
      lines.forEach((l, j) => {
        l[pos[j]] = damp[j].run(x * 0.5 + (taps[j] - sum * 0.5) * 0.82);
        pos[j] = (pos[j] + 1) % l.length;
      });
      const wet = cut.run(low.run(sat(sum * 1.6, 2)).lp).hp;
      const t = i / sr;
      out[i] = x + wet * amount * rise(t - 0.05, 0.07) * fall(Math.max(0, t - 0.3), 0.3);
    }
    return finish(sr, [out], 0.97, 20);
  };
}

const K909: Kick = { hz: 54, sweep: 255, fall: 0.026, snap: 380, snapFall: 0.0032, hold: 0.045, decay: 0.34, drive: 1.5, click: 0.55, len: 0.6 };
const K808: Kick = { hz: 49.5, sweep: 42, fall: 0.012, snap: 90, snapFall: 0.004, hold: 0.006, decay: 0.95, drive: 1.15, click: 0.2, len: 1.3 };

const kicks909: Voice[] = [
  kick(K909),
  kick({ ...K909, hold: 0.03, decay: 0.2, click: 0.7, sweep: 290, len: 0.4 }),
  kick({ ...K909, hz: 50, hold: 0.07, decay: 0.55, drive: 1.9, len: 0.8 }),
  kick({ ...K909, hz: 51, drive: 3.4, hold: 0.09, decay: 0.42, click: 0.9, dirt: 0.12, len: 0.7 }),
  kick({ ...K909, hz: 50, drive: 5, hold: 0.12, decay: 0.45, click: 1, dirt: 0.55, sweep: 330, len: 0.7 }),
  kick({ ...K909, hz: 47, sweep: 120, fall: 0.03, snap: 60, click: 0.12, decay: 0.6, drive: 1.25, len: 0.85 }),
  rumbleKick({ ...K909, hz: 48, drive: 2.4, hold: 0.06, decay: 0.34 }, 0.62),
  rumbleKick({ ...K909, hz: 47, drive: 4, hold: 0.08, decay: 0.36, dirt: 0.3, click: 1 }, 0.8),
];

const kicks808: Voice[] = [
  kick(K808),
  kick({ ...K808, decay: 0.45, len: 0.7 }),
  kick({ ...K808, decay: 1.9, len: 2.2 }),
  kick({ ...K808, drive: 2.6, decay: 0.8, click: 0.35, sweep: 80 }),
  kick({ ...K808, hz: 44, sweep: 24, click: 0.05, decay: 1.4, len: 1.8 }),
];

// ---------------------------------------------------------------- snares, claps, rims

interface Snare {
  hz: number;
  bend: number;
  tone: number;
  toneT: number;
  noiseT: number;
  hiss: number;
  low: number;
  high: number;
  snap?: number;
}

function snare(p: Snare, seed = 5): Voice {
  return (sr) => {
    const w = noise(seed);
    const hp = new Svf(sr, p.low, 0.7);
    const lp = new Svf(sr, p.high, 0.7);
    let a = 0, b = 0;
    return finish(
      sr,
      mono(sr, Math.max(p.toneT, p.noiseT) * 1.15, (t) => {
        const bend = 1 + p.bend * Math.exp(-t / 0.014);
        a += (p.hz * bend) / sr;
        b += (p.hz * 1.61 * bend) / sr;
        const body = Math.sin(TAU * a) + 0.55 * Math.sin(TAU * b) * fall(t, p.toneT * 0.6);
        const n = lp.run(hp.run(w()).hp).lp;
        const env = 0.35 * fall(t, p.noiseT * 0.25) + 0.65 * fall(t, p.noiseT);
        return sat(rise(t, 0.0008) * (body * fall(t, p.toneT) * p.tone + n * env * p.hiss * (1 + (p.snap ?? 0) * Math.exp(-t / 0.004))), 1.5);
      }),
    );
  };
}

interface Clap {
  hz: number;
  q: number;
  gaps: number[];
  tail: number;
  tailLevel: number;
  air: number;
}

function clap(p: Clap, seed = 11): Voice {
  return (sr) => {
    const w = noise(seed);
    const bp = new Svf(sr, p.hz, p.q);
    const hp = new Svf(sr, 520, 0.7);
    const top = new Svf(sr, 6500, 0.6);
    const room = new Svf(sr, p.hz * 1.35, 0.7);
    const last = p.gaps[p.gaps.length - 1];
    return finish(
      sr,
      mono(sr, last + p.tail * 1.2, (t) => {
        let e = 0;
        for (const g of p.gaps) if (t >= g) e = Math.max(e, Math.exp(-(t - g) / (g === last ? 0.007 : 0.0034)));
        // The tail is the same noise heard through a small, dull room.
        const tail = t >= last ? p.tailLevel * fall(t - last, p.tail) : 0;
        const x = w();
        const band = hp.run(bp.run(x).bp).hp;
        const air = top.run(x).hp * p.air * Math.exp(-t / 0.03);
        return sat(e * (band * 1.5 + air) + tail * room.run(band * 2.2).lp, 1.3);
      }),
    );
  };
}

function rim(freqs: number[], t60: number, clickAmt: number, driveAmt = 1.6): Voice {
  return (sr) => {
    const ring = modal(sr, t60 * 2.2, freqs.map((f, i) => ({ f, a: 1 / (1 + i * 0.35), t60: t60 * (1 - i * 0.12) })));
    const w = noise(3);
    const bp = new Svf(sr, 2600, 0.8);
    for (let i = 0; i < ring.length; i++) {
      const t = i / sr;
      ring[i] = sat(ring[i] + bp.run(w()).bp * clickAmt * Math.exp(-t / 0.0022), driveAmt);
    }
    return finish(sr, [ring]);
  };
}

// ---------------------------------------------------------------- metal

/** Six detuned pulse oscillators, the metallic core of the 808, 606 and 78 cymbals. */
function pulseMetal(sr: number, seconds: number, freqs: number[]): Float32Array<ArrayBuffer> {
  const n = Math.ceil(sr * seconds);
  const out = new Float32Array(n);
  for (const f of freqs) {
    let ph = (f * 0.37) % 1;
    const dt = f / sr;
    for (let i = 0; i < n; i++) {
      let y = ph < 0.5 ? 1 : -1;
      // polyBLEP keeps the edges from folding back into harsh whistles
      for (const edge of [ph, (ph + 0.5) % 1]) {
        const s = edge === ph ? 1 : -1;
        if (edge < dt) { const x = edge / dt; y += s * (x + x - x * x - 1); }
        else if (edge > 1 - dt) { const x = (edge - 1) / dt; y += s * (x * x + x + x + 1); }
      }
      out[i] += y;
      ph += dt;
      if (ph >= 1) ph -= 1;
    }
  }
  return out;
}

const METAL_808 = [205.3, 304.4, 369.6, 522.7, 540, 800];
const METAL_606 = [245, 306, 365, 415, 437, 619];

interface PulseHat {
  freqs: number[];
  band: number;
  q: number;
  low: number;
  t60: number;
  /** Share of a quick first stage, for a sharper front. */
  tick: number;
  hiss: number;
}

function pulseHat(p: PulseHat, seed = 21): Voice {
  return (sr) => {
    const src = pulseMetal(sr, p.t60 * 1.15, p.freqs);
    const w = noise(seed);
    const bp = new Svf(sr, p.band, p.q);
    const hp = new Svf(sr, p.low, 0.8);
    const hp2 = new Svf(sr, p.low, 0.8);
    for (let i = 0; i < src.length; i++) {
      const t = i / sr;
      const x = bp.run(src[i] * 0.4 + w() * p.hiss).bp;
      const e = rise(t, 0.001) * (p.tick * fall(t, 0.045) + (1 - p.tick) * fall(t, p.t60));
      src[i] = hp2.run(hp.run(x).hp).hp * e;
    }
    return finish(sr, [src]);
  };
}

interface Cymbal {
  /** Partial range and how many. */
  lo: number;
  hi: number;
  count: number;
  /** Spectrum peak and its width in octaves. */
  peak: number;
  width: number;
  /** Seconds to -60 dB at the bottom and at the top. */
  tLow: number;
  tHigh: number;
  hiss: number;
  hissHz: number;
  hissT: number;
  stick: number;
  /** Loud named partials: [Hz, level, t60]. */
  bell?: [number, number, number][];
  cut: number;
  len: number;
}

/** Cymbals as a dense cloud of ringing partials plus noise, like a struck plate. */
function cymbal(p: Cymbal, seed: number): (side: number) => Voice {
  return (side) => (sr) => {
    const shared = rand(seed);
    const own = rand(seed * 31 + side * 977 + 1);
    const partials: Partial[] = [];
    for (let i = 0; i < p.count; i++) {
      const u = (i + shared()) / p.count;
      const f = p.lo * (p.hi / p.lo) ** (u ** 0.8);
      const oct = Math.log2(f / p.peak) / p.width;
      const a = Math.exp(-0.5 * oct * oct) * (0.35 + shared() * 0.65);
      partials.push({ f: f * (1 + (own() - 0.5) * 0.002), a, t60: lerp(p.tLow, p.tHigh, u) * (0.7 + shared() * 0.6), phase: own() * TAU });
    }
    for (const [f, a, t60] of p.bell ?? []) partials.push({ f, a: a * p.count ** 0.5, t60, phase: own() * TAU });
    const ring = modal(sr, p.len, partials);
    const w = noise(seed + side * 13 + 7);
    const band = new Svf(sr, p.hissHz, 0.7);
    const hp = new Svf(sr, p.cut, 0.75);
    const hp2 = new Svf(sr, p.cut * 0.8, 0.7);
    const norm = 1 / Math.sqrt(p.count);
    for (let i = 0; i < ring.length; i++) {
      const t = i / sr;
      const n = band.run(w()).bp;
      const x = ring[i] * norm * rise(t, 0.0015) + n * (p.hiss * fall(t, p.hissT) + p.stick * Math.exp(-t / 0.0025));
      ring[i] = hp2.run(hp.run(x).hp).hp;
    }
    return [ring];
  };
}

const plate = (p: Cymbal, seed: number, peak = 0.95): Voice => (sr) => finish(sr, cymbal(p, seed)(0)(sr), peak, 12);
const widePlate = (p: Cymbal, seed: number, peak = 0.95): Voice => (sr) => finish(sr, stereo((side) => cymbal(p, seed)(side)(sr)), peak, 30);

const HAT909: Cymbal = { lo: 420, hi: 15000, count: 120, peak: 6200, width: 1.15, tLow: 0.14, tHigh: 0.13, hiss: 0.8, hissHz: 6300, hissT: 0.13, stick: 1, cut: 330, len: 0.2 };
const hat909 = (t: number, seed: number, over: globalThis.Partial<Cymbal> = {}): Voice =>
  plate({ ...HAT909, tLow: t, tHigh: t * 0.9, hissT: t, len: t * 1.25 + 0.02, ...over }, seed);

/** The same metal, ringing for a shorter or longer time. */
const ringing = (p: Cymbal, by: number): Cymbal => ({ ...p, tLow: p.tLow * by, tHigh: p.tHigh * by, len: p.len * by, bell: p.bell?.map(([hz, level, t60]) => [hz, level, t60 * by]) });

const RIDE909: Cymbal = { lo: 420, hi: 16500, count: 190, peak: 7000, width: 1.05, tLow: 1.9, tHigh: 1.6, hiss: 0.22, hissHz: 8200, hissT: 0.5, stick: 1.5, cut: 330, len: 1.9, bell: [[5224, 0.1, 1.9], [5573, 0.09, 1.8], [7190, 0.07, 1.4], [623, 0.07, 1.2]] };
const CRASH909: Cymbal = { lo: 380, hi: 15500, count: 260, peak: 4900, width: 1.35, tLow: 2.6, tHigh: 2, hiss: 0.55, hissHz: 5600, hissT: 1.6, stick: 0.8, cut: 260, len: 2.2, bell: [[448, 0.15, 1.3], [623, 0.11, 1.2], [3490, 0.09, 1.7], [4696, 0.1, 1.7]] };

// ---------------------------------------------------------------- skins, wood and shakers

function drum(hz: number, bend: number, bendT: number, t60: number, skin: number, over = 1.59, seed = 9): Voice {
  return (sr) => {
    const w = noise(seed);
    const slap = new Svf(sr, hz * 6, 0.9);
    let a = 0, b = 0;
    return finish(
      sr,
      mono(sr, t60 * 1.15, (t) => {
        const f = hz * (1 + bend * Math.exp(-t / bendT));
        a += f / sr;
        b += (f * over) / sr;
        const x = Math.sin(TAU * a) * fall(t, t60) + 0.35 * Math.sin(TAU * b) * fall(t, t60 * 0.4) + slap.run(w()).bp * skin * Math.exp(-t / 0.006);
        return sat(x * rise(t, 0.001), 1.35);
      }),
    );
  };
}

/** A shake is a soft swell of grains, not a hit. */
function shaker(center: number, q: number, attack: number, t60: number, grain: number, seed = 41): Voice {
  return (sr) => {
    const w = noise(seed);
    const r = rand(seed + 1);
    const bp = new Svf(sr, center, q);
    const hp = new Svf(sr, center * 0.55, 0.8);
    let g = 0;
    return finish(
      sr,
      mono(sr, attack + t60 * 1.2, (t) => {
        if (r() < 0.05) g = 0.4 + r() * 0.6;
        g *= 0.9992;
        const e = t < attack ? (t / attack) ** 1.6 : fall(t - attack, t60);
        return hp.run(bp.run(w()).bp).hp * e * lerp(1, g, grain);
      }),
    );
  };
}

function tambourine(t60: number, seed = 61): Voice {
  return (sr) => {
    const r = rand(seed);
    const partials: Partial[] = [];
    for (let j = 0; j < 7; j++) {
      const at = j === 0 ? 0 : r() * 0.03;
      for (let i = 0; i < 16; i++) {
        partials.push({ f: 4200 + r() * 7600, a: (0.3 + r() * 0.7) * (j === 0 ? 1 : 0.6), t60: t60 * (0.4 + r() * 0.8), at, phase: r() * TAU });
      }
    }
    return finish(sr, [modal(sr, t60 * 1.4, partials)]);
  };
}

const struck = (partials: [number, number, number][], click = 0.2, drive = 1.2): Voice => (sr) => {
  const len = Math.max(...partials.map((p) => p[2])) * 1.15;
  const ring = modal(sr, len, partials.map(([f, a, t60]) => ({ f, a, t60 })));
  const w = noise(88);
  const hp = new Svf(sr, 2400, 0.7);
  for (let i = 0; i < ring.length; i++) {
    const t = i / sr;
    ring[i] = sat(ring[i] * rise(t, 0.0006) + hp.run(w()).bp * click * Math.exp(-t / 0.0016), drive);
  }
  return finish(sr, [ring]);
};

/** Two square tones through a band pass: the cowbell. */
function cowbell(f1: number, f2: number, t60: number): Voice {
  return (sr) => {
    const src = pulseMetal(sr, t60 * 1.1, [f1, f2]);
    const bp = new Svf(sr, f2 * 1.05, 1.6);
    for (let i = 0; i < src.length; i++) {
      const t = i / sr;
      src[i] = bp.run(src[i]).bp * (0.6 * fall(t, 0.09) + 0.4 * fall(t, t60));
    }
    return finish(sr, [src]);
  };
}

/** Tiny digital debris for minimal and glitchy percussion. */
function glitch(seed: number): Voice {
  return (sr) => {
    const r = rand(seed);
    const kind = Math.floor(r() * 4);
    const f = 300 * 2 ** (r() * 4.5);
    const t60 = 0.02 + r() * 0.08;
    const ratio = 1 + r() * 6;
    const w = noise(seed);
    const bp = new Svf(sr, f * 2, 4 + r() * 8);
    let ph = 0, held = 0, count = 0;
    const step = 1 + Math.floor(r() * 24);
    return finish(
      sr,
      mono(sr, t60 * 1.4 + 0.01, (t) => {
        const e = fall(t, t60);
        ph += (f * (kind === 1 ? 1 + 5 * Math.exp(-t / 0.004) : 1)) / sr;
        if (kind === 0) return Math.sin(TAU * ph + 4 * e * Math.sin(TAU * ph * ratio)) * e;
        if (kind === 1) return Math.sin(TAU * ph) * e;
        if (kind === 2) return bp.run(w()).bp * e;
        if (count++ % step === 0) held = w();
        return held * e;
      }),
      0.9,
    );
  };
}

// ---------------------------------------------------------------- the kits

const conga = (hz: number, t60: number, skin: number) => drum(hz, 0.12, 0.012, t60, skin, 1.51);
const tom909 = (hz: number, t60: number) => drum(hz, 0.75, 0.022, t60, 0.35, 1.5);

/** Kit sounds by the names Strudel uses, so the same code also plays on strudel.cc. */
export const KITS: Record<string, Record<string, Voice[]>> = {
  tr909: {
    bd: kicks909,
    sd: [
      snare({ hz: 118, bend: 0.75, tone: 1, toneT: 0.17, noiseT: 0.36, hiss: 1.25, low: 1000, high: 9500, snap: 0.5 }),
      snare({ hz: 122, bend: 0.75, tone: 0.8, toneT: 0.12, noiseT: 0.2, hiss: 1.35, low: 1500, high: 10500, snap: 0.7 }),
      snare({ hz: 118, bend: 0.8, tone: 1, toneT: 0.2, noiseT: 0.55, hiss: 1.1, low: 800, high: 8000 }),
    ],
    cp: [
      clap({ hz: 1150, q: 1.5, gaps: [0, 0.0108, 0.0214, 0.0322], tail: 0.4, tailLevel: 0.5, air: 0.13 }),
      clap({ hz: 1020, q: 1.8, gaps: [0, 0.0102, 0.0198], tail: 0.26, tailLevel: 0.4, air: 0.08 }, 12),
      clap({ hz: 1350, q: 1.1, gaps: [0, 0.009, 0.019, 0.031, 0.04], tail: 0.62, tailLevel: 0.55, air: 0.2 }, 13),
    ],
    rim: [rim([224, 475, 1690], 0.05, 0.9), rim([310, 690, 1980], 0.035, 1.1)],
    hh: [hat909(0.17, 201), hat909(0.1, 202), hat909(0.23, 203), hat909(0.065, 204, { peak: 7600, cut: 2400 })],
    oh: [
      hat909(0.62, 211, { peak: 6900, hiss: 0.6, hissHz: 7600, bell: [[1498, 0.05, 0.4], [3811, 0.1, 0.5], [3885, 0.1, 0.5]] }),
      hat909(0.34, 212, { peak: 7000, hiss: 0.6, hissHz: 7600 }),
      hat909(0.8, 213, { peak: 6400, hiss: 0.5, hissHz: 7400 }),
    ],
    rd: [plate(RIDE909, 221), plate({ ...ringing(RIDE909, 0.5), peak: 7600 }, 222)],
    cr: [widePlate(CRASH909, 231), widePlate({ ...CRASH909, tLow: 2.8, tHigh: 2.2, len: 3.2 }, 232)],
    lt: [tom909(62, 0.42)],
    mt: [tom909(80, 0.36)],
    ht: [tom909(100, 0.32)],
  },
  tr808: {
    bd: kicks808,
    sd: [
      snare({ hz: 172, bend: 0.12, tone: 1, toneT: 0.16, noiseT: 0.16, hiss: 0.55, low: 1100, high: 8500 }),
      snare({ hz: 172, bend: 0.12, tone: 0.8, toneT: 0.13, noiseT: 0.24, hiss: 0.85, low: 1300, high: 9500 }),
    ],
    cp: [
      clap({ hz: 1080, q: 1.35, gaps: [0, 0.0105, 0.021, 0.0318], tail: 0.42, tailLevel: 0.42, air: 0.12 }, 15),
      clap({ hz: 980, q: 1.3, gaps: [0, 0.0105, 0.021, 0.0318], tail: 0.8, tailLevel: 0.4, air: 0.1 }, 16),
    ],
    rim: [rim([490, 1667], 0.022, 0.7)],
    hh: [pulseHat({ freqs: METAL_808, band: 10200, q: 1.1, low: 7800, t60: 0.1, tick: 0.25, hiss: 0.1 }), pulseHat({ freqs: METAL_808, band: 10600, q: 1.1, low: 8200, t60: 0.06, tick: 0.3, hiss: 0.1 })],
    oh: [pulseHat({ freqs: METAL_808, band: 7900, q: 1.5, low: 6200, t60: 0.62, tick: 0.12, hiss: 0.06 }), pulseHat({ freqs: METAL_808, band: 7900, q: 1.5, low: 6200, t60: 0.3, tick: 0.15, hiss: 0.06 })],
    cr: [pulseHat({ freqs: [...METAL_808, 1047, 1481], band: 6400, q: 0.7, low: 2600, t60: 1.6, tick: 0.3, hiss: 0.25 })],
    cb: [cowbell(540, 800, 0.36)],
    perc: [struck([[2422, 1, 0.036]], 0.1), conga(375, 0.17, 0.3), conga(260, 0.19, 0.3), conga(188, 0.36, 0.3)],
    sh: [shaker(9800, 0.9, 0.018, 0.03, 0.1)],
    lt: [conga(92, 0.5, 0.2)],
    mt: [conga(132, 0.42, 0.2)],
    ht: [conga(182, 0.34, 0.2)],
  },
  tr606: {
    bd: [kick({ ...K808, hz: 55, sweep: 30, hold: 0.004, decay: 0.2, len: 0.3 })],
    sd: [snare({ hz: 208, bend: 0.2, tone: 0.65, toneT: 0.09, noiseT: 0.14, hiss: 1, low: 1500, high: 11000 })],
    hh: [pulseHat({ freqs: METAL_606, band: 8300, q: 1.5, low: 6000, t60: 0.085, tick: 0.35, hiss: 0.12 })],
    oh: [pulseHat({ freqs: METAL_606, band: 8300, q: 1.5, low: 6000, t60: 0.6, tick: 0.1, hiss: 0.08 })],
    cr: [pulseHat({ freqs: METAL_606, band: 7800, q: 1, low: 4600, t60: 1.5, tick: 0.55, hiss: 0.12 })],
    lt: [drum(135, 0.2, 0.02, 0.22, 0.15)],
    ht: [drum(204, 0.05, 0.02, 0.13, 0.15)],
  },
  tr707: {
    bd: [kick({ ...K909, hz: 63, sweep: 110, fall: 0.022, hold: 0.02, decay: 0.13, click: 1, len: 0.25 })],
    sd: [snare({ hz: 151, bend: 0.25, tone: 1, toneT: 0.14, noiseT: 0.16, hiss: 0.6, low: 1700, high: 7500, snap: 0.5 })],
    cp: [clap({ hz: 1180, q: 1.7, gaps: [0, 0.0095], tail: 0.32, tailLevel: 0.4, air: 0.1 }, 17)],
    rim: [rim([907, 1510, 2300], 0.07, 0.6)],
    hh: [hat909(0.1, 241, { peak: 5300, hi: 11500 })],
    oh: [hat909(0.34, 242, { peak: 5600, hi: 11500 })],
    cr: [widePlate({ ...CRASH909, hi: 11500, peak: 4600 }, 243)],
    cb: [cowbell(546, 846, 0.18)],
    tb: [tambourine(0.17)],
    lt: [drum(100, 0.35, 0.03, 0.62, 0.7)],
    mt: [drum(124, 0.35, 0.03, 0.62, 0.7)],
    ht: [drum(158, 0.35, 0.03, 0.6, 0.7)],
  },
  linndrum: {
    bd: [kick({ ...K909, hz: 64, sweep: 60, fall: 0.02, hold: 0.012, decay: 0.12, click: 1.1, len: 0.22 })],
    sd: [snare({ hz: 152, bend: 0.1, tone: 1, toneT: 0.15, noiseT: 0.2, hiss: 0.7, low: 1100, high: 8000, snap: 0.3 })],
    cp: [clap({ hz: 1240, q: 1.2, gaps: [0, 0.008, 0.017], tail: 0.3, tailLevel: 0.6, air: 0.04 }, 18)],
    rim: [rim([1215, 2042], 0.05, 0.8)],
    hh: [hat909(0.11, 251, { peak: 7000, lo: 900 }), hat909(0.05, 252, { peak: 7200, lo: 900 })],
    oh: [hat909(0.42, 253, { peak: 6900, lo: 900 })],
    rd: [plate({ ...RIDE909, peak: 5400, tLow: 1.8 }, 254)],
    perc: [conga(500, 0.1, 0.8), conga(330, 0.17, 0.7), conga(228, 0.26, 0.6), conga(150, 0.36, 0.5)],
    sh: [shaker(6900, 0.8, 0.026, 0.045, 0.55)],
    tb: [tambourine(0.15, 62)],
    cb: [cowbell(506, 760, 0.15)],
  },
  compurhythm78: {
    bd: [kick({ ...K808, hz: 62, sweep: 12, snap: 20, click: 0.03, hold: 0.01, decay: 0.14, len: 0.24 })],
    sd: [snare({ hz: 230, bend: 0.1, tone: 0.5, toneT: 0.06, noiseT: 0.12, hiss: 1, low: 2200, high: 12000 })],
    hh: [pulseHat({ freqs: METAL_606, band: 8900, q: 1.8, low: 7400, t60: 0.055, tick: 0.2, hiss: 0.25 })],
    oh: [pulseHat({ freqs: METAL_606, band: 8900, q: 1.8, low: 7200, t60: 0.36, tick: 0.3, hiss: 0.2 })],
    perc: [struck([[2574, 1, 0.045]], 0.1), struck([[616, 1, 0.07], [1230, 0.1, 0.03]], 0.1), struck([[402, 1, 0.055]], 0.1), struck([[207, 1, 0.16]], 0.1)],
    tb: [tambourine(0.2, 63)],
  },
};

/** Loose sounds that belong to no machine. */
export const ONE_SHOTS: Record<string, Voice[]> = {
  shaker_large: [shaker(7200, 0.7, 0.034, 0.09, 0.5, 42), shaker(8200, 0.8, 0.02, 0.05, 0.4, 43)],
  shaker_small: [shaker(9600, 1, 0.014, 0.04, 0.3, 44)],
  conga: [conga(212, 0.34, 0.55), conga(318, 0.24, 0.7), conga(330, 0.07, 1.4)],
  bongo: [conga(420, 0.12, 0.8), conga(560, 0.09, 0.9)],
  clave: [struck([[2350, 1, 0.07], [5100, 0.2, 0.02]], 0.15)],
  woodblock: [struck([[980, 1, 0.06], [2210, 0.6, 0.035], [3370, 0.25, 0.02]], 0.35), struck([[1310, 1, 0.05], [2960, 0.5, 0.03]], 0.35)],
  gm_agogo: [struck([[905, 1, 0.42], [2260, 0.6, 0.26], [3410, 0.35, 0.16], [5130, 0.2, 0.1]], 0.3), struck([[1340, 1, 0.36], [3350, 0.55, 0.22], [5060, 0.3, 0.12]], 0.3)],
  metal: [
    struck([[610, 0.7, 0.5], [927, 1, 0.42], [1481, 0.8, 0.34], [2433, 0.7, 0.26], [3790, 0.6, 0.18], [5621, 0.4, 0.12]], 0.6, 2.2),
    struck([[331, 0.8, 0.9], [522, 1, 0.7], [871, 0.8, 0.62], [1333, 0.8, 0.5], [2191, 0.5, 0.3], [3307, 0.4, 0.2]], 0.5, 2.4),
    struck([[1713, 1, 0.16], [2777, 0.9, 0.12], [4211, 0.8, 0.09], [6123, 0.6, 0.07]], 0.8, 2),
  ],
  glitch: Array.from({ length: 8 }, (_, i) => glitch(500 + i * 17)),
};
