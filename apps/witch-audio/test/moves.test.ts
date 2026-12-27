import assert from "node:assert/strict";
import { test } from "node:test";
import { compose } from "../src/brain/compose.ts";
import { actsIn, movesOf, pointAt, trace, withMove, withoutMoves } from "../src/brain/moves.ts";
import type { Act, DeskIn } from "../src/engine/console-types.ts";
import { actsOf, heardIn, load, loopOf, placeAt, planBar } from "../src/engine/conductor.ts";
import type { Move, Song, Tool } from "../src/types.ts";
import { SR, loud, play, tune } from "./desk-rig.ts";

const plain = compose(4, { style: "peak" }), bar = (n: number, section = 1) => ({ ...placeAt(plain, section), cycle: placeAt(plain, section).cycle + n, bar: n });
const roll: Tool = { fx: "roll", size: 2 }, river: Tool = { picture: "river" };
const move = (id: string, tool: Tool, from: number, to: number, path: number[] = []): Move => ({ id, tool, from, to, path });
const having = (...moves: Move[]): Song => withMove(plain, moves.map((m) => ({ section: plain.sections[1].id, move: m })));
const does = (acts: Act[], lane: Act["lane"]) => acts.filter((a) => a.lane === lane).map((a) => [a.from, a.does]);

test("a held pad is found again in its bars, and only there", () => {
  const song = having(move("a", roll, 12, 36)), on = { id: "a", fx: "roll", size: 2 };
  assert.deepEqual(does(actsIn(song, bar(0)), "fx"), [[0, null], [0.75, on]]);
  assert.deepEqual(does(actsIn(song, bar(1)), "fx"), [[0, on]]);
  assert.deepEqual(does(actsIn(song, bar(2)), "fx"), [[0, on], [0.25, null]]);
  assert.deepEqual([actsIn(song, bar(3)), actsIn(song, bar(0, 2))], [[], []]);
});

test("the move that was played last is heard, and the one below comes back without it", () => {
  const over = move("b", { fx: "crush", size: 1 }, 4, 8), song = having(move("a", roll, 0, 16), over);
  assert.deepEqual(does(actsIn(song, bar(0)), "fx").map(([at, d]) => [at, (d as { id: string }).id]), [[0, "a"], [0.25, "b"], [0.5, "a"]]);
  assert.deepEqual(does(actsIn(withoutMoves(song, "b"), bar(0)), "fx").length, 1);
  assert.deepEqual(withoutMoves(song), plain);
});

test("a path keeps where the finger rested and where it went", () => {
  const path: number[] = [];
  for (let t = 0; t <= 8; t += 0.125) trace(path, t, t < 6 ? 0.2 : 0.2 + (t - 6) * 0.3, 0.5);
  assert.ok(path.length < 36, `${path.length}`);
  for (const [t, x] of [[0, 0.2], [3, 0.2], [5.5, 0.2], [7, 0.5], [9, 0.8]]) assert.ok(Math.abs(pointAt(path, t)[0] - x) < 0.04, `${t}: ${pointAt(path, t)[0]}`);
  // Across the top of a round picture it does not run all the way back.
  const x = pointAt([0, 0.95, 1, 1, 0.05, 1], 0.5, true)[0];
  assert.ok(x > 0.99 || x < 0.01, `${x}`);
});

test("moves are listed once each, the latest first", () => {
  const [, a, b] = plain.sections, song = withMove(plain, [{ section: b.id, move: move("m2", river, 0, 9, [0, 0, 1]) }, { section: a.id, move: move("m1", roll, 8, 16) }, { section: b.id, move: move("m1", roll, 0, 4) }]);
  assert.deepEqual(movesOf(song).map(({ id, section, bar }) => [id, section, bar]), [["m2", 2, plain.sections[0].bars + a.bars], ["m1", 1, plain.sections[0].bars + 0.5]]);
});

