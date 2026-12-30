import assert from "node:assert/strict";
import { test } from "node:test";
import { compose, refit, remake } from "../src/brain/compose.ts";
import { harmonyOf } from "../src/brain/parts.ts";
import { firstPeak } from "../src/brain/form.ts";
import { voiced } from "../src/brain/code.ts";
import { BASSES, CHORDS, CLAPS, FIGURES, HATS, KICKS } from "../src/brain/grooves.ts";
import { STYLES, weights } from "../src/brain/styles.ts";
import { alone, performAll, tapped } from "../src/brain/tasks.ts";
import { SCALES, stepToMidi } from "../src/brain/theory.ts";
import { VOICES, isShort, isSlow, kindOf } from "../src/brain/voices.ts";
import { goesBy, isRhythm } from "../src/brain/vocabulary.ts";
import { EXAMPLES, applyReading, readWish } from "../src/brain/wish.ts";
import { OFF, TRACKS, isOpen } from "../src/types.ts";
import type { Song, Track, TrackId } from "../src/types.ts";

/** What each wish means while a peak time techno song is open. */
const WISHES: Record<"new" | "change", Record<string, string>> = {
  new: {
    "dark dub techno in F minor, no hats, 122": "dub techno, 122 BPM, F minor, dark, no hats",
    "new song but keep the kick": "a new song, keep kick",
    "surprise me": "a new song",
    "make me a techno track with a piano": "techno, with felt piano",
    "house with organ at 124": "classic house, 124 BPM, with club organ",
    "deep house piano": "deep house, house piano",
    "techno but slower": "techno, slower",
    "dark techno but not so hard": "techno, dark, less hard",
    "something dark and slow with bells": "a new song, dark, slow, with fm bell",
    "lofi beats to study to": "study beats lofi",
    "lofi": "lofi",
    "lo-fi hip hop": "lofi",
    "UK garage": "UK garage",
    "UKG at 132": "UK garage, 132 BPM",
    "2-step": "2-step UK garage",
    "speed garage with an organ": "speed garage, with club organ",
    "jazzy lofi": "jazz hop lofi",
    "boom bap": "boom bap lofi",
    "lofi house": "lo-fi house",
    "lofi techno": "techno, lofi",
    "garage techno": "techno, garage",
    "something like burial at 134": "future garage, 134 BPM",
    "ambient with rain, birds and piano": "dawn ambient, with rain and birds and felt piano",
    "sad piano": "a new song, sad, felt piano",
    "acid": "acid techno, acid saw",
    "deep house seed 42": "deep house, seed 42",
    "acid house": "classic house, acid saw",
    "house piano": "classic house, house piano",
    "music for coding": "a new song, coding",
    "techno with afro percussion": "techno, with afro percussion",
    "techno with a long intro and no breaks": "techno, with longer intro, no break",
    "breakbeat techno": "techno, with breakbeat drums",
    "minimal techno, four on the floor, offbeat hats": "minimal techno, four on the floor kick, offbeat hats",
    "happy techno": "techno, happy",
    "sinister ambient": "dark ambient, sinister",
    "late-night house": "deep house",
    "berlin school ambient": "space ambient",
    "latin techno": "techno, latin",
    "jazzy": "deep house",
    "disco strings": "french touch, synth strings",
    "music for a restaurant": "deep house",
  },
  change: {
    "add a piano": "add felt piano",
    "add a house piano": "add house piano",
    "remove the piano": "no piano",
    "swap the piano for an organ": "club organ instead of felt piano",
    "a rhodes instead of the piano": "electric piano instead of felt piano",
    "make the kick an 808": "808",
    "909 hats": "909 hats",
    "808 for the kick": "808",
    "strings for the chords": "synth strings",
    "play the melody on a piano": "piano melody",
    "bells instead of the chords": "fm bell instead of chords",
    "add pads": "add pads",
    "stabs instead of pads": "stabs instead of pads",
    "add a break and a piano": "add break, add felt piano",
    "dusty drums": "dusty drums",
    "sad melody": "sad melody",
    "make the chords happier": "happier chords, major",
    "make it happier": "happier, major",
    "make it jazzier": "jazzier",
    "make it dub and latin": "dub techno, latin",
    "broken chords": "arpeggiated lead",
    "808 drums": "808 drums",
    "no kick, hats louder": "no kick, louder hats",
    "bass louder and darker": "louder bass, darker bass",
    "turn the bass down a bit": "quieter bass",
    "the bass is too loud": "quieter bass",
    "the pads are too dark": "less dark pads",
    "make the bass darker and dirtier": "darker bass, dirtier bass",
    "harder kick and softer hats": "harder kick, softer hats",
    "less reverb on the clap": "less reverb on clap",
    "less reverb": "less reverb",
    "kick, clap and hats louder": "louder kick and clap and hats",
    "only drums and bass": "only drums and bass",
    "mute everything but the kick": "no everything except kick",
    "bring back the clap": "add clap",
    "i don't like the bass": "new bass",
    "another kick sound": "new kick sound",
    "same drums, new melody": "keep drums, new melody",
    "make it darker but keep the melody": "darker, keep melody",
    "keep the bass, change everything else": "keep bass, new everything else",
    "busier hats": "busier hats",
    "make it faster": "faster",
    "too fast": "slower",
    "5 bpm faster": "5 BPM faster",
    "make it ambient": "space ambient",
    "make it lofi": "study beats lofi",
    "turn it into uk garage": "speed garage",
    "make the drums more garage": "garage drums",
    "add a guitar": "add nylon guitar",
    "make the bass wobble": "wobble",
    "darker bassline": "darker bassline",
    "turn it into deep house": "deep house",
    "chords in F# minor": "F# minor",
    "drop the bass": "louder bass",
    "drop the bass an octave": "bass an octave down",
    "make the lead higher": "higher lead",
    "transpose up 3": "3 semitones up to G# minor",
    "soften the lead": "softer lead",
    "randomize the drums": "new drums",
    "the hats are too harsh": "softer hats",
    "put some echo on the clap": "more echo on clap",
    "longer release on the pads": "longer pads",
    "strip it back": "less busy",
    "jazzy chords": "jazzy chords",
    "make the drums more house": "house drums",
    "make the intro longer": "longer intro",
    "16 bar intro": "16 bar intro",
    "the second break is too long": "shorter second break",
    "add a break before the drop": "add break before the drop",
    "add another drop": "add drop",
    "no intro, longer drop": "no intro, longer drop",
    "louder bass, no kick and no hats in the intro": "louder bass, no kick in the intro, no hats in the intro",
    "no kick until the drop": "no kick until the drop",
    "bring the bass in at the drop": "add bass in the drop",
    "in the break, only pads": "only pads in the break",
    "start with just the drums": "only drums in the intro",
    "a longer intro with just drums": "longer intro, only drums in the intro",
    "longer intro and no hats": "longer intro, no hats",
    "make the intro louder and longer": "longer intro, louder intro",
    "cut the intro in half": "shorter intro",
    "add a break with pads before the drop": "add break before the drop, with pads in the break",
    "no melody in the intro and outro": "no melody in the intro and in the outro",
    "drop with more bass": "more bass in the drop",
    "the drop needs more bass and less hats": "more bass in the drop, quieter hats in the drop",
    "make the break darker": "darker break",
    "darker bass in the break": "darker bass in the break",
    "more reverb on the clap in the break": "more reverb on clap",
    "add a break with a riser": "add break, with riser in the break",
    "less energy in the break": "quieter break",
    "make the break ambient": "no drums in the break",
    "add a riser before the drop": "add riser before the drop",
    "silence before the drop": "gap before the drop",
    "let the drums drop out before the drop": "no drums before the drop",
    "no fills": "no fills",
    "more sidechain": "more sidechain",
    "sidechain the bass to the kick": "more sidechain on bass",
    "the pumping is too much": "less sidechain",
    "put the clap on the right": "clap to the right",
    "faster hats": "faster hats",
    "four on the floor": "four on the floor kick",
    "kick on every beat": "four on the floor kick",
    "clap on 2 and 4": "backbeat clap",
    "16th note hats": "sixteenth note hats",
    "one note bass": "one note bass",
    "offbeat hats and a rolling bass": "offbeat hats, rolling bass",
    "make the hats offbeat, bass louder": "offbeat hats, louder bass",
    "hats and bass rolling": "rolling hats and bass",
    "offbeat hats and a piano": "offbeat hats and felt piano",
    "rolling, darker bass": "darker rolling bass",
    "broken beat": "broken drums",
    "half-time drums": "half time drums",
    "half time beat": "half time drums",
    "no four on the floor": "broken kick",
    "add an arpeggio": "add arpeggiated lead",
    "louder arp": "louder arp",
    "make the bass groove more": "groovier bass",
  },
};

