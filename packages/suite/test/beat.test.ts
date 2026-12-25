import assert from "node:assert/strict";
import { test } from "node:test";
import {
  countedFor,
  lag,
  nextBar,
  onBeat,
  songBeat,
  speedFor,
} from "../src/beat.ts";

const bars = [
  { start: 10, dur: 2, cycle: 4 },
  { start: 12, dur: 2, cycle: 5 },
];

test("half and double tempo count as the same beat", () => {
  assert.equal(countedFor(87, 174), 174);
  assert.equal(countedFor(174, 90), 87);
  assert.equal(countedFor(124, 128), 124);
});

test("a track that is off the beat is pulled onto it and stays there", () => {
  const grid = { bpm: 125, first: 0.13 };
  let pos = 5.31;
  for (let i = 0; i < 800; i++) {
    const beat = i * 0.1; // 120 beats per minute
    pos += 0.05 * speedFor(120, grid, lag(grid, pos, beat));
  }
  assert.ok(Math.abs(lag(grid, pos, 80)) < 0.01);
});

test("a deck starts on a bar line of the song and on a beat of its own", () => {
  assert.equal(songBeat(bars, 13), 22);
  assert.equal(songBeat(bars, 15), null);
  assert.equal(nextBar(bars, 11), 12);
  assert.equal(nextBar(bars, 13), 14);
  assert.equal(nextBar(bars, 13.98), 16);
  assert.equal(nextBar([], 1), null);
  const grid = { bpm: 120, first: 0.2 };
  assert.equal(onBeat(grid, 0), 0.2);
  assert.ok(Math.abs(onBeat(grid, 3.1) - 3.2) < 1e-9);
});
