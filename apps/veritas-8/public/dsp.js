'use strict';
// ════════════════════════════════════════════════════════════════════════
//  VERITAS-8 — DSP core. Runs inside AudioWorkletGlobalScope.
//  Everything is per-sample, raw JS, 128-sample render quantum.
// ════════════════════════════════════════════════════════════════════════
const SR = sampleRate;
const SR2 = 2 * SR;              // voice audio path rate
const Q = 128;
const MAX_POLY = 8;            // audible voices
const POOL = 16;               // voice objects (spares let a stolen voice fade while the new one starts)
const LN2_12 = Math.LN2 / 12;
const TWO_PI = Math.PI * 2;

// Parameter indices — must match the UI table.
const P = {
  SAW_LVL: 0, SAW_FINE: 1, PUL_LVL: 2, PUL_SEMI: 3, PUL_FINE: 4, PW: 5, TRI_LVL: 6, TRI_SEMI: 7, SUB_LVL: 8, NOISE_LVL: 9,
  CUTOFF: 10, RES: 11, KEYTRK: 12, F_ENV: 13, F_VEL: 14, FA: 15, FD: 16, FS: 17, FR: 18,
  AA: 19, AD: 20, AS: 21, AR: 22, A_VEL: 23,
  L1_RATE: 24, L1_SHAPE: 25, L2_RATE: 26, L2_SHAPE: 27,
  M1_PITCH: 28, M1_PWM: 29, M1_CUT: 30, M1_AMP: 31, M2_PITCH: 32, M2_PWM: 33, M2_CUT: 34, M2_AMP: 35,
  DRIVE: 36, D_TIME: 37, D_FB: 38, D_TONE: 39, D_MIX: 40, R_SIZE: 41, R_DAMP: 42, R_PRE: 43, R_MIX: 44, MASTER: 45,
  BEND: 46, MODWHEEL: 47, F_MODE: 48,
  // internal, smoothed filter-mode mix weights (u, y1, y2, y3, y4)
  MU: 49, M1: 50, M2: 51, M3: 52, M4: 53,
};
const NP = 54;
const DISCRETE = new Uint8Array(NP);
DISCRETE[P.L1_SHAPE] = DISCRETE[P.L2_SHAPE] = DISCRETE[P.F_MODE] = 1;
// LP24, LP12, BP24, HP24 as weighted sums of the ladder taps.
const MODE_MIX = [[0, 0, 0, 0, 1], [0, 0, 1, 0, 0], [0, 0, 4, -8, 4], [1, -4, 6, -4, 1]];

// Rational (Lambert continued-fraction) tanh, |err| < 1e-4, monotone, saturates exactly at ±1.
function ftanh(x) {
  if (x > 4.97) return 1; if (x < -4.97) return -1;
  const x2 = x * x;
  return x * (135135 + x2 * (17325 + x2 * (378 + x2))) / (135135 + x2 * (62370 + x2 * (3150 + 28 * x2)));
}
// 2^x: exact integer part × 7th-order polynomial for the fraction (|rel err| < 1e-6 ≈ 0.001 cent)
const POW2 = new Float64Array(129); for (let i = 0; i < 129; i++) POW2[i] = Math.pow(2, i - 64);
function exp2(x) {
  if (x < -63) return 0; if (x > 63) x = 63;
  const i = Math.floor(x), f = x - i;
  const p = 1.525273380405984e-5 * f + 1.5403530393381606e-4;
  const q = ((((p * f + 0.0013333558146428443) * f + 0.009618129107628477) * f + 0.05550410866482158) * f + 0.2402265069591007) * f + 0.6931471805599453;
  return POW2[i + 64] * (1 + q * f);
}
// tan(w) for the bilinear pre-warp: [5/4] Padé, |rel err| < 3e-9 for w < 0.8 rad (fc ≤ 20 kHz at 2×)
function prewarp(w) { if (w > 0.8) return Math.tan(w); const w2 = w * w; return w * (945 - 105 * w2 + w2 * w2) / (945 - 420 * w2 + 15 * w2 * w2); }
// ── fast deterministic noise ────────────────────────────────────────────
let gSeed = 0x2545F491;
function grand() { gSeed ^= gSeed << 13; gSeed ^= gSeed >>> 17; gSeed ^= gSeed << 5; return (gSeed >>> 0) / 2147483648 - 1; }

// ════════════════════════════════════════════════════════════════════════
//  Zero-delay-feedback ladder (Zavalishin TPT). Four trapezoidal one-poles,
//  tanh() inside the global feedback path, implicit equation solved per sample
//  with Newton–Raphson — no unit delay anywhere in the loop.
//     y4 = G⁴·u + S,   u = x − k·tanh(y4)
// ════════════════════════════════════════════════════════════════════════
class Ladder {
  constructor() { this.reset(); }
  reset() { this.s1 = this.s2 = this.s3 = this.s4 = 0; this.u = this.y1 = this.y2 = this.y3 = this.y4 = this.y4p = 0; this.iters = 0; }
  tick(x, g, k) {
    const G = g / (1 + g), b = 1 / (1 + g);
    const G2 = G * G, G3 = G2 * G, G4 = G3 * G;
    const S = (G3 * this.s1 + G2 * this.s2 + G * this.s3 + this.s4) * b;
    // Newton on f(y) = y − G⁴(x − k·tanh y) − S. f′ ≥ 1 everywhere → unique root, monotone convergence.
    // Warm start: linear extrapolation of the previous two outputs (smooth at 2×), or the
    // linearised solution in the small-signal region where it is already ~exact.
    const lin = (G4 * x + S) / (1 + G4 * k);
    let y = (lin < 0.2 && lin > -0.2) ? lin : 2 * this.y4 - this.y4p;
    let it = 0, t = 0, d = 0;
    for (; it < 8; it++) {
      t = ftanh(y);
      const f = y - G4 * (x - k * t) - S;
      d = f / (1 + G4 * k * (1 - t * t));
      y -= d;
      if (d < 1e-6 && d > -1e-6) break;     // quadratic convergence: residual error ~d² < 1e-12
    }
    this.iters += it + 1;
    const u = x - k * (t - (1 - t * t) * d);   // tanh(y) at the converged root, first-order updated (error ~d²)
    let v = G * (u - this.s1); const y1 = v + this.s1; this.s1 = y1 + v;
    v = G * (y1 - this.s2); const y2 = v + this.s2; this.s2 = y2 + v;
    v = G * (y2 - this.s3); const y3 = v + this.s3; this.s3 = y3 + v;
    v = G * (y3 - this.s4); const y4 = v + this.s4; this.s4 = y4 + v;
    this.u = u; this.y1 = y1; this.y2 = y2; this.y3 = y3; this.y4p = this.y4; this.y4 = y4;
  }
  flush() {
    if (Math.abs(this.s1) < 1e-20) this.s1 = 0; if (Math.abs(this.s2) < 1e-20) this.s2 = 0;
    if (Math.abs(this.s3) < 1e-20) this.s3 = 0; if (Math.abs(this.s4) < 1e-20) this.s4 = 0;
    if (Math.abs(this.y4) < 1e-20) this.y4 = 0;
  }
}

