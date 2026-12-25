/// <reference path="./worklet-env.d.ts" />
// What a finger on a picture does to the whole mix. Every effect has two controls, one for each
// direction of the finger. It runs on the audio thread, after the held effects of hand.ts.
import { BLOCK, DjFilter, ECHO_MAX, Echo, SR, Sweep, TINY, clamp, onePole, soft, weigh } from "./hand.ts";
import { Tank } from "./tank.ts";
import { CHOPS, CORDS, JUMPS, OPEN, PLUCKS } from "./touches.ts";
import type { TouchFx } from "./touches.ts";

const TAU = 2 * Math.PI;
const mod = (x: number, m: number) => ((x % m) + m) % m;
const hzOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const noise = () => Math.random() * 2 - 1;
const scale = (l: Float32Array, r: Float32Array, gain: number) => { for (let n = 0; n < BLOCK; n++) { l[n] *= gain; r[n] *= gain; } };

/** How a finger holds an effect. */
interface Grip {
  fx: TouchFx;
  effect: Effect;
  held: boolean;
  /** Fades the effect in and out. */
  mix: number;
  /** The two controls. They glide to where the finger is. */
  a: number;
  b: number;
  goalA: number;
  goalB: number;
  notes: number[];
  /** Frames since the finger came down. */
  since: number;
  /** The frame where this block starts, where the bar started, and how many frames a sixteenth has. */
  now: number;
  bar: number;
  sixteenth: number;
  /** The peaks of the mix, and how loud it is on average, as ears hear it. */
  top: number;
  loud: number;
  /** Lets some of a sound into the hall. */
  pour: (l: Float32Array, r: Float32Array, amount: number) => void;
}

interface Effect {
  /** Seconds until it is gone when the finger lets go. */
  out?: number;
  /** A finger comes down. */
  start?: (g: Grip) => void;
  /** Turns the sound into what the finger wants. */
  play?: (l: Float32Array, r: Float32Array, g: Grip) => void;
  /** Adds what rings on by itself, with or without a finger. Says whether there is still something. */
  ring?: (l: Float32Array, r: Float32Array, g: Grip) => boolean;
}

/** The mix as it came in, for what an effect takes in while it rings. */
const IN_L = new Float32Array(BLOCK), IN_R = new Float32Array(BLOCK);
const WET_L = new Float32Array(BLOCK), WET_R = new Float32Array(BLOCK);
const FEED_L = new Float32Array(BLOCK), FEED_R = new Float32Array(BLOCK);

/** Prepares what goes into an echo or a string while the finger is there. */
const feed = (amount: number) => { for (let n = 0; n < BLOCK; n++) { FEED_L[n] = IN_L[n] * amount; FEED_R[n] = IN_R[n] * amount; } };

/** Keeps what an effect makes about as loud as what came in. */
class Even {
  private readonly ears = [new Float32Array(4), new Float32Array(4)];
  private readonly sum = [0, 0];
  private gain = 1;

  start() {
    this.sum.fill(0);
    this.gain = 0;
  }

  /** `more` is a factor on top. The level is never raised further than by `most`. */
  run(l: Float32Array, r: Float32Array, more = 1, most = 4) {
    const { ears, sum } = this;
    sum[0] += (weigh(IN_L, IN_R, ears[0]) - sum[0]) * 0.02;
    sum[1] += (weigh(l, r, ears[1]) - sum[1]) * 0.02;
    const goal = Math.min(most, more * Math.sqrt((sum[0] + 1e-9) / (sum[1] + 1e-9)));
    this.gain ||= goal;
    const step = (goal - this.gain) / BLOCK;
    for (let n = 0; n < BLOCK; n++) {
      this.gain += step;
      l[n] *= this.gain;
      r[n] *= this.gain;
    }
  }
}

// ---------------------------------------------------------------- memory

/** The last seconds of a sound, by frame number. */
class Tape {
  readonly l: Float32Array;
  readonly r: Float32Array;
  private readonly mask: number;

  /** `size` is a power of two. */
  constructor(size: number) {
    this.l = new Float32Array(size);
    this.r = new Float32Array(size);
    this.mask = size - 1;
  }

  write(l: Float32Array, r: Float32Array, now: number) {
    for (let n = 0; n < BLOCK; n++) {
      const at = (now + n) & this.mask;
      this.l[at] = l[n];
      this.r[at] = r[n];
    }
  }

  read(side: Float32Array, frame: number) {
    const i = Math.floor(frame), x = side[i & this.mask];
    return x + (side[(i + 1) & this.mask] - x) * (frame - i);
  }
}

/** The mix, about 11 s of it at 48 kHz, and the tuned parts alone. */
const TAPE = 1 << 19, MUSIC = 1 << 17;
/** Nothing older than this is played, because it is about to be written over. */
const KEEP = TAPE - SR;
/** A piece starts a little early, so the fade at its beginning is over when the drum comes. */
const EARLY = Math.round(SR * 0.0015);
const SEAM = Math.round(SR * 0.002);

/** Plays the tape at any speed. Where it jumps it fades over, so nothing clicks. */
class Head {
  at = 0;
  l = 0;
  r = 0;
  private was = 0;
  private pace = 1;
  private left = 0;
  private readonly tape: Tape;

  constructor(tape: Tape) { this.tape = tape; }

  jump(to: number) {
    if (this.left < SEAM / 2) {
      this.was = this.at;
      this.left = SEAM;
    }
    this.at = to;
  }

