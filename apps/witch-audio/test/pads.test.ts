import assert from "node:assert/strict";
import { test } from "node:test";
import { compose } from "../src/brain/compose.ts";
import { SCALES } from "../src/brain/theory.ts";
import { CHOPS, CORDS } from "../src/engine/touches.ts";
import { PADS, cords, wheelNote } from "../src/pictures/pads.ts";
import type { Around, Pad } from "../src/pictures/pads.ts";
import { GENRES, TRACKS } from "../src/types.ts";

const pads: [name: string, pad: Pad][] = Object.entries(PADS);
/** Songs of all kinds, each at every chord that it has. */
const places: Around[] = GENRES.flatMap((genre) => [3, 44].map((seed) => compose(seed, { genre }))).flatMap((song) => [{ song }, ...song.chords.map((chord) => ({ song, chord }))]);
const STEPS = Array.from({ length: 21 }, (_, k) => k / 20);
const every = (check: (name: string, pad: Pad, x: number, y: number, now: Around) => void) => {
  for (const [name, pad] of pads) for (const now of places) for (const x of STEPS) for (const y of STEPS) check(name, pad, x, y, now);
};

test("a finger anywhere on any picture gives the sound something it can use, and says what", () => {
  every((name, pad, x, y, now) => {
    const { touch, lean, vary, says } = pad.play(x, y, now), at = `${name} at ${x}, ${y}`;
    assert.ok(touch || lean || vary, `${at} does nothing`);
    if (touch) {
      const { a, b, notes } = touch;
      assert.ok(Number.isFinite(a) && Number.isFinite(b) && b >= 0, `${at}: ${a}, ${b}`);
      if (touch.fx === "strum") assert.ok(Number.isInteger(b) && b < CORDS && notes?.length === CORDS, `${at}: string ${b}`);
      else assert.ok(b <= 1, `${at}: ${b}`);
      if (touch.fx === "chop") assert.ok(CHOPS[a], `${at}: chop ${a}`);
    }
    // Some parts step back, but never all of them.
    if (lean) assert.ok(lean.length === TRACKS.length && lean.every((g) => g >= 0 && g <= 1.25) && Math.max(...lean) >= 1, `${at}: ${lean}`);
    for (const word of says) assert.ok(word && word.length <= 14 && !/NaN|undefined|Infinity/.test(word), `${at} says "${word}"`);
  });
});

test("both directions of every picture do something, and different pictures do different things", () => {
  const does = (pad: Pad, x: number, y: number) => { const { says, ...play } = pad.play(x, y, places[1]); return JSON.stringify(play); };
  for (const [name, pad] of pads) {
    // On the wheel, a whole turn ends where it began.
    assert.notEqual(does(pad, 0, 0.9), does(pad, pad.round ? 0.5 : 1, 0.9), `${name}: ${pad.names[0]}`);
    assert.notEqual(does(pad, 0.1, 0), does(pad, 0.1, 1), `${name}: ${pad.names[1]}`);
  }
  assert.equal(new Set(pads.map(([, pad]) => does(pad, 0.1, 0.9))).size, pads.length);
});

test("a finger that picks a part finds one that the song has", () => {
  every((name, pad, x, y, now) => {
    const { vary, lean } = pad.play(x, y, now), has = (k: number) => { const { layers, code } = now.song.tracks[TRACKS[k]]; return layers.length > 0 || !!code; };
    if (vary?.way === "fill") assert.ok(has(TRACKS.indexOf(vary.track)), `${name}: ${vary.track}`);
    if (name === "columns" && y > 0) assert.ok(has(lean!.indexOf(Math.max(...lean!))), `${name} at ${x}`);
  });
});

test("the wheel plays every note of the scale, and no other", () => {
  for (const now of places) {
    const { root, scale } = now.song, found = new Set(Array.from({ length: 120 }, (_, k) => wheelNote(k / 120, now)));
    assert.deepEqual([...found].sort((a, b) => a - b), [...new Set(SCALES[scale].steps.map((s) => (root + s) % 12))].sort((a, b) => a - b));
  }
});

test("the strings go up from the bass, with the notes of the chord", () => {
  for (const now of places) {
    const notes = cords(now), pcs = new Set([...(now.chord?.notes ?? [now.song.root, now.song.root + 7]), now.chord?.bass ?? now.song.root].map((n) => n % 12));
    assert.equal(notes.length, CORDS);
    notes.forEach((n, k) => assert.ok(pcs.has(n % 12) && n >= 36 && n < 96 && (!k || n > notes[k - 1]), notes.join(", ")));
  }
});

test("the middle leaves filters and rhythms as they are", () => {
  const [now] = places;
  assert.equal(PADS.weather.play(0.5, 0, now).touch?.a, 0.5);
  assert.deepEqual(PADS.board.play(0.5, 0.5, now).says[0], "As written");
  assert.deepEqual(PADS.loom.play(0.5, 0, now).vary, { way: "weave", shift: 0, swing: 0 });
});