// ════════════════════════════════════════════════════════════════════════
//  Voice
// ════════════════════════════════════════════════════════════════════════
const ENV_IDLE = 0, ENV_A = 1, ENV_D = 2, ENV_S = 3, ENV_R = 4;
const RATIO_A = 0.3, RATIO_DR = 0.0001;   // exponential segment shapes (analogue-style overshoot targets)
const FADE_LEN = Math.round(0.005 * SR);  // 5 ms steal crossfade

class Voice {
  constructor(id) {
    this.id = id; this.filt = new Ladder();
    this.active = false; this.note = 60; this.vel = 1; this.baseInc = 0;
    this.gate = false; this.sustained = false; this.fading = false; this.fadePos = 0;
    this.startStamp = 0; this.relStamp = 0;
    this.aSt = ENV_IDLE; this.aLv = 0; this.fSt = ENV_IDLE; this.fLv = 0;
    this.noise = (0x9E3779B9 * (id + 1)) | 0;
    this.lastG = 0; this.lastK = 0; this.lastFc = 0; this.lastSemis = 0; this.pRatio = 1; this.ampPrev = 0; this.hold = 0;
    this.resetOsc();
  }
  resetOsc() {
    this.pSaw = 0; this.pPul = 0; this.pTri = 0.25; this.pSub = 0; this.pwPrev = 0.5;
    this.h1 = this.h2 = 0; this.k0 = this.k1 = this.k2 = this.k3 = 0;
    this.l2p = 0; this.l2 = 0; this.l2sh = 0;
  }
  // 4-point polynomial BLEP (integrated cubic B-spline). Discontinuity of height h
  // happened d samples before "now"; corrects samples n−2 … n+1 (2-sample output latency).
  blep(h, d) {
    const d2 = d * d, d3 = d2 * d, d4 = d3 * d;
    const x = d - 1, x3 = x * x * x, x4 = x3 * x;
    const e = 1 - d, e2 = e * e;
    this.k0 += h * d4 * (1 / 24);
    this.k1 += h * (0.5 + x * (2 / 3) - x3 * (1 / 3) - x4 * 0.125);
    this.k2 += h * (-0.5 + d * (2 / 3) - d3 * (1 / 3) + d4 * 0.125);
    this.k3 -= h * e2 * e2 * (1 / 24);
  }
  // Matching 4-point BLAMP for slope discontinuities (triangle corners). h = slope change per sample.
  blamp(h, d) {
    const d2 = d * d, d4 = d2 * d2, d5 = d4 * d;
    const x = d - 1, x2 = x * x, x4 = x2 * x2, x5 = x4 * x;
    const e = 1 - d, e2 = e * e;
    this.k0 += h * d5 * (1 / 120);
    this.k1 += h * (7 / 30 + x * 0.5 + x2 * (1 / 3) - x4 * (1 / 12) - x5 * (1 / 40));
    this.k2 += h * (7 / 30 - d * 0.5 + d2 * (1 / 3) - d4 * (1 / 12) + d5 * (1 / 40));
    this.k3 += h * e2 * e2 * e * (1 / 120);
  }
  start(note, vel, stamp, fromIdle) {
    this.note = note; this.vel = vel; this.baseInc = 440 * Math.pow(2, (note - 69) / 12) / SR2;
    this.gate = true; this.sustained = false; this.startStamp = stamp;
    this.aSt = ENV_A; this.fSt = ENV_A;     // retrigger: attack resumes from the CURRENT level — no reset, no click
    this.l2p = 0; this.l2sh = grand();      // LFO2 is key-synced
    if (fromIdle) {
      this.resetOsc(); this.filt.reset(); this.aLv = 0; this.fLv = 0; this.ampPrev = 0;
      this.filt.s1 = 0.05;                  // small seed so a self-oscillating filter can start with no oscillators
      this.fading = false; this.fadePos = 0;
    }
    this.active = true;
  }
  release(stamp) { this.gate = false; this.relStamp = stamp; if (this.aSt !== ENV_IDLE) this.aSt = ENV_R; if (this.fSt !== ENV_IDLE) this.fSt = ENV_R; }
  steal() { this.fading = true; this.fadePos = 0; }