  /** Reads one frame and moves on. */
  step(pace: number) {
    const { tape } = this;
    this.l = tape.read(tape.l, this.at);
    this.r = tape.read(tape.r, this.at);
    if (this.left > 0) {
      const old = this.left-- / SEAM;
      this.l += (tape.read(tape.l, this.was) - this.l) * old;
      this.r += (tape.read(tape.r, this.was) - this.r) * old;
      this.was += this.pace;
    } else this.pace = pace;
    this.at += pace;
  }
}

/** Takes a frame that is too old some bars forward. There the song plays much the same. */
const fresh = (from: number, g: Grip) => {
  const old = g.now + BLOCK - from - KEEP;
  return old > 0 ? from + Math.ceil(old / (16 * g.sixteenth)) * 16 * g.sixteenth : from;
};

// ---------------------------------------------------------------- pieces of time

/** Repeats a piece of the last beat. Up takes the bass away. */
class Loop implements Effect {
  private readonly head: Head;
  private readonly lift = new DjFilter();
  private from = 0;
  private x = -1;
  private size = 0;

  constructor(tape: Tape) { this.head = new Head(tape); }

  start() { this.size = 0; }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { head } = this, size = g.goalA * g.sixteenth;
    if (Math.abs(size - this.size) > 1) {
      // The last whole piece before the finger came. A short one is the start of a beat, where the kick is.
      const unit = Math.max(size, 4 * g.sixteenth), came = g.now - g.since;
      this.from = g.bar + Math.floor((came - size - g.bar) / unit) * unit - EARLY;
      this.x = Infinity;
    }
    this.size = size;
    this.from = fresh(this.from, g);
    for (let n = 0; n < BLOCK; n++) {
      const x = mod(g.now + n - g.bar, size);
      if (x < this.x) head.jump(this.from + x);
      this.x = x;
      head.step(1);
      l[n] = head.l;
      r[n] = head.r;
    }
    this.lift.value = this.lift.target = 0.5 + 0.42 * g.b;
    this.lift.run(l, r, 1.05 + g.b);
  }
}

/** Repeats an eighth from the past. Low lets only the deep half of it through, high the thin one. */
class Slice implements Effect {
  private readonly head: Head;
  private readonly tone = new DjFilter();
  private from = 0;
  private x = -1;
  private back = -1;

  constructor(tape: Tape) { this.head = new Head(tape); }

  start() { this.back = -1; }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { head } = this, size = 2 * g.sixteenth;
    if (g.goalA !== this.back) {
      this.back = g.goalA;
      this.from = g.bar + Math.floor((g.now - g.since - g.bar) / size) * size - this.back * g.sixteenth - EARLY;
      this.x = Infinity;
    }
    this.from = fresh(this.from, g);
    for (let n = 0; n < BLOCK; n++) {
      const x = mod(g.now + n - g.bar, size);
      if (x < this.x) head.jump(this.from + x);
      this.x = x;
      head.step(1);
      l[n] = head.l;
      r[n] = head.r;
    }
    this.tone.value = this.tone.target = g.b;
    this.tone.run(l, r, 1.3);
  }
}

/** Rolls the dice on every slice: repeat it, turn it around, slow it down, cut it off. Up makes it happen more often. */
class Glitch implements Effect {
  private readonly head: Head;
  private x = Infinity;
  private trick = 0;
  private gate = 1;

  constructor(tape: Tape) { this.head = new Head(tape); }

  start() { this.x = Infinity; }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { head } = this, size = g.goalA * g.sixteenth;
    for (let n = 0; n < BLOCK; n++) {
      const here = g.now + n, x = mod(here - g.bar, size), start = here - x;
      if (x < this.x) {
        this.trick = Math.random() < g.goalB ? 1 + Math.floor(Math.random() * 7) : 0;
        head.jump(this.trick === 0 || this.trick === 7 ? here : this.trick === 4 ? here - EARLY : start - size + x - EARLY);
      } else {
        // Two, three or four short ones out of one slice.
        const parts = this.trick === 2 ? 4 : this.trick === 3 ? 3 : this.trick === 6 ? 2 : 1, short = size / parts;
        if (parts > 1 && x % short < this.x % short) head.jump(start - size - EARLY);
      }
      this.x = x;
      head.step(this.trick === 4 ? -1 : this.trick === 5 ? 0.5 : this.trick === 6 ? 2 : 1);
      this.gate += ((this.trick === 7 && x > size / 2 ? 0 : 1) - this.gate) * 0.02;
      l[n] = head.l * this.gate;
      r[n] = head.r * this.gate;
    }
  }
}

const HEAVY = onePole(3.2), HUSH = onePole(120);

/** A tape under the finger: full speed on the right, still in the middle, backwards on the left. Up throws it into an echo. */
class Speed implements Effect {
  readonly out = 0.02;
  private readonly head: Head;
  private readonly echo = new Echo();
  private pace = 1;
  private gain = 1;

  constructor(tape: Tape) { this.head = new Head(tape); }

