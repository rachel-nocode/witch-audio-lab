import assert from "node:assert/strict";
import { test } from "node:test";
import { TWISTS, TWIST_FX } from "@repo/suite/twists";
import { at, held, listed, moved, painted, resized, sizeName } from "../src/phrase.ts";
import { shapeAt } from "../src/shape.ts";

const brush = { fx: "stutter", size: 1 } as const;

test("a tap paints a useful length, a drag as far as it goes, in both directions", () => {
  assert.deepEqual(painted("hats", brush, 9, 9.5, 64), { part: "hats", ...brush, s: 8, d: 4 });
  assert.deepEqual(painted("hats", brush, 9, 21, 64), { part: "hats", ...brush, s: 8, d: 14 });
  assert.deepEqual(painted("hats", brush, 21, 9, 64), painted("hats", brush, 9, 21, 64));
  for (const [a, b] of [[63.5, 63.9], [-5, -4], [50, 90], [70, 71]]) {
    const { s, d } = painted("hats", { fx: "sweep", size: 1 }, a!, b!, 64);
    assert.ok(s >= 0 && d > 0 && s + d <= 64, `${a} ${b}: ${s} ${d}`);
  }
});

test("a held move lands where it was in the phrase", () => {
  assert.deepEqual(held(64 * 3 + 12, 64 * 3 + 16, 64), { s: 12, d: 4 });
  assert.deepEqual(held(60, 70, 64), { s: 60, d: 4 });
  assert.deepEqual(held(60, 200, 64), { s: 0, d: 64 });
});

test("twists move and stay inside the phrase", () => {
  const t = painted("bass", brush, 8, 8, 64);
  assert.deepEqual([moved(t, 5, 64).s, moved(t, -50, 64).s, moved(t, 90, 64).s], [14, 0, 60]);
  assert.equal(at([t], "bass", 11), t);
  assert.equal(at([t], "bass", 12), undefined);
  assert.deepEqual(resized({ bars: 4, change: 0, list: [t, { ...t, s: 40 }] }, 2).list, [t]);
});

test("words", () => {
  assert.deepEqual([0.5, 1, 2, 3, 4, 8, 16, 32].map(sizeName), ["1/32", "1/16", "1/8", "3/16", "1/4", "1/2", "1 bar", "2 bars"]);
  assert.deepEqual([listed([]), listed(["hats"]), listed(["hats", "keys", "lead"])], ["", "hats", "hats, keys and lead"]);
});

test("every twist has a picture at every size", () => {
  for (const fx of TWIST_FX) for (let size = 0; size < TWISTS[fx].sizes.length; size++) for (let x = 0; x < 16; x += 0.25) {
    const y = shapeAt(fx, size, x, 16);
    assert.ok(y >= 0 && y <= 1.001, `${fx} ${size} ${x}: ${y}`);
  }
});
