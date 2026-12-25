/// <reference path="./worklet-env.d.ts" />
// The reverb of the mixing desk.
import { BLOCK, SR, TINY, onePole } from "./hand.ts";

const LINE_MS = [31.71, 37.11, 40.23, 44.14, 50.41, 56.31, 61.73, 68.39];
const DIFFUSE_MS = [4.77, 3.6, 12.73, 9.31];

/** Eight-line feedback delay network with moving taps: a smooth, wide, long tail. */
export class Tank {
  readonly inL = new Float32Array(BLOCK);
  readonly inR = new Float32Array(BLOCK);
  readonly outL = new Float32Array(BLOCK);
  readonly outR = new Float32Array(BLOCK);
  level = 1;
  private readonly lines: Float32Array[] = [];
  private readonly size = new Int32Array(8);
  private readonly pos = new Int32Array(8);
  private readonly gain = new Float32Array(8);
  private readonly lp = new Float32Array(8);
  private readonly hp = new Float32Array(8);
  private readonly diff: Float32Array[] = [];
  private readonly dpos = new Int32Array(DIFFUSE_MS.length * 2);
  private readonly pre: Float32Array[];
  private ppos = 0;
  private readonly preLen: number;
  private damp = 0.4;
  private readonly lowCut = onePole(130);
  private phase = 0;
  private shimmer = 0;
  private readonly shift = new Float32Array(8192);
  private spos = 0;
  private stap = 0;
  private quiet = 1e9;
  /** Time until the tail is 60 dB down. */
  seconds = 2;

  constructor(scale: number, preMs: number) {
    for (let i = 0; i < 8; i++) {
      this.size[i] = Math.round((LINE_MS[i] * scale * SR) / 1000);
      this.lines.push(new Float32Array(this.size[i] + 64));
    }
    for (let side = 0; side < 2; side++) for (const ms of DIFFUSE_MS) this.diff.push(new Float32Array(Math.round(((ms * (side ? 1.09 : 1) * Math.sqrt(scale)) / 1000) * SR)));
    this.preLen = Math.max(1, Math.round((preMs * SR) / 1000));
    this.pre = [new Float32Array(this.preLen), new Float32Array(this.preLen)];
    this.set(2, 5200, 0);
  }

  set(seconds = this.seconds, tone?: number, shimmer?: number) {
    this.seconds = seconds;
    for (let i = 0; i < 8; i++) this.gain[i] = 10 ** ((-3 * this.size[i]) / SR / seconds);
    if (tone !== undefined) this.damp = onePole(tone);
    if (shimmer !== undefined) this.shimmer = shimmer;
  }

  run() {
    const { inL, inR, outL, outR, lines, size, pos, gain, lp, hp, diff, dpos, pre, damp, lowCut } = this;
    let energy = 0;
    for (let n = 0; n < BLOCK; n += 4) energy += Math.abs(inL[n]) + Math.abs(inR[n]);
    this.quiet = energy > 1e-5 ? 0 : this.quiet + BLOCK;
    if (this.quiet > SR * (this.seconds * 1.3 + 0.5)) {
      outL.fill(0);
      outR.fill(0);
      return;
    }
    this.phase += (BLOCK * 0.37) / SR;
    const w = this.phase * 2 * Math.PI;
    // Four lines drift by a fraction of a millisecond, which melts the metallic ring away.
    const m0 = 9 + 8 * Math.sin(w), m1 = 9 + 8 * Math.sin(w * 1.31 + 1), m2 = 9 + 8 * Math.sin(w * 0.83 + 2), m3 = 9 + 8 * Math.sin(w * 1.13 + 4);
    const y = SCRATCH;
    for (let n = 0; n < BLOCK; n++) {
      let a = pre[0][this.ppos], b = pre[1][this.ppos];
      pre[0][this.ppos] = inL[n] + TINY;
      pre[1][this.ppos] = inR[n] + TINY;
      if (++this.ppos >= this.preLen) this.ppos = 0;
      for (let d = 0; d < 4; d++) {
        const da = diff[d], db = diff[d + 4];
        const pa = dpos[d], pb = dpos[d + 4];
        const za = da[pa], zb = db[pb];
        const wa = a - 0.62 * za, wb = b - 0.62 * zb;
        da[pa] = wa;
        db[pb] = wb;
        a = za + 0.62 * wa;
        b = zb + 0.62 * wb;
        dpos[d] = pa + 1 >= da.length ? 0 : pa + 1;
        dpos[d + 4] = pb + 1 >= db.length ? 0 : pb + 1;
      }
      let sum = 0;
      for (let i = 0; i < 8; i++) {
        const line = lines[i];
        const len = line.length;
        const mod = i === 1 ? m0 : i === 3 ? m1 : i === 4 ? m2 : i === 6 ? m3 : 0;
        let p = pos[i] - size[i] + mod;
        if (p < 0) p += len;
        const p0 = p | 0;
        const f = p - p0;
        const v0 = line[p0];
        const v = mod ? v0 + (line[p0 + 1 >= len ? 0 : p0 + 1] - v0) * f : v0;
        lp[i] += damp * (v - lp[i]);
        hp[i] += lowCut * (lp[i] - hp[i]);
        y[i] = (lp[i] - hp[i] * 0.55) * gain[i];
        sum += y[i];
      }
      sum *= 0.25;
      outL[n] = (y[0] - y[2] + y[4] - y[6] + 0.5 * (y[1] - y[5])) * 0.62;
      outR[n] = (y[1] - y[3] + y[5] - y[7] + 0.5 * (y[2] - y[4])) * 0.62;
      let up = 0;
      if (this.shimmer > 0.001) {
        // Octave up: two read heads run at double speed and fade over each other.
        const buf = this.shift;
        buf[this.spos] = (outL[n] + outR[n]) * 0.5;
        this.stap += 1;
        if (this.stap >= 4096) this.stap -= 4096;
        const t1 = this.stap, t2 = (this.stap + 2048) & 4095;
        const h1 = buf[(this.spos - 4096 + t1) & 8191], h2 = buf[(this.spos - 4096 + t2) & 8191];
        const x1 = 1 - Math.abs(t1 / 2048 - 1), x2 = 1 - Math.abs(t2 / 2048 - 1);
        up = (h1 * x1 + h2 * x2) * this.shimmer;
        this.spos = (this.spos + 1) & 8191;
      }
      for (let i = 0; i < 8; i++) {
        const line = lines[i];
        line[pos[i]] = y[i] - sum + (i & 1 ? b : a) * 0.5 + up * 0.4;
        pos[i] = pos[i] + 1 >= line.length ? 0 : pos[i] + 1;
      }
    }
  }

  clear() {
    for (const l of [...this.lines, ...this.diff, ...this.pre, this.shift]) l.fill(0);
    this.lp.fill(0);
    this.hp.fill(0);
    this.quiet = 1e9;
  }
}

const SCRATCH = new Float32Array(8);