  // Control runs at the base rate; the audio path (oscillators + ladder) runs at 2× and is
  // summed into a 2× bus that is decimated once by a half-band filter.
  render(S, out2) {
    const B = S.blk;
    const sawL = B[P.SAW_LVL], pulL = B[P.PUL_LVL], triL = B[P.TRI_LVL], subL = B[P.SUB_LVL], noiL = B[P.NOISE_LVL];
    const pwB = B[P.PW], cutB = B[P.CUTOFF], resB = B[P.RES], ktB = B[P.KEYTRK], feB = B[P.F_ENV], fvB = B[P.F_VEL];
    const asB = B[P.AS], fsB = B[P.FS], avB = B[P.A_VEL], l2rB = B[P.L2_RATE];
    const m1p = B[P.M1_PITCH], m1w = B[P.M1_PWM], m1c = B[P.M1_CUT], m1a = B[P.M1_AMP];
    const m2p = B[P.M2_PITCH], m2w = B[P.M2_PWM], m2c = B[P.M2_CUT], m2a = B[P.M2_AMP];
    const bendB = B[P.BEND], mwB = B[P.MODWHEEL];
    const mu = B[P.MU], mm1 = B[P.M1], mm2 = B[P.M2], mm3 = B[P.M3], mm4 = B[P.M4];
    const rSaw = S.rSaw, rPul = S.rPul, rTri = S.rTri, lfo1 = S.lfo1Buf;
    const naive = S.naive, shape2 = S.shape2, lfoA = S.lfoSmooth, invSR = 1 / SR, piInvSR2 = Math.PI / SR2;
    const E = S.env;   // [aCoefA, aBaseA, dCoefA, rCoefA, rBaseA, aCoefF, aBaseF, dCoefF, rCoefF, rBaseF]
    const noteOct = (this.note - 60) / 12;
    const filt = this.filt, fcMax = S.fcMax;
    let aSt = this.aSt, aLv = this.aLv, fSt = this.fSt, fLv = this.fLv, ampPrev = this.ampPrev;
    let g = 0, k = 0, fc = 0;

    for (let n = 0; n < Q; n++) {
      // ── envelopes (exponential segments) ──
      const aS = asB[n], fS = fsB[n];
      if (aSt === ENV_A) { aLv = E[1] + aLv * E[0]; if (aLv >= 1) { aLv = 1; aSt = ENV_D; } }
      else if (aSt === ENV_D) { aLv = (aS - RATIO_DR) * (1 - E[2]) + aLv * E[2]; if (aLv <= aS) { aLv = aS; aSt = ENV_S; } }
      else if (aSt === ENV_S) { aLv = aS; }
      else if (aSt === ENV_R) { aLv = E[4] + aLv * E[3]; if (aLv <= 0) { aLv = 0; aSt = ENV_IDLE; } }
      if (fSt === ENV_A) { fLv = E[6] + fLv * E[5]; if (fLv >= 1) { fLv = 1; fSt = ENV_D; } }
      else if (fSt === ENV_D) { fLv = (fS - RATIO_DR) * (1 - E[7]) + fLv * E[7]; if (fLv <= fS) { fLv = fS; fSt = ENV_S; } }
      else if (fSt === ENV_S) { fLv = fS; }
      else if (fSt === ENV_R) { fLv = E[9] + fLv * E[8]; if (fLv <= 0) { fLv = 0; fSt = ENV_IDLE; } }

      // ── LFO2, key-synced, per voice ──
      let ph = this.l2p + l2rB[n] * invSR;
      if (ph >= 1) { ph -= 1; this.l2sh = grand(); }
      this.l2p = ph;
      this.l2 += (lfoWave(shape2, ph, this.l2sh) - this.l2) * lfoA;
      const l2 = this.l2, l1 = lfo1[n];

      // ── pitch (phase increments are per 2× sample) ──
      const semis = bendB[n] + m1p[n] * l1 + m2p[n] * l2 + mwB[n] * 0.5 * l1;
      if (semis !== this.lastSemis) { this.lastSemis = semis; this.pRatio = Math.exp(semis * LN2_12); }
      const inc = this.baseInc * this.pRatio;
      let iSaw = inc * rSaw[n]; if (iSaw > 0.45) iSaw = 0.45;
      let iPul = inc * rPul[n]; if (iPul > 0.45) iPul = 0.45;
      let iTri = inc * rTri[n]; if (iTri > 0.45) iTri = 0.45;
      const iSub = inc * 0.5;
      const gSaw = sawL[n], gPul = pulL[n], gTri = triL[n], gSub = subL[n], gNoi = noiL[n];
      let pw = pwB[n] + m1w[n] * l1 + m2w[n] * l2;
      pw = pw < 0.03 ? 0.03 : pw > 0.97 ? 0.97 : pw;

      // ── filter coefficients ──
      const velF = 1 - fvB[n] + fvB[n] * this.vel;
      const oct = cutB[n] + ktB[n] * noteOct + feB[n] * fLv * velF + m1c[n] * l1 + m2c[n] * l2;
      fc = exp2(oct);
      if (fc < 16) fc = 16; else if (fc > fcMax) fc = fcMax;
      g = prewarp(fc * piInvSR2);
      k = resB[n] * 4.8;
      const xin = 0.5 * (1 + 0.5 * k);
      const c0 = mu[n], c1 = mm1[n], c2 = mm2[n], c3 = mm3[n], c4 = mm4[n];

      // ── amplitude ──
      let trem = 1 - m1a[n] * (0.5 - 0.5 * l1) - m2a[n] * (0.5 - 0.5 * l2);
      if (trem < 0) trem = 0;
      let amp = aLv * (1 - avB[n] + avB[n] * this.vel) * trem * 0.3;
      if (this.fading) {
        const fp = this.fadePos++;
        amp *= fp >= FADE_LEN ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * fp / FADE_LEN);
      }

      for (let sub = 0; sub < 2; sub++) {
        // saw
        let p = this.pSaw + iSaw;
        if (p >= 1) { p -= 1; if (!naive && gSaw !== 0) this.blep(-2 * gSaw, p / iSaw); }
        this.pSaw = p;
        let v = gSaw * (2 * p - 1);
        // pulse with PWM — the edge is solved against the moving threshold
        const pOld = this.pPul; let pN = pOld + iPul;
        const qOld = pOld - this.pwPrev, qNew = pN - pw;
        if (!naive && gPul !== 0) {
          if (qOld < 0 && qNew >= 0) this.blep(-2 * gPul, qNew / (qNew - qOld));
          else if (qOld >= 0 && qNew < 0) this.blep(2 * gPul, qNew / (qNew - qOld));
        }
        if (pN >= 1) {
          pN -= 1;
          if (!naive && gPul !== 0) {
            this.blep(2 * gPul, pN / iPul);
            // a fast, narrow pulse can wrap and cross the width in the same sample: correct the falling edge too
            if (pN >= pw) this.blep(-2 * gPul, (pN - pw) / iPul);
          }
        }
        this.pPul = pN; this.pwPrev = pw;
        v += gPul * ((pN < pw ? 1 : -1) - (2 * pw - 1));      // pulse DC removed
        // triangle — BLAMP at both corners
        const tOld = this.pTri; let t = tOld + iTri;
        if (tOld < 0.5 && t >= 0.5 && !naive && gTri !== 0) this.blamp(-8 * iTri * gTri, (t - 0.5) / iTri);
        if (t >= 1) { t -= 1; if (!naive && gTri !== 0) this.blamp(8 * iTri * gTri, t / iTri); }
        this.pTri = t;
        v += gTri * (t < 0.5 ? 4 * t - 1 : 3 - 4 * t);
        // sub square, −1 octave
        const sOld = this.pSub; let s = sOld + iSub;
        if (sOld < 0.5 && s >= 0.5 && !naive && gSub !== 0) this.blep(-2 * gSub, (s - 0.5) / iSub);
        if (s >= 1) { s -= 1; if (!naive && gSub !== 0) this.blep(2 * gSub, s / iSub); }
        this.pSub = s;
        v += gSub * (s < 0.5 ? 1 : -1);
        // white noise
        if (gNoi !== 0) { let ns = this.noise; ns ^= ns << 13; ns ^= ns >>> 17; ns ^= ns << 5; this.noise = ns; v += gNoi * ((ns >>> 0) / 2147483648 - 1); }
        // NAIVE A/B mode is honestly naive: the trivial waveform is sampled at the base rate
        // (held across the 2× sub-sample), so every harmonic above fs/2 folds straight back.
        if (naive) { if (sub === 0) this.hold = v; else v = this.hold; }
        // BLEP pipeline: emit sample n−2 with its accumulated corrections
        const osc = this.h2 + this.k0;
        this.h2 = this.h1; this.h1 = v;
        this.k0 = this.k1; this.k1 = this.k2; this.k2 = this.k3; this.k3 = 0;
        // ladder
        filt.tick(osc * xin, g, k);
        const y = c0 * filt.u + c1 * filt.y1 + c2 * filt.y2 + c3 * filt.y3 + c4 * filt.y4;
        out2[2 * n + sub] += y * (sub === 0 ? 0.5 * (ampPrev + amp) : amp);
      }
      ampPrev = amp;
    }
    this.aSt = aSt; this.aLv = aLv; this.fSt = fSt; this.fLv = fLv; this.ampPrev = ampPrev;
    this.lastG = g; this.lastK = k; this.lastFc = fc;
    filt.flush();
    if (aSt === ENV_IDLE || (this.fading && this.fadePos >= FADE_LEN)) { this.active = false; this.fading = false; this.gate = false; }
  }

}