  start(g: Grip) {
    this.head.at = g.now;
    this.pace = this.gain = 1;
  }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { head } = this, whole = g.goalA > 0.97;
    // Back at full speed it catches up with the song.
    if (whole && this.pace > 0.9 && g.now - head.at > SEAM * 2) head.jump(g.now);
    if (g.now + BLOCK - head.at > KEEP) head.jump(head.at + Math.ceil(SR / (16 * g.sixteenth)) * 16 * g.sixteenth);
    for (let n = 0; n < BLOCK; n++) {
      this.pace += (g.goalA - this.pace) * HEAVY;
      // It cannot play what is still to come.
      if (head.at > g.now + n) head.at = g.now + n;
      head.step(this.pace);
      this.gain += (Math.min(1, Math.abs(this.pace) * 6) - this.gain) * HUSH;
      l[n] = head.l * this.gain;
      r[n] = head.r * this.gain;
    }
    WET_COPY_L.set(l);
    WET_COPY_R.set(r);
  }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    const { echo } = this, send = 0.85 * g.b * g.mix;
    if (g.since === 0) echo.time = 3 * g.sixteenth;
    echo.target = clamp(3 * g.sixteenth, 64, ECHO_MAX - 200);
    echo.feedback = g.held ? 0.35 + 0.42 * g.b : 0.45;
    for (let n = 0; n < BLOCK; n++) { FEED_L[n] = WET_COPY_L[n] * send; FEED_R[n] = WET_COPY_R[n] * send; }
    return echo.run(FEED_L, FEED_R, l, r);
  }
}
const WET_COPY_L = new Float32Array(BLOCK), WET_COPY_R = new Float32Array(BLOCK);

/** An old, warm tape: the pitch wanders. Up dives under water. */
class Melt implements Effect {
  readonly out = 0.05;
  private readonly water = new Sweep();
  private turn = Math.random();
  private readonly tape: Tape;

  constructor(tape: Tape) { this.tape = tape; }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { tape, water } = this, deep = g.a ** 1.4 * SR * 0.017;
    for (let n = 0; n < BLOCK; n++) {
      this.turn += 0.5 / SR;
      const at = g.now + n, t = this.turn * TAU, slow = 0.5 * (1 + Math.sin(t * 0.31));
      l[n] = tape.read(tape.l, at - deep * (1 + Math.sin(t) + slow));
      r[n] = tape.read(tape.r, at - deep * (1 + Math.sin(t + 0.5) + slow));
    }
    water.set(18000 * (240 / 18000) ** (g.b ** 0.8), 0.75 + g.b);
    water.run(l, 0, "low");
    water.run(r, 1, "low");
    g.pour(l, r, 1.1 * g.b * g.mix);
  }
}

// ---------------------------------------------------------------- rhythm

const SNAP = onePole(260), EASE = onePole(70);

/** Cuts the sound in time. Sideways picks the rhythm, up cuts deeper. */
class Chop implements Effect {
  private gate = 1;

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { cut, quick } = CHOPS[clamp(Math.round(g.goalA), 0, CHOPS.length - 1)], shut = 1 - g.b;
    for (let n = 0; n < BLOCK; n++) {
      const x = (mod(g.now + n + EARLY - g.bar, 16 * g.sixteenth) / g.sixteenth) * quick, i = Math.floor(x);
      const open = cut[i & 15] !== "." && (cut[(i + 1) & 15] === "-" || x - i < OPEN);
      this.gate += ((open ? 1 : shut) - this.gate) * (open ? SNAP : EASE);
      l[n] *= this.gate;
      r[n] *= this.gate;
    }
  }
}

const AIRY = onePole(900);

/** The way up to a drop: a snare roll, rising noise, and the bass fades away. Letting go is the drop. */
class Build implements Effect {
  readonly out = 0.008;
  private readonly lift = new DjFilter();
  private readonly wind = new Sweep();
  private readonly hiss = new Float32Array(BLOCK);
  private readonly hush = new Float32Array(BLOCK);
  private x = Infinity;
  private t = 1;
  private hard = 0;
  private low = 0;
  private boom = -1;
  private punch = 0;

  start() { this.x = Infinity; }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { hiss, hush, wind } = this, step = g.goalA * g.sixteenth, up = g.b;
    this.lift.value = this.lift.target = 0.5 + 0.3 * up;
    this.lift.run(l, r, 1.05 + 0.6 * up);
    for (let n = 0; n < BLOCK; n++) {
      hiss[n] = noise();
      hush[n] = noise();
    }
    wind.set(500 * 17 ** up, 1.1);
    wind.run(hiss, 0, "band");
    wind.run(hush, 1, "band");
    const windy = g.loud * 0.9 * up ** 1.7, body = 185 * (1 + 0.7 * up);
    for (let n = 0; n < BLOCK; n++) {
      const x = mod(g.now + n - g.bar, step);
      if (x < this.x) {
        this.t = 0;
        this.hard = g.loud * Math.min(1, up * 5) * (1.1 + 1.6 * up) * (0.85 + 0.15 * Math.random());
      }
      this.x = x;
      const t = this.t++ / SR, rattle = noise();
      this.low += AIRY * (rattle - this.low);
      const snare = this.hard * (Math.sin(TAU * body * t) * Math.exp(-t / 0.035) * 0.8 + (rattle - this.low) * Math.exp(-t / 0.06));
      l[n] += hiss[n] * windy + snare;
      r[n] += hush[n] * windy + snare;
    }
    g.pour(l, r, 0.5 * up * g.mix);
    this.punch = up;
  }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    if (g.held) this.boom = -1;
    else if (this.punch > 0.45) {
      this.boom = 0;
      this.punch = 0;
    }
    if (this.boom < 0) return false;
    // A deep blow marks the drop.
    for (let n = 0; n < BLOCK; n++) {
      const t = this.boom++ / SR, y = g.top * 0.45 * Math.sin(TAU * (38 * t + 2.6 * (1 - Math.exp(-t / 0.05)))) * Math.exp(-t / 0.35) * Math.min(1, t * 400);
      l[n] += y;
      r[n] += y;
    }
    if (this.boom > 2.2 * SR) this.boom = -1;
    return this.boom >= 0;
  }
}

