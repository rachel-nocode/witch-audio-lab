import assert from "node:assert/strict";
import { test } from "node:test";
import type { DeskIn } from "../src/engine/console-types.ts";
import type { TouchFx } from "../src/engine/touches.ts";
import { SR, loud, play, tune } from "./desk-rig.ts";
import type { Sound } from "./desk-rig.ts";

/** A place on the picture for each effect where it is easy to hear. */
const WAYS: Record<TouchFx, [a: number, b: number]> = {
  press: [0.8, 0.5], repeats: [3, 0.8], loop: [1, 0.3], slice: [4, 0.4], glitch: [1, 1], tape: [0.5, 0.3], melt: [0.7, 0.6], chop: [2, 1], build: [1, 0.6], steps: [1, 0.8],
  band: [0.3, 0.7], crush: [0.4, 0.6], phase: [0.5, 1], flange: [0.5, 1], spin: [4, 1], far: [0.5, 0.8], ice: [12, 1], tune: [48, 0.7], strum: [0.5, 3],
  vault: [5, 0.8], prism: [1, 0.8], hole: [3, 0.8], climb: [7, 0.7], smash: [1, 0.8], tide: [4, 0.8],
};
const EFFECTS = Object.keys(WAYS) as TouchFx[], NOTES = [41, 48, 53, 56, 60, 65, 68, 72];
/** At 120 beats a minute a sixteenth lasts an eighth of a second. */
const grid: DeskIn = { type: "grid", from: 0, frames: SR / 8 };
const down = (at: number, fx: TouchFx, [a, b] = WAYS[fx]): DeskIn => ({ type: "touch", fx, a, b, notes: NOTES, at });
const up = (at: number): DeskIn => ({ type: "touch", fx: null, at });
/** Some effects only take what has a note. So this comes from the keys, and not from the drums. */
const keys = (sound: Sound) => [...Array<Sound>(5).fill(() => 0), sound];
const take = (seconds: number, sound: Sound, ...cues: DeskIn[]) => play(seconds, keys(sound), [grid, ...cues]);
const hum = (hz: number) => (t: number) => 0.3 * Math.sin(2 * Math.PI * hz * t);

/** How much of one frequency there is between two times, in dB. */
function pitch(x: Float32Array, hz: number, from: number, to: number) {
  let re = 0, im = 0;
  const first = Math.round(from * SR), n = Math.round((to - from) * SR);
  for (let k = 0; k < n; k++) {
    const w = x[first + k] * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / n)), turn = (2 * Math.PI * hz * k) / SR;
    re += w * Math.cos(turn);
    im += w * Math.sin(turn);
  }
  return 20 * Math.log10((4 * Math.hypot(re, im)) / n + 1e-9);
}
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

test("every effect starts under the finger, stays about as loud as the song, and is gone some time after", () => {
  const plain = take(8, tune), level = loud(plain, 1, 2);
  for (const fx of EFFECTS) {
    const x = take(8, tune, down(1, fx), up(2)), louder = loud(x, 1.1, 2) - loud(plain, 1.1, 2);
    assert.ok(x.every(Number.isFinite), `${fx} breaks the sound`);
    assert.ok(loud(x, 0, 0.99, plain) < level - 80, `${fx} starts too early`);
    assert.ok(loud(x, 1.1, 2, plain) > level - 20, `${fx} does nothing`);
    assert.ok(louder > -15 && louder < 6, `${fx} changes the loudness by ${louder.toFixed(1)} dB`);
    assert.ok(loud(x, 7, 8, plain) < level - 60, `${fx} leaves something behind`);
  }
});

test("a finger comes and goes without a click", () => {
  const soft = (t: number) => [55, 110, 220, 277.2, 329.6].reduce((sum, hz, k) => sum + 0.09 * Math.sin(2 * Math.PI * hz * t + k), 0);
  // What is left far above all that the chord has, as a peak in dB. A crackle is there, and also the noise of the build up.
  const crackle = (x: Float32Array) => {
    const y = Float32Array.from(x), c = 1 - Math.exp((-2 * Math.PI * 7000) / SR);
    for (let pole = 0; pole < 8; pole++) { let s = y[0]; for (let n = 0; n < y.length; n++) { s += c * (y[n] - s); y[n] -= s; } }
    return 20 * Math.log10(y.subarray(SR / 2).reduce((most, v) => Math.max(most, Math.abs(v)), 1e-9));
  };
  for (const fx of EFFECTS) {
    const most = crackle(take(2.5, soft, down(1.013, fx), up(1.77)));
    assert.ok(most < (fx === "build" ? -45 : -55), `${fx}: ${most.toFixed(0)} dB`);
  }
});

test("a loop repeats exactly, in time with the song", () => {
  const x = take(2.2, tune, down(1, "loop", [1, 0]), up(2.1));
  let apart = 0;
  for (let n = 1.3 * SR; n < 1.9 * SR; n++) apart = Math.max(apart, Math.abs(x[n] - x[n + SR / 8]));
  assert.ok(apart < 0.001, `${apart} apart`);
});

test("a chop opens on the beat and closes in between", () => {
  const x = take(4, hum(220), down(1, "chop", [0, 1]));
  for (const beat of [2, 2.5, 3]) assert.ok(loud(x, beat + 0.02, beat + 0.15) > loud(x, beat + 0.26, beat + 0.48) + 40, `at ${beat}`);
});