function lfoWave(shape, ph, sh) {
  switch (shape) {
    case 0: { const x = ph < 0.5 ? ph : ph - 1, y = 8 * x * (1 - 2 * Math.abs(x)); return 0.225 * (y * Math.abs(y) - y) + y; }   // parabolic sine, err < 0.0011
    case 1: return ph < 0.25 ? 4 * ph : ph < 0.75 ? 2 - 4 * ph : 4 * ph - 4;
    case 2: return 1 - 2 * ph;
    case 3: return ph < 0.5 ? 1 : -1;
    default: return sh;
  }
}

// ════════════════════════════════════════════════════════════════════════
//  4× oversampling: two cascaded Kaiser-windowed-sinc half-band stages
// ════════════════════════════════════════════════════════════════════════
function besselI0(x) { let s = 1, t = 1; for (let k = 1; k < 64; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; if (t < 1e-14 * s) break; } return s; }
function halfband(M, beta) {
  const L = 2 * M + 1, h = new Float64Array(L), den = besselI0(beta);
  let sum = 0;
  for (let i = 0; i < L; i++) {
    const n = i - M, r = n / M;
    const w = besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / den;
    h[i] = (n === 0 ? 0.5 : Math.sin(Math.PI * n / 2) / (Math.PI * n)) * w;
    if (n !== 0 && (n & 1) === 0) h[i] = 0;
    sum += h[i];
  }
  for (let i = 0; i < L; i++) h[i] /= sum;
  return h;
}
// Half-band for the 2×↔1× stages, sized from the actual sample rate: flat to 20 kHz (or 0.45·fs),
// ≥110 dB stopband from fs − 20 kHz, so nothing can fold back below 20 kHz at 44.1 or 48 kHz.
function designHB2x() {
  const fp = Math.min(20000, 0.45 * SR), df = (SR - 2 * fp) / (2 * SR), A = 112;
  let M = Math.ceil(((A - 7.95) / (14.36 * df) + 1) / 2); M = Math.max(15, Math.min(M, 127));
  return halfband(M, 0.1102 * (A - 8.7));
}
class Hist {   // history ring with mirrored storage: b[p + k] is the sample k steps ago
  constructor(n) { this.n = n; this.b = new Float64Array(2 * n); this.p = 0; }
  push(x) { this.p = (this.p === 0 ? this.n : this.p) - 1; this.b[this.p] = x; this.b[this.p + this.n] = x; }
}
class Up2 {    // polyphase interpolator: even/odd output phases use even/odd taps
  constructor(h) {
    const E = [], O = [];
    for (let i = 0; i < h.length; i++) if (h[i] !== 0) (i & 1 ? O : E).push([i >> 1, 2 * h[i]]);
    this.eJ = Int32Array.from(E, e => e[0]); this.eC = Float64Array.from(E, e => e[1]);
    this.oJ = Int32Array.from(O, e => e[0]); this.oC = Float64Array.from(O, e => e[1]);
    this.r = new Hist((h.length >> 1) + 2);
  }
  run(x, out, o) {
    const r = this.r; r.push(x); const b = r.b, p = r.p;
    let s = 0; for (let k = 0; k < this.eJ.length; k++) s += this.eC[k] * b[p + this.eJ[k]];
    let t = 0; for (let k = 0; k < this.oJ.length; k++) t += this.oC[k] * b[p + this.oJ[k]];
    out[o] = s; out[o + 1] = t;
  }
}
class Down2 {  // decimator: filter, keep every second sample, skip the zero taps
  constructor(h) {
    const I = [];
    for (let i = 0; i < h.length; i++) if (h[i] !== 0) I.push([i, h[i]]);
    this.J = Int32Array.from(I, e => e[0]); this.C = Float64Array.from(I, e => e[1]);
    this.r = new Hist(h.length + 1);
  }
  run(a, b2) {
    const r = this.r; r.push(a); r.push(b2);
    const b = r.b, p = r.p; let s = 0;
    for (let k = 0; k < this.J.length; k++) s += this.C[k] * b[p + this.J[k]];
    return s;
  }
}
class Drive {
  constructor() {
    const hA = designHB2x(), hB = halfband(19, 10.0);   // ~95-tap @2× (48 kHz), 39-tap @4×
    this.u1 = new Up2(hA); this.u2 = new Up2(hB); this.d2 = new Down2(hB); this.d1 = new Down2(hA);
    this.t2 = new Float64Array(2); this.t4 = new Float64Array(4); this.dcx = 0; this.dcy = 0;
    this.dcR = 1 - TWO_PI * 8 / SR;
  }
  run(x, amt) {
    const gain = 1 + 26 * amt * amt, bias = 0.18 * amt, tb = ftanh(bias);
    const wet = amt * 8 > 1 ? 1 : amt * 8, mk = 1 / (1 + 0.14 * (gain - 1));
    const t2 = this.t2, t4 = this.t4;
    this.u1.run(x, t2, 0);
    this.u2.run(t2[0], t4, 0); this.u2.run(t2[1], t4, 2);
    for (let i = 0; i < 4; i++) { const s = t4[i]; t4[i] = s + wet * ((ftanh(gain * s + bias) - tb) * mk - s); }
    const a = this.d2.run(t4[0], t4[1]), b = this.d2.run(t4[2], t4[3]);
    const y = this.d1.run(a, b);
    const o = y - this.dcx + this.dcR * this.dcy; this.dcx = y; this.dcy = Math.abs(o) < 1e-20 ? 0 : o;
    return this.dcy;
  }
}

