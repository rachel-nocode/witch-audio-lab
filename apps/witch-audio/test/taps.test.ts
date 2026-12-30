import assert from "node:assert/strict";
import { test } from "node:test";
import { packSong, unpackSong } from "../src/brain/carry.ts";
import { compose, remake } from "../src/brain/compose.ts";
import { Dice } from "../src/brain/dice.ts";
import { makeLayer } from "../src/brain/parts.ts";
import { STYLES } from "../src/brain/styles.ts";
import { LOOP, TAPS, grooveFor, lateness, makeRoom, roomIn, snap, tapIn, withoutTaps } from "../src/brain/taps.ts";
import { load, placeAt, planBar } from "../src/engine/conductor.ts";
import type { Song } from "../src/types.ts";

const layer = () => makeLayer("k909", new Dice(1, "t"), { steps: LOOP });

test("a tap lands on the nearest step, also when the song swings", () => {
  assert.equal(snap(4.4, 0), 4);
  assert.equal(snap(4.6, 0), 5);
  assert.equal(snap(31.7, 0), 0);
  assert.equal(snap(-0.3, 0), 0);
  assert.equal(snap(64 + 7.2, 0), 7);
  // With this swing step 5 sounds at 5.5, so 4.7 is still nearer to step 4 and 5.9 belongs to step 6.
  assert.equal(snap(4.7, 0.5), 4);
  assert.equal(snap(5.6, 0.5), 5);
  assert.equal(snap(5.9, 0.5), 6);
});

test("taps play in the song, on their steps, in both bars", async () => {
  const song = compose(3, { style: "peak" }), mine = layer(), here = song.sections.findIndex((s) => s.kind === "drop");
  let next = tapIn(song, "kick", mine, { s: 3, v: 0.6 }, here);
  next = tapIn(next, "kick", mine, { s: 19, v: 0.9 }, here);
  next = tapIn(next, "kick", mine, { s: 19, v: 0.4 }, here);
  assert.deepEqual(next.tracks.kick.layers.at(-1)?.hits, [{ s: 3, v: 0.6 }, { s: 19, v: 0.9 }]);
  assert.equal(next.tracks.kick.lock, true);
  next = makeRoom({ ...next, swing: 0, drift: 0 }, "mine");
  assert.equal(roomIn(next), "mine");
  const loaded = await load(next), from = placeAt(next, here, true, 2);
  for (const bar of [0, 1]) {
    const place = { ...from, cycle: from.cycle + bar }, steps = planBar(loaded, place).list.filter((x) => x.track === "kick").map((x) => Math.round(x.ev.at * 16));
    assert.deepEqual(steps, [3], `bar ${bar}`);
  }
});

test("taking the taps out brings back the drums from before, and leaves off what was off", () => {
  const song = compose(5, { style: "peak" }), [first] = song.tracks.hats.layers;
  first.on = false;
  const mine = layer(), tapped = makeRoom(tapIn(song, "hats", mine, { s: 1, v: 1 }, 0), "mine"), back = withoutTaps(tapped);
  assert.deepEqual(back.tracks.hats.layers, song.tracks.hats.layers);
  assert.deepEqual(back.tracks.kick.layers, song.tracks.kick.layers);
});

test("a drum that the song did not have joins in where the others play", () => {
  const song = compose(3, { style: "peak" }), mine = layer();
  song.tracks.perc.layers = [];
  for (const s of song.sections) s.on.perc = 0;
  const next = tapIn(song, "perc", mine, { s: 0, v: 1 }, 2);
  assert.ok(next.sections.every((s) => s.on.perc >= s.on.kick));
  assert.equal(next.sections[2].on.perc, 2);
});

test("tapped drums travel in a link", async () => {
  const mine = layer(), song = makeRoom(tapIn(compose(3, { style: "peak" }), "kick", mine, { s: 30, v: 0.7 }, 1), "mine");
  const { hash } = await packSong(song), { song: there } = await unpackSong(hash);
  const bare = (s: Song) => ({ ...s.tracks.kick, layers: s.tracks.kick.layers.map((l) => ({ ...l, id: "" })) });
  assert.deepEqual(bare(there), bare(song));
});

