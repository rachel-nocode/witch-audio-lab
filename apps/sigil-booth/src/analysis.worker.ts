// Runs off the main thread so a long track never freezes the page.
// Builds the waveform data and detects tempo.
import { detectTempo, onsetCurve } from "./bpm";
import type { Analysis, AnalysisRequest, AnalysisResponse } from "./analysis";

const PEAK_HOP = 256; // samples per waveform column

function analyse(mono: Float32Array, sampleRate: number): Analysis {
  const cols = Math.ceil(mono.length / PEAK_HOP);
  const peak = new Float32Array(cols);
  const tone = new Float32Array(cols);
  const aLow = Math.exp((-2 * Math.PI * 250) / sampleRate);
  const aHigh = Math.exp((-2 * Math.PI * 2500) / sampleRate);
  let low = 0;
  let lp2 = 0;
  let maxPeak = 1e-6;
  for (let c = 0; c < cols; c++) {
    let p = 0;
    let eLow = 0;
    let eHigh = 0;
    const end = Math.min(mono.length, (c + 1) * PEAK_HOP);
    for (let i = c * PEAK_HOP; i < end; i++) {
      const x = mono[i]!;
      const ax = x < 0 ? -x : x;
      if (ax > p) p = ax;
      low = x + aLow * (low - x);
      lp2 = x + aHigh * (lp2 - x);
      const hi = x - lp2;
      eLow += low * low;
      eHigh += hi * hi;
    }
    peak[c] = p;
    if (p > maxPeak) maxPeak = p;
    // high share, gently boosted so cymbals and vocals read as brighter
    tone[c] = Math.min(1, Math.sqrt(eHigh / (eLow + eHigh + 1e-12)) * 1.6);
  }
  // normalise so quiet masters still fill the display
  const norm = 1 / maxPeak;
  for (let c = 0; c < cols; c++) peak[c] = peak[c]! * norm;
  const onset = onsetCurve(mono, sampleRate);
  const tempo = detectTempo(onset);
  return {
    hop: PEAK_HOP,
    sampleRate,
    peak,
    tone,
    onset: onset.curve,
    onsetRate: onset.rate,
    bpm: tempo?.bpm ?? null,
    firstBeat: tempo?.firstBeat ?? 0,
  };
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<AnalysisRequest>) => void) | null;
  postMessage(msg: AnalysisResponse, transfer: Transferable[]): void;
};

ctx.onmessage = (e) => {
  const { id, mono, sampleRate } = e.data;
  try {
    const result = analyse(mono, sampleRate);
    ctx.postMessage({ id, result }, [
      result.peak.buffer,
      result.tone.buffer,
      result.onset.buffer,
    ]);
  } catch (err) {
    ctx.postMessage({ id, error: String(err) }, []);
  }
};
