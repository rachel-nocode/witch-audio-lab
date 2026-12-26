import assert from "node:assert/strict";
import { test } from "node:test";
import { CHOIRS } from "../src/choirs.ts";
import { Choir } from "../src/voice.ts";
import type { Message, Setup } from "../src/voice.ts";

const RATE = 32000, BLOCK = 128;

/** Runs a choir and gives back one channel. */
function sing(seconds: number, setup: Partial<Setup> = {}, tell: (at: number) => Message[] = () => []): Float32Array {
  const choir = new Choir(RATE, { choir: CHOIRS[0]!, ...setup }), blocks = Math.ceil((seconds * RATE) / BLOCK), out = new Float32Array(blocks * BLOCK);
  for (let i = 0; i < blocks; i++) {
    for (const m of tell(i)) choir.tell(m);
    choir.fill(out.subarray(i * BLOCK, (i + 1) * BLOCK), new Float32Array(BLOCK), (i * BLOCK) / RATE);
  }
  return out;
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((n, v) => n + v * v, 0) / x.length);
const note = (n: number, x: number, more = {}) => ({ at: 0, to: 9, n, x, v: 1, slide: 0, ...more });
/** Strength of one frequency. */
function strength(x: Float32Array, hz: number): number {
  let re = 0, im = 0;
  x.forEach((v, i) => { re += v * Math.cos((2 * Math.PI * hz * i) / RATE); im += v * Math.sin((2 * Math.PI * hz * i) / RATE); });
  return Math.hypot(re, im) / x.length;
}

test("every choir sings all notes and mouths about equally loud", () => {
  for (const choir of CHOIRS) for (const x of [0, 0.5, 1]) for (const n of [43, 50, 62, 74]) {
    const level = 20 * Math.log10(rms(sing(1.5, { choir, notes: [note(n + choir.up, x)] }).subarray(RATE / 2)));
    assert.ok(level > -29 && level < -19, `${choir.id} ${n} ${x}: ${level.toFixed(1)} dB`);
  }
});

test("it sings the note that was asked for", () => {
  const steady = { ...CHOIRS[2]!, waver: 0, apart: 0, breath: 0 }, x = sing(2, { choir: steady, notes: [note(57, 0.5)] }).subarray(RATE);
  const around = [200, 210, 220, 230, 240].map((hz) => strength(x, hz));
  assert.equal(around.indexOf(Math.max(...around)), 2);
});

test("the mouths sound different", () => {
  const [oo, ee] = [0, 1].map((x) => sing(1.5, { notes: [note(50, x)] }).subarray(RATE / 2));
  const high = (y: Float32Array) => [13, 14, 15].reduce((sum, k) => sum + strength(y, 146.83 * k), 0) / rms(y);
  assert.ok(high(ee!) > 3 * high(oo!));
});

test("a planned note ends, and unplan ends all of them", () => {
  const tail = (x: Float32Array) => rms(x.subarray(-RATE / 4));
  assert.ok(tail(sing(3, { notes: [note(60, 0.5, { to: 0.5 })] })) < 1e-3);
  assert.ok(tail(sing(3, { notes: [note(60, 0.5)] }, (i) => (i === 100 ? [{ t: "unplan" }] : []))) < 1e-3);
});

test("the same setup sounds the same every time", () => assert.deepEqual(sing(0.3, { notes: [note(60, 0.3)] }), sing(0.3, { notes: [note(60, 0.3)] })));

test("many fingers stay within the limits", () => {
  const all = Array.from({ length: 60 }, (_, i): Message => ({ t: "sing", id: String(i), n: 50 + (i % 24), x: (i % 3) / 2, v: 0.8 }));
  const start = performance.now(), x = sing(2, {}, (i) => (i ? [] : all));
  assert.ok(x.every(Number.isFinite));
  console.log(`2 s of a full choir took ${Math.round(performance.now() - start)} ms`);
});