/** A filter that jumps to another place on every step. Up opens the range of the jumps. */
class Steps implements Effect {
  readonly out = 0.03;
  private readonly sweep = new Sweep();
  private open = 1;

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const step = Math.floor((g.now + BLOCK / 2 - g.bar) / (g.goalA * g.sixteenth));
    this.open += (1 - g.b * (1 - JUMPS[mod(step, JUMPS.length)]) - this.open) * 0.55;
    this.sweep.set(130 * (19000 / 130) ** this.open, 0.8 + 3.4 * g.b);
    this.sweep.run(l, 0, "low");
    this.sweep.run(r, 1, "low");
  }
}

// ---------------------------------------------------------------- colour

const SUB = onePole(140);

/** A filter behind a hot tube. Sideways closes or thins the sound, up pushes it. */
class Press implements Effect {
  readonly out = 0.03;
  private readonly filter = new DjFilter();
  private readonly level = new Even();
  private readonly low = new Float32Array(2);

  start() { this.level.start(); }

  play(l: Float32Array, r: Float32Array, { a, b, top }: Grip) {
    const { filter, low } = this, push = (1 + 14 * b * b) / top, hot = Math.min(1, b * 3);
    for (let n = 0; n < BLOCK; n++) {
      low[0] += SUB * (l[n] - low[0]) + TINY;
      low[1] += SUB * (r[n] - low[1]) + TINY;
      // The bass stays as it is, or it would shake everything else.
      const x = l[n] - low[0], y = r[n] - low[1];
      l[n] = low[0] + x + (soft(x * push) / push - x) * hot;
      r[n] = low[1] + y + (soft(y * push) / push - y) * hot;
    }
    this.level.run(l, r, 1 + 0.25 * b);
    filter.value = filter.target = a;
    filter.run(l, r, 1.05 + 1.1 * b);
  }
}

/** Lets one band through, like a radio. Sideways moves it, up makes it narrow. */
class Band implements Effect {
  readonly out = 0.03;
  private readonly sweep = new Sweep();
  private readonly level = new Even();

  start() { this.level.start(); }

  play(l: Float32Array, r: Float32Array, { a, b }: Grip) {
    const wet = Math.min(1, b * 1.8);
    this.sweep.set(32 * 430 ** a, 0.5 + 7 * b * b);
    this.sweep.run(l, 0, "band");
    this.sweep.run(r, 1, "band");
    for (let n = 0; n < BLOCK; n++) {
      l[n] = IN_L[n] + (l[n] - IN_L[n]) * wet;
      r[n] = IN_R[n] + (r[n] - IN_R[n]) * wet;
    }
    this.level.run(l, r, 1 - 0.3 * wet, 6);
  }
}

/** Breaks the sound into steps. Sideways makes them longer, up makes them higher. */
class Crush implements Effect {
  private l = 0;
  private r = 0;
  private x = 1;

  play(l: Float32Array, r: Float32Array, { a, b, top }: Grip) {
    const long = (SR / 48000) * (1 + 45 * a * a), size = (top * 1.05) / 2 ** (7 - 5.6 * b);
    for (let n = 0; n < BLOCK; n++) {
      this.x += 1 / long;
      if (this.x >= 1) {
        this.x -= 1;
        this.l = Math.round(l[n] / size) * size;
        this.r = Math.round(r[n] / size) * size;
      }
      l[n] = this.l;
      r[n] = this.r;
    }
  }
}

const STAGES = 6;

/** Turning notches that make everything swirl. Sideways turns faster, up goes deeper. */
class Phase implements Effect {
  readonly out = 0.03;
  private readonly s = [new Float64Array(STAGES), new Float64Array(STAGES)];
  private readonly last = new Float64Array(2);
  private readonly level = new Even();
  private turn = 0;

  start() { this.level.start(); }

  play(l: Float32Array, r: Float32Array, { a, b }: Grip) {
    const back = 0.15 + 0.6 * b, wet = Math.min(1, b * 1.6), PART = 16;
    for (let from = 0; from < BLOCK; from += PART) {
      this.turn += (PART * 0.07 * 110 ** a) / SR;
      for (let side = 0; side < 2; side++) {
        const t = Math.tan((Math.PI * 170 * 26 ** (0.5 + 0.5 * Math.sin((this.turn + side * 0.2) * TAU))) / SR), c = (1 - t) / (1 + t);
        const buf = side ? r : l, s = this.s[side];
        let last = this.last[side];
        for (let n = from; n < from + PART; n++) {
          let x = buf[n] + last * back + TINY;
          for (let k = 0; k < STAGES; k++) {
            const y = s[k] - c * x;
            s[k] = x + c * y;
            x = y;
          }
          last = soft(x);
          buf[n] += x * wet;
        }
        this.last[side] = last;
      }
    }
    this.level.run(l, r, 1.1);
  }
}

const COMB = 4096;
const SWIFT = onePole(9);

/** The sound meets a copy of itself. Sideways moves the copy, up makes it stronger. */
class Flange implements Effect {
  readonly out = 0.02;
  private readonly line = [new Float32Array(COMB), new Float32Array(COMB)];
  private readonly cut = new Float32Array(2);
  private readonly level = new Even();
  private pos = 0;
  private late = 0;

  start() {
    this.late = 0;
    this.level.start();
  }