// ════════════════════════════════════════════════════════════════════════
//  Delay lines
// ════════════════════════════════════════════════════════════════════════
class DL {
  constructor(minLen) { let n = 1; while (n < minLen + 4) n <<= 1; this.b = new Float32Array(n); this.m = n - 1; this.w = 0; }
  write(x) { this.w = (this.w + 1) & this.m; this.b[this.w] = x; }
  tap(d) { return this.b[(this.w - d) & this.m]; }               // integer tap, d samples ago
  lin(d) { const i = Math.floor(d), f = d - i, b = this.b, m = this.m, w = this.w; const a = b[(w - i) & m]; return a + f * (b[(w - i - 1) & m] - a); }
  herm(d) {   // 4-point Hermite, for the smoothly-modulated echo times
    const i = Math.floor(d), f = d - i, b = this.b, m = this.m, w = this.w;
    const xm1 = b[(w - i + 1) & m], x0 = b[(w - i) & m], x1 = b[(w - i - 1) & m], x2 = b[(w - i - 2) & m];
    const c1 = 0.5 * (x1 - xm1), c2 = xm1 - 2.5 * x0 + 2 * x1 - 0.5 * x2, c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
    return ((c3 * f + c2) * f + c1) * f + x0;
  }
}

class StereoDelay {   // ping-pong, LP+HP+soft saturation in the feedback path
  constructor() { this.L = new DL(Math.ceil(2.1 * SR)); this.R = new DL(Math.ceil(2.1 * SR)); this.lpL = this.lpR = this.hpL = this.hpR = this.hxL = this.hxR = 0; this.hpA = Math.exp(-TWO_PI * 90 / SR); this.toneOct = NaN; this.toneA = 0; }
  run(x, timeS, fb, toneOct, out) {
    const d = Math.max(2, timeS * SR);
    const dl = this.L.herm(d), dr = this.R.herm(d);
    if (toneOct !== this.toneOct) { this.toneOct = toneOct; this.toneA = 1 - Math.exp(-TWO_PI * exp2(toneOct) / SR); }
    const a = this.toneA;
    this.lpL += (dr - this.lpL) * a; this.lpR += (dl - this.lpR) * a;
    // one-pole high-pass in the loop keeps repeats from piling up low end
    const hL = this.hpA * (this.hpL + this.lpL - this.hxL); this.hxL = this.lpL; this.hpL = hL;
    const hR = this.hpA * (this.hpR + this.lpR - this.hxR); this.hxR = this.lpR; this.hpR = hR;
    this.L.write(x + ftanh(fb * hL));
    this.R.write(ftanh(fb * hR));
    out[0] = dl; out[1] = dr;
  }
  flush() { for (const k of ['lpL', 'lpR', 'hpL', 'hpR', 'hxL', 'hxR']) if (Math.abs(this[k]) < 1e-20) this[k] = 0; }
}

