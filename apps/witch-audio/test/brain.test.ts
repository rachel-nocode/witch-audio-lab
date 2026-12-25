import assert from "node:assert/strict";
import { test } from "node:test";
import { briefFor, readAnswer } from "../src/brain/brief.ts";
import { layerCode, liveLayers, songCode, trackProgram } from "../src/brain/code.ts";
import { tracer } from "../src/brain/trace.ts";
import { compose, nearest, refit, remake, reroll, setChords, staying, transpose, vary } from "../src/brain/compose.ts";
import type { Wish } from "../src/brain/compose.ts";
import { Dice } from "../src/brain/dice.ts";
import { FORMS } from "../src/brain/form.ts";
import { BASSES, CELLS, CHORDS, CLAPS, HATS, KICKS, OPENS, PERC, RIDES, SHAKERS } from "../src/brain/grooves.ts";
import { PROGRESSIONS, chordAt, loopBars, readProgression } from "../src/brain/harmony.ts";
import { readCode, rebase } from "../src/brain/parse.ts";
import { makeLayer } from "../src/brain/parts.ts";
import { HAT_KITS, STYLES, weights } from "../src/brain/styles.ts";
import { SCALES, chordTones, keyName, midiToStep, pitchName, stepToMidi } from "../src/brain/theory.ts";
import { VOICES } from "../src/brain/voices.ts";
import { applyReading } from "../src/brain/wish.ts";
import { eventsIn, run } from "../src/engine/strudel.ts";
import { needFor } from "../src/sound/names.ts";
import { TRACKS } from "../src/types.ts";
import type { Note, Song, TrackId } from "../src/types.ts";

const EXTRA = { perc: ["none", "euclid", "poly", "glitch"], bass: ["none", "acid", "drone"], lead: ["none", "arp", "seq", "motif", "acid", "bells", "chop", "call", "loops"] };

test("every written groove fills whole bars", () => {
  for (const [group, list] of Object.entries({ KICKS, CLAPS, HATS, OPENS, RIDES, SHAKERS, BASSES, CHORDS, CELLS })) {
    for (const [id, pattern] of Object.entries(list)) if (pattern) for (const bar of pattern.split("|")) assert.equal(bar.length, 16, `${group}.${id}: "${bar}"`);
  }
  for (const [id, parts] of Object.entries(PERC)) for (const [voice, pattern] of parts) {
    assert.ok(VOICES[voice], voice);
    for (const bar of pattern.split("|")) assert.equal(bar.length, 16, `PERC.${id}: "${bar}"`);
  }
});

test("styles only name things that exist", () => {
  for (const [id, s] of Object.entries(STYLES)) {
    const check = (text: string, ok: (x: string) => boolean, what: string) => Object.keys(weights(text)).forEach((x) => assert.ok(ok(x), `${id}.${what}: ${x}`));
    const voice = (track: string) => (x: string) => VOICES[x]?.track === track;
    check(s.scales, (x) => x in SCALES, "scales");
    check(s.chords, (x) => x in PROGRESSIONS, "chords");
    check(s.kick, (x) => x === "none" || x in KICKS, "kick");
    check(s.kickSound, voice("kick"), "kickSound");
    check(s.clap, (x) => x === "none" || x in CLAPS, "clap");
    check(s.clapSound, voice("clap"), "clapSound");
    check(s.hats, (x) => x === "none" || x in HATS, "hats");
    check(s.hatKit, (x) => x in HAT_KITS, "hatKit");
    check(s.open, (x) => x === "none" || x in OPENS, "open");
    check(s.perc, (x) => EXTRA.perc.includes(x) || x in PERC, "perc");
    check(s.bass, (x) => EXTRA.bass.includes(x) || x in BASSES, "bass");
    check(s.bassSound, voice("bass"), "bassSound");
    check(s.keys, (x) => x === "none" || x in CHORDS, "keys");
    check(s.keySound, voice("keys"), "keySound");
    check(s.lead, (x) => EXTRA.lead.includes(x), "lead");
    check(s.leadSound, voice("lead"), "leadSound");
    check(s.air, (x) => x === "none" || voice("air")(x), "air");
    check(s.form, (x) => x in FORMS, "form");
    // A part that a style leaves out is borrowed from a neighbour.
    for (const track of TRACKS) assert.ok(nearest(id, s.genre, track), `${id}: nobody to borrow ${track} from`);
  }
  for (const text of Object.values(PROGRESSIONS)) assert.ok(readProgression(text).length);
});

