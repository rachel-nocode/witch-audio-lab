/// <reference path="./worklet-env.d.ts" />
// Effects that send the mix through several stages in a row: echoes and halls that run into filters,
// gates and compressors. Each one is played by a finger on its own picture, like those of touch.ts.
import { BLOCK, ECHO_MAX, Echo, Sweep, TINY, clamp, onePole, soft } from "./hand.ts";
import { Tank } from "./tank.ts";
import { EASE, EARLY, Even, FEED_L, FEED_R, Head, IN_L, IN_R, SNAP, SUB, chopOpen, feed, mod, scale } from "./touch-kit.ts";
import type { Effect, Grip, Tape } from "./touch-kit.ts";
import { BEAMS, JUMPS, beams } from "./touches.ts";

/** What travels through the stages, before it is added to the mix. */
const L = new Float32Array(BLOCK), R = new Float32Array(BLOCK);
const NEXT_L = new Float32Array(BLOCK), NEXT_R = new Float32Array(BLOCK);
/** One band of the prism on its way. */
const BAND_L = new Float32Array(BLOCK), BAND_R = new Float32Array(BLOCK);

const wipe = (...all: Float32Array[]) => { for (const one of all) one.fill(0); };

/** Adds the result to the mix. */
function pay(l: Float32Array, r: Float32Array) {
  for (let n = 0; n < BLOCK; n++) {
    l[n] += L[n];
    r[n] += R[n];
  }
}

/** Knows when a chain has died away. It listens in front of the gate, because behind a shut one there is always silence. */
class Pulse {
  private quiet = 0;

  /** Whether L and R still sound, or did within the last `wait` frames. */
  beats(wait: number): boolean {
    let some = 0;
    for (let n = 0; n < BLOCK; n++) some += Math.abs(L[n]) + Math.abs(R[n]);
    this.quiet = some > 1e-6 ? 0 : this.quiet + BLOCK;
    return this.quiet <= wait;
  }
}

const RUSH = onePole(60), REST = onePole(1.6);

/** A heavy compressor: quiet tails come up and loud hits go down, until all is about as loud as `to`. */
class Squeeze {
  private env = 0;

  /** The level is never raised further than by `most`, so a tail still ends. */
  run(l: Float32Array, r: Float32Array, to: number, most: number) {
    for (let n = 0; n < BLOCK; n++) {
      const size = Math.max(Math.abs(l[n]), Math.abs(r[n]));
      this.env += (size - this.env) * (size > this.env ? RUSH : REST);
      const gain = Math.min(most, to / (this.env + 1e-9));
      l[n] = soft((l[n] * gain) / (to * 2)) * to * 2;
      r[n] = soft((r[n] * gain) / (to * 2)) * to * 2;
    }
  }
}

/** An echo in front of a hall of its own. */
class Space {
  private readonly echo = new Echo();
  private readonly hall: Tank;
  private readonly pulse = new Pulse();
  private rings = false;

  constructor(scale: number, preMs: number) { this.hall = new Tank(scale, preMs); }

  /** Takes in what `feed` has prepared, and leaves the hall in L and R. Says whether they still sound, or a repeat is on its way. */
  run(time: number, feedback: number, seconds: number, tone: number, shimmer = 0): boolean {
    const { echo, hall } = this;
    echo.target = clamp(time, 64, ECHO_MAX - 200);
    if (!this.rings) echo.time = echo.target;
    echo.feedback = feedback;
    wipe(L, R);
    this.rings = echo.run(FEED_L, FEED_R, L, R);
    hall.set(seconds, tone, shimmer);
    for (let n = 0; n < BLOCK; n++) {
      hall.inL[n] = FEED_L[n] + L[n];
      hall.inR[n] = FEED_R[n] + R[n];
    }
    hall.run();
    for (let n = 0; n < BLOCK; n++) {
      // The repeats stay a little in front of the hall.
      L[n] = L[n] * 0.35 + hall.outL[n];
      R[n] = R[n] * 0.35 + hall.outR[n];
    }
    return this.pulse.beats(echo.target + BLOCK);
  }
}

/** Echo, hall, a band that jumps, a compressor and a gate, one after the other. Sideways picks the rhythm of the gate, up opens the hall. */
export class Vault implements Effect {
  readonly out = 0.05;
  private readonly space = new Space(1.7, 18);
  private readonly band = new Sweep();
  private readonly squeeze = new Squeeze();
  private gate = 0;
  private hz = 900;

