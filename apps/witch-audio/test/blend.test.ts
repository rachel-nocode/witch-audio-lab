import assert from "node:assert/strict";
import { test } from "node:test";
import { Blending, inKeyWith, setSong } from "../src/brain/blend.ts";
import { compose } from "../src/brain/compose.ts";
import { firstPeak } from "../src/brain/form.ts";
import { stepToMidi } from "../src/brain/theory.ts";
import { VOICES } from "../src/brain/voices.ts";
import { guestPlace, load, placeAt, planBar, planShared } from "../src/engine/conductor.ts";
import { TRACKS } from "../src/types.ts";

const a = compose(11, { style: "peak", bpm: 134 }), b = compose(12, { style: "acid", bpm: 136 });
const mix = () => new Blending(setSong(a), setSong(b));

test("a planned blend hands over every part and ends at the tempo of the next song", () => {
  const blend = mix();
  blend.run(16);
  const bars = [];
  for (let bar = blend.next(); bar; bar = blend.next()) bars.push(bar);
  assert.equal(bars.length, 16);
  assert.equal(bars[0].left, 16);
  assert.equal(bars[15].left, 1);
  assert.equal(Math.round(bars[15].bpm), 136);
  assert.ok(bars.every(({ owner }) => owner.kick === owner.bass));
});

test("hands come before the plan, and a second tap silences the part", () => {
  const blend = mix();
  blend.give("bass", "to");
  assert.equal(blend.next()?.owner.bass, "to");
  blend.run(16);
  assert.equal(blend.next()?.owner.bass, "to");
  blend.give("bass", "to");
  assert.equal(blend.next()?.owner.bass, null);
});

test("without a plan it goes on until the next song has all parts", () => {
  const blend = mix();
  for (let i = 0; i < 40; i++) assert.ok(blend.next());
  for (const id of TRACKS) blend.give(id, "to");
  assert.equal(blend.next(), null);
});

test("a song moves by two semitones at most to fit another, also past C", () => {
  for (let root = 0; root < 12; root++) for (let other = 0; other < 12; other++) {
    const song = { ...b, root }, moved = inKeyWith(song, { ...a, root: other });
    for (const id of TRACKS) moved.tracks[id].layers.forEach((l, i) => {
      if (VOICES[l.voice].play !== "note") return;
      const was = song.tracks[id].layers[i];
      assert.ok(Math.abs(stepToMidi(moved.root, moved.scale, l.oct, 0) - stepToMidi(song.root, song.scale, was.oct, 0)) <= 2);
    });
  }
});

test("a guest ends its section right when it is alone", () => {
  const section = firstPeak(b.sections), { bars } = b.sections[section];
  assert.equal(guestPlace(b, section, 3, 1).bar, bars - 1);
  assert.equal(guestPlace(b, section, bars + 1, 0).bar, 1);
});

test("in a shared bar each part comes from its owner, and long notes of the other end", async () => {
  const [from, to] = await Promise.all([load(a), load(b)]), at = firstPeak(a.sections);
  const before = planBar(from, placeAt(a, at)), guest = planBar(to, guestPlace(b, firstPeak(b.sections), 0, 0));
  const blend = mix();
  blend.give("bass", "to");
  blend.give("lead", null);
  const bar = planShared(planBar(from, { ...placeAt(a, at, false), bar: 1, cycle: placeAt(a, at).cycle + 1 }, before.playing), guest, blend.owner, before.playing);
  const events = (plan: typeof bar, id: string) => plan.list.filter((i) => i.track === id).length;
  assert.equal(events(bar, "bass"), events(guest, "bass"));
  assert.equal(events(bar, "lead"), 0);
  assert.ok(bar.over.some(([id, part]) => id === "bass" && part === 0));
  assert.ok(!bar.over.some(([id]) => id === "kick"));
});