test("every drum and instrument voice has a sound to play", () => {
  for (const [id, v] of Object.entries(VOICES)) {
    if (["sine", "sawtooth", "square", "triangle", "pulse", "supersaw", "white", "pink", "brown"].includes(v.s)) continue;
    const need = needFor(v.bank ? `${v.bank}_${v.s}` : v.s, v.n ?? 0, 60);
    assert.ok(need, id);
    if (need.kind === "hit") assert.equal(need.index, v.n ?? 0, `${id} asks for take ${v.n} but wraps around`);
  }
});

test("scale steps and notes convert both ways", () => {
  for (const scale of Object.keys(SCALES)) for (let root = 0; root < 12; root++) for (let midi = 24; midi < 96; midi++) {
    const { p, a } = midiToStep(root, scale, 3, midi);
    assert.equal(stepToMidi(root, scale, 3, p, a), midi);
  }
});

test("keys, chords and notes are written with the sharps and flats of their key", () => {
  assert.deepEqual([[6, "minor"], [1, "minor"], [3, "minor"], [1, "major"], [2, "dorian"], [6, "phrygian"], [10, "minor"]].map(([root, scale]) => keyName(Number(root), String(scale))), ["F# minor", "C# minor", "Eb minor", "Db major", "D dorian", "F# phrygian", "Bb minor"]);
  assert.deepEqual([chordTones(4, "minor", { deg: 1, q: "tri" }).name, chordTones(5, "minor", { deg: 3, q: "m7" }).name], ["F#dim", "Bbm7"]);
  assert.deepEqual([pitchName(54, 4, "minor"), pitchName(54, 3, "minor"), pitchName(60, 0, "major")], ["F#3", "Gb3", "C4"]);
});

test("the same seed gives the same song", () => {
  const strip = (s: Song) => JSON.stringify({ ...s, id: 0, made: 0 }).replace(/"id":"[^"]+"/g, "");
  assert.equal(strip(compose(4242, { genre: "techno" })), strip(compose(4242, { genre: "techno" })));
});

/** What the code really plays must match the grid on screen, step for step. */
test("generated code plays exactly the notes in the song", async () => {
  let checked = 0;
  for (const style of Object.keys(STYLES)) {
    for (let seed = 1; seed <= 4; seed++) {
      const song = compose(seed * 977, { style });
      song.swing = 0;
      for (const id of TRACKS) {
        for (const layer of song.tracks[id].layers) {
          const voice = VOICES[layer.voice];
          const code = `t: ${layerCode(song, id, layer)}`;
          const { tracks } = await run(code);
          const pattern = tracks.get("t");
          assert.ok(pattern, code);
          if (voice.play === "bed" || (voice.play === "chord" && !layer.notes.length)) continue;
          const bars = Math.min(12, Math.max(2, Math.ceil(layer.steps / 16)));
          const got: string[] = [];
          for (let bar = 0; bar < bars; bar++) {
            for (const e of eventsIn(pattern, bar, song.bpm / 240)) {
              const s = Math.round((bar + e.at) * 16 * 1000) / 1000;
              if (voice.play === "chord") got.push(`${s}`);
              else got.push(`${s}:${voice.play === "note" ? noteOf(e.value.note) : ""}:${Number(e.value.gain).toFixed(2)}`);
            }
          }
          const want: string[] = [];
          for (let base = 0; base < bars * 16; base += layer.steps) {
            for (const h of layer.hits) for (let r = 0; r < (h.r ?? 1); r++) {
              const s = base + h.s + r / (h.r ?? 1);
              if (s < bars * 16) want.push(`${Math.round(s * 1000) / 1000}::${h.v.toFixed(2)}`);
            }
            for (const n of layer.notes) if (base + n.s < bars * 16) want.push(voice.play === "chord" ? `${base + n.s}` : `${base + n.s}:${stepToMidi(song.root, song.scale, layer.oct, n.p, n.a)}:${n.v.toFixed(2)}`);
          }
          assert.deepEqual([...new Set(got)].sort(), [...new Set(want)].sort(), `${style} ${seed} ${id}\n${code}`);
          checked += want.length;
        }
      }
    }
  }
  assert.ok(checked > 5000, `${checked} notes checked`);
});

