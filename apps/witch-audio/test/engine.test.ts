import assert from "node:assert/strict";
import { test } from "node:test";
import { compose } from "../src/brain/compose.ts";
import { follow, holding, load, needsIn, needsOf, placeAt, planBar } from "../src/engine/conductor.ts";
import { eventsIn, run } from "../src/engine/strudel.ts";
import type { Playing } from "../src/engine/conductor.ts";
import { AIM, aimFor, fullest } from "../src/engine/loudness.ts";
import { midiOf } from "../src/save/bytes.ts";
import { eventsOf } from "../src/save/score.ts";
import { allSoundNames, drumOf } from "../src/sound/names.ts";
import { OFF, TRACKS } from "../src/types.ts";
import type { Song, Track, TrackId } from "../src/types.ts";

/** Plays a song from start to end without sound. Counts the rendered sounds its bars had not asked for beforehand. */
async function surprises(song: Song) {
  const loaded = await load(song), late: string[] = [];
  let was: Playing | undefined, bars = 0;
  for (let place = placeAt(song, 0) as ReturnType<typeof follow>; place; place = follow(song, place, false), bars++) {
    const known = new Set(needsOf(loaded, place.cycle).map((n) => JSON.stringify(n))), plan = planBar(loaded, place, was);
    was = plan.playing;
    late.push(...needsIn(plan.list.map((x) => x.ev)).map((n) => JSON.stringify(n)).filter((n) => !known.has(n)).map((n) => `bar ${place?.cycle}: ${n}`));
  }
  return { late, bars };
}

test("programs that run at the same time keep to themselves", async () => {
  const [slow, quick] = await Promise.all([
    run('setcpm(30)\nawait new Promise((r) => setTimeout(r, 20))\nkick: s("bd")\n$: s("cp")\nall((x) => x.fast(2))'),
    run('setcpm("60")\n_bass: s("sine")\nlead: note("c3")\ns("hh").p("hats")'),
  ]);
  assert.deepEqual([[...slow.tracks.keys()], slow.cps], [["kick", "$1"], 0.5]);
  assert.deepEqual([[...quick.tracks.keys()], quick.cps], [["lead", "hats"], 1]);
  const count = (p?: Parameters<typeof eventsIn>[0]) => (p ? eventsIn(p, 0, 1).length : 0);
  assert.deepEqual([count(slow.tracks.get("kick")), count(quick.tracks.get("lead"))], [2, 1]);
  assert.deepEqual([...(await run('s("bd sd")')).tracks.keys()], ["$"]);
});

test("every rendered sound is asked for before its bar comes", async () => {
  for (const style of ["peak", "afro", "dubamb"]) {
    const { late, bars } = await surprises({ ...compose(5, { style, length: "short" }), drift: 1 });
    assert.ok(bars > 15);
    assert.deepEqual(late, [], style);
  }
});

test("hand-written code can bring a new sound at any time", async () => {
  const song = compose(3, { style: "peak", length: "short" });
  song.tracks.keys = { ...song.tracks.keys, code: 'note("<c3!18 c6 a1>").s("piano")' };
  song.tracks.perc = { ...song.tracks.perc, code: 's("<~!21 glitch:3>")' };
  assert.deepEqual((await surprises(song)).late, []);
  const loaded = await load(song), at = (cycle: number) => needsOf(loaded, cycle).filter((n) => n.name === "piano" || n.name === "glitch");
  assert.deepEqual(at(18), [{ kind: "tone", name: "piano", midi: 84 }]);
  assert.deepEqual(at(21), [{ kind: "hit", kit: "", name: "glitch", index: 3 }, { kind: "tone", name: "piano", midi: 48 }]);
});

test("a long note is picked up midway, and its sound is ready", async () => {
  const song = compose(3, { style: "peak", length: "short" });
  song.sections[0].on = { ...song.sections[0].on, keys: 2, perc: 2 };
  song.tracks.keys = { ...song.tracks.keys, code: 'note("<c2@3 c6>").s("piano")' };
  song.tracks.perc = { ...song.tracks.perc, code: 's("<cr@4>")' };
  const loaded = await load(song), place = { ...placeAt(song, 0), cycle: 1 };
  const starts = (was?: Playing) => planBar(loaded, place, was).list.filter(({ track }) => track === "keys" || track === "perc");
  // The piano still holds its note for two bars. A cymbal only rings out, so nobody hits it again.
  assert.deepEqual(starts().map(({ ev }) => [ev.at, ev.len, ev.value.note]), [[0, 2, "c2"]]);
  assert.deepEqual(starts(planBar(loaded, placeAt(song, 0)).playing), []);
  const ready = needsOf(loaded, 1).map((n) => JSON.stringify(n));
  for (const need of needsIn(starts().map((x) => x.ev))) assert.ok(ready.includes(JSON.stringify(need)));
});

