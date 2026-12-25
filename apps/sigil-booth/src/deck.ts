// One deck: loads a file, talks to its audio-thread player, and knows where
// the playhead is right now (as heard through the speakers).
import { analyseBuffer, type Analysis } from "./analysis";
import { beatPhase } from "./bpm";
import { DeckFx } from "./fx";
import { getEngine, type Engine } from "./mixer";
import type { PlayerIn, PlayerOut } from "./player.worklet";

export type DeckId = "A" | "B";

export interface Track {
  name: string;
  duration: number;
  channels: number;
  analysis: Analysis | null;
}

type Listener = () => void;

export class Deck {
  readonly id: DeckId;
  track: Track | null = null;
  status: "empty" | "loading" | "ready" | "error" = "empty";
  error = "";
  cuePoint = 0;
  /** user-typed BPM; null means use the detected one */
  bpmOverride: number | null = null;
  firstBeat = 0;

  /** where and when to start, when the deck plays along with a song */
  plan: (() => { at: number; pos: number } | null) | null = null;
  /** the closest place that lies on the beat of the song */
  snap: ((pos: number) => number) | null = null;
  private speed = 1;
  private tempo: number | null = null;
  private cutting: ((m: Extract<PlayerOut, { type: "cut" }>) => void) | null =
    null;

  private engine: Engine | null = null;
  private node: AudioWorkletNode | null = null;
  /** this deck's effects; exists once audio has started */
  fx: DeckFx | null = null;
  private report = { pos: 0, t: 0, playing: false, speed: 1 };
  private wantPlaying = false;
  private cueHeld = false;
  private previewing = false;
  private loadToken = 0;
  private startPos = 0;
  private lastShown = 0;
  private listeners = new Set<Listener>();