  play(l: Float32Array, r: Float32Array, { goalA, b }: Grip) {
    const goal = SR * 0.011 * (0.012 ** goalA), back = 0.3 + 0.6 * b;
    this.late ||= goal;
    for (let n = 0; n < BLOCK; n++) {
      this.late += (goal - this.late) * SWIFT;
      for (let side = 0; side < 2; side++) {
        const buf = side ? r : l, line = this.line[side], at = this.pos - this.late * (side ? 1.04 : 1) + COMB, i = Math.floor(at), f = at - i;
        const y = line[i & (COMB - 1)] * (1 - f) + line[(i + 1) & (COMB - 1)] * f;
        // Without its lows the copy cannot build up a boom.
        this.cut[side] += SUB * (y - this.cut[side]);
        const thin = y - this.cut[side];
        line[this.pos] = soft(buf[n] + thin * back) + TINY;
        buf[n] += thin * Math.min(1, b * 1.5);
      }
      this.pos = (this.pos + 1) & (COMB - 1);
    }
    this.level.run(l, r, 1.1);
  }
}

// ---------------------------------------------------------------- space

/** An echo in time. Sideways sets how far apart the repeats are, up brings more of them. */
class Repeats implements Effect {
  readonly out = 0.03;
  private readonly echo = new Echo();
  private rings = false;

  play(l: Float32Array, r: Float32Array, { b }: Grip) { scale(l, r, 1 - 0.3 * b); }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    const { echo } = this;
    echo.target = clamp(g.goalA * g.sixteenth, 64, ECHO_MAX - 200);
    // While it rings, another time bends the pitch like a tape does.
    if (!this.rings) echo.time = echo.target;
    echo.feedback = g.held ? 0.3 + 0.55 * g.b : 0.5;
    feed(g.mix * Math.min(1, g.b * 1.6) * 0.9);
    return (this.rings = echo.run(FEED_L, FEED_R, l, r));
  }
}

const FRONT = onePole(9000);

/** Sends the music round your head. Sideways turns faster, up goes wider. */
class Spin implements Effect {
  readonly out = 0.05;
  private readonly low = new Float32Array(2);
  private readonly far = new Float32Array(2);
  private turn = 0;

  start() { this.turn = 0; }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { low, far } = this, wide = Math.min(1, g.b * 1.15), pace = 1 / (g.goalA * g.sixteenth);
    for (let n = 0; n < BLOCK; n++) {
      this.turn += pace;
      const side = Math.sin(this.turn * TAU) * wide, behind = (0.5 - 0.5 * Math.cos(this.turn * TAU)) * wide;
      low[0] += SUB * (l[n] - low[0]) + TINY;
      low[1] += SUB * (r[n] - low[1]) + TINY;
      const a = l[n] - low[0], b = r[n] - low[1], mid = (a + b) * 0.5, rest = (a - b) * 0.5 * (1 - 0.7 * wide);
      // Behind you it is darker and a little softer.
      const dull = FRONT * (1 - 0.85 * behind), soften = 1 - 0.3 * behind, angle = (side + 1) * 0.25 * Math.PI;
      far[0] += dull * ((mid + rest) * Math.cos(angle) * Math.SQRT2 - far[0]);
      far[1] += dull * ((mid - rest) * Math.sin(angle) * Math.SQRT2 - far[1]);
      l[n] = low[0] + far[0] * soften;
      r[n] = low[1] + far[1] * soften;
    }
  }
}

/** Moves the music away into a hall. Sideways makes the hall longer, up goes further away. */
class Far implements Effect {
  readonly out = 0.12;
  private readonly dim = new Float32Array(2);
  private readonly hall: Tank;

  constructor(hall: Tank) { this.hall = hall; }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { dim, hall } = this, length = 1.4 * 7 ** g.a, dull = onePole(20000 * (2200 / 20000) ** g.b), near = (1 - 0.9 * g.b) ** 1.3;
    hall.set(length, 6500 - 2600 * g.a, 0.25 * g.a * g.b);
    g.pour(l, r, (g.b * 3.3 * g.mix) / Math.sqrt(length));
    for (let n = 0; n < BLOCK; n++) {
      dim[0] += dull * (l[n] - dim[0]) + TINY;
      dim[1] += dull * (r[n] - dim[1]) + TINY;
      l[n] = dim[0] * near;
      r[n] = dim[1] * near;
    }
  }
}

// ---------------------------------------------------------------- frozen sound

const WINDOW = 8192;
/** Number of windows in the frozen loop. Each one overlaps half of the next. */
const FRAMES = 12;

