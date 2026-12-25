import assert from "node:assert/strict";
import { test } from "node:test";
import { PARTS, findLink, stepsIn } from "../src/link.ts";
import { midiOf, stepOf } from "../src/scale.ts";
import { ARCS, energyAt, keyShift, pickNext, planBlend } from "../src/set.ts";
import type { Arc, SetSong } from "../src/set.ts";
import { soundId } from "../src/sounds.ts";

const song = (id: string, bpm: number, energy = 0.5, key = 0): SetSong => ({ id, bpm, energy, key });

test("every sixteenth is played once, however the time is cut", () => {
  const bars = [{ start: 1, dur: 2, cycle: 4 }, { start: 3, dur: 1.9, cycle: 5 }], swing = 0.2;
  const whole = stepsIn({ from: 1, to: 4.9, bars, swing });
  assert.equal(whole.length, 32);
  const cuts = Array.from({ length: 40 }, (_, i) => 1 + i * 0.0975), pieces = cuts.flatMap((from, i) => stepsIn({ from, to: cuts[i + 1] ?? 4.9, bars, swing }));
  assert.deepEqual(pieces, whole);
  assert.ok(Math.abs(whole[1].t - (1 + 1.2 * 0.125)) < 1e-9);
});

test("two songs always end up in keys that fit, at most two semitones away", () => {
  for (let from = 0; from < 12; from++) for (let to = 0; to < 12; to++) {
    const shift = keyShift(from, to);
    assert.ok(Math.abs(shift) <= 2);
    assert.ok([0, 5, 7].includes((to + shift - from + 24) % 12));
  }
  assert.equal(keyShift(3, 3), 0);
});

test("a mix keeps a kick going and never mixes harmonies", () => {
  const { kind, bars } = planBlend(song("a", 124), song("b", 128));
  assert.equal(kind, "mix");
  assert.equal(bars.length, 16);
  for (const { owner } of bars) {
    assert.ok(owner.kick);
    assert.equal(new Set([owner.bass, owner.keys, owner.air, owner.lead].filter(Boolean)).size, 1);
  }
  assert.ok(PARTS.every((p) => bars[15].owner[p] === "to"));
});

test("a far tempo is reached while no drums play", () => {
  const { kind, bars } = planBlend(song("a", 74), song("b", 134));
  assert.equal(kind, "break");
  bars.forEach(({ bpm, owner }, i) => {
    if (i && bpm !== bars[i - 1].bpm) assert.ok(!owner.kick && !owner.clap && !owner.hats && !owner.perc);
  });
});

test("the tempo glides one way and arrives", () => {
  for (const [a, b] of [[124, 128], [134, 70], [120, 120]]) {
    const { bars } = planBlend(song("a", a), song("b", b), 8), way = Math.sign(b - a);
    bars.forEach(({ bpm }, i) => assert.ok((bpm - (bars[i - 1]?.bpm ?? a)) * way >= 0));
    assert.equal(bars[7].bpm, b);
  }
});

test("blends come in whole phrases", () => {
  assert.deepEqual([1, 6, 9, 32].map((n) => planBlend(song("a", 120), song("b", 121), n).bars.length), [4, 8, 8, 32]);
});

test("the next song follows the energy, and nothing repeats before all were played", () => {
  const pool = [song("low", 122, 0.1), song("mid", 124, 0.5), song("high", 126, 0.9)];
  assert.equal(pickNext(pool, pool[1], 0.95)?.id, "high");
  assert.equal(pickNext(pool, pool[1], 0.95, ["high", "mid"])?.id, "low");
  assert.equal(pickNext(pool, pool[1], 0.95, ["low", "high", "mid"])?.id, "low");
  assert.equal(pickNext([pool[0]], pool[0], 0.5), undefined);
});

test("every arc stays within range", () => {
  for (const arc of Object.keys(ARCS) as Arc[]) for (let x = -0.5; x <= 1.5; x += 0.05) {
    const e = energyAt(arc, x);
    assert.ok(e >= 0 && e <= 1, `${arc} at ${x}: ${e}`);
  }
});

test("a recording keeps its id, and another one gets its own", () => {
  const a = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i / 9)), b = a.slice();
  assert.equal(soundId(a, 48000), soundId(b, 48000));
  b[1234] += 0.001;
  assert.notEqual(soundId(a, 48000), soundId(b, 48000));
  assert.notEqual(soundId(a, 48000), soundId(a, 44100));
  assert.match(soundId(a, 48000), /^[a-z0-9]{14}$/);
});

test("a plugin on its own finds no DAW", () => {
  const page = {} as Window & typeof globalThis;
  Object.assign(globalThis, { window: Object.assign(page, { parent: page }) });
  assert.equal(findLink(), null);
});

test("a melody in scale steps goes to midi notes and back", () => {
  const home = { steps: [0, 2, 3, 5, 7, 8, 10], root: 9, oct: 2 };
  assert.equal(midiOf(home, 0), 45);
  assert.equal(midiOf(home, 8, 1), 60);
  for (let midi = 20; midi < 100; midi++) {
    const { p, a } = stepOf(home, midi);
    assert.equal(midiOf(home, p, a), midi);
    assert.ok(Math.abs(a) <= 1);
  }
});
