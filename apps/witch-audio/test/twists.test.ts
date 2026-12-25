import assert from "node:assert/strict";
import { test } from "node:test";
import { TWISTS, addTwist, clash } from "@repo/suite/twists";
import type { Twist, Twists } from "@repo/suite/twists";
import { compose } from "../src/brain/compose.ts";
import { beatsOf, invent, roundOf, twistsIn } from "../src/brain/twists.ts";
import { readCode } from "../src/brain/parse.ts";
import { songCode } from "../src/brain/code.ts";
import { cuesOf, load, placeAt, planBar } from "../src/engine/conductor.ts";
import type { Song } from "../src/types.ts";

const stutter: Twist = { part: "hats", fx: "stutter", s: 60, d: 4, size: 2 };
const sweep: Twist = { part: "bass", fx: "sweep", s: 8, d: 24, size: 1 };
const song = (twists?: Partial<Twists>, style = "peak"): Song => ({ ...compose(4, { style }), twists: { bars: 4, list: [stutter, sweep], change: 0, ...twists } });

test("a new twist takes the place of those it touches on the same part", () => {
  const next = { ...stutter, s: 62, d: 2 };
  assert.deepEqual(addTwist([stutter, sweep], next), [sweep, next]);
  assert.deepEqual(addTwist([stutter], { ...stutter, s: 56 }).length, 2);
  assert.deepEqual(addTwist([stutter], { ...stutter, part: "perc" }).length, 2);
});

test("twists come round with the phrase, also across a bar line", async () => {
  const s = song();
  assert.deepEqual(twistsIn(s, 3), [{ track: "hats", at: 0.75, len: 0.25, fx: "stutter", size: 2 }]);
  assert.deepEqual(twistsIn(s, 7), twistsIn(s, 3));
  assert.deepEqual([0, 1, 2].map((c) => twistsIn(s, c).map(({ at }) => at)), [[0.5], [-0.5], []]);
  const plan = planBar(await load(s), { ...placeAt(s, 0), cycle: 1 });
  assert.deepEqual(cuesOf(plan, 10, 2), [{ i: 4, fx: "sweep", from: 9, to: 12, piece: 2 }]);
  assert.deepEqual(twistsIn({ ...s, twists: undefined }, 3), []);
});

test("nothing changes unless it is wished for, and the first round is as written", () => {
  const { list } = song().twists as Twists;
  for (let round = 0; round < 12; round++) assert.equal(roundOf(song(), round).length, 2);
  assert.deepEqual(roundOf(song({ change: 1 }), 0), list);
  const differs = (change: number) => Array.from({ length: 60 }, (_, n) => n + 1).filter((n) => roundOf(song({ change }), n).some((t) => t.fresh)).length;
  assert.ok(differs(0.2) > 10 && differs(0.2) < differs(1), `${differs(0.2)} ${differs(1)}`);
  assert.deepEqual(roundOf(song({ change: 1 }), 5), roundOf(song({ change: 1 }), 5));
});

test("made-up twists fit the phrase, have a sound to work on and never meet", () => {
  for (const style of ["peak", "afro", "dubamb"]) for (const bars of [2, 4, 8]) for (let seed = 1; seed < 40; seed++) {
    const s = song({ bars, list: [], change: 1 }, style), made = invent(s, seed), all = [made, roundOf({ ...s, twists: { bars, list: made, change: 1 } }, seed)];
    assert.ok(made.length > 1);
    for (const list of all) for (const t of list) {
      assert.ok(t.s >= 0 && t.d > 0 && t.s + t.d <= bars * 16, JSON.stringify(t));
      assert.ok(TWISTS[t.fx].sizes[t.size] !== undefined);
      assert.ok(s.tracks[t.part].layers.length > 0);
      assert.ok(!list.some((o) => o !== t && clash(o, t)));
    }
  }
});

test("a part shows where it plays in the phrase", () => {
  const s = song(), kick = beatsOf(s, "kick");
  assert.ok(kick?.includes(0) && kick.every((n) => n < 64) && kick.some((n) => n >= 48));
  assert.deepEqual(beatsOf({ ...s, tracks: { ...s.tracks, kick: { ...s.tracks.kick, code: 's("bd*4")' } } }, "kick"), []);
  assert.equal(beatsOf({ ...s, tracks: { ...s.tracks, kick: { ...s.tracks.kick, code: "" } } }, "kick"), null);
});

test("twists stay when the code of the song is changed", () => {
  const s = song();
  assert.deepEqual(readCode(s, songCode(s).replace(/setcpm\([\d.]+/, "setcpm(99")).song.twists, s.twists);
});