// ════════════════════════════════════════════════════════════════════════
//  Dattorro plate (1997), delay lengths scaled from 29761 Hz, modulated tank all-passes
// ════════════════════════════════════════════════════════════════════════
class Plate {
  constructor() {
    const sc = SR / 29761, S = n => Math.round(n * sc);
    this.sc = sc; this.S = S;
    this.pre = new DL(Math.ceil(0.12 * SR));
    this.len = { i1: S(142), i2: S(107), i3: S(379), i4: S(277), a1: S(672), d1: S(4453), a2: S(1800), d2: S(3720), a3: S(908), d3: S(4217), a4: S(2656), d4: S(3163) };
    this.exc = 16 * sc;
    const L = this.len;
    this.i1 = new DL(L.i1); this.i2 = new DL(L.i2); this.i3 = new DL(L.i3); this.i4 = new DL(L.i4);
    this.a1 = new DL(L.a1 + this.exc + 4); this.d1 = new DL(L.d1); this.a2 = new DL(L.a2); this.d2 = new DL(L.d2);
    this.a3 = new DL(L.a3 + this.exc + 4); this.d3 = new DL(L.d3); this.a4 = new DL(L.a4); this.d4 = new DL(L.d4);
    this.bw = 0; this.dmpL = 0; this.dmpR = 0; this.mc = 1; this.ms = 0; this.rc = Math.cos(TWO_PI * 0.9 / SR); this.rs = Math.sin(TWO_PI * 0.9 / SR);
    this.T = { l: [S(266), S(2974), S(1913), S(1996), S(1990), S(187), S(1066)], r: [S(353), S(3627), S(1228), S(2673), S(2111), S(335), S(121)] };
  }
  static ap(dl, D, g, x) { const d = dl.tap(D); const w = x + g * d; dl.write(w); return d - g * w; }
  run(x, preS, decay, damp, out) {
    const L = this.len;
    this.pre.write(x);
    const xp = this.pre.lin(Math.max(1, preS * SR));
    this.bw += (xp - this.bw) * 0.9995;
    let v = Plate.ap(this.i1, L.i1, 0.75, this.bw);
    v = Plate.ap(this.i2, L.i2, 0.75, v);
    v = Plate.ap(this.i3, L.i3, 0.625, v);
    v = Plate.ap(this.i4, L.i4, 0.625, v);
    const endL = this.d2.tap(L.d2), endR = this.d4.tap(L.d4);
    // quadrature LFO by phasor rotation (renormalised every sample: 1st-order correction)
    const c = this.mc * this.rc - this.ms * this.rs, sn = this.ms * this.rc + this.mc * this.rs, nrm = 1.5 - 0.5 * (c * c + sn * sn);
    this.mc = c * nrm; this.ms = sn * nrm;
    const mL = L.a1 + this.exc * this.ms, mR = L.a3 + this.exc * this.mc;
    // left half
    let a = v + decay * endR;
    let d = this.a1.lin(mL); let w = a - 0.7 * d; this.a1.write(w); a = d + 0.7 * w;   // decay diffusion 1 (sign-flipped all-pass)
    this.d1.write(a);
    this.dmpL += ((this.d1.tap(L.d1)) - this.dmpL) * (1 - damp);
    a = Plate.ap(this.a2, L.a2, 0.5, this.dmpL * decay);
    this.d2.write(a);
    // right half
    let b = v + decay * endL;
    d = this.a3.lin(mR); w = b - 0.7 * d; this.a3.write(w); b = d + 0.7 * w;
    this.d3.write(b);
    this.dmpR += ((this.d3.tap(L.d3)) - this.dmpR) * (1 - damp);
    b = Plate.ap(this.a4, L.a4, 0.5, this.dmpR * decay);
    this.d4.write(b);
    const T = this.T;
    out[0] = 0.6 * (this.d3.tap(T.l[0]) + this.d3.tap(T.l[1]) - this.a4.tap(T.l[2]) + this.d4.tap(T.l[3]) - this.d1.tap(T.l[4]) - this.a2.tap(T.l[5]) - this.d2.tap(T.l[6]));
    out[1] = 0.6 * (this.d1.tap(T.r[0]) + this.d1.tap(T.r[1]) - this.a2.tap(T.r[2]) + this.d2.tap(T.r[3]) - this.d3.tap(T.r[4]) - this.a4.tap(T.r[5]) - this.d4.tap(T.r[6]));
  }
  flush() { if (Math.abs(this.bw) < 1e-20) this.bw = 0; if (Math.abs(this.dmpL) < 1e-20) this.dmpL = 0; if (Math.abs(this.dmpR) < 1e-20) this.dmpR = 0; }
}

