import assert from "node:assert/strict";
import { test } from "node:test";
import { Gesture } from "../src/ui/gesture.ts";
import type { Wish } from "../src/ui/gesture.ts";

/** Places of a finger, each with its time in ms. In between it moves evenly, sixty times a second. */
function finger(...way: [x: number, y: number, ms: number][]): { wish: Wish; plays?: number } {
  const g = new Gesture(), last = way[way.length - 1];
  let ms = 0, [x, y] = way[0], plays: number | undefined;
  const note = (now: boolean) => { if (now) plays ??= ms; };
  for (let k = 1; k < way.length; k++) {
    const [x0, y0, from] = way[k - 1], [x1, y1, to] = way[k];
    for (; ms < to; ms += 16) {
      const p = (ms - from) / (to - from), nx = x0 + (x1 - x0) * p, ny = y0 + (y1 - y0) * p;
      // A phone says nothing while the finger rests. Then only time goes by.
      note(nx === x && ny === y ? g.wait(ms) : g.move(nx, ny, ms));
      [x, y] = [nx, ny];
    }
  }
  return { wish: g.end(...last), plays };
}

test("a tap stays a tap when it trembles or takes its time", () => {
  assert.equal(finger([0, 0, 0], [0, 0, 60]).wish, "tap");
  assert.equal(finger([0, 0, 0], [3, -4, 90]).wish, "tap");
  assert.equal(finger([0, 0, 0], [0, 0, 280]).wish, "tap");
  assert.equal(finger([0, 0, 0], [0, 0, 700]).wish, "play");
});

test("a quick move to the side is a flick, also after a short rest, and never plays before", () => {
  for (const side of [-1, 1]) {
    assert.deepEqual(finger([0, 0, 0], [90 * side, 8, 130]), { wish: "flick", plays: undefined });
    assert.deepEqual(finger([0, 0, 0], [160 * side, -30, 240]), { wish: "flick", plays: undefined });
    assert.equal(finger([0, 0, 0], [0, 0, 200], [120 * side, 5, 320]).wish, "flick");
  }
  assert.equal(finger([0, 0, 0], [24, 0, 80]).wish, "none", "too short for a flick");
});

test("a finger plays as soon as it is clear that it is no flick", () => {
  const starts = { up: finger([0, 0, 0], [4, -80, 300]), slowly: finger([0, 0, 0], [50, 0, 600]), resting: finger([0, 0, 0], [0, 0, 600]), far: finger([0, 0, 0], [200, 0, 500]) };
  for (const [name, { wish, plays = Infinity }] of Object.entries(starts)) {
    assert.equal(wish, "play", name);
    assert.ok(plays < { up: 60, slowly: 130, resting: 200, far: 280 }[name]!, `${name} starts after ${plays} ms`);
  }
});

test("who has played for a while can leave fast without changing the picture", () => {
  assert.equal(finger([0, 0, 0], [60, -40, 900], [220, -50, 1010]).wish, "play");
});
