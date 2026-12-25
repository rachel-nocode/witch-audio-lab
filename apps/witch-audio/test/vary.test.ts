import assert from "node:assert/strict";
import { test } from "node:test";
import { compose } from "../src/brain/compose.ts";
import { firstPeak } from "../src/brain/form.ts";
import { STYLES } from "../src/brain/styles.ts";
import { vary } from "../src/brain/vary.ts";
import type { Vary } from "../src/brain/vary.ts";
import { load, placeAt, planBar } from "../src/engine/conductor.ts";
import type { Item } from "../src/engine/conductor.ts";
import { TRACKS } from "../src/types.ts";
import type { TrackId } from "../src/types.ts";

/** The fullest bar of a song in each style. */
const bars = await Promise.all(Object.keys(STYLES).map(async (style, seed) => {
  const song = compose(seed + 1, { style }), place = placeAt(song, firstPeak(song.sections));
  return { style, swing: song.swing, cycle: place.cycle, list: planBar(await load(song), place).list };
}));

const ANCHORS: TrackId[] = ["kick", "clap"], LONG = 0.26;
const of = (list: Item[], id: TrackId) => list.filter(({ track }) => track === id);
/** What sounds when, for a comparison. */
const score = (list: Item[]) => list.map(({ track, ev }) => `${track} ${(ev.at * 16).toFixed(2)} ${ev.len.toFixed(3)} ${ev.value.s ?? ""} ${ev.value.note ?? ""}`).sort();
const starts = (list: Item[]) => new Set(list.map(({ ev }) => Math.round(ev.at * 192)));

test("a finger in the middle of a rhythm pad leaves the notes as they are", () => {
  for (const { style, swing, cycle, list } of bars) {
    const same = score(list);
    for (const how of [{ way: "fill", track: "hats", amount: 0 }, { way: "break", trade: 0, split: 0 }, { way: "weave", shift: 0, swing: 0 }] as Vary[]) {
      assert.deepEqual(score(vary(list, how, cycle, swing)), same, `${style} ${how.way}`);
    }
  }
});

test("whatever a finger does, notes stay in the bar and keep a length", () => {
  const ways: Vary[] = [...TRACKS.flatMap((track): Vary[] => [-0.5, 0.5, 1].map((amount) => ({ way: "fill", track, amount }))), { way: "break", trade: 1, split: 1 }, { way: "break", trade: 0.4, split: 0.4 }, { way: "weave", shift: 4, swing: 1 }, { way: "weave", shift: -3, swing: 0.5 }];
  for (const { style, swing, cycle, list } of bars) {
    const before = score(list);
    for (const how of ways) for (const { ev } of vary(list, how, cycle, swing)) assert.ok(ev.at >= 0 && ev.at < 1 && ev.len > 0.005, `${style} ${JSON.stringify(how)}: ${ev.at} ${ev.len}`);
    assert.deepEqual(score(list), before, "the song itself has changed");
  }
});

test("a part gets emptier or fuller, and the others stay as they are", () => {
  for (const { style, swing, cycle, list } of bars) for (const track of TRACKS) {
    const mine = of(list, track), amounts = [-1, -0.5, 0, 0.5, 1], out = amounts.map((amount) => vary(list, { way: "fill", track, amount }, cycle, swing));
    const count = out.map((x) => starts(of(x, track)).size), others = score(list.filter((i) => i.track !== track));
    out.forEach((x, k) => assert.deepEqual(score(x.filter((i) => i.track !== track)), others, `${style} ${track} ${amounts[k]}`));
    count.slice(1).forEach((n, k) => assert.ok(n >= count[k], `${style} ${track}: ${count.join(", ")}`));
    assert.equal(count[0], 0);
    if (mine.some(({ ev }) => ev.len < LONG)) assert.ok(count[4] > count[2], `${style} ${track}: ${count.join(", ")}`);
  }
});

test("a break keeps the kick in place and comes the same way twice", () => {
  const how: Vary = { way: "break", trade: 1, split: 0.4 };
  for (const { style, swing, list } of bars) {
    assert.deepEqual(score(of(vary(list, how, 8, swing), "kick")), score(of(list, "kick")), style);
    assert.deepEqual(score(vary(list, how, 8, swing)), score(vary(list, how, 9, swing)), style);
  }
  assert.ok(bars.filter(({ list, swing }) => score(vary(list, how, 8, swing)).join() !== score(vary(list, how, 10, swing)).join()).length > bars.length / 2);
});

test("a shift moves all around the kick and the clap, and not the long chords", () => {
  for (const { style, cycle, list } of bars) {
    const out = vary(list, { way: "weave", shift: 2, swing: 0 }, cycle), still = ({ track, ev }: Item) => ANCHORS.includes(track) || ev.len >= LONG;
    assert.deepEqual(score(out.filter(still)), score(list.filter(still)), style);
    // On a straight grid each note lands two sixteenths later.
    const straight = list.filter((i) => !still(i) && Math.abs(i.ev.at * 16 - Math.round(i.ev.at * 16)) < 0.001).map(({ track, ev }) => ({ track, ev: { ...ev, at: (ev.at + 1 / 8) % 1 } }));
    const there = new Set(score(out));
    if (!list.some(({ ev }) => Math.abs(ev.at * 16 - Math.round(ev.at * 16)) > 0.02)) for (const one of score(straight)) assert.ok(there.has(one), `${style}: ${one}`);
  }
});