test("notes drawn by hand sound as drawn: together, held long, and over bar lines", async () => {
  const dice = new Dice(5), song = compose(5, { style: "deep" }), [base] = song.tracks.keys.layers;
  for (let round = 0; round < 80; round++) {
    const steps = dice.pick([1, 3, 5, 8, 12, 16, 24, 32, 48, 64, 128]);
    const notes: Note[] = [];
    for (let i = dice.int(1, 9); i > 0; i--) {
      const s = dice.int(0, steps - 1), n = { s, d: dice.int(1, steps - s), p: dice.int(-3, 9), v: 0.7 };
      if (!notes.some((o) => o.p === n.p && o.s < n.s + n.d && n.s < o.s + o.d)) notes.push(n);
    }
    const code = `t: ${layerCode(song, "lead", { ...base, voice: "bleep", steps, notes })}`;
    const pattern = (await run(code)).tracks.get("t");
    assert.ok(pattern);
    const got: string[] = [], want: string[] = [], bars = Math.max(3, Math.ceil(steps / 16) * 2);
    for (let bar = 0; bar < bars; bar++) for (const e of eventsIn(pattern, bar, 0.5)) got.push(`${Math.round((bar + e.at) * 16)}+${Math.round(e.len * 16)}:${noteOf(e.value.note)}`);
    for (let from = 0; from < bars * 16; from += steps) for (const n of notes) if (from + n.s < bars * 16) want.push(`${from + n.s}+${n.d}:${stepToMidi(song.root, song.scale, base.oct, n.p)}`);
    assert.deepEqual(got.sort(), want.sort(), code);
  }
});

test("every chord starts when the song says so, also in the middle of a bar", async () => {
  const dice = new Dice(6);
  for (let round = 0; round < 40; round++) {
    const shapes = Array.from({ length: dice.int(1, 5) }, () => ({ deg: dice.int(0, 6), q: dice.pick(["tri", "7", "9"] as const), bars: dice.pick([0.5, 0.5, 1, 1.5, 2, 3]) }));
    const song = setChords(compose(round, { style: "deep" }), shapes);
    for (const [track, voice] of [["keys", "stab"], ["air", "airstrings"]] as const) {
      const code = `t: ${layerCode(song, track, makeLayer(voice, dice, {}))}`;
      const pattern = (await run(code)).tracks.get("t");
      assert.ok(pattern);
      for (let half = 0; half < loopBars(song.chords) * 4; half++) {
        const now = pattern.queryArc(half / 2 + 0.1, half / 2 + 0.11).map((h) => noteOf(h.value.note) % 12), chord = chordAt(song.chords, half * 8).notes.map((n) => n % 12);
        assert.ok(now.length && now.every((n) => chord.includes(n)), `${shapes.map((c) => c.bars)} at ${half / 2}\n${code}`);
      }
    }
  }
});