test("a long note ends where its part, or only one of its sounds, falls silent", async () => {
  const song = compose(3, { style: "peak" }), [layer] = song.tracks.bass.layers;
  const note = (p: number) => ({ ...layer, on: true, steps: 64, notes: [{ s: 0, d: 64, p, v: 0.8 }] });
  const two = { ...song, drift: 0, tracks: { ...song.tracks, bass: { ...song.tracks.bass, layers: [note(0), note(4)] } } };
  const off = Object.fromEntries(TRACKS.map((id) => [id, 0])) as Record<TrackId, 0 | 1 | 2>;
  /** How long each bass note lasts. `form` lists the sections as [bars, how much of the bass plays]. */
  const lengths = async (...form: [bars: number, bass: 0 | 1 | 2][]) => {
    const sections = form.map(([bars, bass]) => ({ ...song.sections[0], bars, end: "none" as const, on: { ...off, bass } }));
    const { bass } = await eventsOf({ ...two, sections });
    return bass.map((n) => [n.at, n.len]);
  };
  assert.deepEqual(await lengths([4, 2]), [[0, 4], [0, 4]]);
  assert.deepEqual(await lengths([1, 2], [3, 2]), [[0, 4], [0, 4]], "both play on");
  assert.deepEqual(await lengths([1, 2], [3, 0]), [[0, 1], [0, 1]], "both stop");
  assert.deepEqual(await lengths([1, 2], [3, 1]), [[0, 4], [0, 1]], "the second one stops");
  assert.deepEqual(await lengths([1, 0], [1, 1], [1, 2]), [[1, 2], [2, 1]], "each is picked up where it comes in, and the song ends");
  const { parts } = await load(two);
  assert.deepEqual(holding(parts.bass, 1, 0.5, song.bpm / 240).map((ev) => ev.part), [0, 1], "an edit picks up each one in its place");
});

/** A song of one section, with typed code on one of its tracks and nothing on the others. */
function typed(code: string, id: TrackId, bars = 1): Song {
  const song = compose(3, { style: "peak", length: "short" });
  const on = Object.fromEntries(TRACKS.map((t) => [t, t === id ? 2 : 0])) as Record<TrackId, 0 | 2>;
  return { ...song, drift: 0, sections: [{ ...song.sections[0], bars, end: "none", on }], tracks: { ...song.tracks, [id]: { ...song.tracks[id], mute: false, code } } };
}

test("typed code goes into the MIDI file at the pitch that is heard", async () => {
  const notes = async (code: string, id: TrackId = "lead") => (await eventsOf(typed(code, id)))[id].map((n) => n.note);
  assert.deepEqual(await notes('note("c3 a#4 60").s("sawtooth")'), [48, 70, 60]);
  assert.deepEqual(await notes('freq("110 440").s("piano")'), [45, 69]);
  assert.deepEqual(await notes('note("c3").freq(440)'), [69], "a frequency counts before a note");
  assert.deepEqual(await notes('s("saw piano white")'), [36, 60], "without a note, each sound has a pitch of its own, and noise has none");
  assert.deepEqual([await notes('s("wind")', "air"), await notes('note("e5").s("sine")', "air")], [[], [76]]);
});

test("a note in the MIDI file is as long and as loud as it is heard", async () => {
  const [first, second] = (await eventsOf(typed('note("c2").s("sawtooth").slow(32).velocity(.5).gain(.8)', "bass", 40))).bass;
  assert.deepEqual([first.at, first.len, first.gain], [0, 32, 0.4]);
  assert.deepEqual([second.at, second.len], [32, 8], "the song ends before the note does");
});

