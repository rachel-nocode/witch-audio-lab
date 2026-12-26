// The choir in the browser: the voices, the room around them, and the instruments that a song keeps.
import { OWN_LEVEL, keepSound } from "@repo/suite/sounds";
import { ECHO_TIME } from "./choirs.ts";
import type { Kind, Place } from "./choirs.ts";
import { BELOW, BREATH, LOW, MOUTHS, SPAN } from "./phrase.ts";
import type { Message, Setup } from "./voice.ts";
import workletUrl from "./voice.worklet.ts?worker&url";

/** The notes an instrument is recorded on, in semitones apart. Those in between are played a little faster or slower. */
const APART = 5;
/** Voices hold little above this rate, and it saves a third of the memory. */
const RATE = 32000;
/** Seconds that a voice rings on after it is let go. */
const RELEASE = 0.6;
/** Seconds of the room. */
const TAIL = 3.4;

async function choirNode(ac: BaseAudioContext, setup: Setup): Promise<AudioWorkletNode> {
  await ac.audioWorklet.addModule(workletUrl);
  return new AudioWorkletNode(ac, "ghost-choir", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: setup });
}

/** A room made of noise that fades and gets darker. */
function roomOf(ac: BaseAudioContext): AudioBuffer {
  const size = Math.round(TAIL * ac.sampleRate), room = new AudioBuffer({ length: size, numberOfChannels: 2, sampleRate: ac.sampleRate });
  for (let c = 0; c < 2; c++) {
    const data = room.getChannelData(c);
    let dull = 0;
    for (let i = 0; i < size; i++) {
      const at = i / size;
      dull += (Math.random() * 2 - 1 - dull) * (0.5 - 0.42 * at);
      data[i] = dull * Math.min(1, i / (0.02 * ac.sampleRate)) * 10 ** (-3 * at);
    }
  }
  return room;
}

export class Sound {
  private node: AudioWorkletNode | null = null;
  private waiting: Message[] = [];
  private readonly voices: GainNode;
  private readonly room: GainNode;
  private readonly echo: GainNode;
  private readonly delay: DelayNode;
  private readonly out: GainNode;
  private readonly made = new Map<string, Promise<string>>();
  private closed = false;

  constructor(private readonly ac: AudioContext, choir: Kind) {
    this.voices = new GainNode(ac);
    this.room = new GainNode(ac, { gain: 0 });
    this.echo = new GainNode(ac, { gain: 0 });
    this.delay = new DelayNode(ac, { maxDelayTime: 3 });
    this.out = new GainNode(ac, { gain: 10 ** (OWN_LEVEL / 20) });
    const around = new ConvolverNode(ac, { buffer: roomOf(ac) }), again = new GainNode(ac, { gain: 0.45 });
    this.voices.connect(this.out);
    this.voices.connect(this.echo).connect(this.delay).connect(this.out);
    this.delay.connect(again).connect(this.delay);
    this.delay.connect(this.room);
    this.voices.connect(this.room).connect(around).connect(this.out);
    void this.start(choir);
  }

  private async start(choir: Kind) {
    const node = await choirNode(this.ac, { choir });
    if (this.closed) return node.port.postMessage("close");
    this.node = node;
    node.connect(this.voices);
    for (const m of this.waiting) node.port.postMessage(m);
    this.waiting = [];
  }

  tell(m: Message) {
    if (this.node) this.node.port.postMessage(m);
    else this.waiting.push(m);
  }

  /** Sends the sound to a channel of the mixer. */
  into(input: AudioNode) {
    this.out.disconnect();
    this.out.connect(input);
  }

  place({ room, echo }: Place, bpm: number) {
    const { currentTime } = this.ac;
    this.room.gain.setTargetAtTime(room, currentTime, 0.05);
    this.echo.gain.setTargetAtTime(echo, currentTime, 0.05);
    this.delay.delayTime.setTargetAtTime(Math.min(3, (ECHO_TIME * 15) / bpm), currentTime, 0.05);
  }

  /** One mouth of a choir as an instrument that a song can play by itself. It is the same one every time, so it takes its room on the device only once. */
  instrument(choir: Kind, mouth: number): Promise<string> {
    const key = `${choir.id}/${mouth}`;
    let job = this.made.get(key);
    if (!job) {
      job = record(choir, mouth);
      job.catch(() => this.made.delete(key));
      this.made.set(key, job);
    }
    return job;
  }

  close() {
    this.closed = true;
    this.node?.port.postMessage("close");
    this.out.disconnect();
  }
}

async function record(choir: Kind, mouth: number): Promise<string> {
  const low = LOW - BELOW + choir.up, high = LOW + SPAN + choir.up, half = Math.floor(APART / 2);
  const zones = Array.from({ length: Math.ceil((high - low + 1) / APART) }, (_, i) => low + half + i * APART);
  // A note that is played faster still has to last a whole breath.
  const size = Math.ceil((BREATH * 2 ** (half / 12) + RELEASE + 0.1) * RATE), data = new Float32Array(size * zones.length);
  await Promise.all(zones.map(async (n, i) => {
    const off = new OfflineAudioContext(1, size, RATE);
    const node = await choirNode(off, { choir, seed: n * 8 + mouth, notes: [{ at: 0, to: Infinity, n, x: mouth / (MOUTHS.length - 1), v: 1, slide: 0 }] });
    node.connect(off.destination);
    data.set((await off.startRendering()).getChannelData(0), i * size);
  }));
  return keepSound({ name: `${choir.name} ${MOUTHS[mouth]}`, from: "ghost-choir", rate: RATE, data, zones, release: RELEASE });
}
