import assert from "node:assert/strict";
import { test } from "node:test";
import { chordAt, classesOf, loopBars, notesBetween } from "../src/chords.ts";

const am = { bars: 2, bass: 9, notes: [57, 60, 64] }, f = { bars: 0.5, bass: 5, notes: [53, 57, 60] }, g = { bars: 1.5, bass: 7, notes: [55, 59, 62] };

test("the chord loop goes round, also before the start of the song", () => {
  assert.equal(loopBars([am, f, g]), 4);
  assert.deepEqual([0, 1.9, 2, 2.5, 4, 6, -1].map((bar) => chordAt([am, f, g], bar)), [am, am, f, g, am, f, g]);
  assert.equal(chordAt([], 3), undefined);
});

test("a chord has the same notes in every octave", () => {
  assert.deepEqual(classesOf(am), [0, 4, 9]);
  assert.deepEqual(notesBetween(classesOf(am), 57, 69), [57, 60, 64, 69]);
});
