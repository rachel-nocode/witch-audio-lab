/// <reference path="./worklet-env.d.ts" />
// The mixing desk. All stems, both reverbs, eight echoes, the master chain and the live
// performance effects run in this one processor, so a phone has a single, predictable load
// and a bounced song sounds exactly like the live one.
import { METER, STEMS } from "./console-types.ts";
import type { Act, Cue, DeskIn, DeskOptions, DeskOut, Lane, PerfFx } from "./console-types.ts";
import { BLOCK, DjFilter, ECHO_MAX, Echo, Hand, SR, TINY, clamp, fade, onePole, soft, weigh } from "./hand.ts";
import type { Held } from "./hand.ts";
import { Tank } from "./tank.ts";
import { Touch } from "./touch.ts";

const add = (to: Float32Array, from: Float32Array, gain: number) => { for (let n = 0; n < BLOCK; n++) to[n] += from[n] * gain; };

// ---------------------------------------------------------------- one stem

const DEEP = onePole(130), KEEP = onePole(210), SOFTEN = onePole(800);
const ENV_UP = onePole(90), ENV_DOWN = onePole(3);

/**
 * A phone's speaker cannot play deep bass. This squares off what is below 130 Hz and adds the
 * overtones between 200 and 800 Hz. The ear fills in the note underneath by itself.
 */
class Overtones {
  amount = 0;
  private env = 0;
  private readonly s = new Float64Array(6);

  run(l: Float32Array, r: Float32Array) {
    const { amount, s } = this;
    if (amount < 0.01) return;
    let { env } = this;
    for (let n = 0; n < BLOCK; n++) {
      s[0] += DEEP * ((l[n] + r[n]) * 0.5 - s[0]) + TINY;
      s[1] += DEEP * (s[0] - s[1]);
      const size = Math.abs(s[1]);
      env += (size - env) * (size > env ? ENV_UP : ENV_DOWN);
      // Working on the wave relative to its own size keeps soft notes as rich as loud ones.
      const square = soft((14 * s[1]) / (env + 0.002)) * env;
      s[2] += KEEP * (square - s[2]);
      const a = square - s[2];
      s[3] += KEEP * (a - s[3]);
      s[4] += SOFTEN * (a - s[3] - s[4]);
      s[5] += SOFTEN * (s[4] - s[5]);
      const y = s[5] * amount;
      l[n] += y;
      r[n] += y;
    }
    this.env = env + TINY;
  }
}

class Stem {
  gain = 1;
  gainTo = 1;
  on = true;
  pan = 0;
  tank = 0;
  wide = 0;
  private side: Float32Array | null = null;
  private sidePos = 0;
  private sideLow = 0;
  readonly overtones = new Overtones();
  readonly filter = new DjFilter();
  readonly echo = new Echo();
  /** Only parts that are played with have one, because it takes memory. */
  hand: Hand | null = null;
  cue: Cue | null = null;
  readonly l = new Float32Array(BLOCK);
  readonly r = new Float32Array(BLOCK);
  // Sidechain: dips on a kick, then swells back.
  duckAt = -1;
  duckDepth = 0;
  duckLen = 1;
  duckNow = 1;
  peak = 0;
  readonly ear = new Float32Array(4);

  /** Adds a short delayed copy to the left and takes it from the right: wide, and gone in mono. */
  spread() {
    if (this.wide < 0.01) return;
    const { l, r } = this;
    const len = Math.round(SR * 0.0117);
    this.side ??= new Float32Array(len);
    const line = this.side;
    for (let n = 0; n < BLOCK; n++) {
      const x = line[this.sidePos];
      line[this.sidePos] = (l[n] + r[n]) * 0.5;
      if (++this.sidePos >= len) this.sidePos = 0;
      this.sideLow += SIDE_CUT * (x - this.sideLow);
      const y = (x - this.sideLow) * this.wide;
      l[n] += y;
      r[n] -= y;
    }
  }
}

const SIDE_CUT = onePole(420);

interface Duck {
  frame: number;
  mask: number;
  depth: number;
  length: number;
}

interface Timed {
  frame: number;
  msg: DeskIn;
}

// ---------------------------------------------------------------- the desk

