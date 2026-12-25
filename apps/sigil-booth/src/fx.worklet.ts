// Audio thread: the "crush" effect. Holds each sample for a few frames
// (lower sample rate) and rounds it to fewer levels (lower bit depth).

declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

class Crusher extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "hold", defaultValue: 6, minValue: 1, maxValue: 64 },
      { name: "bits", defaultValue: 6, minValue: 2, maxValue: 16 },
    ];
  }

  private held = [0, 0];
  private count = 0;

  process(
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    params: Record<string, Float32Array>,
  ): boolean {
    const input = inputs[0];
    const output = outputs[0];
    if (!output) return true;
    const hold = Math.max(1, Math.round(params.hold![0]!));
    const steps = Math.pow(2, params.bits![0]! - 1);
    for (let c = 0; c < output.length; c++) {
      const src = input?.[c] ?? input?.[0];
      const dst = output[c]!;
      if (!src) {
        dst.fill(0);
        continue;
      }
      let count = this.count;
      let held = this.held[c] ?? 0;
      for (let i = 0; i < dst.length; i++) {
        if (count === 0) held = Math.round(src[i]! * steps) / steps;
        dst[i] = held;
        count = (count + 1) % hold;
      }
      this.held[c] = held;
      if (c === output.length - 1) this.count = count;
    }
    return true;
  }
}

registerProcessor("crusher", Crusher);