test("everyday wishes are read the way they are meant", () => {
  const open = compose(7, { style: "peak" });
  for (const [kind, wishes] of Object.entries(WISHES)) for (const [text, heard] of Object.entries(wishes)) {
    const r = readWish(text, open);
    assert.deepEqual([r.heard.join(", "), r.isNew ? "new" : "change", r.missed], [heard, kind, []], text);
  }
});

test("the examples in the empty box all work", () => {
  for (const style of ["peak", "deep", "drift"]) for (const text of EXAMPLES) {
    const song = compose(3, { style }), r = readWish(text, song);
    assert.ok(r.heard.length && !r.missed.length && text.length <= 26, text);
    assert.equal(r.isNew, [EXAMPLES[0], "deep house with an organ", "speed garage at 134", "rainy lofi with a piano", "jungle with a siren", "liquid drum and bass, 174", "uplifting trance", "amapiano with a piano"].includes(text), `${style}: ${text}`);
    if (!r.isNew) assert.ok(applyReading(song, r) !== song || (style === "drift" && text === "make it ambient"), `${style}: ${text}`);
  }
});

test("the fast genres go by many names", () => {
  for (const [text, genre, style] of [
    ["jungle", "jungle"], ["amen break", "jungle", "jungle"], ["ambient jungle", "jungle", "atmospheric"],
    ["drum and bass", "dnb"], ["drum & bass", "dnb"], ["drum n bass", "dnb"], ["d&b", "dnb"], ["jump up dnb", "dnb", "jumpup"],
    ["trance", "trance"], ["psy trance", "trance", "psytrance"], ["private school amapiano", "amapiano", "privateschool"],
  ]) {
    const { isNew, missed, wish } = readWish(text, compose(7, { style: "peak" }));
    assert.deepEqual([isNew, missed, wish.genre, wish.style], [true, [], genre, style], text);
  }
  assert.equal(readWish("add a log drum", compose(7, { style: "deep" })).isNew, false);
});