// ════════════════════════════════════════════════════════════════════════
//  The processor
// ════════════════════════════════════════════════════════════════════════
const IR_MAX = 32768, IR_CHUNK = 256;
const now = (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') ? () => performance.now() : () => Date.now();
const HIRES = (typeof performance !== 'undefined' && performance && typeof performance.now === 'function');

class VeritasProcessor extends AudioWorkletProcessor {
  constructor(opts) {
    super();
    const init = (opts && opts.processorOptions && opts.processorOptions.params) || [];
    this.tgt = new Float64Array(NP); this.cur = new Float64Array(NP);
    this.blk = []; this.flat = new Uint8Array(NP);
    for (let i = 0; i < NP; i++) this.blk.push(new Float32Array(Q));
    for (let i = 0; i < init.length && i < NP; i++) this.tgt[i] = init[i];
    this.setMode(this.tgt[P.F_MODE]);
    this.cur.set(this.tgt);
    this.smA = 1 - Math.exp(-1 / (0.005 * SR));   // one-pole, τ = 5 ms
    this.lfoSmooth = 1 - Math.exp(-1 / (0.0015 * SR));
    this.voices = []; for (let i = 0; i < POOL; i++) this.voices.push(new Voice(i));
    this.stamp = 1; this.sustain = false; this.naive = false;
    this.rSaw = new Float64Array(Q); this.rPul = new Float64Array(Q); this.rTri = new Float64Array(Q); this.lfo1Buf = new Float64Array(Q);
    this.l1p = 0; this.l1 = 0; this.l1sh = 0; this.shape2 = 0;
    this.env = new Float64Array(10);
    this.fcMax = Math.min(20000, 0.45 * SR2);
    this.bus2 = new Float64Array(2 * Q); this.decHot = 0; this.bus = new Float32Array(Q); this.dec = new Down2(designHB2x());
    this.drive = new Drive(); this.delay = new StereoDelay(); this.plate = new Plate();
    this.dOut = new Float64Array(2); this.rOut = new Float64Array(2);
    // impulse-response probe
    this.probe = new Ladder(); this.irBuf = new Float32Array(IR_MAX); this.irLen = 8192; this.irPos = -1; this.irGap = 0; this.irOn = true; this.irMeta = null;
    this.irG = 0; this.irK = 0; this.irMix = new Float64Array(5); this.irComp = 1; this.irAmp = 1e-3;
    // CPU accounting
    this.cpuAcc = 0; this.cpuPeak = 0; this.cpuN = 0; this.budgetMs = 1000 * Q / SR; this.stN = 0; this.newtonAcc = 0; this.newtonN = 0;
    // Notes with a time, in order. A song sends them a little ahead, a render brings all of them along.
    this.queue = (opts && opts.processorOptions && opts.processorOptions.events) || [];
    this.live = true;
    if (this.queue.length) this.irOn = false;
    this.port.onmessage = e => this.onMsg(e.data);
    this.port.postMessage({ t: 'ready', sr: SR, hires: HIRES });
  }
  setMode(m) { const mm = MODE_MIX[Math.max(0, Math.min(3, Math.round(m)))]; for (let j = 0; j < 5; j++) this.tgt[P.MU + j] = mm[j]; }
  onMsg(m) {
    switch (m.t) {
      case 'p': this.tgt[m.i] = m.v; if (m.i === P.F_MODE) this.setMode(m.v); break;
      case 'all': for (let i = 0; i < m.v.length; i++) this.tgt[i] = m.v[i]; this.setMode(this.tgt[P.F_MODE]); break;
      case 'on': this.noteOn(m.n, m.v); break;
      case 'off': this.noteOff(m.n); break;
      case 'sus': this.sustain = !!m.v; if (!this.sustain) for (const v of this.voices) if (v.active && v.sustained && !v.fading) { v.sustained = false; v.release(this.stamp++); } break;
      case 'naive': this.naive = !!m.v; break;
      case 'probe': this.irOn = !!m.v; break;
      case 'at': this.queue = this.queue.concat(m.events).sort((a, b) => a.at - b.at || a.v - b.v); break;   // v = 0 lets go, and that comes first
      case 'unplan': this.queue = this.queue.filter(e => e.src !== m.src || !e.v); break;   // what already sounds still gets its end
      case 'end': this.live = false; break;
      case 'panic': for (const v of this.voices) if (v.active && !v.fading) v.steal(); break;
    }
  }
  noteOn(note, vel) {
    const V = this.voices;
    // re-press of a sounding note → retrigger that same voice from its current level
    for (const v of V) if (v.active && !v.fading && v.note === note) { v.start(note, vel, this.stamp++, false); return; }
    let sounding = 0; for (const v of V) if (v.active && !v.fading) sounding++;
    if (sounding >= MAX_POLY) {
      // steal: oldest released voice first, otherwise the quietest held voice
      let victim = null;
      for (const v of V) if (v.active && !v.fading && !v.gate && !v.sustained && (!victim || v.relStamp < victim.relStamp)) victim = v;
      if (!victim) for (const v of V) if (v.active && !v.fading && (!victim || v.aLv * v.vel < victim.aLv * victim.vel)) victim = v;
      victim.steal();   // 5 ms raised-cosine fade while the new note starts on a spare voice → true crossfade
    }
    let free = null; for (const v of V) if (!v.active) { free = v; break; }
    if (!free) { for (const v of V) if (v.fading && (!free || v.fadePos > free.fadePos)) free = v; }
    free.start(note, vel, this.stamp++, true);
  }
  noteOff(note) {
    for (const v of this.voices) if (v.active && !v.fading && v.gate && v.note === note) {
      if (this.sustain) { v.gate = false; v.sustained = true; } else v.release(this.stamp++);
    }
  }
  runQueue() {
    const end = currentTime + Q / SR;
    let n = 0;
    for (; n < this.queue.length && this.queue[n].at < end; n++) { const e = this.queue[n]; if (e.v) this.noteOn(e.n, e.v); else this.noteOff(e.n); }
    if (n) this.queue.splice(0, n);
  }
  envCoef(t, ratio) { const r = t * SR; return r <= 0 ? 0 : Math.exp(-Math.log((1 + ratio) / ratio) / r); }

  process(inputs, outputs) {
    if (!this.live) return false;
    const t0 = now();
    this.runQueue();
    const out = outputs[0], L = out[0], R = out[1] || out[0];
    const pre = outputs[1] && outputs[1][0];
    const B = this.blk, tgt = this.tgt, cur = this.cur, a = this.smA;

    // ── parameter smoothing into per-sample block buffers ──
    for (let i = 0; i < NP; i++) {
      const b = B[i], t = tgt[i]; let c = cur[i];
      if (DISCRETE[i] || Math.abs(t - c) < 1e-7) { cur[i] = t; if (!this.flat[i] || b[0] !== Math.fround(t)) { b.fill(t); this.flat[i] = 1; } continue; }
      for (let n = 0; n < Q; n++) { c += (t - c) * a; b[n] = c; }
      cur[i] = c; this.flat[i] = 0;
    }
    // ── block-rate derived values ──
    const E = this.env;
    E[0] = this.envCoef(B[P.AA][Q - 1], RATIO_A); E[1] = (1 + RATIO_A) * (1 - E[0]);
    E[2] = this.envCoef(B[P.AD][Q - 1], RATIO_DR);
    E[3] = this.envCoef(B[P.AR][Q - 1], RATIO_DR); E[4] = -RATIO_DR * (1 - E[3]);
    E[5] = this.envCoef(B[P.FA][Q - 1], RATIO_A); E[6] = (1 + RATIO_A) * (1 - E[5]);
    E[7] = this.envCoef(B[P.FD][Q - 1], RATIO_DR);
    E[8] = this.envCoef(B[P.FR][Q - 1], RATIO_DR); E[9] = -RATIO_DR * (1 - E[8]);
    const sf = B[P.SAW_FINE], ps = B[P.PUL_SEMI], pf = B[P.PUL_FINE], ts = B[P.TRI_SEMI];
    for (let n = 0; n < Q; n++) {
      this.rSaw[n] = Math.exp(sf[n] * 0.01 * LN2_12);
      this.rPul[n] = Math.exp((ps[n] + pf[n] * 0.01) * LN2_12);
      this.rTri[n] = Math.exp(ts[n] * LN2_12);
    }
    const shape1 = B[P.L1_SHAPE][0] | 0; this.shape2 = B[P.L2_SHAPE][0] | 0;
    const l1r = B[P.L1_RATE];
    for (let n = 0; n < Q; n++) {       // LFO1: free-running, global
      this.l1p += l1r[n] / SR; if (this.l1p >= 1) { this.l1p -= 1; this.l1sh = grand(); }
      this.l1 += (lfoWave(shape1, this.l1p, this.l1sh) - this.l1) * this.lfoSmooth;
      this.lfo1Buf[n] = this.l1;
    }

    // ── voices (idle voices are skipped entirely: zero cost) ──
    const bus2 = this.bus2, bus = this.bus; bus2.fill(0);
    let nAct = 0;
    for (let i = 0; i < POOL; i++) { const v = this.voices[i]; if (v.active) { v.render(this, bus2); nAct++; this.newtonAcc += v.filt.iters; v.filt.iters = 0; this.newtonN += 2 * Q; } }
    if (nAct > 0 || this.decHot > 0) {      // 2× → 1× half-band decimation (skipped once the bus has been silent for its length)
      const dec = this.dec;
      for (let n = 0; n < Q; n++) bus[n] = dec.run(bus2[2 * n], bus2[2 * n + 1]);
      this.decHot = nAct > 0 ? 2 : this.decHot - 1;
    } else bus.fill(0);

    // ── measured filter response: impulse through a clone of the live voice's filter ──
    this.runProbe();

    // ── effects chain ──
    const dr = B[P.DRIVE], dt = B[P.D_TIME], dfb = B[P.D_FB], dto = B[P.D_TONE], dmx = B[P.D_MIX];
    const rsz = B[P.R_SIZE], rdm = B[P.R_DAMP], rpr = B[P.R_PRE], rmx = B[P.R_MIX], mst = B[P.MASTER];
    const dO = this.dOut, rO = this.rOut, drive = this.drive, delay = this.delay, plate = this.plate;
    for (let n = 0; n < Q; n++) {
      const x = drive.run(bus[n], dr[n]);
      delay.run(x, dt[n], dfb[n], dto[n], dO);
      let l = x + dmx[n] * dO[0], r = x + dmx[n] * dO[1];
      plate.run((l + r) * 0.5, rpr[n], rsz[n], rdm[n], rO);
      l = (l + rmx[n] * rO[0]) * mst[n];
      r = (r + rmx[n] * rO[1]) * mst[n];
      L[n] = softClip(l); R[n] = softClip(r);
      if (pre) pre[n] = bus[n];
    }
    delay.flush(); plate.flush();

    // ── CPU: wall time of this quantum vs. its real-time budget ──
    const dtMs = now() - t0;
    this.cpuAcc += dtMs; this.cpuN++; if (dtMs > this.cpuPeak) this.cpuPeak = dtMs;
    if (++this.stN >= 16) {
      const vs = [];
      for (const v of this.voices) if (v.active) vs.push(v.id, v.note, v.fading ? 5 : v.aSt, +v.aLv.toFixed(3));
      this.port.postMessage({
        t: 'st', cpu: 100 * this.cpuAcc / (this.cpuN * this.budgetMs), peak: 100 * this.cpuPeak / this.budgetMs,
        n: nAct, v: vs, newton: this.newtonN ? this.newtonAcc / this.newtonN : 0, hires: HIRES,
      });
      this.stN = 0; this.cpuAcc = 0; this.cpuN = 0; this.cpuPeak = 0; this.newtonAcc = 0; this.newtonN = 0;
    }
    return true;
  }

  runProbe() {
    if (this.irPos < 0) {
      if (!this.irOn || --this.irGap > 0) return;
      // snapshot the most recently started sounding voice (its live env + LFO + key-tracked cutoff); else a C4 reference
      let src = null;
      for (const v of this.voices) if (v.active && !v.fading && (!src || v.startStamp > src.startStamp)) src = v;
      const B = this.blk;
      if (src) { this.irG = src.lastG; this.irK = src.lastK; this.irMeta = { note: src.note, fc: src.lastFc, live: true }; }
      else {
        let fc = exp2(B[P.CUTOFF][Q - 1]); fc = Math.min(Math.max(fc, 16), this.fcMax);
        this.irG = prewarp(Math.PI * fc / SR2); this.irK = B[P.RES][Q - 1] * 4.8; this.irMeta = { note: 60, fc, live: false };
      }
      if (this.irG <= 0) return;
      for (let j = 0; j < 5; j++) this.irMix[j] = B[P.MU + j][Q - 1];
      this.irComp = 1 + 0.5 * this.irK;
      // small-signal impulse for a stable filter; above k = 4 a larger kick so the tail shows the settled limit cycle
      this.irAmp = this.irK >= 4 ? 10 : 1e-3;   // tanh sits in the feedback path, so a big kick just pre-charges the states
      // a self-oscillating loop needs ~28 cycles to settle onto its limit cycle: lengthen the capture for low fc
      this.irLen = this.irK >= 4 ? Math.min(IR_MAX, Math.max(8192, Math.ceil(28 * SR2 / (this.irMeta.fc || 1000) / 256) * 256)) : 8192;
      this.probe.reset(); this.irPos = 0;
    }
    const f = this.probe, m = this.irMix, g = this.irG, k = this.irK, buf = this.irBuf;
    const end = Math.min(this.irLen, this.irPos + IR_CHUNK);
    for (let i = this.irPos; i < end; i++) {
      f.tick(i === 0 ? this.irAmp * this.irComp : 0, g, k);
      buf[i] = (m[0] * f.u + m[1] * f.y1 + m[2] * f.y2 + m[3] * f.y3 + m[4] * f.y4) / this.irAmp;
    }
    f.iters = 0;
    this.irPos = end;
    if (end >= this.irLen) {
      this.port.postMessage({ t: 'ir', ir: buf.slice(0, this.irLen), k, g, sr: SR2, ...this.irMeta });
      this.irPos = -1; this.irGap = 6;
    }
  }
}
function softClip(x) {   // transparent below −1.9 dBFS, smooth knee above
  const a = x < 0 ? -x : x;
  if (a <= 0.8) return x;
  const y = 0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2);
  return x < 0 ? -y : y;
}

registerProcessor('veritas-8', VeritasProcessor);
