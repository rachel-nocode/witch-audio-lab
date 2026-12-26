// The sound of the ghosts. Every voice is three singers: a buzzing tone and some breath, sent
// through the resonances of a mouth. Plain math, so it runs in the audio thread and in tests.

/** What makes one choir sound different from another. */
export interface Character {
  /** Size of the heads: higher is smaller and brighter. */
  size: number;
  /** How much of the voice is breath, 0 to 1. */
  breath: number;
  /** How far the voices waver, in cents, and how far the singers are apart. */
  waver: number;
  apart: number;
}

export interface Sound {
  /** MIDI note. */
  n: number;
  /** The mouth: 0 is "oo", 0.5 is "ah", 1 is "ee". */
  x: number;
  /** Strength from 0 to 1. */
  v: number;
}

export interface Planned extends Sound {
  /** Audio time in seconds. */
  at: number;
  to: number;
  /** Begins this many semitones away. */
  slide: number;
}

export type Message =
  | ({ t: "sing"; id: string } & Sound)
  | { t: "quiet"; id: string }
  | { t: "plan"; notes: Planned[] }
  /** Forgets what was planned, and lets go of what sounds of it. */
  | { t: "unplan" }
  | { t: "choir"; choir: Character };

/** What the audio thread starts with. */
export interface Setup {
  choir: Character;
  seed?: number;
  notes?: Planned[];
}

/** Resonances of the three mouths: frequency and width in Hz, level in dB. */
const MOUTHS = [
  [[340, 100, 0], [750, 130, -9], [2600, 240, -27], [3600, 300, -32]],
  [[780, 150, 0], [1180, 180, -4], [2850, 240, -12], [3700, 300, -17]],
  [[330, 100, 0], [2050, 200, -4], [2850, 250, -7], [3700, 300, -12]],
] as const;
const FORMANTS = 4, SINGERS = 3, MOST = 32;
/** Loudness of a voice at full strength, as RMS. */
const LEVEL = 0.075;
/** Above this the tone of a singer gets softer, in Hz. */
const TILT = 1300;
const ATTACK = 0.07, RELEASE = 0.16, GLIDE = 0.055;

const hzOf = (n: number) => 440 * 2 ** ((n - 69) / 12);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Small and quick random numbers that are the same every time. */
class Chance {
  private state: number;
  constructor(seed: number) { this.state = seed; }
  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 2 ** 32;
  }
}

interface Singer {
  phase: number;
  step: number;
  detune: number;
  waver: { at: number; hz: number };
  drift: { at: number; hz: number };
  left: number;
  right: number;
}

class Voice {
  goal: Sound;
  held = true;
  env = 0;
  age = 0;
  private readonly singers: Singer[];
  private n: number;
  private x: number;
  private gain = 0;
  private breath = 0;
  /** One set of filters for each ear: a and b are their memories. */
  private readonly a = new Float64Array(FORMANTS * 2);
  private readonly b = new Float64Array(FORMANTS * 2);
  private readonly soft = new Float64Array(2);
  private readonly tune = new Float64Array(FORMANTS * 4);
  private dull = 0;
  private readonly dark: number;
  private readonly rate: number;
  private readonly chance: Chance;

  constructor(rate: number, chance: Chance, goal: Sound, slide = 0) {
    this.rate = rate;
    this.chance = chance;
    this.goal = goal;
    this.n = goal.n + slide;
    this.x = goal.x;
    this.dark = 1 - Math.exp((-2 * Math.PI * TILT) / rate);
    this.singers = Array.from({ length: SINGERS }, (_, i) => {
      const side = (i / (SINGERS - 1)) * 1.1 - 0.55;
      return {
        phase: chance.next(),
        step: 0,
        detune: i - 1 + (chance.next() - 0.5) * 0.5,
        waver: { at: chance.next(), hz: 4.5 + chance.next() * 1.3 },
        drift: { at: chance.next(), hz: 0.15 + chance.next() * 0.4 },
        left: Math.cos(((side + 1) * Math.PI) / 4),
        right: Math.sin(((side + 1) * Math.PI) / 4),
      };
    });
  }

  get over(): boolean { return !this.held && this.env < 1e-4; }

  /** Moves mouth and pitch along, once per block. */
  private move(choir: Character, seconds: number) {
    const near = 1 - Math.exp(-seconds / GLIDE), { rate, tune } = this;
    this.age += seconds;
    this.n += (this.goal.n - this.n) * near;
    this.x += (this.goal.x - this.x) * near;
    const waver = choir.waver * (1 - Math.exp(-this.age / 0.6));
    for (const s of this.singers) {
      s.waver.at += s.waver.hz * seconds;
      s.drift.at += s.drift.hz * seconds;
      const cents = s.detune * choir.apart + waver * Math.sin(2 * Math.PI * s.waver.at) + 7 * Math.sin(2 * Math.PI * s.drift.at);
      s.step = hzOf(this.n + cents / 100) / rate;
    }
    const hz = hzOf(this.n), place = Math.max(0, Math.min(2, this.x * 2)), from = Math.min(1, Math.floor(place)), k = place - from;
    const level: number[] = [], width: number[] = [], center: number[] = [];
    for (let i = 0; i < FORMANTS; i++) {
      const p = MOUTHS[from]![i]!, q = MOUTHS[from + 1]![i]!;
      let f = p[0] * (q[0] / p[0]) ** k * choir.size;
      // High singers open the mouth until its first resonance reaches their note.
      if (i === 0) f = Math.max(f, hz * 1.04);
      if (i === 1) f = Math.max(f, center[0]! * 1.25);
      const w = mix(p[1], q[1], k), g = Math.tan(Math.PI * Math.min(0.45, f / rate)), r = w / f, a1 = 1 / (1 + g * (g + r));
      center[i] = f;
      width[i] = w;
      level[i] = 10 ** (mix(p[2], q[2], k) / 20);
      // Neighbours are turned around, so they do not cancel each other out in between.
      tune.set([a1, g * a1, g * g * a1, r * level[i]! * (i % 2 ? -1 : 1)], i * 4);
    }
    // How loud this mouth makes this note. All of them should come out equally loud.
    let tone = 0, air = 0;
    for (let h = 1; h * hz < 5000 && h <= 40; h++) {
      const f = h * hz;
      let power = 0;
      for (let i = 0; i < FORMANTS; i++) power += level[i]! ** 2 / (1 + ((center[i]! / width[i]!) * (f / center[i]! - center[i]! / f)) ** 2);
      tone += (power * 2) / (Math.PI * h) ** 2 / (1 + (f / TILT) ** 2);
    }
    for (let i = 0; i < FORMANTS; i++) air += (level[i]! ** 2 * Math.PI * width[i]!) / rate / 3;
    // Ears find high notes louder.
    const loud = LEVEL * (hz / 220) ** -0.2;
    this.gain = (loud * Math.sqrt(1 - choir.breath ** 2)) / Math.sqrt(tone / 2);
    this.breath = (loud * choir.breath) / Math.sqrt(air) / this.gain;
  }

