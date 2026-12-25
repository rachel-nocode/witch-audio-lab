// Tempo detection. Plain math, shared by the analysis worker and the page.
//
// 1. Turn the track into an "onset" curve: how much louder each 5 ms slice is
//    than the one before (kicks and snares make tall spikes).
// 2. Find the beat length whose spacing lines up best with those spikes.
// 3. Find where the first beat falls (the phase).

const TARGET_RATE = 200; // onset frames per second (roughly)

export interface Onset {
  curve: Float32Array;
  /** exact frames per second (sample rate / hop) */
  rate: number;
}

export function onsetCurve(mono: Float32Array, sampleRate: number): Onset {
  const hop = Math.max(1, Math.round(sampleRate / TARGET_RATE));
  const rate = sampleRate / hop;
  const frames = Math.floor(mono.length / hop);
  const out = new Float32Array(frames);
  // one-pole low-pass around 150 Hz to favour the kick drum
  const a = Math.exp((-2 * Math.PI * 150) / sampleRate);
  let lp = 0;
  let prevLow = 0;
  let prevAll = 0;
  for (let fr = 0; fr < frames; fr++) {
    let eLow = 0;
    let eAll = 0;
    const start = fr * hop;
    for (let i = start; i < start + hop; i++) {
      const x = mono[i]!;
      lp = x + a * (lp - x);
      eLow += lp * lp;
      eAll += x * x;
    }
    const low = Math.log1p((1000 * eLow) / hop);
    const all = Math.log1p((1000 * eAll) / hop);
    out[fr] = Math.max(0, low - prevLow) * 1.5 + Math.max(0, all - prevAll);
    prevLow = low;
    prevAll = all;
  }
  // remove the slow-moving average so only sharp hits remain
  const win = Math.round(rate * 0.25);
  const smoothed = new Float32Array(frames);
  let acc = 0;
  for (let i = 0; i < frames; i++) {
    acc += out[i]!;
    if (i >= win) acc -= out[i - win]!;
    smoothed[i] = Math.max(0, out[i]! - acc / Math.min(i + 1, win));
  }
  return { curve: smoothed, rate };
}

function sampleAt(c: Float32Array, t: number): number {
  const i = Math.floor(t);
  if (i < 0 || i + 1 >= c.length) return 0;
  const f = t - i;
  return c[i]! * (1 - f) + c[i + 1]! * f;
}

/** Best phase (seconds of the first beat) for a given BPM. */
export function beatPhase({ curve: onset, rate }: Onset, bpm: number): number {
  const period = (60 / bpm) * rate;
  const steps = 64;
  let best = 0;
  let bestScore = -1;
  for (let s = 0; s < steps; s++) {
    const ph = (s / steps) * period;
    let score = 0;
    for (let t = ph; t < onset.length; t += period) score += sampleAt(onset, t);
    if (score > bestScore) {
      bestScore = score;
      best = ph;
    }
  }
  // refine around the best step
  const fine = period / steps;
  for (let d = -fine; d <= fine; d += fine / 8) {
    const ph = best + d;
    let score = 0;
    for (let t = ph; t < onset.length; t += period) score += sampleAt(onset, t);
    if (score > bestScore) {
      bestScore = score;
      best = ph;
    }
  }
  return (((best % period) + period) % period) / rate;
}

/** Spread each spike over a few frames so a comb that is a hair off still scores fairly. */
function blur(c: Float32Array, radius = 3): Float32Array {
  const out = new Float32Array(c.length);
  const w = radius + 1;
  for (let i = 0; i < c.length; i++) {
    let s = 0;
    let n = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = i + k;
      if (j < 0 || j >= c.length) continue;
      const wt = w - Math.abs(k);
      s += c[j]! * wt;
      n += wt;
    }
    out[i] = s / n;
  }
  return out;
}