test("words the reader does not know are named, not guessed", () => {
  assert.deepEqual(readWish("make it sound like a sad robot").missed, ["robot"]);
  // A melody has no offbeat rhythm of its own, and nothing else happens to it either.
  assert.deepEqual([readWish("offbeat melody", compose(7, { style: "peak" })).missed, readWish("offbeat melody", compose(7, { style: "peak" })).tasks], [["offbeat"], []]);
  for (const [text, word] of [["zorblax", "zorblax"], ["polka", "polka"], ["make the bass sneeze", "sneeze"], ["slap bass", "slap"]]) {
    const { heard, missed } = readWish(text);
    assert.deepEqual([heard, missed], [[], [word]]);
  }
});

const notes = (song: Song, id: TrackId) => song.tracks[id].layers.map((l) => [l.voice, l.steps, l.hits, l.notes]);
const voices = (song: Song, id: TrackId) => song.tracks[id].layers.map((l) => l.voice);

test("a change does what was asked and leaves the rest alone", () => {
  const song = compose(9, { style: "deep" }), here = firstPeak(song.sections);
  const after = (text: string, from = song) => {
    const r = readWish(text, from);
    assert.equal(r.isNew, false, text);
    return applyReading(from, r, here);
  };
  /** The parts that sound different now. */
  const changed = (next: Song, from = song) => TRACKS.filter((id) => { const [a, b] = [from, next].map(({ tracks }) => { const { layers, mute, level, knobs } = tracks[id]; return JSON.stringify([layers.map((l) => ({ ...l, id: "" })), mute, level, knobs]); }); return a !== b; });

  const darker = after("make it darker and faster");
  assert.ok(darker.macros.mood < song.macros.mood);
  assert.equal(darker.bpm, song.bpm + 4);

  assert.deepEqual([changed(after("no kick")), after("no kick").tracks.kick.mute], [["kick"], true]);
  assert.deepEqual([changed(after("bass louder")), after("bass louder").tracks.bass.level], [["bass"], 3]);
  const bass = (part: Partial<Track>) => ({ ...song, tracks: { ...song.tracks, bass: { ...song.tracks.bass, ...part } } });
  assert.equal(after("bass louder", bass({ mute: true, solo: true })).tracks.bass.level, 3, "solo counts more than mute, so this part is heard");
  assert.equal(after("bass louder", bass({ level: OFF })).tracks.bass.level, 0, "a fader that is off goes back to where it rests");
  assert.deepEqual(TRACKS.filter((id) => !isOpen(after("no bass", bass({ solo: true })), id)), ["bass"], "a part that was alone goes, and the others come back");
  assert.deepEqual([changed(after("darker bass")), after("darker bass").tracks.bass.knobs.tone, after("darker bass").macros], [["bass"], -0.4, song.macros]);
  assert.deepEqual(after("less reverb on the clap").tracks.clap.knobs.room, -0.4);
  assert.deepEqual(after("keep the kick").tracks.kick.lock, true);
  assert.deepEqual(TRACKS.filter((id) => !after("only drums and bass").tracks[id].mute), ["kick", "clap", "hats", "perc", "bass"]);

  // A sound joins in or takes over, and can be taken out again.
  const strings = after("add strings");
  assert.deepEqual([changed(strings), voices(strings, "keys")], [["keys"], [...voices(song, "keys"), "strings"]]);
  assert.deepEqual(voices(after("remove the strings", strings), "keys"), voices(song, "keys"));
  assert.ok(voices(after("add congas"), "perc").includes("congahi"));
  const marimba = after("swap the lead for a marimba");
  assert.deepEqual([changed(marimba), voices(marimba, "lead")[0]], [["lead"], "marimba"]);
  const machine = after("808 drums");
  assert.ok((["kick", "clap", "hats"] as const).every((id) => machine.tracks[id].layers.every((l) => /^(808|Shaker|Egg|909 ride)/.test(VOICES[l.voice].label))), JSON.stringify(TRACKS.map((id) => voices(machine, id))));
  machine.tracks.hats.layers.forEach((l, i) => assert.equal(kindOf(l.voice), kindOf(song.tracks.hats.layers[i].voice)));

  // What was asked for stays when a slider writes the notes again.
  for (const next of [strings, marimba, machine]) {
    const later = refit(next, { macros: { ...next.macros, density: 0.9, energy: 0.8 } });
    for (const id of changed(next)) for (const voice of voices(next, id)) if (voice === "strings" || voice === "marimba" || voice === "k808") assert.ok(voices(later, id).includes(voice), voice);
  }

  const kept = after("make it much weirder but keep the melody");
  assert.deepEqual(notes(kept, "lead"), notes(song, "lead"));
  const others = after("keep the bass, change everything else");
  assert.deepEqual(TRACKS.filter((id) => JSON.stringify(notes(others, id)) === JSON.stringify(notes(song, id))), ["bass"]);
  const count = (s: Song) => s.tracks.hats.layers.reduce((n, l) => n + (l.hits.length * 16) / l.steps, 0);
  assert.ok(count(after("much busier hats")) > count(song));
  assert.deepEqual(changed(after("much busier hats")), ["hats"]);
  // Simpler only takes notes away. It writes no new ones, whatever the dice say.
  const steps = (s: Song) => s.tracks.hats.layers.flatMap((l) => l.hits.map((h) => `${l.voice} ${h.s}`)), had = steps(song);
  for (let i = 0; i < 5; i++) {
    const left = steps(after("simpler hats"));
    assert.ok(left.length < had.length && left.every((x) => had.includes(x)));
  }

  const bars = (s: Song) => s.sections.reduce((n, x) => n + x.bars, 0), long = after("make it longer and steady");
  assert.ok(bars(long) > bars(after("make it shorter")));
  assert.equal(long.drift, 0.1);
  // What is so already stays as it is, and the app can say so.
  for (const text of ["make it house", "mute the hats", "808 kick", "keep the bass", "in F# minor", "only drums", "at 130", "make it steady"]) {
    const once = applyReading(song, readWish(text, song), here);
    assert.equal(applyReading(once, readWish(text, once), here), once, text);
  }
});

