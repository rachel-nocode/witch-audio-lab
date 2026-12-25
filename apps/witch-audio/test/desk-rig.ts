// Runs the mixing desk without a browser, for the tests of what it does to the sound.
import { INPUTS } from "../src/engine/console-types.ts";
import type { DeskIn } from "../src/engine/console-types.ts";

export const SR = 48000;
const BLOCK = 128;

interface Processor {
  port: { onmessage: (e: { data: DeskIn }) => void };
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
let Desk!: new (options: object) => Processor;

// The desk lives on the audio thread. These stand in for what it finds there.
const thread = Object.assign(globalThis, {
  sampleRate: SR,
  currentFrame: 0,
  currentTime: 0,
  AudioWorkletProcessor: class { port = { onmessage: null, postMessage() {} }; },
  registerProcessor: (_name: string, processor: typeof Desk) => { Desk = processor; },
});
await import("../src/engine/console.worklet.ts");

// Chance starts from the same place each time, so a test hears the same in every run.
let seed = 1;
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export type Sound = (t: number) => number;

/** Sends a sound through each of the first parts and returns the left side of what leaves the desk. The `late` list is only sent at its time. */
export function play(seconds: number, sounds: Sound | Sound[], cues: DeskIn[] = [], auto = false, late?: { at: number; list: DeskIn[] }): Float32Array {
  const desk = new Desk({ processorOptions: { auto, trim: 1 } }), parts = [sounds].flat(), dry = parts.map(() => new Float32Array(BLOCK));
  const out = new Float32Array(Math.ceil((seconds * SR) / BLOCK) * BLOCK), left = new Float32Array(BLOCK), right = new Float32Array(BLOCK);
  const inputs = Array.from({ length: INPUTS }, (_, i) => (dry[i] ? [dry[i], dry[i]] : []));
  thread.currentFrame = 0;
  seed = 1;
  for (const data of cues) desk.port.onmessage({ data });
  for (let f = 0; f < out.length; f += BLOCK) {
    thread.currentFrame = f;
    thread.currentTime = f / SR;
    if (late && f >= late.at * SR) for (const data of late.list.splice(0)) desk.port.onmessage({ data });
    parts.forEach((sound, i) => { for (let n = 0; n < BLOCK; n++) dry[i][n] = sound((f + n) / SR); });
    desk.process(inputs, [[left, right]]);
    out.set(left, f);
  }
  return out;
}

/** Four plucked notes a second, with a little hiss on top. */
export const tune = (t: number) => (1 - ((t * 4) % 1)) ** 2 * (0.3 * Math.sin(2 * Math.PI * 220 * t) + 0.05 * Math.sin(2 * Math.PI * 3150 * t));

/** Loudness in dB between two times, or of the difference to another take. */
export const loud = (x: Float32Array, from: number, to: number, less?: Float32Array) => {
  let sum = 0;
  for (let n = Math.round(from * SR); n < Math.round(to * SR); n++) sum += (x[n] - (less?.[n] ?? 0)) ** 2;
  return 10 * Math.log10(sum / ((to - from) * SR) + 1e-12);
};