/** What the whole mix and each part remember, about 11 and 5 s at 48 kHz. */
const RING = 1 << 19, STEM_RING = 1 << 18;
/** While these run, the sound that they replace does not go to the rooms and echoes either. */
const REPLACES = new Set<Held["fx"]>(["roll", "reverse", "stop", "gap"]);
/** What the Wash pad sends to a hall of one second. Longer halls pile up more sound and get less. */
const WASH = 2;
const LOOK = Math.round(SR * 0.0022);
/** The parts from here on play notes: bass, keys, lead and air. */
const TUNED = 4;

class Desk extends AudioWorkletProcessor {
  private readonly stems = Array.from({ length: STEMS }, () => new Stem());
  /** A short room and a long hall for everybody. When stems leave one by one, each has its own pair, so its tail goes along. */
  private readonly tanks: Tank[] = [];
  private readonly ducks: Duck[] = [];
  private readonly timed: Timed[] = [];
  private readonly mixL = new Float32Array(BLOCK);
  private readonly mixR = new Float32Array(BLOCK);
  private readonly tmpL = new Float32Array(BLOCK);
  private readonly tmpR = new Float32Array(BLOCK);

  private volume = 0.9;
  private volumeTo = 0.9;
  private drive = 0.25;
  private glue = 0.5;
  private tilt = 0;
  private auto: boolean;
  private trim: number;
  private readonly apart: boolean;
  private recording = false;

  // master state
  private readonly side = new Float32Array(2);
  private readonly shelf = new Float32Array(4);
  private env = 0;
  private compGain = 1;
  private readonly key = new Float32Array(2);
  private readonly lookL = new Float32Array(LOOK);
  private readonly lookR = new Float32Array(LOOK);
  private lookPos = 0;
  private limit = 1;
  private hold = 0;
  private readonly ear = new Float32Array(4);
  /** Energies since the last look, and their running averages: what leaves the desk, the parts as the mixer lets them through, and the parts as they were written. */
  private readonly sum = { out: 0, heard: 0, whole: 0 };
  private readonly mean = { out: 0, heard: 0, whole: 0 };
  private sumN = 0;
  private aim = -11;
  private readonly dc = new Float32Array(4);

  // performance effects
  private readonly hand = new Hand(RING);
  /** What the song does to single parts, and what somebody does right now. */
  private cues: Cue[] = [];
  private readonly live: (Cue | null)[] = Array(STEMS).fill(null);
  private readonly perfFilter = new DjFilter();
  private xyDrive = 0;
  /** What a finger on a picture does, and the tuned parts alone for the effects that need a chord. */
  private readonly touch = new Touch();
  private readonly musicL = new Float32Array(BLOCK);
  private readonly musicR = new Float32Array(BLOCK);
  private lean: number[] | null = null;
  /** What is played right now by hand: on a picture, on the FX pads, on the filter pad. */
  private touched = false;
  private pressed: PerfFx | null = null;
  private filtered = false;
  /** What recorded hands do, and which act runs on each lane. A real hand takes its lane over. */
  private acts: Act[] = [];
  private readonly running: Record<Lane, Act | "hand" | null> = { picture: null, fx: null, filter: null };
  private actLean: number[] | null = null;
  private gridAt = 0;
  private gridLen = SR / 8;

  // metering and recording
  private readonly meter = new Float32Array(METER.size);
  private meterN = 0;
  private recL = new Float32Array(4096);
  private recR = new Float32Array(4096);
  private recN = 0;

  constructor(options: { processorOptions?: unknown }) {
    super();
    const o = (options.processorOptions ?? {}) as Partial<DeskOptions>;
    this.auto = o.auto ?? true;
    this.trim = o.trim ?? 1;
    this.apart = o.stems ?? false;
    for (let i = 0; i < (this.apart ? STEMS : 1); i++) {
      const room = new Tank(0.62, 8), hall = new Tank(1.55, 24);
      room.set(1.1, 6200, 0);
      hall.set(4.5, 4200, 0);
      this.tanks.push(room, hall);
    }
    this.port.onmessage = (e: MessageEvent<DeskIn>) => this.receive(e.data);
  }

  private send(msg: DeskOut, transfer: Transferable[] = []) {
    this.port.postMessage(msg, transfer);
  }

