// Page side of the analysis worker: send a track, get waveform + tempo back.
import AnalysisWorker from "./analysis.worker.ts?worker";

export interface Analysis {
  /** samples per waveform column */
  hop: number;
  sampleRate: number;
  /** loudest sample in each column, 0..1 */
  peak: Float32Array;
  /** share of bright (high) energy in each column, 0..1, used for colour */
  tone: Float32Array;
  /** onset curve (see bpm.ts), kept so a typed BPM can re-find the beat */
  onset: Float32Array;
  onsetRate: number;
  bpm: number | null;
  firstBeat: number;
}

export interface AnalysisRequest {
  id: number;
  mono: Float32Array;
  sampleRate: number;
}

export interface AnalysisResponse {
  id: number;
  result?: Analysis;
  error?: string;
}

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<
  number,
  { resolve: (a: Analysis) => void; reject: (e: Error) => void }
>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new AnalysisWorker();
  worker.onmessage = (e: MessageEvent<AnalysisResponse>) => {
    const w = waiting.get(e.data.id);
    if (!w) return;
    waiting.delete(e.data.id);
    if (e.data.result) w.resolve(e.data.result);
    else w.reject(new Error(e.data.error ?? "analysis failed"));
  };
  return worker;
}

/** Mix to mono and analyse. The buffer is only read, never kept. */
export function analyseBuffer(buf: AudioBuffer): Promise<Analysis> {
  const mono = new Float32Array(buf.length);
  const n = buf.numberOfChannels;
  for (let c = 0; c < n; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) mono[i] = mono[i]! + d[i]! / n;
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    const req: AnalysisRequest = { id, mono, sampleRate: buf.sampleRate };
    getWorker().postMessage(req, [mono.buffer]);
  });
}
