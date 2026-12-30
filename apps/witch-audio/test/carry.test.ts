import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { hasCode, packSong, packedIn, unpackSong, withoutCode } from "../src/brain/carry.ts";
import { compose, remake, reroll, tune } from "../src/brain/compose.ts";
import { withGifts } from "../src/brain/gifts.ts";
import { STYLES } from "../src/brain/styles.ts";
import { invent } from "../src/brain/twists.ts";
import type { Song } from "../src/types.ts";

const plain = (x: unknown) => JSON.parse(JSON.stringify(x));
const send = async (song: Song) => {
  const { song: there, same } = await unpackSong(packedIn((await packSong(song)).hash) as string);
  assert.ok(same);
  // When it was made, and how many drafts that took, starts over.
  return { ...there, made: song.made, ideas: song.ideas };
};
/** Without the names of layers and sections, which every device makes up itself. */
const nameless = (song: Song) => plain({ ...song, id: "", sections: song.sections.map((s) => ({ ...s, id: "" })), tracks: Object.fromEntries(Object.entries(song.tracks).map(([t, track]) => [t, { ...track, layers: track.layers.map((l) => ({ ...l, id: "" })) }])) });
/** A link that somebody made by hand. */
const forged = async (x: unknown, key = "song") => (await unpackSong(`#${key}=${deflateRawSync(JSON.stringify(x)).toString("base64url")}`)).song;