/** The fast Fourier transform, in place. */
function transform(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i >= j) continue;
    [re[i], re[j]] = [re[j], re[i]];
    [im[i], im[j]] = [im[j], im[i]];
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, wr = Math.cos(TAU / size), wi = -Math.sin(TAU / size);
    for (let from = 0; from < n; from += size) {
      let cr = 1, ci = 0;
      for (let k = from; k < from + half; k++) {
        const xr = re[k + half] * cr - im[k + half] * ci, xi = re[k + half] * ci + im[k + half] * cr;
        re[k + half] = re[k] - xr;
        im[k + half] = im[k] - xi;
        re[k] += xr;
        im[k] += xi;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

/** Freezes the chord of this moment into a cloud without end. Sideways changes its pitch, up trades the music for it. */
class Ice implements Effect {
  readonly out = 0.25;
  private readonly size = new Float32Array(WINDOW / 2);
  private readonly loop = [new Float32Array((FRAMES * WINDOW) / 2), new Float32Array((FRAMES * WINDOW) / 2)];
  private readonly re = new Float32Array(WINDOW);
  private readonly im = new Float32Array(WINDOW);
  /** How many windows are ready. One is made per block, so that no block takes long. */
  private made = FRAMES;
  private at = 0;
  private gain = 0;
  private readonly music: Tape;

  constructor(music: Tape) {
    this.music = music;
    // The transform is slow the first few times. So it warms up here, while nothing plays yet.
    for (let k = 0; k < 6; k++) this.window();
    this.made = FRAMES;
  }

  start(g: Grip) {
    // The fullest moment of the last seconds, so that a pause is never what freezes.
    const { music, re, im, size } = this, hop = WINDOW / 4;
    let best = g.now - WINDOW, most = -1;
    for (let k = 0; k < 28; k++) {
      const from = g.now - WINDOW - k * hop;
      if (from < 0 || from < g.now - MUSIC + hop) break;
      let sum = 0;
      for (let n = 0; n < WINDOW; n += 16) sum += Math.abs(music.read(music.l, from + n)) + Math.abs(music.read(music.r, from + n));
      if (sum > most * 1.15) {
        most = sum;
        best = from;
      }
    }
    let loud = 0;
    for (let n = 0; n < WINDOW; n++) {
      re[n] = 0.5 * (music.read(music.l, best + n) + music.read(music.r, best + n)) * (0.5 - 0.5 * Math.cos((TAU * n) / WINDOW));
      im[n] = 0;
    }
    transform(re, im);
    for (let k = 0; k < WINDOW / 2; k++) {
      size[k] = Math.hypot(re[k], im[k]) * Math.min(1, (k * SR) / WINDOW / 90);
      loud += size[k] ** 2;
    }
    // All clouds are equally dense, whatever they are made of.
    const even = loud > 1e-9 ? 1 / Math.sqrt(loud) : 0;
    for (let k = 0; k < WINDOW / 2; k++) size[k] *= even;
    for (const side of this.loop) side.fill(0);
    this.made = 0;
    this.gain = 0;
  }

  /** The same colours again, with every wave starting somewhere else. */
  private window() {
    const { re, im, size, loop } = this, half = WINDOW / 2, from = this.made++ * half;
    re.fill(0);
    im.fill(0);
    for (let k = 1; k < half; k++) {
      if (size[k] < 1e-5) continue;
      // One transform makes both sides: the left one is its real half, the right one its imaginary half.
      const p = Math.random() * TAU, q = Math.random() * TAU, lr = Math.cos(p) * size[k], li = Math.sin(p) * size[k], rr = Math.cos(q) * size[k], ri = Math.sin(q) * size[k];
      re[k] = lr - ri;
      im[k] = li + rr;
      re[WINDOW - k] = lr + ri;
      im[WINDOW - k] = rr - li;
    }
    transform(re, im);
    for (let n = 0; n < WINDOW; n++) {
      const w = Math.sin((Math.PI * n) / WINDOW), at = (from + n) % loop[0].length;
      loop[0][at] += re[n] * w;
      loop[1][at] += im[n] * w;
    }
  }

  play(l: Float32Array, r: Float32Array, { b }: Grip) { scale(l, r, 1 - 0.88 * b); }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    if (this.made < FRAMES) this.window();
    const { loop } = this, long = loop[0].length, goal = g.held && this.made >= FRAMES ? g.b * g.loud * 0.62 : 0, pace = 2 ** (g.a / 12), ease = onePole(g.held ? 5 : 0.7);
    if (!g.held && this.gain < 1e-4) return false;
    for (let n = 0; n < BLOCK; n++) {
      this.gain += (goal - this.gain) * ease;
      this.at = (this.at + pace) % long;
      const i = Math.floor(this.at), f = this.at - i, j = i + 1 < long ? i + 1 : 0;
      FEED_L[n] = (loop[0][i] + (loop[0][j] - loop[0][i]) * f) * this.gain;
      FEED_R[n] = (loop[1][i] + (loop[1][j] - loop[1][i]) * f) * this.gain;
      l[n] += FEED_L[n];
      r[n] += FEED_R[n];
    }
    g.pour(FEED_L, FEED_R, 0.35);
    return true;
  }
}

// ---------------------------------------------------------------- strings

const LINE = 4096;

/** A string: a short delay that feeds itself. */
class Cord {
  private readonly line = new Float32Array(LINE);
  private pos = 0;
  private size = 100;
  private fine = 0;
  private keep = 0;
  private x = 0;
  private y = 0;
  private z = 0;
  /** How loud it answers to a sound from outside that is as loud as itself. */
  even = 1;
  private readonly dull: number;

  constructor(dull: number) { this.dull = dull; }

  set(hz: number, seconds: number) {
    const whole = SR / hz - this.dull;
    this.size = Math.floor(whole - 0.3);
    const rest = whole - this.size;
    this.fine = (1 - rest) / (1 + rest);
    this.last(seconds);
  }

  /** Changes how long it rings. */
  last(seconds: number) {
    this.keep = 10 ** ((-3 * this.size) / SR / seconds);
    this.even = Math.sqrt(1 - this.keep ** 2);
  }

  pluck(loud: number, bright: number) {
    const hard = loud / Math.sqrt(bright / (2 - bright));
    let low = 0;
    for (let i = 0; i < this.size; i++) {
      low += bright * (noise() - low);
      // It keeps a little of what it did before, like a string that is plucked again.
      const at = (this.pos - this.size + i + LINE) & (LINE - 1);
      this.line[at] = this.line[at] * 0.3 + low * hard;
    }
  }

  /** Takes in one sample and gives one back. */
  step(x: number) {
    const d = this.line[(this.pos - this.size + LINE) & (LINE - 1)], y = this.fine * (d - this.y) + this.x;
    this.x = d;
    this.y = y;
    const out = y + (this.z - y) * this.dull;
    this.z = y;
    this.line[this.pos] = x + out * this.keep + TINY;
    this.pos = (this.pos + 1) & (LINE - 1);
    return out;
  }
}

/** Strings that are tuned to a note and ring along with the drums. The finger goes round the wheel to find the note, and out to make them louder. */
class Tune implements Effect {
  readonly out = 0.04;
  private readonly voices = [0, 1].map(() => ({ note: 0, gain: 0, cords: [new Cord(0.4), new Cord(0.4), new Cord(0.35), new Cord(0.35)] }));
  private on = 0;
  private readonly low = new Float32Array(2);

  play(l: Float32Array, r: Float32Array, { b }: Grip) { scale(l, r, 1 - 0.6 * b); }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    const { voices, low } = this, note = Math.round(g.goalA);
    if (g.held && voices[this.on].note !== note) {
      this.on = 1 - this.on;
      const next = voices[this.on];
      next.note = note;
      next.cords.forEach((c, k) => c.set(hzOf(note + (k > 1 ? 12 : 0)) * (k & 1 ? 1.0023 : 1), 1));
    }
    let sum = 0;
    // A note that swells for long must not grow louder than the music it comes from.
    const top = Math.min(g.top, g.loud * 2.2);
    voices.forEach((v, k) => {
      const mine = k === this.on && g.held, seconds = mine ? 0.5 + 3.4 * g.b : 0.45;
      if (!mine && v.gain < 1e-3) return;
      for (const c of v.cords) c.last(seconds);
      const goal = mine ? Math.min(1, g.b * 1.5) : 0, even = v.cords[0].even * 1.5, [a, b, c, d] = v.cords;
      for (let n = 0; n < BLOCK; n++) {
        // What the old string takes in stops at once, what it rings fades away.
        const x = mine ? IN_L[n] * even : 0, y = mine ? IN_R[n] * even : 0;
        v.gain += (goal - v.gain) * (mine ? 0.004 : 0.00012);
        if (mine) {
          low[0] += SUB * (x - low[0]) + TINY;
          low[1] += SUB * (y - low[1]) + TINY;
        }
        const left = a.step(mine ? x - low[0] : 0) + c.step(mine ? x - low[0] : 0) * 0.6, right = b.step(mine ? y - low[1] : 0) + d.step(mine ? y - low[1] : 0) * 0.6;
        const loud = top * 0.8 * v.gain;
        FEED_L[n] = soft(left / top) * loud;
        FEED_R[n] = soft(right / top) * loud;
        l[n] += FEED_L[n];
        r[n] += FEED_R[n];
        sum += v.gain;
      }
      g.pour(FEED_L, FEED_R, 0.2);
    });
    return sum > 0.01;
  }
}