const noteOf = (n: string | number) => {
  if (typeof n === "number") return n;
  const m = /^([A-Ga-g])([#b]*)(-?\d+)$/.exec(n);
  if (!m) throw new Error(`odd note ${n}`);
  const pc = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()] as number;
  return 12 * (Number(m[3]) + 1) + pc + [...m[2]].reduce((x, c) => x + (c === "#" ? 1 : -1), 0);
};

test("whole programs run, and edits keep them valid", async () => {
  for (const style of Object.keys(STYLES)) {
    let song = compose(style.length * 31337, { style });
    song = refit(song, { macros: { ...song.macros, density: 0.9, weird: 1, mood: 0.1 } });
    song = transpose(song, (song.root + 5) % 12);
    for (const id of TRACKS) if (song.tracks[id].layers.length) song = vary(reroll(song, id, "sound"), id, 0.5);
    const { tracks, cps } = await run(songCode(song));
    assert.ok(Math.abs((cps ?? 0) - song.bpm / 240) < 1e-3, `${style} tempo`);
    for (const id of TRACKS) assert.equal(tracks.has(id), trackProgram(song, id) !== "", `${style} ${id}`);
  }
});

test("programs that start together do not get each other's notes", async () => {
  const [low, high] = await Promise.all([run('bass: note("c1")'), run('lead: note("c5 e5")')]);
  assert.deepEqual([[...low.tracks.keys()], [...high.tracks.keys()]], [["bass"], ["lead"]]);
  await assert.rejects(run("bass: nothing()"));
  assert.deepEqual([...(await run('keys: note("c3")')).tracks.keys()], ["keys"]);
});

test("locked parts survive a refit", () => {
  const song = compose(99, { style: "deep" });
  song.tracks.bass.lock = true;
  const next = refit(song, { macros: { ...song.macros, energy: 1, density: 1 } });
  assert.deepEqual(next.tracks.bass.layers, song.tracks.bass.layers);
});

test("a new song keeps what is locked, and nothing else", () => {
  const old = compose(5, { style: "peak" });
  const locked = (...ids: TrackId[]): Song => ({ ...old, tracks: { ...old.tracks, ...Object.fromEntries(ids.map((id) => [id, { ...old.tracks[id], lock: true }])) } });
  const harmony = ({ root, scale, chords }: Song) => ({ root, scale, chords });

  // Drums go with any harmony: the tempo stays, key and chords are new, and a sound asked for by name still arrives.
  const wish: Wish = { style: "deep", sounds: { keys: "pianohouse" } };
  const drums = remake(locked("kick"), 77, wish);
  assert.deepEqual(drums.tracks.kick.layers, old.tracks.kick.layers);
  assert.equal(drums.bpm, old.bpm);
  assert.deepEqual(harmony(drums), harmony(compose(77, wish)));
  assert.equal(drums.tracks.keys.layers[0].voice, "pianohouse");
  assert.notDeepEqual(drums.tracks.bass.layers, old.tracks.bass.layers);

  // Notes stay with their chords, and move along to another key.
  assert.deepEqual(harmony(remake(locked("bass"), 77, wish)), harmony(old));
  const moved = remake(locked("bass"), 77, { ...wish, root: (old.root + 2) % 12 });
  assert.deepEqual(moved.tracks.bass.layers, old.tracks.bass.layers);
  assert.equal(moved.root, (old.root + 2) % 12);
  assert.deepEqual(moved.chords.map((c) => c.deg), old.chords.map((c) => c.deg));

  // What is asked for by name wins over the lock.
  const layers = compose(6, { style: "acid" }).tracks.bass.layers;
  const given = remake(locked("bass", "clap"), 77, { parts: { bass: layers }, without: ["clap"] });
  assert.deepEqual(given.tracks.bass.layers, layers);
  assert.ok(given.tracks.clap.mute && given.tracks.clap.lock);
  assert.deepEqual(staying(locked("bass", "clap"), { parts: { bass: layers } }), ["clap"]);

  // A part that Claude wrote survives a slider, but not the next song.
  assert.deepEqual(refit(given, { macros: { ...given.macros, density: 1 } }).tracks.bass.layers, layers);
  const loose = { ...given, tracks: { ...given.tracks, clap: old.tracks.clap } };
  assert.equal(songCode(remake(loose, 78, wish)), songCode(compose(78, wish)));
});

test("sections add up and always make sound", () => {
  for (const style of Object.keys(STYLES)) for (let seed = 0; seed < 8; seed++) {
    const song = compose(seed * 131 + 7, { style });
    const bars = song.sections.reduce((n, s) => n + s.bars, 0);
    assert.ok(bars >= 48 && bars <= 160, `${style}: ${bars} bars`);
    for (const s of song.sections) assert.ok(TRACKS.some((id) => s.on[id] > 0 && song.tracks[id].layers.length), `${style} ${s.kind} is silent`);
    assert.ok(loopBars(song.chords) % 1 === 0);
  }
});

test("the code view reads its own code back without changing anything", () => {
  for (const style of Object.keys(STYLES)) {
    const song = compose(77, { style, without: ["bass"] });
    const { song: back, changed } = readCode(song, songCode(song));
    assert.deepEqual(changed, [], style);
    assert.equal(back, song);
    assert.equal(back.tracks.bass.mute, true);
  }
});

test("edited and pasted code lands on the right tracks", () => {
  const song = compose(5, { style: "deep" });
  const edited = readCode(song, songCode(song).replace(/kick: [\s\S]*?\n\n/, 'kick: s("bd*4")\n\n').replace(/setcpm\([^)]*\)/, "setcpm(130/4)"));
  assert.deepEqual(edited.changed, ["kick"]);
  assert.equal(edited.song.tracks.kick.code, 's("bd*4")');
  assert.equal(edited.song.bpm, 130);
  assert.equal(edited.song.tracks.bass.code, undefined);
  const quiet = readCode(song, songCode(song).replace("\nbass:", "\n_bass:"));
  assert.deepEqual([quiet.changed, quiet.song.tracks.bass.mute, quiet.song.tracks.bass.code], [["bass"], true, undefined]);

  const pasted = readCode(song, 'setcps(0.5)\nconst x = 2\n$: s("bd*4, [~ cp]*2").fast(x)\n$: note("c2 eb2").s("sawtooth")\nmyBass: note("c1*8")');
  assert.equal(pasted.song.bpm, 120);
  assert.equal(pasted.song.extra, "const x = 2");
  assert.equal(pasted.song.tracks.bass.code, 'note("c1*8")');
  assert.match(pasted.song.tracks.kick.code ?? "", /^s\("bd\*4/);
  assert.equal(TRACKS.filter((id) => pasted.song.tracks[id].code).length, 3);

  assert.equal(readCode(song, 's("bd sd")').changed.length, 8);
  assert.throws(() => readCode(song, "kick: s('bd'"), /Line 1/);
});

test("lines that belong to no part still run one after the other", () => {
  const text = 'setcpm(30);\n[1, 2].map(String);\nconst xs = [1];\nkick: s("bd").fast(xs[0]);\n[0].forEach((i) => { xs[i] = 4; });\n(() => { xs.push(5); })()';
  const { song } = readCode(compose(5), text), run = new Function(`${song.extra}\nreturn xs`);
  assert.deepEqual([song.bpm, run(), song.tracks.kick.code], [120, [4, 5], 's("bd").fast(xs[0])']);
  const again = readCode(song, songCode(song));
  assert.deepEqual([again.changed, again.song === song], [[], true]);
  assert.equal(readCode(song, "const a = 1;\nlet b = 2;\nkick: s('bd')").song.extra, "const a = 1\nlet b = 2", "no more semicolons than it takes");
});

test("turning the tempo in the code leaves every part on the grid", () => {
  const song = compose(42, { style: "peak" }), at = (bpm: number) => songCode(song).replace(/setcpm\([^)]*\)/, `setcpm(${bpm}/4)`);
  const first = readCode(song, at(120)), second = readCode(first.song, at(121), first.said);
  assert.deepEqual([first.changed, second.changed, second.song.bpm], [[], [], 121]);
  // The text still has the kick's times of the old tempo. Without its past that looks like something typed.
  assert.deepEqual(readCode(first.song, at(121)).changed, ["kick"]);
});

test("spaces count inside a pattern and nowhere else", () => {
  const { song } = readCode(compose(5), 'lead: n("1 2").s("sine")');
  assert.deepEqual(readCode(song, 'lead:\n  n( "1 2" )\n    .s("sine")').changed, []);
  const joined = readCode(song, 'lead: n("12").s("sine")');
  assert.deepEqual([joined.changed, joined.song.tracks.lead.code], [["lead"], 'n("12").s("sine")']);
  assert.deepEqual(readCode(song, 'lead: n("1 2") // .fast(2)\n  .s("sine")').changed, ["lead"]);
});

test("code that arrives late leaves later changes alone", () => {
  const before = compose(5), { song: after } = readCode(before, songCode(before).replace(/setcpm\([^)]*\)/, "setcpm(100/4)").replace(/kick: [\s\S]*?\n\n/, 'kick: s("bd*4")\n\n'));
  assert.equal(rebase(before, after, before), after);
  const now = { ...before, name: "New name", tracks: { ...before.tracks, hats: { ...before.tracks.hats, mute: true }, kick: { ...before.tracks.kick, vol: 0.1 } } };
  const both = rebase(before, after, now);
  assert.deepEqual([both.name, both.bpm, both.tracks.hats.mute], ["New name", 100, true]);
  assert.deepEqual([both.tracks.kick.code, both.tracks.kick.vol], ['s("bd*4")', 0.1]);
});

