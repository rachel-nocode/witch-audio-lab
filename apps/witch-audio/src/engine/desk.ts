// Connects Strudel's engine to the mixing desk. Strudel thinks in "orbits": every orbit from
// 1 to 8 is one stem here, with its own sends into the desk's shared rooms and echoes.
import { INPUTS, METER, STEMS } from "./console-types.ts";
import type { DeskIn, DeskOptions, DeskOut } from "./console-types.ts";
import deskUrl from "./console.worklet.ts?worker&url";

const loaded = new WeakSet<BaseAudioContext>();

const list = (v: unknown): number[] => (Array.isArray(v) ? v.flat() : [v]).map(Number);

/** Longer rooms than this go to the hall, shorter ones to the small room. */
const HALL_FROM = 2.6;

class Orbit {
  /** Strudel fades this node when it mutes an orbit; the desk does the real mixing. */
  readonly output: GainNode;
  readonly summingNode: GainNode;
  private readonly room: GainNode;
  private readonly echo: GainNode;
  private size = -1;
  private time = -1;
  private feedback = -1;

  constructor(ac: BaseAudioContext, private readonly desk: Desk, private readonly i: number) {
    const input = (slot: number) => {
      const g = new GainNode(ac, { gain: 1, channelCount: 2, channelCountMode: "explicit" });
      g.connect(desk.node, 0, slot);
      return g;
    };
    this.output = this.summingNode = input(i);
    this.room = input(STEMS + i);
    this.echo = input(STEMS * 2 + i);
  }

  connectToOutput(node: AudioNode) {
    node.connect(this.summingNode);
  }

  getDelay(time = 0.25, feedback = 0.5, t = 0) {
    if (time !== this.time || feedback !== this.feedback) {
      this.time = time;
      this.feedback = feedback;
      this.desk.send({ type: "echo", i: this.i, time, feedback, at: t });
    }
    return this.echo;
  }

  getReverb(seconds?: number) {
    const size = seconds ?? 2;
    if (size !== this.size) {
      this.size = size;
      this.desk.send({ type: "tank", i: this.i, tank: size >= HALL_FROM ? 1 : 0 });
    }
    return this.room;
  }

  private tap(node: AudioNode, into: GainNode, amount: number) {
    const g = new GainNode(node.context, { gain: amount });
    node.connect(g);
    g.connect(into);
    return g;
  }

  sendReverb = (node: AudioNode, amount: number) => this.tap(node, this.room, amount);
  sendDelay = (node: AudioNode, amount: number) => this.tap(node, this.echo, amount);

  getDjf(value: number, t = 0) {
    this.desk.later(t, { type: "filter", i: this.i, value });
    return this.output;
  }

  disconnect() {
    for (const n of [this.output, this.room, this.echo]) n.disconnect();
  }
}

/** One desk per audio context: live playback has one, every bounce makes its own. */
export class Desk {
  readonly node: AudioWorkletNode;
  /** The latest meter reading, see METER for its layout. */
  levels: Float32Array = new Float32Array(METER.size);
  onChunk: ((left: Float32Array, right: Float32Array) => void) | null = null;
  private readonly orbits = new Map<number, Orbit>();
  private readonly buses = new Map<number, GainNode>();
  private readonly acks = new Map<number, () => void>();
  private ackId = 1;
  readonly output: { destinationGain: GainNode; connectToDestination: (n: AudioNode) => void };

  static async create(ac: BaseAudioContext, options: DeskOptions) {
    if (!loaded.has(ac)) {
      await ac.audioWorklet.addModule(deskUrl);
      loaded.add(ac);
    }
    return new Desk(ac, options);
  }

  private constructor(readonly ac: BaseAudioContext, options: DeskOptions) {
    const outs = options.stems ? 1 + STEMS : 1;
    this.node = new AudioWorkletNode(ac, "desk", {
      numberOfInputs: INPUTS,
      numberOfOutputs: outs,
      outputChannelCount: Array(outs).fill(2),
      processorOptions: options,
    });
    this.node.port.onmessage = (e: MessageEvent<DeskOut>) => this.receive(e.data);
    const out = new GainNode(ac);
    this.node.connect(out, 0);
    out.connect(ac.destination);
    this.output = { destinationGain: out, connectToDestination: (n) => n.connect(out) };
  }

  /** Lays the eight parts side by side as stereo pairs, and leaves the mix out. */
  splitTo(destination: AudioNode) {
    this.output.destinationGain.disconnect();
    const merger = new ChannelMergerNode(this.ac, { numberOfInputs: STEMS * 2 });
    for (let i = 0; i < STEMS; i++) {
      const pair = new ChannelSplitterNode(this.ac, { numberOfOutputs: 2 });
      this.node.connect(pair, i + 1);
      pair.connect(merger, 0, i * 2);
      pair.connect(merger, 1, i * 2 + 1);
    }
    merger.connect(destination);
  }

  send(msg: DeskIn) {
    this.node.port.postMessage(msg);
  }

  /** Runs a message at an audio time, for changes that must land on the beat. */
  later(at: number, msg: DeskIn) {
    this.node.port.postMessage({ ...msg, at });
  }

  private receive(m: DeskOut) {
    if (m.type === "meter") this.levels = m.levels;
    else if (m.type === "chunk") this.onChunk?.(m.left, m.right);
    else {
      this.acks.get(m.id)?.();
      this.acks.delete(m.id);
    }
  }

  /** Resolves once the audio thread has taken in every message sent so far. */
  synced(): Promise<void> {
    const id = this.ackId++;
    return new Promise((resolve) => {
      this.acks.set(id, resolve);
      this.send({ type: "sync", id });
    });
  }

  // ---- what Strudel's engine expects of its audio controller

  getOrbit = (n: number) => {
    // Pasted code may use any orbit number; fold it onto the eight stems.
    const i = (((Math.round(n) - 1) % STEMS) + STEMS) % STEMS;
    let orbit = this.orbits.get(i);
    if (!orbit) this.orbits.set(i, (orbit = new Orbit(this.ac, this, i)));
    return orbit;
  };

  getBus = (n: number) => {
    let bus = this.buses.get(n);
    if (!bus) this.buses.set(n, (bus = new GainNode(this.ac, { channelCount: 2, channelCountMode: "explicit" })));
    return bus;
  };

  duck = (targets: unknown, t: number, _onset = 0, attack: unknown = 0.1, depth: unknown = 1) => {
    const depths = list(depth), attacks = list(attack);
    list(targets).forEach((target, i) => {
      const d = depths[i] ?? depths[0], a = attacks[i] ?? attacks[0];
      this.send({ type: "duck", mask: 1 << ((target - 1) % STEMS), at: t, depth: Math.min(0.96, Math.sqrt(Math.max(0, d))), release: a });
    });
  };

  reset = () => {
    this.orbits.forEach((o) => o.disconnect());
    this.orbits.clear();
    this.send({ type: "panic" });
  };

  close() {
    this.reset();
    this.node.port.onmessage = null;
    this.node.disconnect();
  }
}
