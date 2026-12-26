import assert from "node:assert/strict";
import { test } from "node:test";
import { songCode, trackCode } from "../src/brain/code.ts";
import { compose, reroll } from "../src/brain/compose.ts";
import { withGifts } from "../src/brain/gifts.ts";
import { isOwn, learn, ownVoice } from "../src/brain/own.ts";
import { VOICES, choicesFor, levelOf } from "../src/brain/voices.ts";
import { load, needsOf } from "../src/engine/conductor.ts";
import { needFor, ringsOut } from "../src/sound/names.ts";

const DOOR = "0123456789abcd", BELL = "dcba9876543210", SYNTH = "abcdefghijklmn";
const beat = (sound: string) => ({ part: "perc" as const, sound, steps: 16, hits: [{ s: 0, v: 1 }, { s: 6, v: 0.5 }] });
const own = (song: ReturnType<typeof compose>) => song.tracks.perc.layers.filter((l) => isOwn(l.voice)).map((l) => l.voice);

test("a recorded sound is a voice, but the generator never picks it", () => {
  learn([{ id: DOOR, name: "door" }]);
  const id = ownVoice("perc", DOOR);
  assert.equal(VOICES[id].label, "door");
  assert.equal(VOICES[id].track, "perc");
  assert.ok(levelOf(id) < 0);
  assert.ok(!Object.keys(VOICES).includes(id));
  assert.ok(choicesFor("perc").includes(id));
  assert.ok(!choicesFor("bass").some(isOwn));
  assert.equal(VOICES["own_drums_0123456789abcd"], undefined);
  assert.equal(VOICES[ownVoice("kick", BELL)].label, "Recorded sound");
});

test("a sound that was changed and kept again is offered once", () => {
  learn([{ id: DOOR, name: "door" }, { id: BELL, name: "door" }]);
  assert.deepEqual(choicesFor("kick").filter(isOwn), [ownVoice("kick", BELL)]);
});

test("a gift lies on top of the part, takes the place of the one before, and can leave again", () => {
  const song = compose(5, { style: "peak" }), before = song.tracks.perc.layers;
  const one = withGifts(song, [beat(DOOR)]), two = withGifts(one, [beat(BELL)]);
  assert.deepEqual(own(one), [ownVoice("perc", DOOR)]);
  assert.deepEqual(own(two), [ownVoice("perc", BELL)]);
  assert.deepEqual(withGifts(two, [{ ...beat(""), hits: [] }]).tracks.perc.layers, before);
  assert.equal(withGifts(song, [{ ...beat(""), hits: [] }]), song);
});

test("the song plays a recorded sound from its code", async () => {
  const song = withGifts(compose(5, { style: "peak" }), [beat(DOOR)]);
  assert.match(songCode(song), /own_0123456789abcd/);
  assert.ok(needsOf(await load(song), 0).some((n) => n.kind === "own" && n.id === DOOR));
  assert.deepEqual(needFor(`own_${DOOR}`, 0, undefined), { kind: "own", id: DOOR });
  assert.ok(ringsOut(`own_${DOOR}`, {}));
  for (const what of ["all", "notes", "sound"] as const) assert.ok(reroll(song, "perc", what, 9).tracks.perc.layers.length);
});

test("a melody from a plugin joins the song as an instrument, follows its key, and comes back out", async () => {
  learn([{ id: SYNTH, name: "acid", zones: [36, 41] }]);
  assert.ok(choicesFor("bass").includes(ownVoice("bass", SYNTH)));
  assert.ok(!choicesFor("perc").includes(ownVoice("perc", SYNTH)));
  const song = compose(5, { style: "peak" }), tune = { part: "bass" as const, sound: SYNTH, steps: 32, oct: 2, notes: [{ s: 0, d: 2, p: 0, v: 0.9 }, { s: 18, d: 4, p: 4, v: 0.6 }] };
  const one = withGifts(song, [tune]), mine = one.tracks.bass.layers.filter((l) => isOwn(l.voice));
  assert.equal(mine.length, 1);
  assert.deepEqual([mine[0].steps, mine[0].oct, mine[0].notes], [32, 2, tune.notes]);
  assert.match(songCode(one), /own_abcdefghijklmn/);
  assert.ok(!ringsOut(`own_${SYNTH}`, VOICES[ownVoice("bass", SYNTH)].fx));
  assert.ok(needsOf(await load(one), 0).some((n) => n.kind === "own" && n.id === SYNTH));
  assert.deepEqual(withGifts(one, [{ ...tune, notes: [] }]).tracks.bass.layers, song.tracks.bass.layers);
  assert.match(trackCode(withGifts(song, [{ ...tune, slide: -3 }]), "bass"), /own_.*penv\(-3\)/s);
  // It can have the part to itself, and gives it back.
  const alone = withGifts(one, [{ ...tune, alone: true, echo: 0.3 }]);
  assert.equal(alone.tracks.bass.layers.filter((l) => l.on).length, 1);
  assert.match(trackCode(alone, "bass"), /own_.*delaysync/s);
  assert.deepEqual(withGifts(alone, [{ ...tune, notes: [] }]).tracks.bass.layers, song.tracks.bass.layers);
  // A sound that was off before stays off.
  const [first] = song.tracks.bass.layers, layers = [first, { ...first, id: "quiet", on: false }];
  const mixed = { ...song, tracks: { ...song.tracks, bass: { ...song.tracks.bass, layers } } };
  const back = withGifts(withGifts(mixed, [{ ...tune, alone: true }]), [{ ...tune, notes: [] }]);
  assert.deepEqual(back.tracks.bass.layers, layers);
});
