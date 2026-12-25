import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cue, DeskIn, PerfFx, StemFx } from "../src/engine/console-types.ts";
import { SR, loud, play, tune } from "./desk-rig.ts";

const hold = (fx: PerfFx, from: number, to: number, seconds = 0.1): DeskIn[] => [true, false].map((on) => ({ type: "perf", fx, on, frames: seconds * SR, at: on ? from : to }));

test("messages for the same moment are followed in the order they were sent", () => {
  const filter = (value: number): DeskIn => ({ type: "filter", i: 0, value, glide: 0.01, at: 0.5 }), plain = play(1, tune);
  assert.ok(loud(play(1, tune, [filter(0), filter(0.5)]), 0.6, 1, plain) < -80);
  assert.ok(loud(play(1, tune, [filter(0.5), filter(0)]), 0.6, 1) < loud(plain, 0.6, 1) - 12);
});

test("a held pad changes the sound, and it is back as it was after letting go", () => {
  const plain = play(2, tune), level = loud(plain, 0.5, 1);
  for (const fx of ["roll", "reverse", "stop", "gate", "crush"] as const) {
    const held = play(2, tune, hold(fx, 0.5, 1));
    assert.ok(loud(held, 0, 0.49, plain) < level - 80, `${fx} starts too early`);
    assert.ok(loud(held, 0.65, 1, plain) > level - 25, `${fx} does nothing`);
    assert.ok(loud(held, 1.5, 2, plain) < level - 30, `${fx} leaves something behind`);
  }
});

test("Wash and Echo out hold the music back and ring on without it", () => {
  const short = (t: number) => (t < 1 ? tune(t) : 0), plain = play(2, short);
  assert.ok(loud(plain, 1.1, 1.6) < -90);
  for (const fx of ["wash", "echo"] as const) {
    const held = play(2, short, hold(fx, 0.5, 1, 0.25)), drop = loud(plain, 0.75, 1) - loud(held, 0.75, 1);
    assert.ok(drop > 1 && drop < 14, `${fx}: ${drop.toFixed(1)} dB quieter while held`);
    assert.ok(loud(held, 1.1, 1.6) > -50, `${fx} leaves no tail`);
  }
});

/** An effect on the first part, one second long and in pieces of an eighth of a second. */
const cue = (fx: StemFx, from = 0.5, to = 1): Cue => ({ i: 0, fx, from, to, piece: 0.125 });
const cues = (...list: Cue[]): DeskIn => ({ type: "cues", list });

test("a twist changes its own part for its time, and nothing else", () => {
  const plain = play(2, tune), other = play(2, [() => 0, tune]), level = loud(plain, 0.5, 1);
  for (const fx of ["roll", "reverse", "stop", "gate", "crush", "throw", "sweep", "gap"] as const) {
    const twisted = play(2, tune, [cues(cue(fx))]);
    assert.ok(twisted.every(Number.isFinite), `${fx} breaks the sound`);
    assert.ok(loud(twisted, 0, 0.49, plain) < level - 80, `${fx} starts too early`);
    assert.ok(loud(twisted, 0.65, 1, plain) > level - 25, `${fx} does nothing`);
    assert.ok(loud(twisted, 0.5, 1) < level + 4, `${fx} is too loud`);
    // An echo rings on. All others are gone at once.
    if (fx !== "throw") assert.ok(loud(twisted, 1.3, 2, plain) < level - 30, `${fx} leaves something behind`);
    assert.ok(loud(play(2, [() => 0, tune], [cues(cue(fx))]), 0, 2, other) < -80, `${fx} touches another part`);
  }
  assert.ok(loud(play(2, tune, [cues(cue("gap"))]), 0.55, 0.95) < level - 40, "a gap is silent");
});