test("a loop leaves out what was recorded", () => {
  const song = having(move("a", roll, 0, 16), move("b", { picture: "loom" }, 8, 16, [8, 1, 1])), loop = loopOf(song, 1, 4);
  assert.deepEqual(movesOf(loop), []);
  assert.deepEqual([loop.sections[1].bars, loop.sections[1].end], [4, "none"]);
  assert.deepEqual(loop, loopOf(plain, 1, 4));
});

test("a picture that changes the notes does so in its time, and the written notes stay", async () => {
  const song = having(move("a", { picture: "loom" }, 8, 16, [8, 1, 1])), plan = planBar(await load(song), bar(1)), first = planBar(await load(song), bar(0));
  assert.equal(heardIn(plan, 9, 0), plan.list);
  const heard = heardIn(first, 8, 0), early = (list: typeof heard) => list.filter(({ ev }) => ev.at < 0.5);
  assert.deepEqual(early(heard), early(first.list));
  assert.notDeepEqual(heard, first.list);
  assert.ok(actsOf(first, 10, 2).some((a) => a.lane === "picture" && a.from === 11 && a.does?.lean?.length === 8));
});

// ---- on the desk

const grid: DeskIn = { type: "grid", from: 0, frames: SR / 8 }, acts = (...list: Act[]): DeskIn => ({ type: "acts", list });
const press = { fx: "press", a: 0.2, b: 0.7 } as const;
const take = (...cues: DeskIn[]) => play(4, [...Array(5).fill(() => 0), tune], [grid, ...cues]);

test("what was recorded sounds the same as it did under the hand", () => {
  const cases: [string, DeskIn[], Act[]][] = [
    ["picture", [{ type: "touch", ...press, at: 1 }, { type: "touch", fx: null, at: 2 }], [{ from: 1, lane: "picture", does: { touch: press } }, { from: 2, lane: "picture", does: null }]],
    ["fx", [{ type: "perf", fx: "roll", on: true, frames: SR / 4, at: 1 }, { type: "perf", fx: "roll", on: false, frames: SR / 4, at: 2 }], [{ from: 1, lane: "fx", does: { id: "a", fx: "roll", size: 2 } }, { from: 2, lane: "fx", does: null }]],
    ["filter", [{ type: "xy", x: 0.1, y: 0.5, held: true, at: 1 }, { type: "xy", x: 0.5, y: 0, held: false, at: 2 }], [{ from: 1, lane: "filter", does: [0.1, 0.5] }, { from: 2, lane: "filter", does: null }]],
  ];
  const dry = take();
  for (const [name, live, list] of cases) {
    const x = take(...live), y = take(acts(...list));
    assert.ok(loud(x, 1.1, 2, dry) > -40, `${name} does nothing`);
    assert.ok(loud(x, 0, 4, y) < -90, `${name} is ${loud(x, 0, 4, y).toFixed(0)} dB off`);
  }
});

test("a move goes on over a bar line, and an empty list ends it", () => {
  const does = { id: "a", fx: "roll" as const, size: 2 }, one = take(acts({ from: 1, lane: "fx", does }, { from: 3, lane: "fx", does: null }));
  const two = take(acts({ from: 1, lane: "fx", does }), { ...acts({ from: 2, lane: "fx", does }), at: 2 }, { ...acts(), at: 3 });
  assert.ok(loud(one, 0, 4, two) < -90);
});

test("a real hand comes before a recorded one, which goes on after it", () => {
  const list = acts({ from: 0, lane: "picture", does: { touch: press, lean: [1, 1, 1, 1, 1, 0.1, 1, 1] } });
  const mixed = take(list, { type: "touch", fx: "chop", a: 0, b: 1, at: 1 }, { type: "touch", fx: null, at: 2 }), hand = take({ type: "touch", fx: "chop", a: 0, b: 1, at: 1 }), old = take(list);
  assert.ok(loud(mixed, 1.5, 2, hand) < loud(hand, 1.5, 2) - 40);
  // The effect starts anew there and remembers how loud the hand was, so it comes close but is not the very same.
  const off = loud(mixed, 3, 4, old) - loud(old, 3, 4);
  assert.ok(off < -15, `${off.toFixed(1)} dB`);
});