  private receive(m: DeskIn) {
    if (m.type === "duck") {
      this.ducks.push({ frame: Math.round((m.at ?? 0) * SR), mask: m.mask, depth: m.depth, length: Math.max(0.02, m.release) * SR });
      return;
    }
    const at = m.at === undefined ? 0 : Math.round(m.at * SR);
    if (at > currentFrame) {
      this.timed.push({ frame: at, msg: m });
      return;
    }
    this.apply(m);
  }

  private apply(m: DeskIn) {
    switch (m.type) {
      case "stem": {
        const s = this.stems[m.i];
        if (m.gain !== undefined) s.gainTo = m.gain;
        if (m.pan !== undefined) s.pan = m.pan;
        if (m.on !== undefined) s.on = m.on;
        if (m.wide !== undefined) s.wide = m.wide;
        if (m.speak !== undefined) s.overtones.amount = m.speak;
        break;
      }
      case "filter": {
        const f = this.stems[m.i].filter;
        f.target = clamp(m.value, 0, 1);
        f.coeff = 1 - Math.exp(-BLOCK / SR / Math.max(0.01, m.glide ?? 0.03));
        break;
      }
      case "tank":
        this.stems[m.i].tank = m.tank;
        break;
      case "room": {
        for (let i = m.tank; i < this.tanks.length; i += 2) {
          this.tanks[i].set(m.seconds, m.tone, m.shimmer);
          if (m.level !== undefined) this.tanks[i].level = m.level;
        }
        break;
      }
      case "echo": {
        const e = this.stems[m.i].echo;
        if (m.time !== undefined) e.target = clamp(m.time * SR, 64, ECHO_MAX - 200);
        if (m.feedback !== undefined) e.feedback = clamp(m.feedback, 0, 0.93);
        if (m.tone !== undefined) e.damp = onePole(m.tone);
        break;
      }
      case "master":
        if (m.volume !== undefined) this.volumeTo = m.volume;
        if (m.drive !== undefined) this.drive = m.drive;
        if (m.tilt !== undefined) this.tilt = m.tilt;
        if (m.glue !== undefined) this.glue = m.glue;
        if (m.auto !== undefined) this.auto = m.auto;
        if (m.trim !== undefined) this.trim = m.trim;
        if (m.aim !== undefined && m.aim !== this.aim) {
          // The song just got fuller or emptier on purpose: carry the running average along.
          this.mean.out *= 10 ** ((m.aim - this.aim) / 10);
          this.aim = m.aim;
        }
        break;
      case "xy":
        this.filtered = m.held;
        this.setFilter(m.x, m.y);
        break;
      case "perf":
        if (m.on) this.pressed = m.fx;
        else if (this.pressed === m.fx) this.pressed = null;
        this.startPerf(m.fx, m.on, m.frames);
        break;
      case "touch":
        this.touched = m.fx !== null;
        this.touch.set(m.fx, m.a, m.b, m.notes);
        break;
      case "lean":
        this.lean = m.gains;
        break;
      case "cues":
        this.cues = m.list;
        for (const { i } of m.list) this.listen(i);
        break;
      case "acts":
        this.acts = m.list;
        break;
      case "hold": {
        const was = this.live[m.i];
        this.listen(m.i);
        // Another size of the same effect goes on from where it began.
        this.live[m.i] = { ...m, from: was?.fx === m.fx ? was.from : currentFrame / SR };
        break;
      }
      case "listen":
        this.listen(m.i);
        break;
      case "grid":
        this.gridAt = Math.round(m.from * SR);
        this.gridLen = m.frames;
        for (const s of this.stems) s.hand?.room(this.memory());
        break;
      case "record":
        if (this.recording && !m.on) this.flush();
        this.recording = m.on;
        break;
      case "sync":
        this.send({ type: "synced", id: m.id });
        break;
      case "panic":
        this.tanks.forEach((t) => t.clear());
        this.stems.forEach((s) => s.echo.clear());
        this.stems.forEach((s) => s.hand?.clear());
        this.hand.clear();
        this.touch.clear();
        this.lean = this.actLean = this.pressed = null;
        this.touched = false;
        this.acts = [];
        this.running.picture = this.running.fx = null;
        this.ducks.length = 0;
        this.timed.length = 0;
        this.cues = [];
        this.live.fill(null);
        break;
    }
  }