test("a stutter repeats what sounded when it began", () => {
  const x = play(1.2, tune, [cues(cue("roll", 0.5, 1))]), at = (t: number) => Math.round(t * SR);
  let apart = 0;
  for (let n = at(0.65); n < at(0.73); n++) apart = Math.max(apart, Math.abs(x[n] - x[n + at(0.125)]));
  assert.ok(apart < 0.03, `${apart} apart`);
});

test("a stutter keeps its piece however long it lasts", () => {
  const x = play(9, (t) => (t < 0.7 ? tune(t) : 0), [cues(cue("roll", 0.5, 9))]), first = loud(x, 0.625, 1.625);
  const after = play(10, (t) => (t < 7 ? tune(t) : 0), [{ type: "room", tank: 0, level: 0 }, cues(cue("roll", 0.5, 9), cue("reverse", 9.02, 9.75))]);
  assert.ok(loud(after, 9.04, 9.14) < -60, "what sounded long ago comes back");
  for (const from of [5, 6, 7.5]) assert.ok(Math.abs(loud(x, from, from + 1) - first) < 1.5, `${loud(x, from, from + 1)} at ${from}, ${first} at first`);
});

test("a part that listens can turn around what came before the first twist", () => {
  const list = { ...cues(cue("reverse", 0.5, 0.625)), at: 0.5 }, heard = loud(play(1, tune, [{ type: "listen", i: 0 }, list]), 0.51, 0.61);
  assert.ok(heard > loud(play(1, tune), 0.38, 0.49) - 3, `${heard}`);
});

test("mute, fader and pan reach what a twist repeats", () => {
  for (const fx of ["roll", "reverse", "stop"] as const) {
    // Without the room, which rings on as it should.
    const dry: DeskIn[] = [{ type: "room", tank: 0, level: 0 }, { type: "listen", i: 0 }], list = [...dry, cues({ ...cue(fx, 0.5, 1.5), piece: fx === "stop" ? 1 : 0.125 })];
    const change = (m: { on?: boolean; gain?: number; pan?: number }, to = list) => loud(play(2, tune, [...to, { type: "stem", i: 0, ...m, at: 0.75 }]), 0.8, 1) - loud(play(2, tune, to), 0.8, 1);
    assert.ok(change({ on: false }) < -40, `${fx} plays on when muted: ${change({ on: false })}`);
    // The desk keeps low notes near the middle, with a twist or without.
    assert.ok(Math.abs(change({ pan: 1 }) - change({ pan: 1 }, dry)) < 4, `${fx} does not follow the pan: ${change({ pan: 1 })}`);
    assert.ok(Math.abs(change({ gain: 0.5 }) + 6) < 1, `${fx} does not follow the fader: ${change({ gain: 0.5 })}`);
  }
});

test("a bar can turn around in the slowest song", () => {
  // At 40 beats a minute a bar lasts six seconds.
  const slow: DeskIn = { type: "grid", from: 0, frames: (6 * SR) / 16 }, hum = (t: number) => (t < 6 ? 0.3 : 0.03) * Math.sin(2 * Math.PI * 220 * t);
  const x = play(12, hum, [slow, { type: "listen", i: 0 }, cues({ ...cue("reverse", 6, 12), piece: 6 })]), quiet = loud(play(12, hum), 11, 12);
  for (const from of [6.5, 8.7, 9.5, 11]) assert.ok(loud(x, from, from + 0.4) > quiet + 15, `${from}`);
});

test("a new start does not bring back what sounded before", () => {
  const before = (t: number) => (t < 0.55 ? tune(t) : 0);
  const again = (...first: DeskIn[]) => loud(play(1, before, [{ type: "listen", i: 0 }], false, { at: 0.56, list: [...first, cues(cue("reverse", 0.6, 0.9))] }), 0.65, 0.9);
  assert.ok(again() > -60);
  assert.ok(again({ type: "panic" }) < -90);
});