test("an answer from Claude only lets through what the app knows", () => {
  const song = compose(7, { genre: "techno", style: "dub" });
  assert.match(briefFor("a sad robot", song), /a sad robot/);
  const r = readAnswer({
    mode: "new", say: "A slow robot waltz.", name: "Tin Tears", style: "melodic", bpm: "118", key: 14, scale: "dorian",
    sliders: { mood: 0.1, energy: 9, fun: 1 }, without: ["clap", "cowbell"], sounds: { bass: "sub", lead: "nope" },
    chords: [[0, "9", 2], [9, "7", 1], [3, "wrong", 1], [5, "7", 99]], length: "short", form: "spiral",
    parts: {
      lead: [{ sound: "bleep", steps: 16, notes: [[0, 1.6667, 0, 0.9], [4, 0.25, 99, 3], [40, 1, 2, 1], "x"] }],
      kick: { sound: "k909", steps: 16, hits: [[0, 1], [0, 1], 8, [99, 1]] },
      clap: [{ sound: "cp909", hits: [4] }], bass: [{ sound: "rm -rf", notes: [[0, 1, 0, 1]] }],
    },
  }, song, "a sad robot");
  assert.ok(r);
  const { wish } = r;
  assert.deepEqual([r.isNew, r.say, wish.name, wish.style, wish.genre, wish.bpm, wish.root, wish.scale], [true, "A slow robot waltz.", "Tin Tears", "melodic", "techno", 118, 2, "dorian"]);
  assert.deepEqual([wish.macros, wish.without, wish.sounds, wish.length, wish.form], [{ mood: 0.1, energy: 1 }, ["clap"], { bass: "sub" }, "short", undefined]);
  assert.deepEqual(wish.shapes, [{ deg: 0, q: "9", bars: 2 }, { deg: 2, q: "7", bars: 1 }, { deg: 5, q: "7", bars: 8 }]);
  assert.deepEqual(Object.keys(wish.parts ?? {}).sort(), ["kick", "lead"]);
  assert.deepEqual(wish.parts?.kick?.[0].hits.map((h) => h.s), [0, 8]);
  assert.deepEqual(wish.parts?.lead?.[0].notes.map((n) => [n.s, n.d, n.p, n.v]), [[0, 2, 0, 0.9], [4, 1, 24, 1]]);
  const made = compose(9, wish);
  assert.equal(made.name, "Tin Tears");
  assert.equal(made.tracks.lead.layers[0].voice, "bleep");
  assert.ok(made.tracks.clap.mute && made.tracks.kick.written);
  // A small change moves only what it names.
  const small = readAnswer({ mode: "change", keep: ["bass", "drums"], with: ["air", 3], add: ["rain", "felt", "nope"], turn: { hats: { level: -60, tone: "0.5", fun: 1 }, moon: { level: 2 } } }, song, "x");
  assert.ok(small && !small.isNew);
  assert.deepEqual(small.wish.keep, ["bass"]);
  assert.deepEqual(small.tasks, [{ do: "show", id: "air" }, { do: "add", voice: "rain" }, { do: "add", voice: "felt" }, { do: "turn", id: "hats", knob: "level", by: -12 }, { do: "turn", id: "hats", knob: "tone", by: 0.5 }]);
  const { tracks } = applyReading(song, small);
  assert.deepEqual([tracks.hats.level, tracks.hats.knobs.tone, tracks.air.mute], [-12, 0.5, false]);
  assert.ok(tracks.air.layers.some((l) => l.voice === "rain") && tracks.keys.layers.some((l) => l.voice === "felt"));
  assert.deepEqual([tracks.kick, tracks.lead], [song.tracks.kick, song.tracks.lead]);
  for (const junk of [null, "hello", 12, [], {}, { say: "Hi" }, { style: "polka" }]) assert.equal(readAnswer(junk, song, "x"), null);
});

test("a playing note finds its own place in the shown code", async () => {
  for (const [style, seed] of [["deep", 3], ["hypnotic", 8], ["glass", 2], ["garage", 5]] as const) {
    let song = compose(seed, { style });
    song = { ...song, extra: "const own = 1", tracks: { ...song.tracks, perc: { ...song.tracks.perc, code: 's("bd [hh cp]").gain(".5 .7")' } } };
    const listing = songCode(song), find = tracer(song, listing);
    let checked = 0;
    for (const id of TRACKS) {
      const track = song.tracks[id];
      const programs = track.code !== undefined ? [trackProgram(song, id)] : liveLayers(track).map((l) => trackProgram(song, id, l));
      for (const [part, program] of programs.entries()) {
        const { tracks } = await run(program);
        for (const pattern of tracks.values()) for (const ev of eventsIn(pattern, 0, 0.5)) for (const src of ev.src) {
          const at = find(id, part, src);
          if (!at) continue;
          assert.equal(listing.slice(at.start, at.end), program.slice(src.start, src.end), `${style} ${id}`);
          checked++;
        }
      }
    }
    assert.ok(checked > 30, `${style}: ${checked}`);
  }
});