  play(l: Float32Array, r: Float32Array, g: Grip) { scale(l, r, 1 - 0.72 * g.b); }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    feed(g.mix * Math.min(1, g.b * 2) * 0.8);
    const sounds = this.space.run(3 * g.sixteenth, 0.45, g.held ? 2 + 3 * g.b : 1.6, 6500);
    // The band moves while the gate is shut, so every gap opens on another colour.
    const step = Math.floor((g.now + BLOCK - g.bar) / g.sixteenth);
    this.hz += (320 * 9 ** JUMPS[mod(step, JUMPS.length)] - this.hz) * 0.12;
    this.band.set(this.hz, 0.7);
    this.band.run(L, 0, "band");
    this.band.run(R, 1, "band");
    this.squeeze.run(L, R, g.loud * 2.6 * Math.max(0.15, g.b), 9);
    for (let n = 0; n < BLOCK; n++) {
      const open = chopOpen(g.goalA, g.now + n, g);
      this.gate += ((open ? 1 : 0) - this.gate) * (open ? SNAP : EASE);
      L[n] *= this.gate;
      R[n] *= this.gate;
    }
    pay(l, r);
    return sounds;
  }
}

/** The middle of each band, in Hz. */
const COLOURS = [260, 620, 1500, 3600, 8200];

/** Splits the mix into bands. Each one has a gate and a side of its own, then all of them run into one echo. Sideways changes how the gates take turns, up splits further. */
export class Prism implements Effect {
  readonly out = 0.04;
  private readonly bands = COLOURS.map((hz, i) => { const one = new Sweep(); one.set(hz, i ? 1.1 : 0.8); return one; });
  private readonly gates = new Float32Array(BEAMS);
  private readonly low = new Float32Array(2);
  private readonly even = new Even();
  private readonly echo = new Echo();
  private rings = false;

  start() { this.even.start(); }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    const { bands, gates, low } = this, split = Math.min(1, g.b * 1.4);
    wipe(L, R);
    for (let i = 0; i < BEAMS; i++) {
      BAND_L.set(IN_L);
      BAND_R.set(IN_R);
      bands[i].run(BAND_L, 0, "band");
      bands[i].run(BAND_R, 1, "band");
      // The colours lie from left to right and back, so neighbours are never on the same side.
      const side = i ? (i % 2 ? -1 : 1) * 0.75 * split : 0, left = 1 - Math.max(0, side), right = 1 + Math.min(0, side);
      for (let n = 0; n < BLOCK; n++) {
        const open = beams(g.goalA, i, mod(g.now + n + EARLY - g.bar, 16 * g.sixteenth) / g.sixteenth);
        gates[i] += ((open ? 1 : 0) - gates[i]) * (open ? SNAP : EASE);
        L[n] += BAND_L[n] * gates[i] * left;
        R[n] += BAND_R[n] * gates[i] * right;
      }
    }
    this.even.run(L, R, 0.95, 5);
    for (let n = 0; n < BLOCK; n++) {
      low[0] += SUB * (IN_L[n] - low[0]) + TINY;
      low[1] += SUB * (IN_R[n] - low[1]) + TINY;
      l[n] += (low[0] + L[n] - l[n]) * split;
      r[n] += (low[1] + R[n] - r[n]) * split;
    }
  }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    const { echo } = this, send = g.held ? 0.55 * g.b * g.mix : 0;
    echo.target = clamp(3 * g.sixteenth, 64, ECHO_MAX - 200);
    if (!this.rings) echo.time = echo.target;
    echo.feedback = g.held ? 0.3 + 0.3 * g.b : 0.4;
    // What the gates let through is still there from before, when a finger plays.
    for (let n = 0; n < BLOCK; n++) {
      FEED_L[n] = send ? L[n] * send : 0;
      FEED_R[n] = send ? R[n] * send : 0;
    }
    return (this.rings = echo.run(FEED_L, FEED_R, l, r));
  }
}

const HIT = onePole(120), SWELL = onePole(2.2);

/** Echo, a shining hall and a compressor that every hit of the song pushes down. The space is sucked in with the beat and swells in the gaps. Sideways sets the echo, up pulls harder. */
export class Hole implements Effect {
  readonly out = 0.08;
  private readonly space = new Space(1.5, 8);
  private readonly squeeze = new Squeeze();
  private key = 0;