test("the sound decides what is a drum in the MIDI file", async () => {
  const drums = async (code: string, id: TrackId) => (await eventsOf(typed(code, id)))[id].map((n) => (n.drum ? n.note : `pitch ${n.note}`));
  assert.deepEqual(await drums('s("bd sd hh RolandTR808_cp")', "kick"), [36, 38, 42, 39], "a drum without a machine is one from the 909");
  assert.deepEqual(await drums('s("bd white*2 vocal").decay(.05)', "hats"), [36, 44, 44, 44], "noise and unknown sounds go by the track");
  assert.deepEqual(await drums('note("c4 e4").s("piano")', "perc"), ["pitch 60", "pitch 64"], "a tune on a drum track is still a tune");
  assert.deepEqual(await drums('note("c1*2").s("sine").penv(24)', "kick"), [35, 35], "a kick from a synth is a kick");
  assert.deepEqual(await drums('s("hh cp")', "lead"), [42, 39], "a drum on another track is still a drum");
  assert.deepEqual([await drums('note("c2").s("bd")', "bass"), await drums('note("c2").s("bd")', "kick")], [["pitch 36"], [36]], "a tuned drum can be a bass");
  const names = allSoundNames().filter(drumOf), all = await drums(`s("${names.join(" ")}")`, "air");
  assert.equal(all.length, names.length, "every drum has a number");
});

const withPart = (song: Song, id: TrackId, part: Partial<Track>): Song => ({ ...song, tracks: { ...song.tracks, [id]: { ...song.tracks[id], ...part } } });

/** Reads a MIDI file back: the notes of each track that has some. */
function tracksIn(file: Uint8Array) {
  const v = new DataView(file.buffer), out: { name: string; channels: number[]; notes: number[] }[] = [];
  for (let at = 14, end = 0; at < file.length; at = end) {
    end = at + 8 + v.getUint32(at + 4);
    let p = at + 8, name = "";
    const channels = new Set<number>(), notes: number[] = [];
    const amount = () => { let x = 0, byte; do { byte = file[p++]; x = x * 128 + (byte & 127); } while (byte & 128); return x; };
    while (p < end) {
      amount();
      const kind = file[p++];
      if (kind === 0xff) {
        const what = file[p++], size = amount();
        if (what === 3) name = String.fromCharCode(...file.subarray(p, p + size));
        p += size;
      } else {
        if (kind >> 4 === 9) { channels.add(kind & 15); notes.push(file[p]); }
        p += 2;
      }
    }
    if (notes.length) out.push({ name, channels: [...channels], notes });
  }
  return out;
}

test("drums and notes of one part fill two tracks of the MIDI file", async () => {
  const mix = 's("bd hh"), note("c3 e3").s("piano")', on = (id: TrackId, code: string) => midiOf(typed(code, id)).then(tracksIn);
  assert.deepEqual(await on("lead", `stack(${mix})`), [{ name: "lead drums", channels: [9], notes: [36, 42] }, { name: "lead", channels: [2], notes: [48, 52] }]);
  assert.deepEqual(await on("perc", `stack(${mix})`), [{ name: "perc", channels: [9], notes: [36, 42] }, { name: "perc notes", channels: [7], notes: [48, 52] }]);
  const lone = typed('s("bd")', "kick");
  for (const held of [{ mute: true }, { level: OFF }]) assert.deepEqual(tracksIn(await midiOf(withPart(lone, "kick", held))), [], `nobody hears a part with ${JSON.stringify(held)}`);
  // Fills, crashes and the boom of a drop go with the part they are played on.
  const song = compose(3, { style: "peak", length: "short" }), kick = { ...song.tracks.kick, code: 's("bd*4")' };
  assert.ok(song.sections.some((s) => s.kind === "drop"));
  for (const one of [song, { ...song, tracks: { ...song.tracks, kick } }]) {
    const all = tracksIn(await midiOf(one)), names = all.map((t) => t.name);
    assert.deepEqual(names, TRACKS.filter((id) => names.includes(id)));
    assert.deepEqual([...new Set(all[0].notes)].sort(), [35, 36]);
  }
});

test("a file gets its loudness from the section where its parts are heard most", () => {
  const song = compose(3, { style: "peak" }), on = (...ids: TrackId[]) => ({ ...song.sections[0], on: Object.fromEntries(TRACKS.map((id) => [id, ids.includes(id) ? 2 : 0])) as Record<TrackId, 0 | 2> });
  const small = { ...song, sections: [on("hats"), on("kick", "bass", "hats"), on("keys", "air")] };
  assert.deepEqual([fullest(small), fullest(withPart(small, "air", { solo: true })), fullest(withPart(small, "kick", { mute: true }))], [1, 2, 1]);
  assert.equal(fullest(withPart(withPart(small, "kick", { level: OFF }), "bass", { mute: true })), 2);
  // The mixer does not change what the live level works toward.
  const [thin, full] = small.sections.map((s) => aimFor(small, s));
  assert.equal(full, AIM.techno);
  assert.ok(thin < full - 6);
  assert.equal(aimFor(withPart(small, "kick", { mute: true }), small.sections[1]), full);
});