/** How well beats at this BPM line up with the spikes, at the best phase (one-frame steps). */
function combScore(onset: Float32Array, bpm: number, rate: number): number {
  const period = (60 / bpm) * rate;
  let best = 0;
  for (let ph = 0; ph < period; ph += 1) {
    let score = 0;
    for (let t = ph; t < onset.length; t += period) score += sampleAt(onset, t);
    if (score > best) best = score;
  }
  return best / (onset.length / period);
}

export interface TempoResult {
  bpm: number;
  firstBeat: number;
  confidence: number;
}

export function detectTempo(
  raw: Onset,
  minBpm = 78,
  maxBpm = 180,
): TempoResult | null {
  const rate = raw.rate;
  if (raw.curve.length < rate * 4) return null;
  const onset = blur(raw.curve);
  // Autocorrelation over a central chunk (max 90 s) for a coarse guess.
  const len = Math.min(onset.length, rate * 90);
  const off = Math.max(0, Math.floor((onset.length - len) / 2));
  const seg = onset.subarray(off, off + len);
  const minLag = Math.floor((60 / 200) * rate);
  const maxLag = Math.ceil((60 / 60) * rate);
  const acf = new Float32Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let i = 0; i + lag < seg.length; i++) s += seg[i]! * seg[i + lag]!;
    acf[lag] = s / (seg.length - lag);
  }
  let energy = 0;
  for (let i = 0; i < seg.length; i++) energy += seg[i]! * seg[i]!;
  energy /= seg.length;
  if (energy <= 1e-9) return null;

  // candidate lags: local maxima, weighted by their double (bars line up too)
  const cands: { bpm: number; score: number }[] = [];
  for (let lag = minLag + 1; lag <= maxLag; lag++) {
    if (acf[lag]! > acf[lag - 1]! && acf[lag]! >= acf[lag + 1]!) {
      const dbl = lag * 2 <= maxLag ? acf[lag * 2]! : 0;
      const score = acf[lag]! + 0.5 * dbl;
      // parabolic refinement
      const y0 = acf[lag - 1]!,
        y1 = acf[lag]!,
        y2 = acf[lag + 1]!;
      const den = y0 - 2 * y1 + y2;
      const shift = den !== 0 ? (0.5 * (y0 - y2)) / den : 0;
      let bpm = (60 * rate) / (lag + shift);
      while (bpm < minBpm) bpm *= 2;
      while (bpm > maxBpm) bpm /= 2;
      cands.push({ bpm, score });
    }
  }
  if (!cands.length) return null;
  cands.sort((x, y) => y.score - x.score);

  // Fine search around the top few guesses with a comb over the whole track.
  let best = { bpm: cands[0]!.bpm, score: -1 };
  for (const c of cands.slice(0, 4)) {
    for (let b = c.bpm * 0.97; b <= c.bpm * 1.03; b += 0.05) {
      const s = combScore(onset, b, rate);
      if (s > best.score) best = { bpm: b, score: s };
    }
  }
  for (let b = best.bpm - 0.06; b <= best.bpm + 0.06; b += 0.005) {
    const s = combScore(onset, b, rate);
    if (s > best.score) best = { bpm: b, score: s };
  }
  // Half and double tempo look alike. Prefer the faster one when it fits just as well
  // (drum & bass at 174 rather than 87). The ½ and ×2 buttons fix the rest.
  const dbl = best.bpm * 2;
  if (dbl <= maxBpm && combScore(onset, dbl, rate) >= best.score * 0.92)
    best = { bpm: dbl, score: best.score };
  let bpm = best.bpm;
  // Most dance music sits on a whole number: snap when it is very close.
  if (Math.abs(bpm - Math.round(bpm)) < 0.04) bpm = Math.round(bpm);
  bpm = Math.round(bpm * 100) / 100;
  let mean = 0;
  for (let i = 0; i < onset.length; i++) mean += onset[i]!;
  mean /= onset.length;
  const confidence = Math.min(1, best.score / (mean * 4 + 1e-9));
  return { bpm, firstBeat: beatPhase(raw, bpm), confidence };
}