test("a wish can change the shape of a song", () => {
  const song = compose(4, { style: "peak", form: "club" }), here = firstPeak(song.sections);
  const after = (text: string, from = song) => applyReading(from, readWish(text, from), here);
  const shape = (s: Song) => s.sections.map((x) => `${x.kind}${x.bars}`).join(" ");
  const was = "intro8 groove16 lift16 break16 build8 drop32 groove16 drop16 outro8";
  assert.equal(shape(song), was);
  for (const [text, now] of [
    ["longer intro", was.replace("intro8", "intro16")],
    ["a bit shorter break", was.replace("break16", "break12")],
    ["24 bar outro", was.replace("outro8", "outro24")],
    ["make the last drop longer", was.replace("drop16", "drop32")],
    ["no breaks", was.replace("break16 ", "")],
    ["remove the first drop", was.replace("drop32 ", "")],
    ["add a break before the drop", was.replace("drop16", "break16 drop16")],
    ["add a build", was.replace("drop16", "build8 drop16")],
    ["add another drop", was.replace(" outro8", " break8 drop32 outro8")],
    ["add an intro", was],
  ]) assert.equal(shape(after(text)), now, text);
  assert.equal(after("add an intro"), song);
  const flat = after("no breaks"), lacks = (text: string) => readWish(text, flat).lacks;
  assert.deepEqual([after("no kick in the break", flat), lacks("no kick in the break"), lacks("longer break"), lacks("a drum break"), lacks("longer drop")], [flat, "break", "break", undefined, undefined]);

  const heard = (s: Song, id: TrackId) => s.sections.map((x) => x.on[id]).join("");
  assert.match(heard(after("no kick until the drop"), "kick"), /^00000[12]/);
  const quiet = after("only pads in the break").sections[3].on;
  assert.deepEqual(TRACKS.filter((id) => quiet[id]), ["keys"]);
  // "Without drums" is about the new break only, and holding back brings nothing in.
  const both = after("add a break without drums before the last drop", after("drums in the break"));
  for (const id of ["kick", "clap", "hats", "perc"] as const) assert.equal(both.sections.filter((s) => s.kind === "break").map((s) => s.on[id]).join(""), "20", id);
  const soft = after("make the break darker"), full = after("a louder break", soft), break_ = (s: Song) => TRACKS.map((id) => s.sections[3].on[id]).join("");
  assert.equal(break_(soft), break_(song).replaceAll("2", "1"));
  assert.equal(break_(full), break_(song).replaceAll("1", "2"));
  assert.deepEqual(soft.sections.filter((_, i) => i !== 3), song.sections.filter((_, i) => i !== 3));
  const low = after("darker drums in the drop");
  assert.deepEqual(low.sections.map((s) => s.on.hats), song.sections.map((s) => (s.kind === "drop" ? 1 : s.on.hats)));
  assert.equal(low.tracks, song.tracks);
  // The bass plays in full there already, so all that is left is to turn it up.
  const louder = after("drop with more bass");
  assert.deepEqual([louder.tracks.bass.level, louder.sections], [song.tracks.bass.level + 3, song.sections]);
  assert.equal(heard(after("hats in the break", after("mute the hats")), "hats"), "000200000");
  assert.equal(after("hats in the break", after("mute the hats")).tracks.hats.mute, false);
  // The piano comes into the section that plays, although it is not the sixth one any more.
  const { sections } = after("no intro, no break, add a piano", { ...song, sections: song.sections.map((s) => ({ ...s, on: { ...s.on, keys: 0 as const } })) });
  assert.deepEqual(sections.filter((s) => s.on.keys).map((s) => s.id), [song.sections[here].id]);
});