  play(l: Float32Array, r: Float32Array, g: Grip) { scale(l, r, 1 - 0.5 * g.b); }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    feed(g.mix * Math.min(1, g.b * 2) * 0.8);
    const sounds = this.space.run(g.goalA * g.sixteenth, g.held ? 0.35 + 0.35 * g.b : 0.4, g.held ? 2.5 + 2 * g.b : 1.6, 7500, 0.3 * g.b);
    this.squeeze.run(L, R, g.loud * 2.6 * Math.max(0.15, g.b), 9);
    const pull = 9 * g.b;
    for (let n = 0; n < BLOCK; n++) {
      const size = Math.min(1, Math.max(Math.abs(IN_L[n]), Math.abs(IN_R[n])) / g.top);
      this.key += (size - this.key) * (size > this.key ? HIT : SWELL);
      const gain = 1 / (1 + pull * this.key ** 2);
      L[n] *= gain;
      R[n] *= gain;
    }
    pay(l, r);
    return sounds;
  }
}

/** A power of two that holds the longest pass, and how much of it the pitch shifter reads at a time. */
const LOOP = 1 << 17, GRAIN = 4096;

/** An echo whose sound goes round through a pitch shifter, a band and a gate. So each pass is higher or lower, thinner and more chopped than the one before. Sideways sets the interval, up lets it go round more often. */
export class Climb implements Effect {
  readonly out = 0.04;
  private readonly lines = [new Float32Array(LOOP), new Float32Array(LOOP)];
  private readonly low = new Float32Array(2);
  private readonly high = new Float32Array(2);
  private pos = 0;
  private turn = 0;
  private gate = 1;
  private quiet = 0;

  play(l: Float32Array, r: Float32Array, g: Grip) { scale(l, r, 1 - 0.45 * g.b); }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    const { lines, low, high } = this, ratio = 2 ** (g.goalA / 12), time = Math.min(3 * g.sixteenth, LOOP - 2 * GRAIN), send = g.mix * Math.min(1, g.b * 1.6) * 0.85, back = g.held ? 0.35 + 0.5 * g.b : 0.45;
    let some = 0;
    for (let n = 0; n < BLOCK; n++) {
      // Two readers move along the grain at another speed and fade over each other.
      this.turn = mod(this.turn + (1 - ratio) / GRAIN, 1);
      const open = chopOpen(5, g.now + n, g);
      this.gate += ((open ? 1 : 1 - 0.85 * g.b) - this.gate) * (open ? SNAP : EASE);
      let mine = 0, other = 0;
      for (let k = 0; k < 2; k++) {
        const x = (this.turn + k / 2) % 1, fade = Math.sin(Math.PI * x) ** 2, at = this.pos - time - (x - 0.5) * GRAIN + LOOP, i = Math.floor(at), f = at - i;
        for (let side = 0; side < 2; side++) {
          const line = lines[side], y = (line[i & (LOOP - 1)] * (1 - f) + line[(i + 1) & (LOOP - 1)] * f) * fade;
          if (side) other += y;
          else mine += y;
        }
      }
      PASS[0] = mine;
      PASS[1] = other;
      for (let side = 0; side < 2; side++) {
        // The band of the pass: no boom at the bottom, no hiss at the top.
        high[side] += TOP * (PASS[side] - high[side]) + TINY;
        low[side] += FLOOR * (high[side] - low[side]);
        PASS[side] = (high[side] - low[side]) * this.gate;
      }
      l[n] += PASS[0] * 1.15;
      r[n] += PASS[1] * 1.15;
      some += Math.abs(PASS[0]) + Math.abs(PASS[1]);
      // The passes change sides.
      lines[0][this.pos] = soft((IN_L[n] * send + PASS[1] * back) / g.top) * g.top;
      lines[1][this.pos] = soft((IN_R[n] * send * 0.4 + PASS[0] * back) / g.top) * g.top;
      this.pos = (this.pos + 1) & (LOOP - 1);
    }
    this.quiet = some > 1e-6 || send > 0 ? 0 : this.quiet + BLOCK;
    return this.quiet < time + GRAIN;
  }
}
/** One frame of a pass, left and right. */
const PASS = new Float64Array(2);
const TOP = onePole(6500), FLOOR = onePole(240);

const QUICK = onePole(300), SLOW = onePole(6), SLAM = onePole(45);

/** Every hit bursts into a hall that is squeezed flat and driven hot, then a gate slams it shut. Sideways holds the gate open longer, up smashes harder. */
export class Smash implements Effect {
  readonly out = 0.03;
  private readonly hall = new Tank(0.8, 3);
  private readonly squeeze = new Squeeze();
  private readonly pulse = new Pulse();
  private readonly low = new Float32Array(2);
  private fast = 0;
  private slow = 0;
  private since = Infinity;
  private gate = 0;

  start() { this.since = Infinity; }