  /** How many frames a part remembers: two bars, for the longest piece played backwards. */
  private memory() {
    return this.gridLen * 32 + BLOCK;
  }

  private listen(i: number) {
    const s = this.stems[i];
    s.hand ??= new Hand(STEM_RING);
    s.hand.room(this.memory());
  }

  private startPerf(fx: PerfFx, on: boolean, frames: number) {
    const { hand } = this;
    if (on) hand.start(fx, frames);
    else if (hand.held?.fx === fx) hand.held.off = true;
  }

  private setFilter(x: number, y: number) {
    this.perfFilter.target = x;
    this.perfFilter.coeff = 0.12;
    this.xyDrive = y;
  }

  /** The act of a lane that counts now, or "hand" while a real one plays there. True when that has just changed. */
  private turn(lane: Lane, hand: boolean, now: number): boolean {
    // Early by up to one block, like all messages.
    const next = hand ? "hand" : this.acts.findLast((act) => act.lane === lane && Math.round(act.from * SR) <= now + BLOCK) ?? null;
    if (next === this.running[lane]) return false;
    this.running[lane] = next;
    return true;
  }

  /** Lets recorded hands play. */
  private replay(now: number) {
    const { running } = this, was = running.fx;
    if (this.turn("picture", this.touched || this.lean !== null, now)) {
      const act = running.picture, play = act !== "hand" && act?.lane === "picture" ? act.does : null, touch = play?.touch;
      if (act !== "hand" || !this.touched) this.touch.set(touch?.fx ?? null, touch?.a, touch?.b, touch?.notes);
      this.actLean = play?.lean ?? null;
    }
    if (this.turn("fx", this.pressed !== null, now) && running.fx !== "hand") {
      const held = (act: typeof was) => (act !== "hand" && act?.lane === "fx" ? act.does : null), next = held(running.fx);
      if (next && next.id !== held(was)?.id) this.hand.start(next.fx, next.size * this.gridLen);
      else if (!next && this.hand.held) this.hand.held.off = true;
    }
    if (this.turn("filter", this.filtered, now) && running.filter !== "hand") {
      const act = running.filter;
      this.setFilter(...((act?.lane === "filter" && act.does) || ([0.5, 0] as const)));
    }
  }