test("a wish can change how sections end, the pump, and where a part sits", () => {
  const song = compose(4, { style: "peak", form: "club" }), after = (text: string, from = song) => applyReading(from, readWish(text, from));
  const ends = (s: Song) => s.sections.map((x) => x.end).join(" ");
  assert.equal(ends(song), "fill fill cut swell roll fill fill fill none");
  for (const [text, now] of [
    ["add a riser before the drop", "fill fill cut swell roll fill swell fill none"], // The roll rises already.
    ["silence before the drop", "fill fill cut swell cut fill cut fill none"],
    ["a fill at the end of the break", "fill fill cut fill roll fill fill fill none"],
    ["no fills", "none none cut swell roll none none none none"],
    ["no fill before the last drop", "fill fill cut swell roll fill none fill none"],
  ]) assert.equal(ends(after(text)), now, text);
  assert.equal(ends(after("more fills", after("no fills"))), ends(song));
  assert.equal(after("more fills"), song);

  const { depth, tracks } = song.pump;
  assert.ok(after("more sidechain").pump.depth > depth && after("less pumping").pump.depth < depth);
  assert.equal(after("no sidechain").pump.depth, 0);
  const free = after("no sidechain on the bass");
  assert.deepEqual(free.pump, { ...song.pump, tracks: tracks.filter((id) => id !== "bass") });
  assert.deepEqual([...after("sidechain the bass", free).pump.tracks].sort(), [...tracks].sort());
  assert.equal(after("sidechain the kick"), song);

  const left = after("pan the hats left");
  assert.equal(left.tracks.hats.pan, -0.4);
  assert.equal(after("hats in the middle", left).tracks.hats.pan, 0);
});

