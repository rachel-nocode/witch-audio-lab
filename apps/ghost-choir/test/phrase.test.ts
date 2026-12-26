import assert from "node:assert/strict";
import { test } from "node:test";
import { BREATH, LOW, SPAN, compose, grab, hear, justSung, lengthOf, mouthAt, placeOf, reach, under, write } from "../src/phrase.ts";
import type { Sung } from "../src/phrase.ts";

// A minor: Am for two bars, F for one, G for one.
const song = { bpm: 120, root: 9, steps: [0, 2, 3, 5, 7, 8, 10], chords: [{ bars: 2, bass: 9, notes: [57, 60, 64] }, { bars: 1, bass: 5, notes: [53, 57, 60] }, { bars: 1, bass: 7, notes: [55, 59, 62] }] };
const sung = (midi: number, s: number, d: number, more: Partial<Sung> = {}): Sung => ({ s, d, ...placeOf(song, midi), v: 0.8, mouth: 0, slide: 0, ...more });

test("fingers find the notes of the chord, or all of the key", () => {
  assert.deepEqual(reach(song, 0, false, 57, 69), [57, 60, 64, 69]);
  assert.deepEqual(reach(song, 2, false, 57, 69), [57, 60, 65, 69]);
  assert.deepEqual(reach(song, 0, true, 57, 69), [57, 59, 60, 62, 64, 65, 67, 69]);
  assert.ok(reach({ ...song, chords: [] }, 0, false).length);
});

test("a finger on the border between two notes does not flutter", () => {
  assert.equal(grab([60, 64], 62.2), 64);
  assert.equal(grab([60, 64], 62.2, 60), 60);
  assert.equal(grab([60, 64], 63, 60), 64);
  assert.equal(grab([59, 62], 60, 60), 59);
});

test("the voices under a finger are notes of the chord", () => {
  assert.deepEqual(under(song, 0, 69, 3), [60, 52]);
  assert.deepEqual(under(song, 0, 69, 1), []);
  assert.ok(under(song, 0, LOW, 3).length < 2);
});

test("a held note moves along when the chords of the song change", () => {
  const notes = [sung(60, 0, 8), sung(60, 48, 8), sung(60, 48, 8, { free: true })];
  assert.deepEqual(hear(song, notes).map((n) => [n.s, n.midi]), [[0, 60], [48, 59], [48, 60]]);
});

test("long notes take a breath, and end with the phrase", () => {
  const heard = hear(song, [sung(57, 0, 100, { slide: -1, born: 64 })]);
  assert.deepEqual(heard.map((n) => [n.s, n.d, n.slide, n.born]), [[0, 32, -1, 64], [32, 32, 0, 96]]);
  for (const bpm of [40, 70, 174]) for (const n of hear({ ...song, bpm }, [sung(57, 0, 64)])) assert.ok((n.d * 15) / bpm <= BREATH);
});

test("a note is not heard twice in the round it was sung in", () => {
  assert.deepEqual([63, 64, 127, 128].map((step) => justSung({ born: 64 }, step, 64)), [false, true, true, false]);
  assert.equal(justSung({}, 5, 64), false);
});

test("singing over a note replaces it", () => {
  const notes = [sung(60, 0, 16), sung(64, 0, 16), sung(60, 32, 8)];
  assert.deepEqual(write(notes, sung(60, 8, 16)).map((n) => n.s), [0, 32, 8]);
});

test("the phrase goes round with the chords", () => {
  assert.equal(lengthOf(song), 64);
  assert.equal(lengthOf({ ...song, chords: [{ bars: 1, bass: 0, notes: [60] }] }), 64);
  assert.equal(lengthOf({ ...song, chords: [{ bars: 1.5, bass: 0, notes: [60] }] }) % 16, 0);
  assert.equal(lengthOf({ ...song, chords: [] }), 64);
});

test("the mouth goes from oo over ah to ee", () => assert.deepEqual([-1, 0, 0.2, 0.5, 0.8, 1].map(mouthAt), [0, 0, 0, 1, 2, 2]));

test("a new phrase fits its chords and the stage", () => {
  const songs = [song, { ...song, chords: [{ bars: 8, bass: 9, notes: [57, 60, 64, 67, 71] }] }, { ...song, chords: [{ bars: 0.5, bass: 0, notes: [48, 55] }] }];
  for (const s of songs) for (let i = 0; i < 60; i++) {
    const notes = compose(s), steps = lengthOf(s);
    assert.ok(notes.length > 3);
    assert.ok(notes.every((n) => n.s >= 0 && n.d >= 1 && n.s + n.d <= steps && Number.isInteger(n.s) && Number.isInteger(n.d)));
    // Nothing has to move to fit.
    for (const n of hear(s, notes)) {
      assert.ok(reach(s, n.s / 16, false, 0, 127).includes(n.midi));
      assert.ok(n.midi >= LOW - 2 && n.midi <= LOW + SPAN);
    }
  }
});