  /** Starts and ends the effects of a part. */
  private follow(s: Stem, i: number, now: number) {
    // A message comes up to one block early, and so do these. Then the first beat is in them.
    const from = now + BLOCK;
    if (this.live[i] && (this.live[i] as Cue).to * SR < from) this.live[i] = null;
    const cue = this.live[i] ?? this.cues.find((c) => c.i === i && c.from * SR < from && c.to * SR >= from) ?? null;
    if (cue === s.cue) return;
    const { hand, cue: was } = s;
    s.cue = cue;
    if (!hand) return;
    if (!cue) {
      if (hand.held) hand.held.off = true;
    } else if (was && hand.held && was.fx === cue.fx && Math.abs(was.from - cue.from) * SR < BLOCK) hand.resize(cue.piece * SR);
    else hand.start(cue.fx, cue.piece * SR);
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const now = currentFrame;
    const { mixL, mixR, musicL, musicR, tmpL, tmpR, stems, tanks, apart } = this;
    for (let i = 0; i < this.timed.length; ) {
      if (this.timed[i].frame > now + BLOCK) i++;
      else this.apply(this.timed.splice(i, 1)[0].msg);
    }
    this.replay(now);
    const lean = this.lean ?? this.actLean;
    for (let i = this.ducks.length - 1; i >= 0; i--) {
      const d = this.ducks[i];
      if (d.frame > now + BLOCK) continue;
      for (let s = 0; s < STEMS; s++) {
        if (!(d.mask & (1 << s))) continue;
        stems[s].duckAt = d.frame;
        stems[s].duckDepth = d.depth;
        stems[s].duckLen = d.length;
      }
      this.ducks.splice(i, 1);
    }
    for (const sum of [mixL, mixR, musicL, musicR]) sum.fill(0);
    for (const t of tanks) {
      t.inL.fill(0);
      t.inR.fill(0);
    }

    let roomDuck = 1;
    for (let i = 0; i < STEMS; i++) {
      const s = stems[i];
      const { l, r } = s;
      this.follow(s, i, now);
      const { hand } = s, held = hand?.held, kept = held && REPLACES.has(held.fx) ? 1 - held.mix : 1;
      this.read(inputs[i], l, r);
      s.overtones.run(l, r);
      s.filter.run(l, r);
      s.spread();

      const g0 = s.gain;
      const g1 = g0 + ((s.on ? s.gainTo * (lean?.[i] ?? 1) : 0) - g0) * 0.3;
      s.gain = Math.abs(g1) < 1e-5 ? 0 : g1;
      if (this.auto) {
        const energy = weigh(l, r, s.ear);
        this.sum.whole += energy;
        this.sum.heard += energy * g1 * g1;
      }
      const panL = s.pan > 0 ? 1 - s.pan : 1, panR = s.pan < 0 ? 1 + s.pan : 1;

      // Echo and room are fed after the fader, so a muted stem leaves its tail behind.
      this.read(inputs[STEMS * 2 + i], tmpL, tmpR);
      for (let n = 0; n < BLOCK; n++) {
        const g = g0 + ((g1 - g0) * n) / BLOCK;
        tmpL[n] *= g * kept;
        tmpR[n] *= g * kept;
        l[n] *= g * panL;
        r[n] *= g * panR;
      }
      const tank = tanks[(apart ? i * 2 : 0) + s.tank];
      if (s.echo.run(tmpL, tmpR, l, r)) {
        // A little of each repeat falls into the room.
        for (let n = 0; n < BLOCK; n++) {
          tank.inL[n] += l[n] * 0.02;
          tank.inR[n] += r[n] * 0.02;
        }
      }
      const send = inputs[STEMS + i];
      if (send?.length) {
        const sl = send[0], sr = send[1] ?? send[0];
        for (let n = 0; n < BLOCK; n++) {
          const g = (g0 + ((g1 - g0) * n) / BLOCK) * kept;
          tank.inL[n] += sl[n] * g;
          tank.inR[n] += sr[n] * g;
        }
      }

      if (s.duckAt >= 0) {
        this.pump(s, now, l, r);
        roomDuck = Math.min(roomDuck, 1 - (1 - s.duckNow) * 0.7);
      }
      if (hand) {
        // The peak fades within some seconds.
        hand.top = Math.max(0.02, s.peak, hand.top * 0.9995);
        hand.follow(g0, g1, panL, panR);
        hand.run(l, r, this.gridAt, this.gridLen);
        if (held && kept < 1) {
          add(tank.inL, l, 0.1 * held.mix);
          add(tank.inR, r, 0.1 * held.mix);
        }
      }
      let peak = 0;
      for (let n = 0; n < BLOCK; n++) {
        mixL[n] += l[n];
        mixR[n] += r[n];
        const a = Math.abs(l[n]) + Math.abs(r[n]);
        if (a > peak) peak = a;
      }
      s.peak = Math.max(peak * 0.5, s.peak * 0.965);
      if (i >= TUNED) {
        add(musicL, l, 1);
        add(musicR, r, 1);
      }
      if (apart) {
        outputs[1 + i][0].set(l);
        outputs[1 + i][1].set(r);
      }
    }

    if (this.hand.held?.fx === "wash") this.wash(this.hand.held, mixL, mixR);
    for (let i = 0; i < tanks.length; i++) {
      const t = tanks[i], g = t.level * roomDuck;
      t.run();
      add(mixL, t.outL, g);
      add(mixR, t.outR, g);
      if (!apart) continue;
      const [l, r] = outputs[1 + (i >> 1)];
      add(l, t.outL, g);
      add(r, t.outR, g);
    }

    this.perfFilter.run(mixL, mixR, 1.05 + this.xyDrive * 5);
    this.hand.run(mixL, mixR, this.gridAt, this.gridLen);
    this.touch.run(mixL, mixR, musicL, musicR, this.gridAt, this.gridLen);
    this.master(mixL, mixR);
    const out = outputs[0];
    out[0].set(mixL);
    (out[1] ?? out[0]).set(mixR);
    this.report();
    if (this.recording) this.capture(mixL, mixR);
    return true;
  }