test("typed code and locked parts stay as they are", () => {
  const song = compose(9, { style: "peak" }), after = (text: string, from: Song) => applyReading(from, readWish(text, from));
  const typed = { ...song, tracks: { ...song.tracks, bass: { ...song.tracks.bass, code: 'note("c2*4").s("saw")' } } };
  assert.equal(after("bass an octave up", typed), typed);
  const locked = after("lock the kick", song), housed = after("make the drums more house", locked);
  assert.deepEqual(notes(housed, "kick"), notes(song, "kick"));
  assert.notDeepEqual(notes(housed, "clap"), notes(song, "clap"));
});

test("a part can move by octaves, or play the way another style does", () => {
  const song = compose(9, { style: "peak" }), after = (text: string, from = song) => applyReading(from, readWish(text, from));
  for (const [id, name] of [["bass", "bass"], ["lead", "melody"], ["keys", "chords"]] as const) {
    const up = after(`${name} an octave up`), pitch = (s: Song) => s.tracks[id].layers.map((l) => (VOICES[l.voice].play === "chord" ? voiced(s.chords[0], VOICES[l.voice], l.oct)[0] : stepToMidi(s.root, s.scale, l.oct, l.notes[0].p)));
    assert.deepEqual(pitch(up), pitch(song).map((midi) => midi + 12), name);
    assert.deepEqual(notes(after("an octave lower", up), id), notes(up, id), "nobody said which part");
    assert.deepEqual(notes(after(`${name} an octave down`, up), id), notes(song, id));
  }
  const jazzy = after("jazzy chords");
  assert.notDeepEqual(notes(jazzy, "keys"), notes(song, "keys"));
  assert.notDeepEqual(jazzy.chords, song.chords);
  assert.deepEqual([jazzy.style, notes(jazzy, "kick"), notes(jazzy, "hats"), jazzy.tracks.keys.written], [song.style, notes(song, "kick"), notes(song, "hats"), true]);
  assert.deepEqual(notes(refit(jazzy, { macros: { ...jazzy.macros, energy: 0.9 } }), "keys"), notes(jazzy, "keys"));
});

test("every word of a style leads to that style", () => {
  const open = compose(7, { style: "deep" });
  for (const { genre, words } of Object.values(STYLES)) for (const word of words.split(" ")) {
    const { isNew, wish, missed } = readWish(`${word.replaceAll("_", " ")} ${genre}`, open);
    assert.ok(isNew && !missed.length && wish.style && STYLES[wish.style].genre === genre && STYLES[wish.style].words.split(" ").includes(word), `${word} ${genre}`);
  }
});

test("a feeling changes the harmony too, and a song can borrow from another style", () => {
  const song = compose(9, { style: "peak" }), after = (text: string, from = song) => applyReading(from, readWish(text, from));
  const isMinor = (s: Song) => SCALES[s.scale].minor, chords = (s: Song) => s.chords.map((c) => c.name);
  for (const [text, minor] of [["happy techno", false], ["uplifting house", false], ["sad ambient", true], ["melancholic techno", true]] as const)
    for (let seed = 1; seed <= 12; seed++) assert.equal(isMinor(compose(seed, readWish(text, song).wish)), minor, `${text} ${seed}`);
  assert.deepEqual([readWish("happy house in f minor", song).wish.scale, readWish("happy house in f minor", song).wish.minor], ["minor", undefined]);
  const happier = after("make it happier");
  assert.deepEqual([isMinor(song), isMinor(happier), happier.root], [true, false, song.root]);
  assert.notDeepEqual(chords(happier), chords(song));
  // It is about the chords alone, so the drums do not change.
  const sad = after("sadder chords", happier);
  assert.deepEqual([isMinor(sad), sad.tracks.keys.knobs.tone, notes(sad, "kick"), notes(sad, "hats")], [true, -0.4, notes(happier, "kick"), notes(happier, "hats")]);

  const jazzy = after("make it jazzy"), likes = (style: string, sounds: "keySound" | "perc") => Object.keys(weights(STYLES[style][sounds]));
  assert.deepEqual([jazzy.style, jazzy.tracks.keys.written], ["peak", true]);
  assert.ok(likes("deep", "keySound").includes(voices(jazzy, "keys")[0]));
  const locked = after("lock the chords");
  assert.deepEqual(notes(after("make it jazzy", locked), "keys"), notes(song, "keys"));
  // Deep house is jazzy as it is.
  assert.deepEqual(readWish("make it jazzy", compose(9, { style: "deep" })).tasks, []);
  const latin = readWish("latin techno", song);
  assert.deepEqual([latin.wish.genre, latin.tasks], ["techno", [{ do: "again", id: "perc", half: "all", style: "afro" }]]);
});

