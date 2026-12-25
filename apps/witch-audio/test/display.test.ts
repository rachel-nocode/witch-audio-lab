import assert from "node:assert/strict";
import { test } from "node:test";
import { compose } from "../src/brain/compose.ts";
import { viewsOf } from "../src/pictures/views.ts";
import type { View } from "../src/pictures/views.ts";
import { GENRES, TRACKS, songBars } from "../src/types.ts";
import { Aim, BAR, LETTER, legsOf, notesOf, wayRound } from "../src/ui/readings.ts";

const songs = GENRES.flatMap((genre) => [1, 22, 333].map((seed) => compose(seed, { genre })));

test("the tape takes the shorter way round the song", () => {
  assert.equal(wayRound(10, 14, 120), 4);
  assert.equal(wayRound(14, 10, 120), -4);
  assert.equal(wayRound(118, 2, 120), 4);
  assert.equal(wayRound(2, 118, 120), -4);
  assert.equal(wayRound(7, 7, 120), 0);
  assert.equal(wayRound(-3, 119, 120), 2);
});

test("the tape has no gaps, reaches far enough and holds every section once", () => {
  for (const song of songs) {
    const long = songBars(song), more = 40, legs = legsOf(song, more);
    legs.slice(1).forEach((leg, k) => assert.equal(leg.at, legs[k].at + legs[k].bars));
    const last = legs[legs.length - 1];
    assert.ok(legs[0].at <= -more && last.at + last.bars >= long + more);
    assert.deepEqual(legs.filter((l) => l.at >= 0 && l.at < long).map((l) => l.i), song.sections.map((_, i) => i));
    for (const { full, name, bars } of legs) {
      assert.ok(full >= 0 && full <= 1);
      assert.ok(name.length * LETTER < bars * BAR, `${name} is too long for ${bars} bars`);
    }
  }
});

test("a song shorter than the window goes round more than once", () => {
  const [song] = songs, short = { ...song, sections: song.sections.slice(0, 1).map((s) => ({ ...s, bars: 4 })) };
  const legs = legsOf(short, 30);
  assert.ok(legs[0].at <= -30 && legs[legs.length - 1].at >= 30);
});

const levels = (loud: Partial<Record<(typeof TRACKS)[number], number>>) => TRACKS.map((id) => loud[id] ?? 0);
/** Watches the same levels for some seconds. */
const watch = (aim: Aim, loud: Parameters<typeof levels>[0], seconds: number, seen: (i: number) => boolean = () => true, wish = -1) => {
  for (let t = 0; t < seconds; t += 1 / 60) aim.follow(levels(loud), 1 / 60, seen, wish);
  return TRACKS[aim.on];
};

test("the target frame marks the loudest part that can be seen", () => {
  assert.equal(watch(new Aim(), { kick: 0.9, bass: 0.6 }, 2), "kick");
  assert.equal(watch(new Aim(), { kick: 0.9, bass: 0.6 }, 2, (i) => TRACKS[i] !== "kick"), "bass");
  assert.equal(watch(new Aim(), {}, 2), undefined);
});

test("the target frame stays for a while, then moves on", () => {
  const aim = new Aim();
  watch(aim, { kick: 0.8, bass: 0.75 }, 2);
  assert.equal(watch(aim, { kick: 0.75, bass: 0.8 }, 5), "kick", "two parts that are about as loud do not make it jump");
  assert.equal(watch(aim, { kick: 0.75, bass: 0.8, lead: 0.7 }, 1), "lead", "a part that comes in gets a look");
  assert.equal(watch(aim, { kick: 0.75, bass: 0.8 }, 4), "bass", "it leaves a part that has gone");
});

test("the target frame follows the part that is being edited", () => {
  const aim = new Aim(), air = TRACKS.indexOf("air");
  watch(aim, { kick: 0.9, air: 0.2 }, 2);
  assert.equal(watch(aim, { kick: 0.9, air: 0.2 }, 0.1, () => true, air), "air");
  assert.equal(watch(aim, { kick: 0.9 }, 4, () => true, air), "kick", "a silent part cannot be marked");
});

test("the notes at the foot say what plays and what comes next", () => {
  const song = { sections: compose(5, { genre: "techno" }).sections.slice(0, 3).map((s, i) => ({ ...s, kind: (["intro", "groove", "drop"] as const)[i], bars: 16 })) };
  const say = { says: "settling in", jump: null, hold: false, endless: false };
  assert.deepEqual(notesOf(song, 0, 0, say), { now: ["settling in", "Intro 1/16"], next: ["next", "Groove in 16"] });
  assert.deepEqual(notesOf(song, 1, 15, say).next, ["next", "Drop in 1"]);
  assert.deepEqual(notesOf(song, 2, 3, say).next, ["next", "Intro in 13"]);
  assert.deepEqual(notesOf(song, 2, 3, { ...say, endless: true }).next, ["next", "New song in 13"]);
  assert.deepEqual(notesOf(song, 0, 3, { ...say, hold: true }).next, ["repeat", "Intro in 13"]);
  assert.deepEqual(notesOf(song, 0, 3, { ...say, hold: true, jump: 2 }).next, ["jump to", "Drop"]);
});

test("every section gets a picture, the big moments a showpiece, and none comes back soon", () => {
  const all: View[] = ["weather", "molecule", "river", "liquid", "clock", "skyline", "a", "b", "c", "d"].map((id, i) => ({ id, likes: GENRES, bleed: i % 2 === 0 }));
  for (const song of songs) {
    const views = viewsOf(song, all);
    assert.equal(views.length, song.sections.length);
    assert.deepEqual(views, viewsOf(song, all), "the same ones each time");
    views.forEach((v, i) => {
      assert.ok(!views.slice(Math.max(0, i - 3), i).includes(v));
      if (["drop", "lift"].includes(song.sections[i].kind)) assert.ok(v.id.length > 1, `${v.id} is no showpiece`);
    });
  }
});