test("a list that comes again halfway does not start a twist anew, and one without it ends it", () => {
  const list = cues(cue("stop", 0.5, 1)), once = play(1.5, tune, [list]);
  assert.ok(loud(play(1.5, tune, [list, { ...cues(cue("stop", 0.5, 1)), at: 0.7 }]), 0, 1.5, once) < -80);
  const plain = play(1.5, tune);
  assert.ok(loud(play(1.5, tune, [list, { ...cues(), at: 0.7 }]), 0.8, 1.5, plain) < loud(plain, 0.8, 1.5) - 30);
});

test("a hand comes before the list, until it lets go", () => {
  const hand = (fx: StemFx, at: number, to = Infinity): DeskIn => ({ type: "hold", i: 0, fx, piece: 0.125, at, to });
  const plain = play(2, tune), held = play(2, tune, [{ type: "listen", i: 0 }, hand("gap", 0.5), hand("gap", 0.5, 1)]);
  assert.ok(loud(held, 0.55, 0.95) < loud(plain, 0.55, 0.95) - 40);
  assert.ok(loud(held, 1.2, 2, plain) < -60);
  const over = play(2, tune, [cues(cue("gap", 0.25, 1.25)), hand("crush", 0.5), hand("crush", 0.5, 1)]);
  assert.ok(loud(over, 0.6, 0.9) > loud(plain, 0.6, 0.9) - 6);
  assert.ok(loud(over, 1.05, 1.2) < loud(plain, 1.05, 1.2) - 25);
});

test("another size of a held echo changes how far its repeats are apart", () => {
  const click = (t: number) => (t > 0.5 && t < 0.52 ? 0.5 * Math.sin(2 * Math.PI * 900 * t) : 0), hand = (piece: number, at: number): DeskIn => ({ type: "hold", i: 0, fx: "throw", piece, at, to: Infinity });
  const x = play(3, click, [{ type: "room", tank: 0, level: 0 }, hand(0.375, 0.5), hand(0.125, 0.6)]);
  const beats = [1.25, 1.375, 1.5, 1.625].map((from) => loud(x, from, from + 0.06));
  assert.ok(beats.every((beat) => beat > -80), beats.join(", "));
});

test("the automatic level brings every song to one loudness", () => {
  const ends = [1, 2, 4].map((gain) => loud(play(40, (t) => gain * tune(t), [], true), 36, 40));
  for (const end of ends) assert.ok(Math.abs(end - ends[1]) < 0.7, ends.map((x) => x.toFixed(1)).join(", "));
});

test("what a hand holds back leaves the rest as loud as it was", () => {
  const kick = (t: number) => ((t * 2) % 1 < 0.2 ? 0.5 * Math.sin(2 * Math.PI * 90 * t) : 0), stem = (part: { on?: boolean; gain?: number }, at: number): DeskIn => ({ type: "stem", i: 0, ...part, at });
  const hands: Record<string, DeskIn[]> = {
    mute: [stem({ on: false }, 20), stem({ on: true }, 32)],
    fader: [stem({ gain: 0.1 }, 20), stem({ gain: 1 }, 32)],
    pad: [{ type: "xy", x: 0.8, y: 0, at: 20 }, { type: "xy", x: 0.5, y: 0, at: 32 }],
    picture: [{ type: "touch", fx: "press", a: 0.8, b: 0, at: 20 }, { type: "touch", fx: null, at: 32 }],
    parts: [{ type: "lean", gains: [0.1, 1, 1, 1, 1, 1, 1, 1], at: 20 }, { type: "lean", gains: null, at: 32 }],
  };
  for (const [name, cues] of Object.entries(hands)) {
    const out = play(36, [kick, tune], cues, true), at = [16, 21, 30, 33].map((from) => loud(out, from, from + 2)), say = `${name}: ${at.map((x) => x.toFixed(1)).join(", ")}`;
    assert.ok(at[1] < at[0] - 2, `${say} does nothing`);
    assert.ok(Math.abs(at[2] - at[1]) < 1, `${say} makes the rest swell`);
    assert.ok(Math.abs(at[3] - at[0]) < 1, `${say} is not as loud as before when all is back`);
  }
});