test("pads and stabs are sounds, and every sound gets notes it can play", () => {
  const song = compose(9, { style: "peak" }), after = (text: string, from = song) => applyReading(from, readWish(text, from));
  assert.ok(voices(song, "keys").every(isShort));
  const both = after("add pads");
  assert.deepEqual(voices(both, "keys").map(isSlow), [...voices(song, "keys").map(() => false), true]);
  assert.deepEqual(voices(after("no pads", both), "keys"), voices(song, "keys"));
  assert.ok(voices(after("no stabs", both), "keys").every(isSlow));
  assert.ok(isSlow(voices(after("pads instead of the stabs"), "keys")[0]));

  const swapped = after("bells instead of the chords");
  assert.deepEqual([swapped.tracks.keys.mute, voices(swapped, "lead")[0]], [true, "fmbell"]);
  assert.equal(voices(after("a piano for the melody"), "lead")[0], "feltlead");
  // A choir takes its time, so it holds whole chords. A dub chord is over at once, so it needs a rhythm.
  const choir = after("choir chords").tracks.keys.layers.find((l) => l.voice === "choir");
  assert.deepEqual(choir?.notes, []);
  const drift = compose(9, { style: "drift" }), dub = after("swap the chords for a stab", drift).tracks.keys.layers.filter((l) => isShort(l.voice));
  assert.ok(dub.length && dub.every((l) => l.notes.length));
});

test("new chords go with a bass or a melody that has to stay", () => {
  for (const id of ["bass", "lead"] as const) {
    const fits = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((seed) => ["melodic", "deep", "dawn"].map((style) => {
      const song = compose(seed, { style }), { layers } = song.tracks[id], next = refit({ ...song, tracks: { ...song.tracks, [id]: { ...song.tracks[id], lock: true } } }, {}, style);
      assert.notDeepEqual(next.chords, song.chords);
      assert.deepEqual(next.tracks[id].layers, layers);
      return harmonyOf(next, layers);
    }));
    assert.ok(fits.reduce((sum, x) => sum + x, 0) / fits.length > 0.75, id);
  }
});

test("a rhythm with a name is played as written, whatever the style", () => {
  const library: Partial<Record<TrackId, Record<string, string>>> = { kick: KICKS, clap: CLAPS, hats: HATS, bass: BASSES, keys: CHORDS };
  for (const style of ["peak", "acid", "deep", "drift"]) for (const density of [0.1, 0.9]) {
    const song = compose(8, { style, macros: { density, weird: 0.9 } });
    for (const [figure, recipe] of Object.entries(FIGURES)) for (const id of TRACKS.filter((t) => isRhythm(figure, t))) {
      const after = performAll(song, [{ do: "again", id, half: "notes", figure }], 3), { layers: [first], mute } = after.tracks[id], label = `${style}: ${figure} ${id}`;
      const played = new Set([...first.hits, ...first.notes].map((e) => e.s));
      assert.ok(!mute && after.sections[3].on[id] === 2 && played.size, label);
      assert.equal(refit(after, { macros: { ...song.macros, energy: 0.9 } }).tracks[id].layers, after.tracks[id].layers, `${label} stays when a slider moves`);
      if (!library[id]) continue;
      const fits = Object.keys(weights(recipe[id] as string)).some((name) => {
        const pattern = (library[id] as Record<string, string>)[name].replaceAll("|", ""), starts = [...pattern].flatMap((c, s) => (/\w/.test(c) ? [s] : []));
        // Soft hits of a kick may be missing.
        const must = starts.filter((s) => id !== "kick" || pattern[s] === "9");
        return [...played].every((s) => starts.includes(s % pattern.length)) && must.every((s) => played.has(s));
      });
      assert.ok(fits, `${label}: ${[...played]}`);
    }
  }
});

test("what was added can be heard right away", () => {
  for (const [style, wish, id] of [["peak", "add a piano", "keys"], ["drift", "add a kick", "kick"], ["drone", "add drums", "hats"], ["dub", "unmute the lead", "lead"], ["hypnotic", "more clap", "clap"]] as const) {
    const song = compose(3, { style });
    for (let here = 0; here < song.sections.length; here++) {
      const next = applyReading({ ...song, tracks: { ...song.tracks, bass: { ...song.tracks.bass, solo: true } } }, readWish(wish, song), here), track = next.tracks[id];
      assert.ok(track.layers.length && !track.mute && track.solo && next.sections[here].on[id] === 2, `${style}: ${wish}`);
    }
  }
});

