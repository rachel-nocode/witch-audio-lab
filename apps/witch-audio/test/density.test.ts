import assert from "node:assert/strict";
import { test } from "node:test";
import { songCode } from "../src/brain/code.ts";
import { bend, compose, reroll } from "../src/brain/compose.ts";
import { countIn, denser } from "../src/brain/density.ts";
import { Dice } from "../src/brain/dice.ts";
import { makeLayer } from "../src/brain/parts.ts";
import { STYLES } from "../src/brain/styles.ts";
import { run } from "../src/engine/strudel.ts";
import { TRACKS } from "../src/types.ts";
import type { Hit, Layer, Song, TrackId } from "../src/types.ts";

const voices = (layers: Layer[]) => layers.map((l) => l.voice);
const events = (l: Layer) => (l.hits.length ? l.hits : l.notes);
const look = (layers: Layer[]) => JSON.stringify(layers.map((l) => [l.voice, l.steps, l.hits, l.notes]));

/** Every part of one song in every style. */
const parts = (seed: number) => Object.keys(STYLES).flatMap((style) => {
  const song = compose(seed, { style });
  return TRACKS.filter((id) => song.tracks[id].layers.length).map((id) => ({ style, song, id, was: song.tracks[id].layers }));
});
const after = (song: Song, id: TrackId) => song.tracks[id].layers;

test("a busier part keeps its sounds and gets more to play, a simpler one only loses notes", () => {
  for (const seed of [1, 2, 3]) for (const { style, song, id, was } of parts(seed)) {
    const where = `${style} ${seed} ${id}`, more = after(bend(song, id, { density: 0.3 }), id), less = after(bend(song, id, { density: -0.3 }), id);
    assert.notEqual(look(more), look(was), where);
    assert.deepEqual(voices(more).slice(0, was.length), voices(was), where);
    assert.ok(countIn(more) >= countIn(was), where);
    for (const l of more) for (const e of events(l)) {
      assert.ok(Number.isInteger(e.s) && e.s >= 0 && e.s < l.steps && e.v > 0 && e.v <= 1, where);
      // Notes of a line never run into each other when they did not before.
      if ("d" in e) assert.ok(e.d >= 1 && e.s + e.d <= l.steps && !l.notes.some((n) => n.s > e.s && n.s < e.s + e.d), where);
    }
    assert.ok(less.length >= 1 && countIn(less) <= countIn(was), where);
    // One long note under each chord is as simple as it gets.
    if (was.length > 1 || new Set(events(was[0]).map((e) => e.s % 16)).size > 1) assert.notEqual(look(less), look(was), where);
    for (const l of less) {
      const before = was.find((x) => x.id === l.id) as Layer;
      assert.ok(events(l).every((e) => events(before).some((b) => b.s === e.s && b.v === e.v)), where);
    }
  }
});

test("a drum part always has something to play", () => {
  for (const style of Object.keys(STYLES)) for (let seed = 1; seed <= 30; seed++) {
    const { tracks } = compose(seed, { style });
    for (const id of ["kick", "clap", "hats", "perc"] as const) assert.ok(tracks[id].layers.every((l) => l.hits.length), `${style} ${seed} ${id}`);
  }
});

test("patterns stay even when they get simpler", () => {
  const dice = new Dice(1), on = (steps: number[]): Hit[] => steps.map((s) => ({ s, v: 0.8 }));
  const simpler = (id: TrackId, voice: string, steps: number[]) => denser(id, [makeLayer(voice, dice, { hits: on(steps) })], -0.3, dice)[0].hits.map((h) => h.s);
  assert.deepEqual(simpler("kick", "k909", [0, 4, 8, 12]), [0, 8]);
  assert.deepEqual(simpler("hats", "oh909", [2, 6, 10, 14]), [6, 14]);
  assert.deepEqual(simpler("clap", "cp909", [4, 12]), [12]);
  assert.deepEqual(simpler("hats", "hh909", Array.from({ length: 16 }, (_, s) => s)).length, 10);
});

test("a new part or a weirder one is never the same as before", () => {
  for (const { style, song, id, was } of parts(4)) {
    assert.notEqual(look(after(reroll(song, id), id)), look(was), `${style} ${id}`);
    assert.notEqual(look(after(bend(song, id, { weird: 0.3 }), id)), look(was), `${style} ${id}`);
  }
});

test("bent parts still make programs that run", async () => {
  await Promise.all(Object.keys(STYLES).map(async (style, i) => {
    let song = compose(50 + i, { style });
    for (const [n, id] of TRACKS.entries()) song = bend(song, id, [{ density: 0.5 }, { groove: 0.3 }, { density: -0.4 }, { weird: 0.4 }][(n + i) % 4]);
    const { tracks } = await run(songCode(song));
    for (const id of TRACKS) if (song.tracks[id].layers.length && !song.tracks[id].mute) assert.ok(tracks.has(id), `${style} ${id}`);
  }));
});