  private read(input: Float32Array[] | undefined, l: Float32Array, r: Float32Array) {
    if (!input?.length) {
      l.fill(0);
      r.fill(0);
      return;
    }
    l.set(input[0]);
    r.set(input[1] ?? input[0]);
  }

  /** The sidechain swell: down in 3 ms, then back up along a smooth curve. */
  private pump(s: Stem, now: number, l: Float32Array, r: Float32Array) {
    const down = SR * 0.003;
    let v = s.duckNow;
    for (let n = 0; n < BLOCK; n++) {
      const x = now + n - s.duckAt;
      let to = 1;
      if (x >= 0 && x < s.duckLen) {
        const y = x / s.duckLen;
        to = 1 - s.duckDepth * (1 - y * y * (3 - 2 * y));
      }
      v += (to - v) * (to < v ? 1 / (down * 0.35) : 0.05);
      l[n] *= v;
      r[n] *= v;
    }
    s.duckNow = v;
    if (now > s.duckAt + s.duckLen + BLOCK && v > 0.9995) {
      s.duckAt = -1;
      s.duckNow = 1;
    }
  }

  // ---- live performance effects

  /** Pours the whole mix into the hall and holds the direct sound back. The hall has to run after this. */
  private wash(p: Held, l: Float32Array, r: Float32Array) {
    const hall = this.tanks[1], send = WASH / Math.sqrt(hall.seconds);
    for (let n = 0; n < BLOCK; n++) {
      const mix = fade(p), dry = 1 - 0.84 * mix, wet = mix * send;
      hall.inL[n] += l[n] * wet;
      hall.inR[n] += r[n] * wet;
      l[n] *= dry;
      r[n] *= dry;
    }
    this.hand.finish(p);
  }

  // ---- master chain: mono lows, tilt, glue, warmth, auto level, limiter

  private master(l: Float32Array, r: Float32Array) {
    const { side, shelf, key, lookL, lookR, dc, tmpL, tmpR } = this;
    const mono = onePole(115), lo = onePole(180), hi = onePole(4200), keyCut = onePole(95), dcCut = onePole(9);
    const lowGain = 1 - this.tilt * 0.35, highGain = 1 + this.tilt * 0.45;
    const att = 1 - Math.exp(-1 / (SR * 0.018)), rel = 1 - Math.exp(-1 / (SR * 0.16));
    const driveIn = 1 + this.drive * 1.6, driveOut = 1 / (1 + this.drive * 0.9);
    const limRel = 1 - Math.exp(-1 / (SR * 0.09));
    const ceiling = 0.89;
    this.volume += (this.volumeTo - this.volume) * 0.2;
    let peakL = 0, peakR = 0;
    for (let n = 0; n < BLOCK; n++) {
      // Bass stays in the middle, so it survives phone speakers and club rigs alike.
      let mid = (l[n] + r[n]) * 0.5;
      let sd = (l[n] - r[n]) * 0.5;
      side[0] += mono * (sd - side[0]);
      side[1] += mono * (side[0] - side[1]);
      sd -= side[1] + (side[0] - side[1]);

      shelf[0] += lo * (mid - shelf[0]);
      shelf[1] += hi * (mid - shelf[1]);
      mid = shelf[0] * lowGain + (shelf[1] - shelf[0]) + (mid - shelf[1]) * highGain;
      shelf[3] += hi * (sd - shelf[3]);
      sd = shelf[3] + (sd - shelf[3]) * highGain;

      // Glue: a slow, gentle squeeze that ignores the sub so the kick does not choke the hats.
      key[0] += keyCut * (mid - key[0]);
      const k = mid - key[0] * 0.8;
      const p2 = k * k + sd * sd * 0.5;
      this.env += (p2 > this.env ? att : rel) * (p2 - this.env);
      const over = this.env > 0.018 ? (0.018 / this.env) ** (this.glue * 0.27) : 1;
      this.compGain += (over - this.compGain) * 0.004;
      const g = this.compGain * (1 + this.glue * 0.12) * this.trim * driveIn;

      let a = soft((mid + sd) * g) * driveOut;
      let b = soft((mid - sd) * g) * driveOut;
      dc[0] += dcCut * (a - dc[0]);
      dc[1] += dcCut * (b - dc[1]);
      a -= dc[0];
      b -= dc[1];

      tmpL[n] = a;
      tmpR[n] = b;

      // Look-ahead limiter: the gain is already down when the peak arrives.
      const top = Math.max(Math.abs(a), Math.abs(b)) * 1.02;
      const want = top * this.limit > ceiling ? ceiling / top : 1;
      if (want < this.limit) {
        this.limit += (want - this.limit) * 0.12;
        if (this.limit - want < 0.002) this.limit = want;
        this.hold = LOOK;
      } else if (this.hold > 0) this.hold--;
      else this.limit += (1 - this.limit) * limRel;
      const oa = lookL[this.lookPos], ob = lookR[this.lookPos];
      lookL[this.lookPos] = a;
      lookR[this.lookPos] = b;
      if (++this.lookPos >= LOOK) this.lookPos = 0;
      const v = this.limit;
      l[n] = clamp(oa * v, -0.985, 0.985) * this.volume;
      r[n] = clamp(ob * v, -0.985, 0.985) * this.volume;
      const pa = Math.abs(l[n]), pb = Math.abs(r[n]);
      if (pa > peakL) peakL = pa;
      if (pb > peakR) peakR = pb;
    }
    this.meter[METER.left] = Math.max(peakL, this.meter[METER.left] * 0.96);
    this.meter[METER.right] = Math.max(peakR, this.meter[METER.right] * 0.96);
    this.sum.out += weigh(tmpL, tmpR, this.ear);
    this.level();
  }

