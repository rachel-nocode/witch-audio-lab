// MP3 files, from a finished recording or from one that is still being played.
import { NAME } from "../name.ts";
import Mp3Worker from "./mp3.worker.ts?worker&inline";
import type { Mp3In, Mp3Out } from "./mp3.worker.ts";

export interface Mp3Stream {
  add: (left: Float32Array, right: Float32Array) => void;
  end: () => Promise<Blob>;
  /** Gives up halfway. */
  drop: (why: unknown) => void;
}

export function mp3Stream(rate: number, title: string, onTaken?: (samples: number) => void): Mp3Stream {
  const worker = new Mp3Worker();
  const send = (m: Mp3In, move: Transferable[] = []) => worker.postMessage(m, move);
  send({ type: "start", rate, kbps: 224, title, artist: NAME });
  let drop: Mp3Stream["drop"] = () => {};
  const done = new Promise<Blob>((resolve, reject) => {
    drop = (why) => {
      worker.terminate();
      reject(why);
    };
    worker.onmessage = (e: MessageEvent<Mp3Out>) => {
      if (e.data.type === "taken") return onTaken?.(e.data.samples);
      worker.terminate();
      resolve(new Blob([e.data.bytes], { type: "audio/mpeg" }));
    };
    worker.onerror = (e) => drop(new Error(e.message || "The MP3 could not be written."));
  });
  return {
    drop,
    add: (left, right) => send({ type: "audio", left, right }, [left.buffer, right.buffer]),
    end: () => {
      send({ type: "end" });
      return done;
    },
  };
}

export function mp3Of(audio: AudioBuffer, title: string, progress: (x: number) => void, signal: AbortSignal): Promise<Blob> {
  const stream = mp3Stream(audio.sampleRate, title, (n) => progress(n / audio.length));
  signal.addEventListener("abort", () => stream.drop(signal.reason), { once: true });
  const [left, right] = [audio.getChannelData(0), audio.getChannelData(1)];
  const size = audio.sampleRate * 4;
  for (let at = 0; at < audio.length; at += size) stream.add(left.slice(at, at + size), right.slice(at, at + size));
  return stream.end();
}