/** Eight strings in the chord of the moment. The finger plucks the ones that it crosses, and the one it rests on again and again. Sideways lets them ring longer. */
class Strum implements Effect {
  readonly out = 0.03;
  private readonly cords = Array.from({ length: CORDS }, () => new Cord(0.22));
  private readonly rest = new Float32Array(CORDS);
  private on = -1;
  private step = 0;
  /** The frame of the last pluck. */
  private last = 0;

  start() { this.on = -1; }

  private pluck(i: number, hard: number, seconds: number, g: Grip) {
    this.cords[i].set(hzOf(g.notes[i] ?? 60), seconds);
    this.cords[i].pluck(g.loud * hard, 0.25 + 0.5 * g.a);
    this.rest[i] = 1;
    this.last = g.now;
  }

  play(l: Float32Array, r: Float32Array) { scale(l, r, 0.8); }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    const { cords, rest } = this, seconds = 0.35 * 14 ** g.a, step = Math.floor((g.now + BLOCK - g.bar) / g.sixteenth);
    if (g.held && g.goalB !== this.on) {
      const by = Math.sign(g.goalB - this.on);
      for (let i = this.on < 0 ? g.goalB : this.on + by; i !== g.goalB; i += by) this.pluck(i, 1.8, seconds, g);
      this.pluck(g.goalB, 2.6, seconds, g);
      this.on = g.goalB;
    } else if (g.held && step !== this.step && PLUCKS[mod(step, 16)] === "x" && g.now - this.last > g.sixteenth) this.pluck(this.on, 2, seconds, g);
    this.step = step;
    FEED_L.fill(0);
    FEED_R.fill(0);
    let some = false;
    for (let i = 0; i < CORDS; i++) {
      if (rest[i] < 0.001) continue;
      some = true;
      rest[i] *= 10 ** ((-3 * BLOCK) / SR / (seconds + 0.2));
      const right = 0.25 + (0.5 * i) / (CORDS - 1), left = 1 - right;
      for (let n = 0; n < BLOCK; n++) {
        const x = cords[i].step(0);
        FEED_L[n] += x * left;
        FEED_R[n] += x * right;
      }
    }
    if (!some) return false;
    for (let n = 0; n < BLOCK; n++) {
      l[n] += FEED_L[n];
      r[n] += FEED_R[n];
    }
    g.pour(FEED_L, FEED_R, 0.45);
    return true;
  }
}

// ---------------------------------------------------------------- the finger

/** The controls reach the finger within some hundredths of a second. */
const GLIDE = 1 - Math.exp(-BLOCK / SR / 0.02);
const IN = 1 / (SR * 0.005);