test("a chain ends in its gate: the hall is there while it is open, and gone in between", () => {
  const blip = (t: number) => (t < 1.2 ? tune(t) : 0), vault = take(3, blip, down(1, "vault", [0, 1]));
  for (const beat of [1.5, 2]) assert.ok(loud(vault, beat + 0.03, beat + 0.15) > loud(vault, beat + 0.32, beat + 0.48) + 25, `at ${beat}`);
  const smash = take(3, blip, down(1, "smash", [2, 1]));
  assert.ok(loud(smash, 1.03, 1.2) > loud(smash, 1.35, 1.5) + 25);
});

test("a hall that waits behind a shut gate is still heard when the gate opens again", () => {
  // The finger leaves while the gate is shut. It opens again half a second later, when only the hall is left.
  const x = take(3, (t) => (t < 1.2 ? tune(t) : 0), down(1, "vault", [0, 1]), up(1.35));
  assert.ok(loud(x, 1.52, 1.65) > -50, `${loud(x, 1.52, 1.65).toFixed(0)} dB`);
});

test("every pass round the climb is higher than the one before", () => {
  const x = take(3, (t) => (t > 1.05 && t < 1.3 ? hum(500)(t) : 0), down(1, "climb", [12, 1]));
  // A pass takes three sixteenths, 0.375 s.
  for (const [pass, hz] of [[1, 1000], [2, 2000]]) assert.ok(pitch(x, hz, 1.05 + pass * 0.375, 1.3 + pass * 0.375) > pitch(x, hz / 2, 1.05 + pass * 0.375, 1.3 + pass * 0.375) + 10, `pass ${pass}`);
});

test("the tide swells up to the beat", () => {
  const x = take(4, tune, down(1, "tide", [8, 1]));
  assert.ok(loud(x, 2.85, 2.98) > loud(x, 2.4, 2.6) + 3);
});

test("strings and the tuned echo ring at the note that they show", () => {
  const string = take(3, hum(3000), down(1, "strum", [0.8, 4])), tuned = take(3, tune, down(1, "tune", [47, 1]));
  for (const [name, x, note] of [["string", string, NOTES[4]], ["tuned echo", tuned, 47]] as const) {
    const [under, there, above] = [note - 1, note, note + 1].map((n) => pitch(x, hertz(n), 1.2, 2.4));
    assert.ok(there > Math.max(under, above) + 10, `${name}: ${there.toFixed(0)} dB, next to it ${under.toFixed(0)} and ${above.toFixed(0)}`);
  }
});

test("strings and a frozen chord go on when all else is muted", () => {
  const until = (end: number) => (t: number) => (t < end ? tune(t) : 0), string = (end: number) => loud(take(9, until(end), down(8, "strum", [0.8, 4])), 8.1, 9);
  assert.ok(string(3) > string(7.9) - 3, `${string(3).toFixed(1)} dB after a pause, ${string(7.9).toFixed(1)} without`);
  const frozen = take(8, until(2), down(1.5, "ice", [0, 1]));
  assert.ok(loud(frozen, 7, 8) > loud(frozen, 2.5, 3.5) - 4, `${loud(frozen, 7, 8).toFixed(1)} dB at the end`);
});

test("another effect takes over from the one before", () => {
  const only = take(3, tune, down(1, "press")), both = take(3, tune, down(0.5, "chop"), down(1, "press"));
  assert.ok(loud(both, 1.5, 3, only) < loud(only, 1.5, 3) - 60);
});

test("parts that are held back come back as they were", () => {
  const two = [tune, hum(110)], lean = (at: number, gains: number[] | null): DeskIn => ({ type: "lean", gains, at });
  const x = play(3, two, [lean(1, [0, 1, 1, 1, 1, 1, 1, 1]), lean(2, null)]), plain = play(3, two), other = play(3, [() => 0, hum(110)]);
  assert.ok(loud(x, 0, 0.99, plain) < -80 && loud(x, 1.2, 1.9, other) < -80 && loud(x, 2.3, 3, plain) < -80);
});

test("a new start lets go of everything", () => {
  const cues: DeskIn[] = [down(0.5, "band"), { type: "lean", gains: [1, 1, 1, 1, 1, 0.1, 1, 1], at: 0.5 }], plain = take(2, tune);
  const x = play(2, keys(tune), [grid, ...cues], false, { at: 1, list: [{ type: "panic" }] });
  assert.ok(loud(x, 0.6, 0.9) < loud(plain, 0.6, 0.9) - 10);
  assert.ok(loud(x, 1.3, 2, plain) < -60);
});

test("no effect brings back what sounded before a new start", () => {
  const before = (t: number) => (t < 1 ? tune(t) : 0);
  const again = (fx: TouchFx, ...first: DeskIn[]) => loud(play(2, keys(before), [grid], false, { at: 1.1, list: [...first, down(1.2, fx)] }), 1.3, 2);
  for (const fx of ["slice", "ice", "tide"] as const) {
    assert.ok(again(fx) > -60, `${fx} has nothing to bring back`);
    assert.ok(again(fx, { type: "panic" }) < -90, `${fx} brings it back`);
  }
});
