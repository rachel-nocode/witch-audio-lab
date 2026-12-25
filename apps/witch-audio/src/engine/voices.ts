// Teaches Strudel's engine to play the rendered sounds, and swaps two of its heavy
// synth voices for ones built from the browser's own oscillators.
import {
  applyFM, getADSRValues, getAudioContext, getFrequencyFromValue, getParamADSR, getPitchEnvelope, getSound,
  getVibratoOscillator, registerSound, registerSynthSounds, registerZZFXSounds,
} from "superdough";
import { INSTRUMENTS } from "../sound/tones.ts";
import { backwards, peek } from "../sound/bank.ts";
import { ownSound } from "../brain/own.ts";
import { allSoundNames, needFor, ringsOut } from "../sound/names.ts";

type Value = Record<string, any>;

/** Runs once the source stops, then lets every node of the voice go. */
function cleanup(source: AudioScheduledSourceNode, nodes: AudioNode[], done: () => void) {
  source.onended = () => {
    source.onended = null;
    source.disconnect();
    for (const n of nodes) n.disconnect();
    done();
  };
}

function playRendered(t: number, value: Value, onended: () => void) {
  const ac = getAudioContext();
  const name = String(value.s).toLowerCase();
  const pitched = INSTRUMENTS[name];
  const hz = pitched ? getFrequencyFromValue(value, 60) : 0;
  const midi = pitched ? 69 + 12 * Math.log2(hz / 440) : undefined;
  const need = needFor(name, Number(value.n ?? 0), midi);
  const sound = need && peek(need);
  if (!sound || value.speed === 0) return undefined;

  const speed = Number(value.speed ?? 1);
  const src = ac.createBufferSource();
  src.buffer = speed < 0 ? backwards(sound.buffer) : sound.buffer;
  let rate = Math.abs(speed), zone = 0;
  const { zones = [] } = sound;
  // Pitched sounds follow the note; drums and textures can be tuned with .note() too.
  if (need.kind === "tone" && pitched.lo !== pitched.hi) rate *= 2 ** (((midi as number) - need.midi) / 12);
  else if (zones.length) {
    const wanted = 69 + 12 * Math.log2(getFrequencyFromValue(value, 60) / 440), away = zones.map((z) => Math.abs(z - wanted));
    zone = away.indexOf(Math.min(...away));
    rate *= 2 ** ((wanted - zones[zone]) / 12);
  }
  else if (value.note !== undefined && need.kind !== "tone") rate *= getFrequencyFromValue(value) / 65.406; // c2 plays a sample at its own pitch, as in Strudel
  src.playbackRate.value = rate;

  const begin = Number(value.begin ?? 0);
  const length = sound.buffer.duration / (zones.length || 1);
  const natural = (length * (Number(value.end ?? 1) - begin)) / rate;
  const looping = sound.loop || value.loop;
  if (looping) src.loop = true;
  const [a, d, s, r] = getADSRValues([value.attack, value.decay, value.sustain, value.release], "linear", need.kind !== "tone" ? [0.001, 0.001, 1, sound.release ?? 0.01] : [0.003, 0.001, 1, 0.14]);
  const hold = ringsOut(name, value) ? natural : looping ? value.duration : Math.min(value.duration, natural);
  const env = ac.createGain();
  getParamADSR(env.gain, a, d, s, r, 0, 1, t, t + hold, "linear");
  getPitchEnvelope(src.detune, value, t, t + hold);
  const vib = getVibratoOscillator(src.detune, value, t);
  src.connect(env);
  // Textures start at a different spot each time, so a repeat never sounds like one.
  // `landing` plays the last part of a sound, so a reversed cymbal ends right on the beat.
  const offset = value.landing ? Math.max(0, length - value.duration * rate) : looping && begin === 0 ? ((t * 7.31) % 1) * length : begin * length;
  // The notes of an instrument lie one after the other, and none may run into the next.
  const last = zones.length ? (length - offset) / rate : Infinity;
  src.start(t, zone * length + offset);
  src.stop(t + Math.min(last, hold + r + 0.02));
  cleanup(src, [env], () => {
    vib?.stop();
    onended();
  });
  return { node: env, nodes: { source: [src] }, stop: (end: number) => src.stop(end) };
}