test("a song of every style arrives as it was sent", async () => {
  for (const [i, style] of Object.keys(STYLES).entries()) for (const seed of [i + 1, i + 900]) {
    const song = compose(seed, { style, macros: seed > 899 ? { weird: 1, density: 0.9, energy: 0.8 } : undefined }), there = await send(song);
    assert.notEqual(there.id, song.id);
    assert.deepEqual(nameless(there), nameless(song), style);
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
  assert.deepEqual(nameless(there), nameless(song));
  assert.equal(hasCode(there), true);
  assert.equal(hasCode(withoutCode(there)), false);
  assert.equal(hasCode(song), true, "the first song is left alone");
});

test("recorded sounds stay here, and the parts they stood in for play again", async () => {
  const song = compose(8), gift = withGifts(song, [{ part: "bass", sound: "abcdefghij1234", steps: 16, notes: [{ s: 0, d: 4, p: 0, v: 1 }], oct: 3, alone: true }]);
  assert.equal((await packSong(song)).left, false);
  assert.equal((await packSong(gift)).left, true);
  assert.deepEqual(nameless(await send(gift)).tracks.bass.layers, nameless(song).tracks.bass.layers);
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
  await assert.rejects(unpackSong("#song=not a song"));
  await assert.rejects(unpackSong(`#song=${deflateRawSync(Buffer.alloc(4_000_000, 32)).toString("base64url")}`), /too large/);
});

test("a link is short, and grows only with what was changed", async () => {
  const size = async (song: Song) => (await send(song), (await packSong(song)).hash.length);
  for (let seed = 1; seed < 12; seed++) {
    const song = compose(seed);
    assert.ok((await size(song)) < 100);
    assert.ok((await size(reroll(song, "bass"))) < 200);
    assert.ok((await size(tune(song, { ...song.macros, mood: 0.8 }))) < 250);
    assert.ok((await size({ ...song, name: "Mine", tracks: { ...song.tracks, kick: { ...song.tracks.kick, level: -3 } } })) < 200);
    assert.ok((await size(remake({ ...song, tracks: { ...song.tracks, kick: { ...song.tracks.kick, lock: true } } }, seed + 50, {}))) < 900);
  }
});

test("a forged recipe is turned away", async () => {
  const o = { style: "peak", seed: 4 }, bad: [string, unknown][] = [
    ["nothing", null], ["no order", {}], ["an unknown style", { o: { ...o, style: "constructor" } }], ["a tempo that is text", { o: { ...o, bpm: "1);alert(1" } }],
    ["a pitch that is code", { o, c: { tracks: { bass: { layers: { 0: { notes: [[{ s: 0, d: 1, p: '0").x("', v: 1 }]] } } } } } }],
    ["a name from the prototype", { o, c: JSON.parse('{"__proto__":{"x":[1]}}') }], ["a change to nothing", { o, c: { tracks: { tuba: { on: [true] } } } }],
    ["a kept part with an endless loop", { o, k: { bass: { ...compose(4).tracks.bass, layers: [{ ...compose(4).tracks.bass.layers[0], steps: 0 }] } } }],
    ["an unknown part written again", { o, r: [{ t: "tuba", what: "all", seed: 1 }] }],
  ];
  for (const [what, x] of bad) await assert.rejects(forged(x, "s"), what);
});

/** Links of every genre that were sent in December 2026. Never replace them: people have links like these. */
const SENT = [
  "#s=PcuxCoAgFEDRf7mzQxIu71eiwVBosAKfYSX-e7Q0nuE0DqSh5U4RYfU5YNAYA2IH2w16bgjXUJ9xx5CRqVEQFq-Koa7-k0_pj871ub8",
  "#s=PY3BCsMgEET_Zc5SkoZUur8iHhazrQeTLWopQfz3Yg-9zbx5MA0Kaij1TALCI8sRIgyKyAaap2s3CMPYOWQtv6S6gdx0sb4blBcHGbjqISBn7bL6Pob3DsLynDXcYZBBrqGCELkWGHwij8Yp_e_WW_f9Cw",
  "#s=Pcs7CoAwEEDBu7w6hUFE2KuIRcBFwYifjUgIubvYWE4xhR0pWMpREexQneZwhVlxmOqE-KatDrs3BJ_Oxe8Zx4UMhYSwajYczxI-hRj_2fV1rC8",
  "#s=PY3RCgIhFET_ZZ4lFFyK-yviw11XKNLu4t2oEP897KG3mTkDp0NAHXp8SgZhFakr7zDQnDeQs34YpHmpnJroL4lsoGBP5zgMdOeU53zII4OC987GMcGzguBud_tuCwwaKHQc08KqMHhdeTYu5e9bLiOOLw",
  "#s=PcuxCoAgFEDRf7mzQw4OvV-JhgcqRUqgRoT479HSeIbTOZFObU8KCL7ssWGoIXjETm4Y6pUR7JGL-oihIEunIWzaKoZ700-a0j_dPNbxAg",
  "#s=PY1BCsMgFETvMmspllIL_yriQsyHpNUa_KZBxLsXu-hu5s2D6cigDqktMgi-piz7ymULUBDmBXTVZiiEqSUfSpZfynkBWX15uKEguw88cc1vBllzuxs35nAkEI7ndn4aFArIdlQQXtwECufqZ_Mx_u-MHm58AQ",
  "#s=PcuxCoAgFEDRf7mzQw4VvF-JBiOhwhB7SoT479HSeIZTiUhF8xM8QthT2VcM6v2K2G5sBi0ngk3l2GKP4UKmSkZYnCqGe3OfXAj_HGyb2ws",
  "#s=TY1LCsMwEEPvorUJ6Ye0mauYLAZncChOJrUdSjG-e3EXpVpJjwcqUFBByu8gIOxRfY68OYFBEplBp_5eDVyzVnZR07epziDbd7epGqSdnTScdROQHa6XsRv_MtVmHSsID_X-CYMIsgUZhIVzgsFr4bY4hN_1cK5T_QA",
  "#s=RctBCoMwEEDRu_x1Fg2C0LlKcRF0qOKUiBMtEnJ36arLt3iVjFS8XKYI276cqaiPc85GwFUnJD6eLeDHByG-zZKfBHbkVSkIq15O4Dunn5L9Z9-1od0",
];

test("links that were sent still open the same song", async () => {
  // If this fails, a change to the composer changes what old seeds give, and so every link that is out there.
  for (const hash of SENT) assert.equal((await unpackSong(hash)).same, true, hash);
});
