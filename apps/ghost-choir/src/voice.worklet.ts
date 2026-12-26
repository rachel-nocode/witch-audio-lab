/// <reference path="../../witch-audio/src/engine/worklet-env.d.ts" />
// The choir on the audio thread.
import { Choir } from "./voice.ts";
import type { Message, Setup } from "./voice.ts";

registerProcessor("ghost-choir", class extends AudioWorkletProcessor {
  private readonly choir: Choir;
  private open = true;

  constructor(options: { processorOptions?: unknown }) {
    super(options);
    this.choir = new Choir(sampleRate, options.processorOptions as Setup);
    this.port.onmessage = ({ data }: MessageEvent<Message | "close">) => {
      if (data === "close") this.open = false;
      else this.choir.tell(data);
    };
  }

  process(_: Float32Array[][], [out]: Float32Array[][]): boolean {
    const left = out![0]!;
    this.choir.fill(left, out![1] ?? left, currentTime);
    return this.open;
  }
});