/** Detuned saws from native oscillators: half to the left, half to the right. */
function supersaw(t: number, value: Value, onended: () => void) {
  const ac = getAudioContext();
  const { duration, n, unison = 5, spread = 0.6 } = value;
  const range = value.detune ?? n ?? 0.18;
  const voices = Math.max(1, Math.min(7, Math.round(unison)));
  const [a, d, s, r] = getADSRValues([value.attack, value.decay, value.sustain, value.release], "linear", [0.001, 0.05, 0.6, 0.01]);
  const end = t + duration + r + 0.02;
  const hz = getFrequencyFromValue(value);
  const env = ac.createGain();
  getParamADSR(env.gain, a, d, s, r, 0, 0.36 / Math.sqrt(voices), t, t + duration, "linear");
  const sides = [-1, 1].map((x) => {
    const p = ac.createStereoPanner();
    p.pan.value = voices > 1 ? x * spread : 0;
    p.connect(env);
    return p;
  });
  const pitch = new ConstantSourceNode(ac, { offset: 0 });
  getPitchEnvelope(pitch.offset, value, t, t + duration);
  const vib = getVibratoOscillator(pitch.offset, value, t);
  const oscs = Array.from({ length: voices }, (_, i) => {
    const o = ac.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = hz;
    o.detune.value = voices > 1 ? ((i / (voices - 1) - 0.5) * range + ((i % 2) - 0.5) * 0.013) * 100 : 0;
    pitch.connect(o.detune);
    o.connect(sides[i % 2]);
    // Starting each saw a little early, while still silent, gives every one its own phase.
    o.start(Math.max(ac.currentTime, t - 0.004 - ((i * 0.618034) % 1) * 0.02));
    o.stop(end);
    return o;
  });
  pitch.start(t);
  pitch.stop(end);
  cleanup(pitch, [...oscs, ...sides, env], () => {
    vib?.stop();
    onended();
  });
  return { node: env, nodes: { source: oscs }, stop: (when: number) => { oscs.forEach((o) => o.stop(when)); pitch.stop(when); } };
}

const pulseWaves = new WeakMap<BaseAudioContext, Map<number, PeriodicWave>>();
function pulseWave(ac: BaseAudioContext, width: number) {
  let waves = pulseWaves.get(ac);
  if (!waves) pulseWaves.set(ac, (waves = new Map()));
  const key = Math.round(width * 64);
  let wave = waves.get(key);
  if (!wave) {
    const real = new Float32Array(512);
    const imag = new Float32Array(512);
    for (let k = 1; k < 512; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * (key / 64));
    waves.set(key, (wave = ac.createPeriodicWave(real, imag, { disableNormalization: true })));
  }
  return wave;
}

function pulse(t: number, value: Value, onended: () => void) {
  const ac = getAudioContext();
  const { duration, pw = 0.5 } = value;
  const [a, d, s, r] = getADSRValues([value.attack, value.decay, value.sustain, value.release], "linear", [0.001, 0.05, 0.6, 0.01]);
  const end = t + duration + r + 0.02;
  const o = ac.createOscillator();
  o.setPeriodicWave(pulseWave(ac, Math.max(0.03, Math.min(0.97, pw))));
  o.frequency.value = getFrequencyFromValue(value);
  getPitchEnvelope(o.detune, value, t, t + duration);
  const vib = getVibratoOscillator(o.detune, value, t);
  const fm = applyFM(o.frequency, value, t);
  const env = ac.createGain();
  getParamADSR(env.gain, a, d, s, r, 0, 0.3, t, t + duration, "linear");
  o.connect(env);
  o.start(t);
  o.stop(end);
  cleanup(o, [env], () => {
    vib?.stop();
    fm.stop(ac.currentTime);
    onended();
  });
  return { node: env, nodes: { source: [o], ...fm.nodes }, stop: (when: number) => o.stop(when) };
}