  constructor(id: DeckId) {
    this.id = id;
  }

  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.tuneEchoes();
    for (const fn of this.listeners) fn();
  }

  private async ensureNode(): Promise<AudioWorkletNode> {
    if (this.node) return this.node;
    this.engine = await getEngine();
    const node = new AudioWorkletNode(this.engine.ctx, "deck-player", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    node.port.onmessage = (e: MessageEvent<PlayerOut>) => {
      const m = e.data;
      if (m.type === "pos") {
        const changed = m.playing !== this.report.playing;
        this.report = {
          pos: m.pos,
          t: m.t,
          playing: m.playing,
          speed: m.speed,
        };
        if (changed) this.emit();
      } else if (m.type === "cut") {
        this.cutting?.(m);
        this.cutting = null;
      } else if (m.type === "ended") {
        this.wantPlaying = false;
        this.emit();
      }
    };
    this.fx = new DeckFx(this.engine.ctx);
    this.tuneEchoes();
    node.connect(this.fx.input);
    this.fx.output.connect(this.engine.input);
    this.node = node;
    this.send({ type: "speed", speed: this.speed });
    return node;
  }

  private send(m: PlayerIn): void {
    if (m.type === "play")
      this.startPos = this.lastShown = this.report.playing
        ? this.position()
        : this.report.pos;
    this.node?.port.postMessage(m);
  }

  get bpm(): number | null {
    return this.bpmOverride ?? this.track?.analysis?.bpm ?? null;
  }

  get playing(): boolean {
    return this.wantPlaying;
  }

  /** sound is coming out, not only asked for */
  get running(): boolean {
    return this.report.playing;
  }

  /** The playhead at a moment of the audio clock, before the way to the speakers. */
  posAt(t: number): number {
    const r = this.report;
    return r.playing ? r.pos + (t - r.t) * r.speed : r.pos;
  }

  private tuneEchoes = () => this.fx?.setBpm(this.tempo ?? this.bpm);

  /** The tempo of the song that the deck follows, or null on its own. */
  setTempo(tempo: number | null): void {
    if (tempo === this.tempo) return;
    this.tempo = tempo;
    this.tuneEchoes();
  }

  setSpeed(speed: number): void {
    if (Math.abs(speed - this.speed) < 1e-5) return;
    this.speed = speed;
    this.send({ type: "speed", speed });
  }

  /** A copy of a piece of the track. */
  cut(pos: number, seconds: number) {
    return new Promise<Extract<PlayerOut, { type: "cut" }>>((resolve) => {
      this.cutting = resolve;
      this.send({ type: "cut", pos, seconds });
    });
  }

  /** Takes the deck out of the sound for good. */
  close(): void {
    this.send({ type: "end" });
    this.node?.disconnect();
    this.fx?.close();
  }

  get duration(): number {
    return this.track?.duration ?? 0;
  }

  /** Playhead in seconds, matched to what is coming out of the speakers. */
  position(): number {
    const r = this.report;
    if (!r.playing || !this.engine) return r.pos;
    const ctx = this.engine.ctx;
    let heard = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    const ts = ctx.getOutputTimestamp?.();
    if (
      ts &&
      ts.contextTime !== undefined &&
      ts.performanceTime !== undefined &&
      ts.contextTime > 0
    ) {
      heard = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
    }
    // heard is usually a little behind the latest report, so this can step back
    let p = Math.max(this.startPos, r.pos + (heard - r.t) * r.speed);
    // hide tiny back-and-forth jitter between reports
    if (p < this.lastShown && this.lastShown - p < 0.03) p = this.lastShown;
    this.lastShown = p;
    return Math.min(this.duration, Math.max(0, p));
  }

  async load(file: File): Promise<void> {
    const token = ++this.loadToken;
    if (this.wantPlaying) this.pause();
    this.status = "loading";
    this.error = "";
    this.track = {
      name: cleanName(file.name),
      duration: 0,
      channels: 0,
      analysis: null,
    };
    this.emit();
    try {
      const node = await this.ensureNode();
      const bytes = await file.arrayBuffer();
      const buf = await this.engine!.ctx.decodeAudioData(bytes);
      if (token !== this.loadToken) return;
      const channels: Float32Array[] = [];
      for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++)
        channels.push(buf.getChannelData(c).slice());
      node.port.postMessage(
        {
          type: "load",
          channels,
          sampleRate: buf.sampleRate,
        } satisfies PlayerIn,
        channels.map((c) => c.buffer),
      );
      this.track = {
        name: this.track.name,
        duration: buf.duration,
        channels: buf.numberOfChannels,
        analysis: null,
      };
      this.cuePoint = 0;
      this.bpmOverride = null;
      this.firstBeat = 0;
      this.report = { pos: 0, t: 0, playing: false, speed: 1 };
      this.status = "ready";
      this.emit();
      const analysis = await analyseBuffer(buf);
      if (token !== this.loadToken) return;
      this.track.analysis = analysis;
      this.firstBeat = analysis.firstBeat;
      this.emit();
    } catch (err) {
      if (token !== this.loadToken) return;
      console.warn(`Deck ${this.id}: could not load ${file.name}`, err);
      this.status = "error";
      this.error = "Can't read this file. Try a WAV, MP3 or AAC (M4A) file.";
      this.track = null;
      this.send({ type: "unload" });
      this.emit();
    }
  }

  play(): void {
    if (this.status !== "ready") return;
    // the player rewinds a finished track on play; keep the display in step
    if (this.report.pos >= this.duration - 0.01)
      this.report = { ...this.report, pos: 0 };
    this.wantPlaying = true;
    if (this.cueHeld) this.previewing = false; // play during cue preview keeps playing
    const at = this.plan?.();
    this.send(
      at
        ? { type: "play", at: { time: at.at, pos: at.pos } }
        : { type: "play" },
    );
    this.emit();
  }

  pause(): void {
    this.wantPlaying = false;
    this.send({ type: "pause" });
    this.emit();
  }

  togglePlay(): void {
    if (this.wantPlaying) this.pause();
    else this.play();
  }

  seek(sec: number): void {
    if (this.status !== "ready") return;
    const wanted = this.snap?.(sec) ?? sec;
    const to = Math.max(0, Math.min(this.duration, wanted));
    this.report = {
      ...this.report,
      pos: to,
      t: this.engine?.ctx.currentTime ?? 0,
    };
    this.startPos = this.lastShown = to;
    this.send({ type: "seek", pos: to });
    // A deck that still waits for the next bar starts from here instead.
    if (this.playing && !this.running) this.play();
    else this.emit();
  }

  /**
   * Cue, the way club players work:
   * - playing: jump back to the cue point and stop
   * - stopped away from the cue: set a new cue point here
   * - stopped on the cue: play while held, jump back on release
   */
  cueDown(): void {
    if (this.status !== "ready" || this.cueHeld) return;
    this.cueHeld = true;
    if (this.wantPlaying) {
      this.wantPlaying = false;
      this.send({ type: "pause", thenSeek: this.cuePoint });
      this.report = { ...this.report, pos: this.cuePoint };
    } else if (Math.abs(this.position() - this.cuePoint) > 0.02) {
      this.cuePoint = this.position();
    } else {
      this.previewing = true;
      this.wantPlaying = true;
      this.send({ type: "play" });
    }
    this.emit();
  }

  cueUp(): void {
    if (!this.cueHeld) return;
    this.cueHeld = false;
    if (this.previewing) {
      this.previewing = false;
      this.wantPlaying = false;
      this.send({ type: "pause", thenSeek: this.cuePoint });
      this.report = { ...this.report, pos: this.cuePoint };
    }
    this.emit();
  }

  /** Correct the tempo by hand. Pass null to go back to the detected value. */
  setBpm(bpm: number | null): void {
    const a = this.track?.analysis;
    this.bpmOverride =
      bpm && bpm >= 40 && bpm <= 300 ? Math.round(bpm * 100) / 100 : null;
    const use = this.bpm;
    this.firstBeat =
      a && use ? beatPhase({ curve: a.onset, rate: a.onsetRate }, use) : 0;
    this.emit();
  }
}

function cleanName(name: string): string {
  return (
    name
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .replace(/[_]+/g, " ")
      .trim() || "Untitled"
  );
}
