// Plays one voice alone in a typical pattern and measures how loud it is.
// Runs in a browser, driven by levels.mjs. Not part of the app.
import * as dough from "superdough";
import { layerCode } from "../src/brain/code.ts";
import { compose } from "../src/brain/compose.ts";
import { makeLayer } from "../src/brain/parts.ts";
import { Dice } from "../src/brain/dice.ts";
import { beat } from "../src/brain/rhythm.ts";
import { VOICES, isSlow } from "../src/brain/voices.ts";
import { needsIn } from "../src/engine/conductor.ts";
import { eventsIn, run } from "../src/engine/strudel.ts";
import { registerVoices } from "../src/engine/voices.ts";
import { loadAll, setBankRate } from "../src/sound/bank.ts";
import type { Layer, Note } from "../src/types.ts";

const SR = 44100;

/**
 * Where each kind of part belongs on its own: loudness in LUFS and, for drums, the peak in dB.
 * Drums are set halfway between the two, so a clicky kick does not end up louder than a round one.
 */
export function targetFor(id: string): { loud: number; peak?: number } {
  const v = VOICES[id];
  if (v.track === "kick") return { loud: -14.5, peak: -6 };
  if (v.track === "clap") return id.startsWith("rim") ? { loud: -30.5, peak: -9.5 } : { loud: -27.5, peak: -6.5 };
  if (v.track === "hats") {
    if (/^rd/.test(id)) return { loud: -28.5 };
    if (id === "crash") return { loud: -25.5 };
    if (/^oh|hisslong/.test(id)) return { loud: -28.5 };
    return { loud: /^shaker/.test(id) ? -34 : -32.5 };
  }
  if (v.track === "perc") return /^metal|^glitch|^zap|^drip|^blip/.test(id) ? { loud: -31.5, peak: -16.5 } : { loud: -28, peak: -15 };
  if (v.track === "bass") return { loud: /acid/.test(id) ? -18.5 : -17.5 };
  if (v.track === "keys") return { loud: isSlow(id) ? -21.5 : -20 };
  if (v.track === "lead") return { loud: -20.5 };
  return { loud: v.play === "bed" ? -34 : -29 };
}

function pattern(id: string): Partial<Layer> {
  const v = VOICES[id];
  if (v.play === "bed") return { steps: 64 };
  if (v.play === "chord") {
    const held = isSlow(id);
    return held ? { steps: 32 } : { notes: [0, 6, 8, 14].map((s): Note => ({ s, d: 3, p: 0, v: 0.8 })) };
  }
  if (v.play === "note") {
    const slow = isSlow(id);
    if (slow) return { steps: 32, notes: [{ s: 0, d: 32, p: 0, v: 0.8 }] };
    const line = v.track === "bass" ? [0, 0, 4, 0, 6, 0, 3, 0] : [0, 4, 7, 2, 6, 4, 3, 1];
    return { notes: line.map((p, i): Note => ({ s: i * 2, d: v.track === "bass" ? 1 : 2, p, v: 0.75 })) };
  }
  const beats: Record<string, string> = { kick: "9...9...9...9...", clap: "....9.......9...", hats: "4263426342634263", perc: "..6..6..6..6..6." };
  if (/^oh|hisslong|crash/.test(id)) return { hits: beat("..8...8...8...8.") };
  if (/^rd/.test(id)) return { hits: beat("7.5.7.5.7.5.7.5.") };
  return { hits: beat(beats[v.track]) };
}

/** Loudness weighting from the broadcast standard, as two filters. */
function loudness(audio: AudioBuffer, from: number): number {
  let sum = 0, n = 0;
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const x = audio.getChannelData(c);
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, d1 = 0, d2 = 0;
    for (let i = 0; i < x.length; i++) {
      const y = 1.5308412300498355 * x[i] - 2.6509799951536985 * a1 + 1.1690790799210682 * a2 + 1.6636551132560204 * b1 - 0.7125954280732254 * b2;
      a2 = a1; a1 = x[i]; b2 = b1; b1 = y;
      const z = y - 2 * c1 + c2 + 1.9891696736297957 * d1 - 0.9891990357870394 * d2;
      c2 = c1; c1 = y; d2 = d1; d1 = z;
      if (i >= from) { sum += z * z; if (!c) n++; }
    }
  }
  return -0.691 + 10 * Math.log10(sum / n + 1e-12);
}

export async function probe(id: string) {
  const song = compose(7, { style: "peak", bpm: 125, root: 5, scale: "minor", chords: "onefour" });
  song.swing = 0;
  song.style = "none"; // styles bring level changes of their own
  const v = VOICES[id];
  const layer = makeLayer(id, new Dice(1), { ...pattern(id), vary: [0.5, 0.5, 0.5] });
  song.tracks[v.track] = { ...song.tracks[v.track], layers: [layer] };
  const { tracks } = await run(`t: ${layerCode(song, v.track, layer)}`);
  const p = [...tracks.values()][0];
  const bar = 240 / song.bpm;
  const bars = 4;
  setBankRate(SR);
  const events = Array.from({ length: bars }, (_, c) => eventsIn(p, c, 1 / bar).map((e) => ({ ...e, t: (c + e.at) * bar }))).flat();
  await loadAll(needsIn(events));
  const off = new OfflineAudioContext(2, Math.ceil(SR * bar * bars), SR);
  (off as unknown as { close: () => void }).close = () => {};
  dough.setAudioContext(off);
  await dough.initAudio({ maxPolyphony: 1e4 });
  registerVoices();
  // Straight to the output: no desk, no room, no echo.
  const mute = new GainNode(off, { gain: 0 });
  const orbit = { connectToOutput: (n: AudioNode) => n.connect(off.destination), getDelay: () => mute, sendDelay: () => mute, getReverb: () => mute, sendReverb: () => mute, output: mute };
  dough.setSuperdoughAudioController({ getOrbit: () => orbit, duck: () => {}, reset: () => {} });
  for (const e of events) await dough.superdough({ ...e.value }, e.t + 0.005, e.len * bar, 1 / bar, 0);
  const audio = await off.startRendering();
  let peak = 0;
  for (let c = 0; c < 2; c++) for (const x of audio.getChannelData(c)) peak = Math.max(peak, Math.abs(x));
  const loud = loudness(audio, SR * bar);
  const db = 20 * Math.log10(peak + 1e-9);
  const target = targetFor(id);
  const byLoud = target.loud - loud;
  return { loud, peak: db, change: target.peak === undefined ? byLoud : (byLoud + target.peak - db) / 2 };
}