type Trigger = Parameters<typeof registerSound>[1];
type Handle = Awaited<ReturnType<Trigger>>;

interface Sounding {
  /** Every voice leaves through a gate of its own, so letting go of it never disturbs its envelope. */
  gate: GainNode;
  orbit: number;
  /** Which layer of its track plays it. */
  part: number;
  from: number;
  /** How long the note is held. Drums ring out by themselves, so they are not held at all. */
  until: number;
  /** When its source was told to stop. */
  stop?: number;
  handle?: Handle;
}
const sounding = new Set<Sounding>();

function stopSource({ handle, stop }: Sounding) {
  try {
    if (stop !== undefined) handle?.stop?.(stop);
  } catch {
    // The voice had already ended.
  }
}

interface Which {
  /** One mixer channel instead of all. */
  orbit?: number;
  /** Only this layer and the ones after it. */
  part?: number;
  /** From this time on, and only voices that began earlier and are held for `lasting` seconds after it. */
  at?: number;
  lasting?: number;
}

/** Fades and stops what sounds, now or at a given time. Returns false when there was nothing to stop. */
export function silence(fade = 0.05, { orbit, part = 0, at, lasting = 0 }: Which = {}): boolean {
  const ac = getAudioContext(), from = Math.max(at ?? 0, ac.currentTime);
  let any = false;
  for (const v of sounding) {
    const { context } = v.gate;
    // Voices of a file that was given up halfway never end by themselves.
    if (context !== ac && context instanceof OfflineAudioContext) sounding.delete(v);
    if (context === ac && (orbit ?? v.orbit) === v.orbit && v.part >= part && (at === undefined || (v.from < at - 1e-4 && v.until - at > lasting))) {
      any = true;
      v.gate.gain.setTargetAtTime(0, from, fade / 5);
      v.until = from;
      v.stop = from + fade;
      stopSource(v);
    }
  }
  return any;
}

/** Remembers a voice for as long as it sounds. */
const tracked = (play: Trigger): Trigger => async (t, value, onended, cps) => {
  const gate = getAudioContext().createGain();
  const voice: Sounding = { gate, orbit: Number(value.orbit ?? 1), part: Number(value.part ?? 0), from: t, until: ringsOut(String(value.s), value) ? t : t + value.duration };
  // It counts from here on, although its sound may take a moment to get ready.
  sounding.add(voice);
  try {
    const handle = await play(t, value, () => {
      sounding.delete(voice);
      onended();
    }, cps);
    if (handle) {
      handle.node.connect(gate);
      voice.handle = { ...handle, node: gate };
      // It may have been told to stop in the meantime.
      stopSource(voice);
    }
    return voice.handle;
  } finally {
    if (!voice.handle) sounding.delete(voice);
  }
};

const gated = new WeakSet<Trigger>();

/** Puts gates behind a sound before it plays for the first time, also when someone's code has brought it from the web. */
export function gate(name: string) {
  // Recorded sounds can come at any time, so they only get known here.
  if (ownSound(name) && !getSound(name)) registerSound(name, playRendered, { type: "sample" });
  const sound = getSound(name);
  if (!sound || gated.has(sound.onTrigger)) return;
  const play = tracked(sound.onTrigger);
  gated.add(play);
  registerSound(name, play, sound.data);
}

let done = false;
export function registerVoices() {
  if (done) return;
  done = true;
  registerSynthSounds();
  registerZZFXSounds();
  const swept = getSound("pulse");
  // A moving pulse width still needs Strudel's own voice.
  const anyPulse: Trigger = (t, v, end, cps) => (v.pwrate != null || v.pwsweep != null ? swept?.onTrigger(t, v, end, cps) : pulse(t, v, end));
  registerSound("supersaw", supersaw, { type: "synth" });
  registerSound("pulse", anyPulse, { type: "synth" });
  for (const name of allSoundNames()) registerSound(name, playRendered, { type: "sample" });
}
