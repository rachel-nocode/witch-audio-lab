import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { hasCode, packSong, packedIn, unpackSong, withoutCode } from "../src/brain/carry.ts";
import { compose } from "../src/brain/compose.ts";
import { withGifts } from "../src/brain/gifts.ts";
import { STYLES } from "../src/brain/styles.ts";
import { invent } from "../src/brain/twists.ts";
import type { Song } from "../src/types.ts";

const plain = (x: unknown) => JSON.parse(JSON.stringify(x));
const send = async (song: Song) => unpackSong(packedIn((await packSong(song)).hash) as string);
/** A link that somebody made by hand. */
const forged = (x: unknown) => unpackSong(deflateRawSync(JSON.stringify(x)).toString("base64url"));

test("a song of every style arrives as it was sent", async () => {
  for (const [i, style] of Object.keys(STYLES).entries()) for (const seed of [i + 1, i + 900]) {
    const song = compose(seed, { style, macros: seed > 899 ? { weird: 1, density: 0.9, energy: 0.8 } : undefined }), there = await send(song);
    assert.notEqual(there.id, song.id);
    assert.deepEqual(plain({ ...there, id: song.id }), plain(song), style);
  }
});

test("twists, played moves, typed code and the mixer come along", async () => {
  const plainSong = compose(7), [first, ...rest] = plainSong.sections;
  const song: Song = {
    ...plainSong, twists: { bars: 4, change: 0.3, list: invent(plainSong, 3) }, extra: "const x = 1",
    tracks: { ...plainSong.tracks, bass: { ...plainSong.tracks.bass, code: 'note("c2")', level: -40, mute: true, pan: -0.5 } },
    sections: [{ ...first, moves: [
      { id: "m1", tool: { fx: "roll", size: 2 }, from: 0, to: 4.5, path: [0, 0, 0] },
      { id: "m2", tool: { picture: "river" }, from: 1, to: 9, path: [1, 0.2, 0.3, 2.25, 1, 0] },
      { id: "m3", tool: { filter: true }, from: 1, to: 9, path: [1, 0.2, 0.3] },
    ] }, ...rest],
  };
  const there = await send(song);
  assert.deepEqual(plain({ ...there, id: song.id }), plain(song));
  assert.equal(hasCode(there), true);
  assert.equal(hasCode(withoutCode(there)), false);
  assert.equal(hasCode(song), true, "the first song is left alone");
});

test("recorded sounds stay here, and the parts they stood in for play again", async () => {
  const song = compose(8), gift = withGifts(song, [{ part: "bass", sound: "abcdefghij1234", steps: 16, notes: [{ s: 0, d: 4, p: 0, v: 1 }], oct: 3, alone: true }]);
  assert.equal((await packSong(song)).left, false);
  assert.equal((await packSong(gift)).left, true);
  assert.deepEqual(plain((await send(gift)).tracks.bass.layers), plain(song.tracks.bass.layers));
});

test("a forged song is turned away or loses what does not belong", async () => {
  const song = plain(compose(9)) as Song, bass = song.tracks.bass, [layer] = bass.layers;
  const withLayer = (part: object) => ({ ...song, tracks: { ...song.tracks, bass: { ...bass, layers: [{ ...layer, ...part }] } } });
  const bad: [string, unknown][] = [
    ["another version", { ...song, v: 2 }], ["no parts", { ...song, tracks: {} }], ["no chords", { ...song, chords: [] }], ["nothing", null],
    ["a tempo that is text", { ...song, bpm: "120);alert(1);(" }], ["a scale from the prototype", { ...song, scale: "constructor" }],
    ["an unknown voice", withLayer({ voice: "__proto__" })], ["a voice of its own", withLayer({ voice: "own_bass_abcdefghij1234" })],
    ["an endless loop", withLayer({ steps: 0 })], ["a pitch that is code", withLayer({ notes: [{ s: 0, d: 1, p: '0").x("', v: 1 }] })],
    ["a loudness that is code", withLayer({ level: "1);alert(1" })],
  ];
  for (const [what, x] of bad) await assert.rejects(forged(x), what);
  const odd = await forged({ ...withLayer({ fx: { "x(1);alert(1);y": 1 } }), name: "one\nalert(1)\u2028two", more: 1 });
  assert.equal(odd.name, "one alert(1) two");
  assert.deepEqual(odd.tracks.bass.layers[0].fx, {});
  assert.equal("more" in odd, false);
  await assert.rejects(unpackSong("not a song"));
  await assert.rejects(unpackSong(deflateRawSync(Buffer.alloc(4_000_000, 32)).toString("base64url")), /too large/);
});
