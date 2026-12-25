// Keeps every rendered sound ready as an audio buffer and asks the worker for missing ones.
import { getSound } from "@repo/suite/sounds";
import type { Made, Need } from "./names.ts";
import BankWorker from "./bank.worker.ts?worker&inline";
import type { BankDone, BankJob } from "./bank.worker.ts";
import type { Take } from "./tones.ts";

export interface Sound {
  buffer: AudioBuffer;
  loop: boolean;
  /** Only for an instrument from a plugin, see sounds.ts of the suite. */
  zones?: number[];
  release?: number;
}

const keyOf = (n: Need) => (n.kind === "own" ? n.id : n.kind === "hit" ? `${n.kit}/${n.name}/${n.index}` : `${n.name}@${n.midi}`);

const ready = new Map<string, Sound>();
const reversed = new WeakMap<AudioBuffer, AudioBuffer>();
const waiting = new Map<string, Promise<Sound>>();
const inbox = new Map<number, (d: BankDone) => void>();
let workers: Worker[] = [];
let turn = 0;
let nextId = 1;

function worker() {
  // Two workers fill a new song's sounds quickly without crowding out the audio thread.
  if (!workers.length) {
    workers = [0, 1].map(() => {
      const w = new BankWorker();
      w.onmessage = (e: MessageEvent<BankDone>) => {
        inbox.get(e.data.id)?.(e.data);
        inbox.delete(e.data.id);
      };
      return w;
    });
  }
  return workers[turn++ % workers.length];
}

let sampleRateHint = 48000;
/** Sounds are rendered at the speed of the audio hardware, which avoids resampling later. */
export function setBankRate(sr: number) {
  sampleRateHint = sr;
}

/** Has a sound made by one of the workers. */
const made = (need: Made) => new Promise<Take>((resolve) => {
  const id = nextId++;
  inbox.set(id, resolve);
  worker().postMessage({ id, sr: sampleRateHint, ...need } satisfies BankJob);
});

type Taken = Take & Pick<Sound, "zones" | "release">;

/** Gets a recorded sound from the shared store. Songs can come from another device that has other sounds, so a missing one is silent. */
async function recorded(id: string): Promise<Taken> {
  const sound = await getSound(id).catch(() => undefined);
  return { ch: [sound?.data.length ? sound.data : new Float32Array(1)], sr: sound?.rate ?? sampleRateHint, loop: false, zones: sound?.zones, release: sound?.release };
}

export function load(need: Need): Promise<Sound> {
  const key = keyOf(need);
  const have = ready.get(key);
  if (have) return Promise.resolve(have);
  let job = waiting.get(key);
  if (!job) {
    const taken: Promise<Taken> = need.kind === "own" ? recorded(need.id) : made(need);
    job = taken.then(({ ch, sr, loop, zones, release }) => {
      const buffer = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: sr });
      ch.forEach((c, i) => buffer.copyToChannel(c, i));
      const sound: Sound = { buffer, loop, zones, release };
      ready.set(key, sound);
      waiting.delete(key);
      return sound;
    });
    waiting.set(key, job);
  }
  return job;
}

export const loadAll = (needs: Need[]) => Promise.all(needs.map(load));

/** The buffer if it is ready. Otherwise starts rendering it and returns nothing for now. */
export function peek(need: Need): Sound | undefined {
  const s = ready.get(keyOf(need));
  if (!s) void load(need);
  return s;
}

/** True when all of them are ready. The others are rendered now. */
export const areReady = (needs: Need[]) => needs.map(peek).every(Boolean);

export function backwards(buffer: AudioBuffer): AudioBuffer {
  let r = reversed.get(buffer);
  if (!r) {
    r = new AudioBuffer({ length: buffer.length, numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate });
    for (let c = 0; c < buffer.numberOfChannels; c++) r.copyToChannel(buffer.getChannelData(c).slice().reverse(), c);
    reversed.set(buffer, r);
  }
  return r;
}