test("tapped drums are still known after a new song, a link or a reload", async () => {
  const song = tapIn(compose(3, { style: "peak" }), "kick", layer(), { s: 3, v: 0.6 }, 1);
  const { hash } = await packSong(song), { song: linked } = await unpackSong(hash);
  for (const there of [remake(song, 78, {}), linked, JSON.parse(JSON.stringify(song))]) {
    // A fresh layer, as the kit makes one when it is opened again.
    const more = tapIn(there, "kick", layer(), { s: 7, v: 0.8 }, 1), tapped = more.tracks.kick.layers.filter((l) => l.tapped);
    assert.deepEqual(tapped.map((l) => l.hits), [[{ s: 3, v: 0.6 }, { s: 7, v: 0.8 }]]);
    assert.ok(makeRoom(more, "mine").tracks.kick.layers.every((l) => l.on === !!l.tapped));
    assert.ok(withoutTaps(more).tracks.kick.layers.every((l) => !l.tapped));
  }
});

test("a groove draws taps to it, but a clean tap beside it stays", () => {
  const groove = [{ s: 4, v: 1 }, { s: 0, v: 1 }];
  assert.equal(snap(4.7, 0, groove), 4);
  assert.equal(snap(3.3, 0, groove), 4);
  assert.equal(snap(5, 0, groove), 5);
  assert.equal(snap(31.3, 0, groove), 0);
  assert.equal(snap(9.6, 0, groove), 10);
});

test("the song makes room for tapped drums, and takes it back", () => {
  const song = compose(5, { style: "peak" }), on = (s: Song, id: "kick" | "hats" | "perc") => s.tracks[id].layers.filter((l) => l.on);
  assert.deepEqual(makeRoom(song, "room").tracks, makeRoom(song, "all").tracks);
  const tapped = tapIn(song, "hats", layer(), { s: 1, v: 1 }, 0), room = makeRoom(tapped, "room");
  assert.ok(on(room, "hats").every((l) => l.tapped));
  assert.equal(on(room, "perc").length, 1);
  assert.equal(on(room, "kick").length, 1);
  assert.equal(roomIn(room), "room");
  assert.equal(roomIn(makeRoom(room, "mine")), "mine");
  assert.equal(roomIn(makeRoom(room, "all")), "all");
  assert.deepEqual(makeRoom(makeRoom(room, "mine"), "all").tracks, makeRoom(tapped, "all").tracks);
  assert.deepEqual(withoutTaps(room).tracks.hats.layers, song.tracks.hats.layers);
});

test("every style has a groove for every pad", () => {
  for (const style of Object.keys(STYLES)) for (const id of TAPS) {
    const groove = grooveFor(compose(3, { style }), id, 11);
    assert.ok(groove.length > 1 && groove.every((h) => h.s >= 0 && h.s < LOOP && h.v > 0), `${style} ${id}`);
    assert.equal(new Set(groove.map((h) => h.s)).size, groove.length);
  }
});

test("the timing check takes the middle of the taps and refuses chaos", () => {
  const beats = [3, 4, 5, 6, 7, 8, 9], near = (x: number | null, y: number) => assert.ok(x !== null && Math.abs(x - y) < 0.011, String(x));
  near(lateness(beats.map((b, i) => b * 0.5 + 0.08 + (i % 3 - 1) * 0.01), 0.5), 0.08);
  near(lateness(beats.map((b) => b * 0.5 - 0.03), 0.5), -0.03);
  near(lateness(beats.map((b) => b * 0.5 + 0.28), 0.5), 0.28);
  assert.equal(lateness(beats.map((b, i) => b * 0.5 + i * 0.07), 0.5), null);
  assert.equal(lateness([1, 2], 0.5), null);
});