test("another genre brings its own speed and shape", () => {
  for (const [from, wish, genre] of [["peak", "make it ambient", "ambient"], ["drift", "turn this into house", "house"], ["deep", "make it hard techno", "techno"]] as const) {
    const song = compose(11, { style: from }), next = applyReading(song, readWish(wish, song)), [slow, fast] = STYLES[next.style].bpm;
    assert.deepEqual([next.genre, STYLES[next.style].genre, next.id], [genre, genre, song.id]);
    assert.ok(next.bpm >= slow && next.bpm <= fast, `${next.bpm}`);
    assert.notDeepEqual(next.sections.map((s) => s.kind), song.sections.map((s) => s.kind));
  }
  const ambient = compose(4, { style: "drift" });
  assert.equal(applyReading(ambient, readWish("make it dub", ambient)).style, "dubamb");
});

test("a new song has what was asked for, and keeps what was named", () => {
  const song = compose(5, { style: "peak" });
  const make = (text: string) => {
    const r = readWish(text, song);
    assert.equal(r.isNew, true, text);
    const next = remake(song, 21, { genre: song.genre, ...r.wish });
    return performAll(next, r.tasks, firstPeak(next.sections));
  };
  const kept = make("new song but keep the kick");
  assert.deepEqual(notes(kept, "kick"), notes(song, "kick"));
  assert.deepEqual([kept.tracks.kick.lock, kept.bpm], [false, song.bpm]);
  assert.notDeepEqual(notes(kept, "bass"), notes(song, "bass"));

  const organ = make("house with organ, strings and a loud kick, no clap, no piano");
  assert.deepEqual([organ.genre, organ.tracks.clap.mute, organ.tracks.kick.level], ["house", true, 3]);
  assert.ok(["organ90", "strings"].every((v) => voices(organ, "keys").includes(v)) && !voices(organ, "keys").some((v) => goesBy(v, "piano")));
  assert.ok(voices(refit(organ, { macros: { ...organ.macros, density: 0.1 } }), "keys").includes("organ90"));

  const drums = make("ambient with 909 drums");
  assert.ok((["kick", "clap", "hats"] as const).every((id) => drums.tracks[id].layers.length && !drums.tracks[id].mute), JSON.stringify(TRACKS.map((id) => voices(drums, id))));
  assert.ok(make("slow techno").bpm < make("techno").bpm && make("techno").bpm < make("fast techno").bpm);
  assert.deepEqual(readWish("beatless drone in d").wish.without, ["kick", "clap", "hats", "perc"]);
  assert.deepEqual([readWish("808 techno at 130").wish.bpm, readWish("909 house").wish.bpm], [130, undefined]);
});

test("a tap on a part brings in what is silent and takes out what is heard", () => {
  const song = compose(9, { style: "deep" }), all = TRACKS.join(" ");
  /** The song after some taps, with a finger that stays on parts in capitals. */
  const press = (taps: string, from: Partial<Track> = {}) => taps.split(" ").reduce((s: Song, tap) => {
    const id = tap.toLowerCase() as TrackId;
    return { ...s, tracks: { ...s.tracks, [id]: { ...s.tracks[id], ...(tap === id ? tapped : alone)(s, id) } } };
  }, { ...song, tracks: { ...song.tracks, bass: { ...song.tracks.bass, ...from } } });
  const heard = (s: Song) => TRACKS.filter((id) => isOpen(s, id)).join(" ");
  assert.deepEqual([heard(press("kick")), heard(press("kick kick"))], [all.replace("kick ", ""), all]);
  assert.deepEqual([heard(press("BASS")), heard(press("BASS BASS")), heard(press("BASS bass"))], ["bass", all, all]);
  assert.deepEqual([heard(press("BASS hats")), heard(press("BASS hats bass")), heard(press("BASS hats bass hats"))], ["hats bass", "hats", all]);
  // A part that was muted or turned all the way down can be heard at once.
  for (const from of [{ mute: true }, { level: OFF }]) for (const tap of ["bass", "BASS"]) {
    const next = press(tap, from);
    assert.ok(isOpen(next, "bass") && next.tracks.bass.level === 0, `${tap} ${JSON.stringify(from)}`);
  }
  assert.equal(heard(press("BASS BASS", { mute: true })), all.replace("bass ", ""), "it was muted before, so it is again");
});
