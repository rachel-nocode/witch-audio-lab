/// <reference lib="webworker" />
// Renders sounds off the main thread, so making a kit never stutters the music or the picture.
import { KITS, ONE_SHOTS } from "./drums.ts";
import { INSTRUMENTS } from "./tones.ts";
import type { Take } from "./tones.ts";
import type { Made } from "./names.ts";

export type BankJob = { id: number; sr: number } & Made;
export type BankDone = { id: number } & Take;

function make(job: BankJob): Take {
  if (job.kind === "tone") return INSTRUMENTS[job.name].make(job.sr, job.midi);
  const voices = job.kit ? KITS[job.kit][job.name] : ONE_SHOTS[job.name];
  return { sr: job.sr, ch: voices[job.index](job.sr), loop: false };
}

self.onmessage = (e: MessageEvent<BankJob>) => {
  const job = e.data;
  let take: Take;
  try {
    take = make(job);
  } catch (e) {
    // The song waits for all its sounds, so a phone without memory for this one gets silence instead of no music.
    console.error(e);
    take = { sr: job.sr, ch: [new Float32Array(1)], loop: false };
  }
  const done: BankDone = { id: job.id, ...take };
  self.postMessage(done, take.ch.map((c) => c.buffer));
};
