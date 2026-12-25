import assert from "node:assert/strict";
import { test } from "node:test";
import { midiHz } from "../src/sound/dsp.ts";
import { INSTRUMENTS } from "../src/sound/tones.ts";

/** How far a sound is from a frequency, in cents, read from how much its phase turns in a hundredth of a second. */
function cents(sound: Float32Array, sr: number, hz: number) {
  const size = Math.round(sr * 0.2), step = Math.round(sr * 0.01);
  const phase = (from: number) => {
    let re = 0, im = 0;
    for (let i = from; i < from + size; i++) {
      const level = sound[i] * (1 - Math.cos((2 * Math.PI * (i - from)) / size)), turn = (2 * Math.PI * hz * i) / sr;
      re += level * Math.cos(turn);
      im -= level * Math.sin(turn);
    }
    return Math.atan2(im, re) / (2 * Math.PI);
  };
  const turned = phase(1000 + step) - phase(1000);
  return 1200 * Math.log2(1 + ((turned - Math.round(turned)) * sr) / (step * hz));
}

const energy = (sound: Float32Array) => sound.reduce((sum, x) => sum + x * x, 0);

test("struck, plucked and sung sounds are in tune and in the middle over their whole range", () => {
  for (const [name, { lo, hi, step, make }] of Object.entries(INSTRUMENTS)) {
    // Noises have no pitch, and a pad that repeats without a seam is a whole ensemble around its note.
    if (lo === hi || make(44100, lo).loop) continue;
    for (let midi = lo; midi <= hi; midi += step) {
      const { sr, ch } = make(44100, midi);
      const off = cents(ch[0], sr, midiHz(midi)), lean = 10 * Math.log10(energy(ch[0]) / energy(ch[ch.length - 1]));
      assert.ok(Math.abs(off) < 10, `${name} at note ${midi} is ${off.toFixed(1)} cents off`);
      assert.ok(Math.abs(lean) < 1, `${name} at note ${midi} leans ${lean.toFixed(1)} dB to one side`);
    }
  }
});