  play(l: Float32Array, r: Float32Array, g: Grip) { scale(l, r, 1 - 0.35 * g.b); }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    const { hall, low } = this, send = g.mix * Math.min(1, g.b * 2) * 1.4, long = g.goalA * g.sixteenth, to = g.loud * 3.2 * Math.max(0.15, g.b), hot = 1 + 5 * g.b * g.b;
    for (let n = 0; n < BLOCK; n++) {
      low[0] += SUB * (IN_L[n] - low[0]) + TINY;
      low[1] += SUB * (IN_R[n] - low[1]) + TINY;
      hall.inL[n] = (IN_L[n] - low[0] * 0.8) * send;
      hall.inR[n] = (IN_R[n] - low[1] * 0.8) * send;
    }
    hall.set(g.held ? 2.4 : 0.8, 8500, 0);
    hall.run();
    L.set(hall.outL);
    R.set(hall.outR);
    const sounds = this.pulse.beats(BLOCK * 8);
    this.squeeze.run(L, R, to, 12);
    for (let n = 0; n < BLOCK; n++) {
      const size = Math.max(Math.abs(IN_L[n]), Math.abs(IN_R[n]));
      this.fast += (size - this.fast) * (size > this.fast ? QUICK : SLOW * 3);
      this.slow += (size - this.slow) * SLOW;
      this.since++;
      // A hit stands out from what was there before.
      if (this.fast > this.slow * 1.7 && this.fast > g.top * 0.25 && this.since > g.sixteenth * 0.9) this.since = 0;
      const open = this.since < long;
      this.gate += ((open ? 1 : 0) - this.gate) * (open ? SNAP : SLAM);
      L[n] = (soft((L[n] * hot) / to) * to * this.gate) / Math.sqrt(hot);
      R[n] = (soft((R[n] * hot) / to) * to * this.gate) / Math.sqrt(hot);
    }
    pay(l, r);
    return sounds;
  }
}

/** The last piece runs backwards into a hall, a filter opens and all of it swells up to the next beat, where it is cut off. Sideways makes the swell longer, up lets it pull the song under. */
export class Tide implements Effect {
  readonly out = 0.03;
  private readonly head: Head;
  private readonly hall = new Tank(1.2, 4);
  private readonly squeeze = new Squeeze();
  private readonly pulse = new Pulse();
  private readonly sweep = new Sweep();
  private x = Infinity;
  private duck = 1;
  private swell = 0;

  constructor(tape: Tape) { this.head = new Head(tape); }

  start() { this.x = Infinity; }

  /** How far the swell has come at a frame, from 0 to 1. */
  private rise(n: number, g: Grip) {
    const size = g.goalA * g.sixteenth;
    return mod(g.now + n + EARLY - g.bar, size) / size;
  }

  play(l: Float32Array, r: Float32Array, g: Grip) {
    for (let n = 0; n < BLOCK; n++) {
      const x = this.rise(n, g), goal = 1 - 0.9 * g.b * Math.min(1, x * 1.6) ** 1.5;
      this.duck += (goal - this.duck) * (goal > this.duck ? SNAP : EASE);
      l[n] *= this.duck;
      r[n] *= this.duck;
    }
  }

  ring(l: Float32Array, r: Float32Array, g: Grip) {
    const { head, hall } = this, size = g.goalA * g.sixteenth, send = g.mix * Math.min(1, g.b * 2);
    for (let n = 0; n < BLOCK; n++) {
      const x = this.rise(n, g) * size;
      // It turns around at the beat and plays what came before it.
      if (x < this.x) head.jump(g.now + n - BLOCK);
      this.x = x;
      head.step(-1);
      NEXT_L[n] = head.l * send;
      NEXT_R[n] = head.r * send;
      hall.inL[n] = NEXT_L[n] * 0.7;
      hall.inR[n] = NEXT_R[n] * 0.7;
    }
    hall.set(g.held ? 2.2 : 0.7, 7000, 0.15 * g.b);
    hall.run();
    for (let n = 0; n < BLOCK; n++) {
      L[n] = NEXT_L[n] * 0.5 + hall.outL[n];
      R[n] = NEXT_R[n] * 0.5 + hall.outR[n];
    }
    const sounds = this.pulse.beats(BLOCK * 8);
    this.squeeze.run(L, R, g.loud * 2.8 * Math.max(0.15, g.b), 8);
    this.sweep.set(350 * 40 ** this.rise(0, g), 1.3);
    this.sweep.run(L, 0, "low");
    this.sweep.run(R, 1, "low");
    for (let n = 0; n < BLOCK; n++) {
      const goal = this.rise(n, g) ** 1.8;
      this.swell += (goal - this.swell) * (goal > this.swell ? SNAP : EASE);
      L[n] *= this.swell;
      R[n] *= this.swell;
    }
    pay(l, r);
    return sounds;
  }
}
