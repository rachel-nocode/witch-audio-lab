// Audio thread. One "deck-player" runs per deck and reads the decoded track
// sample by sample, so later phases can change speed smoothly (tempo, scratch).
// Every start, stop and jump fades over a few milliseconds, which is what
// keeps playback free of clicks.

declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

export type PlayerIn =
  | { type: "load"; channels: Float32Array[]; sampleRate: number }
  | { type: "unload" }
  | { type: "play"; at?: { time: number; pos: number } }
  | { type: "speed"; speed: number }
  | { type: "cut"; pos: number; seconds: number }
  | { type: "end" }
  | { type: "pause"; thenSeek?: number }
  | { type: "seek"; pos: number };

export type PlayerOut =
  | { type: "pos"; pos: number; t: number; playing: boolean; speed: number }
  | { type: "cut"; channels: Float32Array<ArrayBuffer>[]; rate: number }
  | { type: "ended" };

const FADE_SEC = 0.006; // start/stop fade
const XFADE_SEC = 0.004; // jump crossfade
const REPORT_EVERY = 4; // render quanta between position reports (~10 ms)

// 4-point Hermite interpolation: smooth at any playback speed.
function hermite(d: Float32Array, i: number, f: number): number {
  const n = d.length;
  const x0 = i > 0 ? d[i - 1]! : 0;
  const x1 = i < n ? d[i]! : 0;
  const x2 = i + 1 < n ? d[i + 1]! : 0;
  const x3 = i + 2 < n ? d[i + 2]! : 0;
  const c1 = 0.5 * (x2 - x0);
  const c2 = x0 - 2.5 * x1 + 2 * x2 - 0.5 * x3;
  const c3 = 0.5 * (x3 - x0) + 1.5 * (x1 - x2);
  return ((c3 * f + c2) * f + c1) * f + x1;
}

class DeckPlayer extends AudioWorkletProcessor {
  private ch: Float32Array[] = [];
  private len = 0;
  private ratio = 1; // source frames per output frame at speed 1
  private pos = 0; // read head, in source frames
  private speed = 1;
  private playing = false;
  private env = 0;
  private envTarget = 0;
  private readonly envStep = 1 / (FADE_SEC * sampleRate);
  private pendingSeek: number | null = null;
  // crossfade tail for jumps while playing
  private tailPos = 0;
  private tailGain = 0;
  private readonly tailStep = 1 / (XFADE_SEC * sampleRate);
  private quanta = 0;
  /** waits for this moment to start */
  private due: { time: number; pos: number } | null = null;
  private open = true;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<PlayerIn>) => this.handle(e.data);
  }

  private handle(m: PlayerIn): void {
    if (m.type === "load" || m.type === "unload" || m.type === "play")
      this.due = null;
    switch (m.type) {
      case "end":
        this.open = false;
        break;
      case "speed":
        this.speed = m.speed;
        break;
      case "cut": {
        const from = Math.max(0, Math.round(m.pos * sampleRate * this.ratio));
        const size = Math.ceil(m.seconds * sampleRate * this.ratio);
        const channels = this.ch.map((c) => {
          const part = new Float32Array(size);
          part.set(c.subarray(from, from + size));
          return part;
        });
        this.port.postMessage(
          {
            type: "cut",
            channels,
            rate: sampleRate * this.ratio,
          } satisfies PlayerOut,
          channels.map((c) => c.buffer),
        );
        break;
      }
      case "load":
        this.ch = m.channels;
        this.len = m.channels[0]?.length ?? 0;
        this.ratio = m.sampleRate / sampleRate;
        this.pos = 0;
        this.playing = false;
        this.env = 0;
        this.envTarget = 0;
        this.tailGain = 0;
        this.pendingSeek = null;
        this.report();
        break;
      case "unload":
        this.ch = [];
        this.len = 0;
        this.playing = false;
        this.env = 0;
        break;
      case "play":
        if (!this.len) return;
        if (m.at) {
          this.due = m.at;
          return;
        }
        if (this.pos >= this.len - 1) this.pos = 0;
        this.pendingSeek = null;
        this.playing = true;
        this.envTarget = 1;
        break;
      case "pause":
        this.due = null;
        this.envTarget = 0;
        this.pendingSeek =
          m.thenSeek !== undefined
            ? m.thenSeek * sampleRate * this.ratio
            : null;
        if (this.env === 0) this.finishStop();
        break;
      case "seek": {
        const to = Math.max(
          0,
          Math.min(this.len - 1, m.pos * sampleRate * this.ratio),
        );
        if (this.playing && this.env > 0) {
          this.tailPos = this.pos;
          this.tailGain = this.env;
        }
        this.pos = to;
        this.report();
        break;
      }
    }
  }

  private finishStop(): void {
    this.playing = false;
    if (this.pendingSeek !== null) {
      this.pos = Math.max(0, Math.min(this.len - 1, this.pendingSeek));
      this.pendingSeek = null;
    }
    this.report();
  }

  private report(): void {
    const msg: PlayerOut = {
      type: "pos",
      pos: this.pos / (sampleRate * this.ratio),
      t: currentTime,
      playing: this.playing,
      speed: this.speed,
    };
    this.port.postMessage(msg);
  }

  process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
    if (!this.open) return false;
    if (this.due && currentTime >= this.due.time) {
      // a little late when the block does not begin right there, so the track is a little further on
      this.pos =
        (this.due.pos + (currentTime - this.due.time) * this.speed) *
        sampleRate *
        this.ratio;
      this.due = null;
      this.pendingSeek = null;
      this.playing = true;
      this.envTarget = 1;
      this.report();
    }
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const L = out[0]!;
    const R = out[1] ?? out[0]!;
    const frames = L.length;
    if (!this.playing || !this.len) {
      L.fill(0);
      if (R !== L) R.fill(0);
      return true;
    }
    const cl = this.ch[0]!;
    const cr = this.ch[1] ?? cl;
    const step = this.speed * this.ratio;
    for (let n = 0; n < frames; n++) {
      // envelope
      if (this.env < this.envTarget)
        this.env = Math.min(this.envTarget, this.env + this.envStep);
      else if (this.env > this.envTarget)
        this.env = Math.max(this.envTarget, this.env - this.envStep);
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      let l = hermite(cl, i, f) * this.env;
      let r = cr === cl ? l : hermite(cr, i, f) * this.env;
      if (this.tailGain > 0) {
        const ti = Math.floor(this.tailPos);
        const tf = this.tailPos - ti;
        // equal-power-ish crossfade: fade new in while old fades out
        const g = this.tailGain;
        const inG = 1 - g;
        l = l * inG + hermite(cl, ti, tf) * g;
        r = r * inG + hermite(cr, ti, tf) * g;
        this.tailPos += step;
        this.tailGain = Math.max(0, this.tailGain - this.tailStep);
      }
      L[n] = l;
      if (R !== L) R[n] = r;
      this.pos += step;
      if (this.pos >= this.len - 1) {
        this.pos = this.len - 1;
        this.envTarget = 0;
      }
      if (this.env === 0 && this.envTarget === 0) {
        for (let k = n + 1; k < frames; k++) {
          L[k] = 0;
          if (R !== L) R[k] = 0;
        }
        const ended = this.pos >= this.len - 1;
        this.finishStop();
        if (ended) this.port.postMessage({ type: "ended" } satisfies PlayerOut);
        return true;
      }
    }
    if (++this.quanta % REPORT_EVERY === 0) this.report();
    return true;
  }
}

registerProcessor("deck-player", DeckPlayer);