  add(left: Float32Array, right: Float32Array, choir: Character) {
    const { rate, singers, tune, a, b, soft, dark, chance } = this, share = 1 / Math.sqrt(SINGERS);
    const was = this.gain;
    this.move(choir, left.length / rate);
    const goal = this.held ? this.goal.v : 0, near = 1 - Math.exp(-1 / rate / (this.held ? ATTACK : RELEASE));
    const from = was || this.gain, rise = (this.gain - from) / left.length;
    for (let i = 0; i < left.length; i++) {
      let l = 0, r = 0;
      for (const s of singers) {
        const { step } = s;
        s.phase += step;
        if (s.phase >= 1) s.phase -= 1;
        // A saw with its corner rounded off, so that high notes stay clean.
        let y = 2 * s.phase - 1;
        if (s.phase < step) y += (1 - s.phase / step) ** 2;
        else if (s.phase > 1 - step) y -= (1 - (1 - s.phase) / step) ** 2;
        l += y * s.left;
        r += y * s.right;
      }
      soft[0]! += (l * share - soft[0]!) * dark;
      soft[1]! += (r * share - soft[1]!) * dark;
      const white = 2 * chance.next() - 1, hiss = (white - this.dull) * this.breath * 0.012;
      this.dull += (white - this.dull) * 0.4;
      this.env += (goal - this.env) * near;
      const loud = this.env * (from + rise * i);
      for (let ear = 0; ear < 2; ear++) {
        const x = soft[ear]! + white * this.breath * 0.71;
        let y = hiss;
        for (let f = 0, m = ear * FORMANTS; f < FORMANTS; f++, m++) {
          const v3 = x - b[m]!, band = tune[f * 4]! * a[m]! + tune[f * 4 + 1]! * v3, low = b[m]! + tune[f * 4 + 1]! * a[m]! + tune[f * 4 + 2]! * v3;
          a[m] = 2 * band - a[m]!;
          b[m] = 2 * low - b[m]!;
          y += band * tune[f * 4 + 3]!;
        }
        (ear ? right : left)[i]! += y * loud;
      }
    }
  }
}

export class Choir {
  private choir: Character;
  private readonly chance: Chance;
  private readonly live = new Map<string, Voice>();
  private planned: { voice: Voice; to: number }[] = [];
  private leaving: Voice[] = [];
  private queue: Planned[] = [];
  private readonly rate: number;

  constructor(rate: number, { choir, seed = 1, notes = [] }: Setup) {
    this.rate = rate;
    this.choir = choir;
    this.chance = new Chance(seed);
    this.queue = [...notes];
  }

  tell(m: Message) {
    switch (m.t) {
      case "sing": {
        const goal = { n: m.n, x: m.x, v: m.v }, voice = this.live.get(m.id);
        if (voice) voice.goal = goal;
        else this.live.set(m.id, new Voice(this.rate, this.chance, goal));
        break;
      }
      case "quiet": {
        const voice = this.live.get(m.id);
        if (voice) this.leave(voice);
        this.live.delete(m.id);
        break;
      }
      case "plan": this.queue.push(...m.notes); break;
      case "unplan":
        this.queue = [];
        for (const { voice } of this.planned) this.leave(voice);
        this.planned = [];
        break;
      case "choir": this.choir = m.choir; break;
    }
  }

  private leave(voice: Voice) {
    voice.held = false;
    this.leaving.push(voice);
  }

  /** Adds the sound of all voices for the block that begins at `now`. */
  fill(left: Float32Array, right: Float32Array, now: number) {
    const end = now + left.length / this.rate;
    // Letting go comes first, so that a new note can take the place of the old one.
    this.planned = this.planned.filter(({ voice, to }) => {
      if (to >= end) return true;
      this.leave(voice);
      return false;
    });
    this.queue = this.queue.filter((p) => {
      if (p.at >= end) return true;
      if (p.to > now) this.planned.push({ voice: new Voice(this.rate, this.chance, { n: p.n, x: p.x, v: p.v }, p.slide), to: p.to });
      return false;
    });
    this.leaving = this.leaving.filter((v) => !v.over);
    // A phone can only sing so much. Who is on the way out leaves first.
    const spare = this.live.size + this.planned.length + this.leaving.length - MOST;
    if (spare > 0) this.leaving.sort((a, b) => a.env - b.env).splice(0, spare);
    for (const voice of [...this.live.values(), ...this.planned.map((p) => p.voice), ...this.leaving]) voice.add(left, right, this.choir);
  }
}
