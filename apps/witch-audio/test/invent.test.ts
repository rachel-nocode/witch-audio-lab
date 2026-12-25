import assert from "node:assert/strict";
import { test } from "node:test";
import { compose, refit } from "../src/brain/compose.ts";
import { Dice } from "../src/brain/dice.ts";
import { PROGRESSIONS, loopBars, readProgression } from "../src/brain/harmony.ts";
import { inventChords, inventForm, inventLine } from "../src/brain/invent.ts";
import { SCALES } from "../src/brain/theory.ts";
import { STYLES } from "../src/brain/styles.ts";
import { readWish } from "../src/brain/wish.ts";
import { styleInFull } from "../src/ui/words.ts";
import type { Song } from "../src/types.ts";

const SEEDS = Array.from({ length: 60 }, (_, i) => 1 + i * 4999);
const notesOf = (song: Song) => song.tracks.bass.layers.map((l) => [l.steps, l.notes.map((n) => [n.s, n.p])]);

test("invented chords start at home, last as long and never turn sour", () => {
  for (const scale of Object.keys(SCALES)) for (const text of Object.values(PROGRESSIONS)) for (const seed of SEEDS.slice(0, 20)) {
    const plans = readProgression(text), out = inventChords(plans, scale, new Dice(seed)), { steps } = SCALES[scale];
    assert.equal(out[0].deg, plans[0].deg);
    assert.equal(loopBars(out as never), loopBars(plans as never));
    out.forEach((p, i) => {
      assert.ok(p.bars >= 0.5 && p.bars % 0.5 === 0);
      if (p.deg !== plans[i].deg) assert.equal((steps[(p.deg + 4) % 7] - steps[p.deg] + 12) % 12, 7, `${scale} ${text}`);
    });
  }
});

test("an invented line keeps its first note, its order and its room", () => {
  const line = [{ s: 0, d: 3, c: "R" }, { s: 6, d: 1, c: "r" }, { s: 10, d: 2, c: "S" }, { s: 13, d: 1, c: "R" }];
  for (const seed of SEEDS) {
    const out = inventLine(line, 16, new Dice(seed), { soft: "r", roles: "OFS" });
    assert.equal(out[0].s, 0);
    out.forEach((n, i) => assert.ok(n.d >= 1 && n.s + n.d <= (out[i + 1]?.s ?? 16)));
  }
});

test("sections change length in whole phrases", () => {
  const { sections } = compose(3, { style: "peak", form: "club" });
  for (const seed of SEEDS) inventForm(sections, new Dice(seed)).forEach((s) => assert.ok(s.bars >= 8 && s.bars % 8 === 0));
});

test("new songs of one style hardly ever share a bass line", () => {
  for (const style of ["peak", "melodic", "detroit", "deep", "garage", "french"]) {
    const lines = new Set(SEEDS.map((seed) => JSON.stringify(notesOf(compose(seed, { style })))));
    assert.ok(lines.size > SEEDS.length * 0.9, `${style}: ${lines.size}`);
  }
});

test("a song from before keeps its own lines when a slider writes them again", () => {
  const { invented, ...old } = compose(42, { style: "deep" });
  const before = refit(old, {}), again = refit(before, {});
  assert.deepEqual(notesOf(again), notesOf(before));
  assert.equal(before.invented, undefined);
  assert.equal(invented, true);
});

test("the style and seed under a song bring it back", () => {
  const song = compose(5);
  for (const id of Object.keys(STYLES)) {
    const name = styleInFull(id), { wish, seed } = readWish(`${name}, seed 42`, song);
    assert.equal(seed, 42);
    assert.equal(wish.style, id, name);
  }
});
