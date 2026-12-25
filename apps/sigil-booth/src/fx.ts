// Four performance effects per deck, all following the deck's tempo.
//
//   ECHO   a half-beat echo whose repeats keep ringing after you let go
//   WASH   a big reverb, also with a tail, for washing a track out
//   FLANGE a jet sweep that takes one bar to rise and fall
//   CRUSH  lo-fi grit: fewer samples and fewer levels
//
// Echo and wash are "sends": the dry track stays, the effect is added on top.
// Flange and crush are "inserts": the track crossfades into the effect.
// Every on/off is a short ramp, so pads never click.

export const FX_NAMES = ["echo", "wash", "flange", "crush"] as const;
export type FxName = (typeof FX_NAMES)[number];

const RAMP = 0.012; // seconds, time constant for on/off
const DEFAULT_BPM = 120;

function impulse(
  ctx: BaseAudioContext,
  seconds: number,
  decay: number,
): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++)
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

export class DeckFx {
  readonly input: GainNode;
  readonly output: GainNode;
  /** 0..1, how strong every effect on this deck is */
  amount = 0.7;
  private on: Record<FxName, boolean> = {
    echo: false,
    wash: false,
    flange: false,
    crush: false,
  };
  private ctx: BaseAudioContext;
  private dry: GainNode;
  private sends: Record<"echo" | "wash", GainNode>;
  private inserts: Record<"flange" | "crush", GainNode>;
  private echoDelay: DelayNode;
  private echoFeedback: GainNode;
  private lfo: OscillatorNode;
  private crusher: AudioWorkletNode;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dry = ctx.createGain();
    this.input.connect(this.dry).connect(this.output);

    // ECHO: send -> delay with filtered feedback -> out
    const echoSend = ctx.createGain();
    echoSend.gain.value = 0;
    this.echoDelay = ctx.createDelay(4);
    this.echoFeedback = ctx.createGain();
    this.echoFeedback.gain.value = 0.55;
    const echoTone = ctx.createBiquadFilter();
    echoTone.type = "bandpass";
    echoTone.frequency.value = 1400;
    echoTone.Q.value = 0.5;
    this.input.connect(echoSend).connect(this.echoDelay).connect(echoTone);
    echoTone.connect(this.echoFeedback).connect(this.echoDelay);
    echoTone.connect(this.output);

    // WASH: send -> high-pass (keeps the kick clean) -> reverb -> out
    const washSend = ctx.createGain();
    washSend.gain.value = 0;
    const washHp = ctx.createBiquadFilter();
    washHp.type = "highpass";
    washHp.frequency.value = 280;
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, 3.2, 2.6);
    const washOut = ctx.createGain();
    washOut.gain.value = 0.9;
    this.input
      .connect(washSend)
      .connect(washHp)
      .connect(verb)
      .connect(washOut)
      .connect(this.output);
    this.sends = { echo: echoSend, wash: washSend };

    // FLANGE: short delay swept by a slow LFO, fed back on itself, mixed with the track
    const flangeMix = ctx.createGain();
    flangeMix.gain.value = 0;
    const flangeDelay = ctx.createDelay(0.02);
    flangeDelay.delayTime.value = 0.004;
    const flangeFb = ctx.createGain();
    flangeFb.gain.value = 0.7;
    this.lfo = ctx.createOscillator();
    this.lfo.type = "triangle";
    const depth = ctx.createGain();
    depth.gain.value = 0.0032;
    this.lfo.connect(depth).connect(flangeDelay.delayTime);
    this.lfo.start();
    const flangeSum = ctx.createGain();
    flangeSum.gain.value = 0.5;
    this.input.connect(flangeSum);
    this.input.connect(flangeDelay).connect(flangeSum);
    flangeDelay.connect(flangeFb).connect(flangeDelay);
    flangeSum.connect(flangeMix).connect(this.output);

    // CRUSH: worklet bitcrusher, mixed with the track
    const crushMix = ctx.createGain();
    crushMix.gain.value = 0;
    this.crusher = new AudioWorkletNode(ctx, "crusher", {
      outputChannelCount: [2],
    });
    const crushTrim = ctx.createGain();
    crushTrim.gain.value = 0.8;
    this.input
      .connect(this.crusher)
      .connect(crushTrim)
      .connect(crushMix)
      .connect(this.output);
    this.inserts = { flange: flangeMix, crush: crushMix };

    this.setBpm(null);
  }

  close(): void {
    this.lfo.stop();
    this.input.disconnect();
    this.output.disconnect();
  }

  isOn(name: FxName): boolean {
    return this.on[name];
  }

  set(name: FxName, on: boolean): void {
    this.on[name] = on;
    this.apply();
  }

  setAmount(v: number): void {
    this.amount = Math.min(1, Math.max(0, v));
    this.apply();
  }

  /** Follow the deck's tempo: echo every half beat, flange sweeps once per bar. */
  setBpm(bpm: number | null): void {
    const beat = 60 / (bpm && bpm > 30 ? bpm : DEFAULT_BPM);
    const t = this.ctx.currentTime;
    this.echoDelay.delayTime.setTargetAtTime(beat / 2, t, 0.05);
    this.lfo.frequency.setTargetAtTime(1 / (beat * 4), t, 0.05);
  }

  private apply(): void {
    const t = this.ctx.currentTime;
    const a = this.amount;
    const ramp = (p: AudioParam, v: number) => {
      p.cancelScheduledValues(t);
      p.setTargetAtTime(v, t, RAMP);
    };
    ramp(this.sends.echo.gain, this.on.echo ? 0.25 + 0.55 * a : 0);
    ramp(this.echoFeedback.gain, 0.35 + 0.3 * a);
    ramp(this.sends.wash.gain, this.on.wash ? 0.3 + 0.7 * a : 0);
    ramp(this.crusher.parameters.get("hold")!, Math.round(2 + a * 14));
    ramp(this.crusher.parameters.get("bits")!, 9 - a * 5);
    // inserts share one crossfade so the track never doubles up in level
    const ins = (["flange", "crush"] as const).filter((n) => this.on[n]);
    const wet = ins.length ? 0.35 + 0.65 * a : 0;
    for (const n of ["flange", "crush"] as const)
      ramp(this.inserts[n].gain, this.on[n] ? wet / ins.length : 0);
    ramp(this.dry.gain, 1 - wet);
  }
}