  /** Every 0.4 s nudge the level toward one loudness, so every new song sits at the same volume. */
  private level() {
    const { sum, mean } = this, n = (this.sumN += BLOCK);
    // What a hand does on the pads is meant to stand out, so the level rests until it lets go.
    const jam = this.hand.held !== null || this.live.some((c) => c) || this.perfFilter.target !== 0.5 || this.touch.held || (this.lean ?? this.actLean) !== null;
    if (n < SR * 0.4 && !jam) return;
    // Silence says nothing about how loud the music is.
    const told = !jam && sum.out / n > 7e-5, pace = mean.out ? 0.12 : 1;
    for (const k of ENERGIES) {
      if (told) mean[k] += (sum[k] / n - mean[k]) * pace;
      sum[k] = 0;
    }
    this.sumN = 0;
    if (!told) return;
    const loudness = 10 * Math.log10(mean.out) - 0.7;
    this.meter[METER.loudness] = loudness;
    if (!this.auto) return;
    // Parts that the mixer holds back still count. So the others do not swell while they are gone, and all is as loud as before when they return.
    // The less of the song is heard, the less that says about the whole, and the slower the level moves.
    const share = mean.whole ? Math.min(1, mean.heard / mean.whole) : 0;
    const step = clamp((this.aim - loudness + 10 * Math.log10(share)) * 0.05, -0.35, 0.22) * share;
    this.trim = clamp(this.trim * 10 ** (step / 20), 0.35, 3.2);
  }

  // ---- meters and recording

  private report() {
    this.meterN += BLOCK;
    if (this.meterN < 1024) return;
    this.meterN = 0;
    const m = this.meter;
    for (let i = 0; i < STEMS; i++) m[i] = this.stems[i].peak;
    m[METER.squeeze] = this.limit * this.compGain;
    m[METER.trim] = this.trim;
    this.send({ type: "meter", levels: m.slice(), at: currentTime });
  }

  private capture(l: Float32Array, r: Float32Array) {
    this.recL.set(l, this.recN);
    this.recR.set(r, this.recN);
    this.recN += BLOCK;
    if (this.recN >= this.recL.length) this.flush();
  }

  private flush() {
    if (!this.recN) return;
    const left = this.recL.slice(0, this.recN), right = this.recR.slice(0, this.recN);
    this.recN = 0;
    this.send({ type: "chunk", left, right }, [left.buffer, right.buffer]);
  }
}

const ENERGIES = ["out", "heard", "whole"] as const;

registerProcessor("desk", Desk);