export class Touch {
  private readonly tape = new Tape(TAPE);
  private readonly music = new Tape(MUSIC);
  private readonly hall = new Tank(1.35, 14);
  /** This one is big, so it is made once. It starts from nothing every time anyway. */
  private readonly ice = new Ice(this.music);
  private wet = false;
  private readonly ear = new Float32Array(4);
  private top = 0.5;
  /** How loud the mix is right now, and how loud it is as a rule. */
  private loud = 0;
  private usual = 0;
  /** One of each kind. Made when it is first played, because some take memory. */
  private readonly effects = new Map<TouchFx, Effect>();
  private readonly live: Grip[] = [];
  private readonly pour = (l: Float32Array, r: Float32Array, amount: number) => {
    const { hall } = this;
    for (let n = 0; n < BLOCK; n++) {
      hall.inL[n] += l[n] * amount;
      hall.inR[n] += r[n] * amount;
    }
    this.wet = true;
  };

  /** While a finger plays, the automatic level rests. */
  get held() {
    return this.live.some((g) => g.held);
  }

  private make(fx: TouchFx): Effect {
    const { tape, hall } = this;
    switch (fx) {
      case "press": return new Press();
      case "repeats": return new Repeats();
      case "loop": return new Loop(tape);
      case "slice": return new Slice(tape);
      case "glitch": return new Glitch(tape);
      case "tape": return new Speed(tape);
      case "melt": return new Melt(tape);
      case "chop": return new Chop();
      case "build": return new Build();
      case "steps": return new Steps();
      case "band": return new Band();
      case "crush": return new Crush();
      case "phase": return new Phase();
      case "flange": return new Flange();
      case "spin": return new Spin();
      case "far": return new Far(hall);
      case "ice": return this.ice;
      case "tune": return new Tune();
      case "strum": return new Strum();
    }
  }

  /** Puts the finger down, moves it, or takes it away with null. */
  set(fx: TouchFx | null, a = 0, b = 0, notes: number[] = []) {
    for (const g of this.live) if (g.fx !== fx) g.held = false;
    if (!fx) return;
    let g = this.live.find((one) => one.fx === fx);
    if (!g) {
      const effect = this.effects.get(fx) ?? this.make(fx);
      this.effects.set(fx, effect);
      this.live.push((g = { fx, effect, held: false, mix: 0, a, b, goalA: a, goalB: b, notes, since: 0, now: currentFrame, bar: 0, sixteenth: 1, top: this.top, loud: this.usual, pour: this.pour }));
    }
    Object.assign(g, { goalA: a, goalB: b, notes });
    if (g.held) return;
    if (!g.mix) Object.assign(g, { a, b });
    Object.assign(g, { held: true, since: 0, now: currentFrame });
    g.effect.start?.(g);
  }

  clear() {
    this.live.length = 0;
    this.effects.clear();
    this.hall.clear();
    // Nothing may bring back what played before a new start.
    for (const { l, r } of [this.tape, this.music]) for (const side of [l, r]) side.fill(0);
  }

  /** `bar` is the frame where the bar started, `music` what the tuned parts play. */
  run(l: Float32Array, r: Float32Array, musicL: Float32Array, musicR: Float32Array, bar: number, sixteenth: number) {
    const now = currentFrame, { live, hall } = this;
    this.tape.write(l, r, now);
    this.music.write(musicL, musicR, now);
    let peak = 0;
    for (let n = 0; n < BLOCK; n += 2) peak = Math.max(peak, Math.abs(l[n]), Math.abs(r[n]));
    this.top = Math.max(peak, 0.08, this.top * 0.9985);
    this.loud = Math.max(0.01, Math.sqrt(this.loud ** 2 + (weigh(l, r, this.ear) / (2 * BLOCK) - this.loud ** 2) * 0.004));
    // It falls slowly, and silence does not count: a string still rings when all else is muted.
    this.usual = this.loud > this.usual ? this.loud : this.usual * (this.loud > this.usual / 5 ? 0.9997 : 1);
    if (!live.length && !this.wet) return;
    IN_L.set(l);
    IN_R.set(r);
    hall.inL.fill(0);
    hall.inR.fill(0);
    for (let k = live.length - 1; k >= 0; k--) {
      const g = live[k], { effect } = g;
      g.now = now;
      g.bar = bar;
      g.sixteenth = sixteenth;
      g.top = this.top;
      g.loud = this.usual;
      g.a += (g.goalA - g.a) * GLIDE;
      g.b += (g.goalB - g.b) * GLIDE;
      const from = g.mix, step = g.held ? IN : -1 / (SR * (effect.out ?? 0.012));
      if (effect.play && (g.held || from > 0)) {
        WET_L.set(IN_L);
        WET_R.set(IN_R);
        effect.play(WET_L, WET_R, g);
        for (let n = 0; n < BLOCK; n++) {
          const mix = clamp(from + step * (n + 1), 0, 1);
          l[n] += (WET_L[n] - l[n]) * mix;
          r[n] += (WET_R[n] - r[n]) * mix;
        }
      }
      g.mix = clamp(from + step * BLOCK, 0, 1);
      const rings = effect.ring?.(l, r, g) ?? false;
      g.since += BLOCK;
      if (!g.held && !g.mix && !rings) live.splice(k, 1);
    }
    if (!this.wet) return;
    hall.run();
    let some = 0;
    for (let n = 0; n < BLOCK; n++) {
      l[n] += hall.outL[n];
      r[n] += hall.outR[n];
      some += Math.abs(hall.outL[n]);
    }
    if (!live.length && some < 1e-7) this.wet = false;
  }
}
