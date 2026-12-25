// Records what is being played, live moves included, straight into an MP3.
import { engine } from "../engine/engine.ts";
import { mp3Stream } from "./mp3.ts";
import type { Mp3Stream } from "./mp3.ts";

let stream: Mp3Stream | null = null;
let began = 0;

export const recorder = {
  get on() {
    return stream !== null;
  },
  /** Seconds since the take began. */
  get seconds() {
    return stream ? (performance.now() - began) / 1000 : 0;
  },
  start(title: string): boolean {
    const { desk, ac } = engine;
    if (stream || !desk || !ac) return false;
    const mine = (stream = mp3Stream(ac.sampleRate, title));
    began = performance.now();
    desk.onChunk = (left, right) => mine.add(left, right);
    desk.send({ type: "record", on: true });
    return true;
  },
  async stop(): Promise<Blob | null> {
    const { desk, ac } = engine, mine = stream;
    if (!mine || !desk) return null;
    stream = null;
    // A sleeping engine would not answer.
    await ac?.resume();
    desk.send({ type: "record", on: false });
    // The last piece is still on its way from the audio thread.
    await desk.synced();
    desk.onChunk = null;
    return mine.end();
  },
};
