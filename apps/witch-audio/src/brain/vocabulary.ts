// The words that a typed wish can use, and what each of them means here.
import { GENRES } from "../types.ts";
import type { Ending, Genre, MacroId, SectionKind, TrackId } from "../types.ts";
import type { Where } from "./form.ts";
import { FIGURES } from "./grooves.ts";
import { STYLES } from "./styles.ts";
import type { Knob } from "./tasks.ts";
import { VOICES, isShort, isSlow } from "./voices.ts";

export const listOf = (text: string) => text.split(/\s+/).filter(Boolean);
const setOf = (...texts: string[]) => new Set(texts.flatMap(listOf));

/** What a word can change about the whole song: a slider, or how hard the kick pushes the rest down. */
export type Feel = MacroId | "pump";
const PUMP = "sidechain sidechaining ducking";

/** Which way a word moves which slider. The last list names things that a song can have more or less of. */
const FEELINGS: [Feel, up: string, down: string, things: string][] = [
  ["energy", "energetic driving pumping banging intense powerful hard heavy peak loud massive aggressive hype club punchy danceable dance angry epic party workout gym festival", "calm soft gentle quiet mellow chill chilled relaxed relaxing sleepy asleep peaceful light subtle tender cozy soothing study studying focus coding reading working writing", "energy power"],
  ["mood", "bright happy uplifting sunny hopeful joyful light beautiful euphoric positive summer warm cozy romantic cheerful playful magical", "dark sad moody ominous evil melancholic melancholy gloomy night sinister cold scary haunted witchy black brooding tense", ""],
  ["density", "busy dense full complex rich layered thick", "sparse simple empty minimal stripped bare open thin", "density"],
  ["groove", "groovy swinging swung shuffled funky bouncy loose human catchy rolling syncopated", "straight stiff robotic mechanical rigid tight", "swing shuffle groove funk syncopation"],
  ["space", "spacious wide wet huge big deep vast distant cathedral echoey atmospheric dreamy lush washed magical floating ethereal", "dry close intimate direct small", "reverb echo delay space depth"],
  ["grit", "dirty gritty distorted crunchy noisy raw rough lofi lo-fi saturated industrial dusty broken fuzzy", "clean smooth polished pure crisp", "distortion grit dirt noise"],
  ["weird", "weird strange experimental odd crazy glitchy unusual alien random trippy unpredictable psychedelic interesting", "normal safe classic simple predictable", "chaos weirdness"],
  ["pump", "", "", PUMP],
];

/** Words that say several of these things at once: "mysterious" is dark, spacious and strange. Some of them point to a style as well. */
const BLENDS: [words: string, like: string][] = [
  ["mysterious enigmatic mystical eerie spooky uncanny creepy horror occult ritual", "dark spacious strange"],
  ["misty foggy hazy smoky submerged underwater aquatic subterranean", "dark spacious"],
  ["icy frozen ice crystal crystalline glassy sparkly sparkling twinkly shimmering glittery", "bright clean spacious"],
  ["cosmic spacey galactic", "spacious strange"],
  ["futuristic digital", "clean strange"],
  ["metallic", "cold dirty"],
  ["retro vintage analog analogue", "warm dirty"],
  ["hypnotic mental loopy", "driving simple"],
  ["relentless pulsating pulsing throbbing", "driving"],
  ["explosive frantic manic wild chaotic savage", "energetic busy strange"],
  ["brutal violent menacing threatening dystopian apocalyptic cyberpunk", "dark aggressive raw"],
  ["triumphant heroic victorious proud anthemic", "powerful happy"],
  ["battle fight boss boxing", "aggressive epic"],
  ["running cardio gaming clubby ravey", "energetic"],
  ["stormy", "dark intense spacious"],
  ["grand majestic monumental colossal cinematic", "huge powerful"],
  ["jazzy bluesy soulful sexy sensual seductive organic earthy natural", "warm groovy"],
  ["silky velvety elegant classy sophisticated luxurious", "warm smooth"],
  ["tribal", "driving groovy"],
  ["tropical", "happy groovy"],
  ["lazy sluggish drowsy laidback laid-back", "relaxed loose"],
  ["cool", "groovy"],
  ["meditative healing zen introspective contemplative", "calm simple spacious"],
  ["weightless floaty delicate fragile", "gentle spacious"],
  ["airy breezy", "light spacious"],
  ["sacred spiritual", "calm cathedral"],
  ["gothic medieval", "dark cathedral"],
  ["cute sweet innocent childlike", "happy gentle"],
  ["silly goofy cheeky sassy quirky funny fun", "playful bouncy"],
  ["nervous anxious jittery jumpy restless suspenseful suspense", "tense busy"],
  ["emotional emotive nostalgic wistful bittersweet longing", "sad spacious"],
  ["lonely heartbroken tearful", "sad sparse"],
  ["atonal dissonant", "dark strange"],
  ["midnight nocturnal noir", "night"],
];

/** Feelings that live in the harmony. "Dark" and "bright" are about the sound as well, so for those a slider will do. */
const EMOTIONS = ["happy uplifting sunny hopeful joyful euphoric positive cheerful playful", "sad melancholic melancholy gloomy"];

/** What a word can change about a single part, next to its knobs. */
export type Touch = Knob | "octave" | "pump" | "center";

/** The same for a single part: "darker bass", "less reverb on the clap". */
const TOUCHES: [Touch, up: string, down: string, things: string][] = [
  ["octave", "high octave_up", "octave_down", ""],
  ["tone", "bright sharp shiny crisp airy thin open", "dark muffled closed dull warm round mellow deep soft gentle", "treble"],
  ["length", "long sustained", "short tight snappy choppy clipped plucky", ""],
  ["drive", "hard dirty distorted gritty crunchy raw rough saturated fuzzy heavy fat thick aggressive punchy", "clean pure smooth", "distortion drive grit dirt"],
  ["room", "wet spacious distant wide vast lush dreamy washed huge", "dry close", "reverb space"],
  ["echo", "echoey dubby dreamy", "dry", "echo delay"],
  ["level", "loud strong big huge massive powerful", "quiet subtle light small weak soft", "volume"],
  ["pan", "right", "left", ""],
  ["center", "center centre centered mono", "", ""],
  ["pump", "", "", PUMP],
];

/** These sliders decide which notes a part plays, so "busier hats" can move one for the hats alone. */
const BENDS: Feel[] = ["density", "groove", "weird", "energy"];
/** For a single part, a knob does what the other sliders do for a song. */
const INSTEAD: Partial<Record<Feel, Touch>> = { mood: "tone", space: "room", grit: "drive" };

/** Words such as "energy" say nothing by themselves. It takes "more energy" or "no energy". */
const NEUTRAL = setOf("energy power density groove space depth grit dirt drive chaos weirdness treble volume noise funk");
const THINGS = setOf(...[...FEELINGS, ...TOUCHES].map((row) => row[3]));

export interface Sense<T> {
  what: T;
  way: 1 | -1;
}

/** "darker" and "busiest" count as "dark" and "busy". */
export function stems(word: string): string[] {
  const out = [word];
  const m = /^(.{2,}?)(er|est)$/.exec(word);
  if (m) {
    const s = m[1];
    out.push(s, `${s}e`, s.replace(/i$/, "y"), s.replace(/(.)\1$/, "$1"));
  }
  return out;
}

const LIKE = new Map(BLENDS.flatMap(([words, like]) => listOf(words).map((w) => [w, listOf(like)] as const)));
/** The words behind "mysterious". */
const likes = (word: string) => stems(word).flatMap((w) => [w, ...(LIKE.get(w) ?? [])]);
const sense = <T>(table: [T, string, string, string][], word: string): Sense<T>[] => {
  const forms = likes(word), hit = (list: string) => listOf(list).some((x) => forms.includes(x));
  return table.flatMap(([what, up, down, things]): Sense<T>[] => (hit(up) || hit(things) ? [{ what, way: 1 }] : hit(down) ? [{ what, way: -1 }] : []));
};
/** What a word means for the whole song. */
export const feelingOf = (word: string) => sense(FEELINGS, word);
/** What it means for one part of it, or for a sound. A piano cannot be sad by itself: that takes a sad song. */
export const touchOf = (word: string) => sense(TOUCHES, word);
export function partTouchOf(word: string): Sense<Touch>[] {
  const own = touchOf(word);
  return own.length || bendOf(word).length ? own : feelingOf(word).flatMap(({ what, way }) => (INSTEAD[what] ? [{ what: INSTEAD[what], way }] : []));
}
/** 1 for a happy word, and -1 for a sad one. */
export const emotionOf = (word: string): number => likes(word).map((w) => EMOTIONS.findIndex((list) => listOf(list).includes(w))).filter((i) => i >= 0).map((i) => (i ? -1 : 1))[0] ?? 0;
export function bendOf(word: string): Sense<Feel>[] {
  const all = feelingOf(word).filter(({ what }) => BENDS.includes(what)), notes = all.filter(({ what }) => what === "density");
  // "Simpler hats" lose some notes. Tamer ones would be written anew, and could have more of them.
  return notes.length ? notes : all;
}
export const isFeeling = (word: string) => feelingOf(word).length > 0;
const SAID = setOf(...[...FEELINGS, ...TOUCHES].flatMap(([, up, down]) => [up, down]), ...LIKE.keys());
/** "Darker" compares with what is there. "Sinister" does not. */
export const isCompared = (word: string) => stems(word).length > 1 && !SAID.has(word);
export const isBlend = (word: string) => stems(word).some((w) => LIKE.has(w));
/** True for "reverb" and "swing", which a song has, and not for "dark", which a song is. */
export const isStuff = (word: string) => THINGS.has(word);
export const isNeutral = (word: string) => NEUTRAL.has(word);

const DRUMS: TrackId[] = ["kick", "clap", "hats", "perc"];
const ALL: TrackId[] = [...DRUMS, "bass", "keys", "lead", "air"];

/** Names people use for the parts. "Everything else" stands for all parts that the wish does not name. */
const PARTS: [words: string, tracks: TrackId[]][] = [
  ["drums drum", DRUMS],
  ["kick kicks", ["kick"]],
  ["clap claps snare snares", ["clap"]],
  ["hat hats hihat hihats hi-hat hi-hats cymbals cymbal", ["hats"]],
  ["perc percs percussion percussions", ["perc"]],
  ["bass bassline basslines sub", ["bass"]],
  ["chord chords pad pads keys stab stabs harmony harmonies progression", ["keys"]],
  ["lead leads melody melodies arp arps arpeggio synth hook riff", ["lead"]],
  ["air texture textures atmosphere atmospheres ambience background", ["air"]],
  ["everything all", ALL],
  ["everything_else", []],
];

/** What people call the sections of a song. The word "drop" can mean other things too, so it arrives here as "climax". */
const SECTIONS: [words: string, kind: SectionKind][] = [
  ["intro intros introduction", "intro"], ["verse verses", "groove"], ["break breaks breakdown breakdowns bridge interlude", "break"],
  ["build builds buildup buildups", "build"], ["climax chorus choruses", "drop"], ["outro outros ending", "outro"],
];
/** "Climax" is any drop, and "climax_2" the second one. */
export function sectionOf(word: string): { kind: SectionKind; nth?: number } | undefined {
  const [name, nth] = word.split("_"), kind = SECTIONS.find(([names]) => listOf(names).includes(name))?.[1];
  return kind && { kind, ...(nth ? { nth: Number(nth) } : {}) };
}
/** Where "before the drop" and "until the drop" are, seen from the drop. */
const SIDES: Record<string, Where["side"]> = { before: "before", after: "after", until: "until", till: "until" };
export const sideOf = (word: string) => (Object.hasOwn(SIDES, word) ? SIDES[word] : undefined);
/** How one section can hand over to the next. */
const ENDS: [words: string, end: Ending][] = [["fill fills", "fill"], ["roll rolls", "roll"], ["riser risers uplifter uplifters sweep sweeps", "swell"], ["gap gaps", "cut"]];
export const endingOf = (word: string) => ENDS.find(([names]) => listOf(names).includes(word))?.[1];
/** True when a word names a rhythm that this part can play: "offbeat" for hats, but not for a melody. */
export const isRhythm = (word: string, id: TrackId) => Object.hasOwn(FIGURES, word) && id in FIGURES[word];

/** Sounds by name. Where a genre wants another flavour, it is listed after a colon. */
const SOUNDS: Record<string, string> = {
  rhodes: "rhodes lofi:lofikeys", "electric piano": "rhodes lofi:lofikeys", piano: "pianohouse ambient:felt techno:felt lofi:tapepiano", "grand piano": "pianohouse ambient:felt techno:felt", "felt piano": "felt", organ: "organ90", "organ bass": "organ", "church organ": "organ90", "pipe organ": "organ90",
  strings: "strings ambient:stringslow", string: "strings ambient:stringslow", violins: "strings ambient:stringslow", orchestra: "stringslow", choir: "choir", choral: "choir", vocals: "vox", vocal: "vox", "vocal chop": "vox", "vocal chops": "vox", voice: "vox", voices: "choir",
  vibraphone: "vibes", vibes: "vibes", glass: "glass", rave: "rave", "rave stab": "rave", "rave stabs": "rave", "dub chord": "dubchord", "dub chords": "dubchordlong",
  "303": "acid", acid: "acid", squelch: "acid", reese: "reese", "fm bass": "fmbass", "808 bass": "boom", "log drum": "logdrum", "log drums": "logdrum", growl: "neuro", "sub bass": "sub", "dub bass": "dubsub", "upright bass": "upright", "double bass": "upright", "warp bass": "warp", wobble: "wobble", drone: "drone",
  "808": "k808", "808 kick": "k808", "909": "k909", "606": "k606", "707": "k707", linn: "klinn", linndrum: "klinn", rumble: "krumble", heartbeat: "kheart",
  "open hat": "oh909", "open hats": "oh909", ride: "rd909", crash: "crash", shaker: "shaker", shakers: "shaker", rim: "rim909", rimshot: "rim909", rims: "rim909", snare: "sd909 lofi:sdtape", snares: "sd909 lofi:sdtape", brushes: "brush",
  congas: "congahi", conga: "congahi", bongos: "bongohi", bongo: "bongohi", toms: "tomlo", tom: "tomlo", cowbell: "cowbell", cowbells: "cowbell", clave: "clave", claves: "clave", woodblock: "wood", woodblocks: "wood",
  agogo: "agogohi", tambourine: "tamb", metal: "metal", glitches: "glitch1", zaps: "zap",
  hoover: "hoover", bells: "fmbell ambient:tubular", bell: "fmbell ambient:tubular", chimes: "tubular", kalimba: "kalimba", marimba: "marimba", "music box": "musicbox", celesta: "celesta", glockenspiel: "glock",
  koto: "koto", guitar: "nylon lofi:tapenylon", whistle: "whistle", siren: "siren", sirens: "siren", bleeps: "bleep", bleep: "bleep", pluck: "softpluck", plucks: "softpluck", supersaw: "trance",
  vinyl: "vinyl", crackle: "vinyl", rain: "rain", ocean: "sea", sea: "sea", waves: "sea", wind: "wind", birds: "birds", bird: "birds", radio: "radio", hiss: "hum",
};

/** "Pads" and "stabs" are the chords, and also two kinds of sounds that play them. */
const KINDS: Record<string, { is: (voice: string) => boolean; sounds: string }> = { pad: { is: isSlow, sounds: "warm techno:haze" }, stab: { is: isShort, sounds: "stab ambient:dubchord" } };

/** A part or a sound that a wish names. */
export interface Thing {
  name: string;
  tracks: TrackId[];
  /** "Bass" is a part, "piano" is a sound, and "snare" can be both. */
  part: boolean;
  sound: boolean;
  /** The very sound, when it takes more than the name to know which one. */
  voice?: string;
  /** The drum machine, when all drums should come from one. */
  kit?: string;
  /** True for "piano chords": the part has its name, too, so a piano in another part is not meant. */
  placed?: boolean;
}

const single = (name: string) => name.replace(/s$/, "");

/** From a list such as "strings ambient:stringslow", the sound for this genre. */
function choice(list: string, genre?: Genre): string {
  const [first, ...rest] = listOf(list);
  return rest.find((r) => r.startsWith(`${genre}:`))?.split(":")[1] ?? first;
}

/** The sound behind a name, in the flavour of the genre. */
export const voiceOf = ({ name, voice }: Pick<Thing, "name" | "voice">, genre?: Genre): string => voice ?? choice(SOUNDS[name] ?? "", genre);

/** A sound for pads or stabs, if the name asks for them. It is one that the style likes, and none of those that are there already. */
export function kindred(name: string, genre: Genre | undefined, liked: string[], taken: string[] = []): string | undefined {
  const kind = Object.hasOwn(KINDS, single(name)) ? KINDS[single(name)] : undefined;
  return kind && ([...liked, choice(kind.sounds, genre)].find((v) => kind.is(v) && !taken.includes(v)) ?? choice(kind.sounds, genre));
}

/** Finds the part or sound behind a word. Names of two words arrive with an underscore. */
export function thingOf(word: string): Thing | null {
  const name = word.replaceAll("_", " "), sound = Object.hasOwn(SOUNDS, name), part = PARTS.find(([names]) => listOf(names).includes(word));
  if (sound || part) return { name, sound, part: !!part, tracks: part?.[1] ?? [VOICES[voiceOf({ name })].track] };
  return name === single(name) ? null : thingOf(single(name));
}

/** True when a voice is what people mean by this name: every piano is "the piano". */
export const goesBy = (voice: string, name: string) =>
  `${VOICES[voice].label.toLowerCase()} ${voice}`.includes(single(name)) || listOf(SOUNDS[name] ?? "").some((x) => x.split(":").pop() === voice) || (Object.hasOwn(KINDS, single(name)) && KINDS[single(name)].is(voice));

/** "808 hats", "vocal lead", "piano melody" and "stab chords" name one thing with two words. */
export function together(a: Thing, b: Thing): Thing | null {
  for (const [one, other] of [[a, b], [b, a]]) {
    if (Object.hasOwn(KINDS, single(one.name)) && /^(chord|key)/.test(other.name)) return one;
    if (!one.sound) continue;
    // "Piano chords" is any piano, because chords are what it plays.
    if (one.tracks[0] === other.tracks[0] && !other.sound && other.tracks !== DRUMS) return { ...one, placed: true };
    const whole = { name: `${one.name} ${other.name}`, tracks: other.tracks, sound: true, part: false };
    if (other.tracks === DRUMS && /^\d+$|^linn/.test(one.name)) return { ...whole, kit: one.name.slice(0, 4) };
    const voices = Object.keys(VOICES).filter((v) => VOICES[v].track === other.tracks[0] && goesBy(v, one.name));
    const voice = other.sound ? voices.find((v) => goesBy(v, other.name)) : voices[0];
    if (voice && other.tracks.length === 1) return { ...whole, voice };
  }
  return null;
}

/** What can be asked of a part. "Be" stands for "make the bass darker": nothing changes but how it sounds. */
export type Act = "out" | "bring" | "make" | "be" | "with" | "up" | "down" | "fresh" | "swap" | "keep" | "only" | "lock" | "unlock";

/** Words in front of the part: "mute the hats". */
const BEFORE: Partial<Record<Act, string>> = {
  out: "no without remove mute drop minus lose kill cut delete ditch silence stop", bring: "add unmute include restore bring put", make: "make_a", with: "with plus", up: "more louder raise boost increase",
  down: "less fewer quieter lower reduce decrease", fresh: "new another different other rewrite reroll redo regenerate refresh fresh", swap: "change swap replace switch", keep: "keep same leave hold", only: "only just solo", lock: "lock freeze", unlock: "unlock",
};
/** Words behind it: "hats off". */
const BEHIND: Partial<Record<Act, string>> = { out: "off out gone muted stop stops", bring: "back", up: "louder up", down: "quieter down", keep: "stay stays same", only: "only alone solo" };

const actIn = (table: Partial<Record<Act, string>>, word: string) => (Object.keys(table) as Act[]).find((act) => listOf(table[act] as string).includes(word));
export const actBefore = (word: string) => actIn(BEFORE, word);
export const actBehind = (word: string) => actIn(BEHIND, word);

/** Words that make the next one stronger or weaker. */
export const STRONG = setOf("very really super extremely ultra way much lot lots so totally insanely even");
export const WEAK = setOf("bit little slightly somewhat kinda touch hint tad");
/** What a wish calls a song. */
export const SONG = setOf("song songs track tracks tune tunes beat beats piece jam idea one thing music something anything vibe loop");
export const IT = setOf("it its this that them these those");
export const PLACES = setOf("on to for from in into by at over under behind like as during");
const STYLE_WORDS = new Set(Object.entries(STYLES).flatMap(([id, s]) => [id, s.genre, ...s.name.toLowerCase().split(/[^a-z0-9]+/), ...s.words.split(/[ _]/), ...listOf(s.words).map((w) => w.replaceAll("_", "-"))]));
export const isStyleWord = (word: string) => STYLE_WORDS.has(word);
/** "Trance" names a style by itself, while "new" only does in "New York" and "dark" says how something feels. */
const isStyle = (word: string) => (!isFeeling(word) || isBlend(word)) && Object.values(STYLES).some((s) => s.genre === word || listOf(s.words).includes(word));
/** Which half of a part "new kick sound" or "another bass rhythm" is about. */
export const HALVES: Record<string, string> = { sound: "sound", sounds: "sound", patch: "sound", timbre: "sound", instrument: "sound", notes: "notes", note: "notes", pattern: "notes", patterns: "notes", rhythm: "notes", rhythms: "notes", sequence: "notes" };

/** Words without a wish of their own. */
export const SMALL = setOf(`a an the of my our your their some any please i id im ive me we us you u is are was am be been being should could would can will must might has have had do does did
  make makes made making give gives want wants wanna need needs let lets gonna likes love get gets getting got go goes going play plays playing use uses using try hear part parts whole
  there here now today tonight again also then too enough extra brand sort kind type style styles styled way still instead maybe yes ok okay hey hi thanks thank
  hit hits hitting comes come coming section sections`);

/** "The bass is a bit too" names what is wrong next. */
const IS = "(?:is|are|sounds?|feels?) (?:so |too |really |very |pretty |kinda |a (?:bit|little) )*";
const WAYS: Record<string, string> = { up: "louder", down: "quieter", back: "unmute", on: "unmute", in: "unmute" };
const moved = (way: string) => WAYS[way.split(" ")[0]] ?? "remove";
const MOVES = "turn|crank|bring|push|pull|take|leave|put|switch|fade|tone";
const PACE = "tempo|speed|bpm|pace";
const NTH: Record<string, number> = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, last: -1, final: -1 };
const SECTION = "intro|climax|breakdown|break|buildup|build|outro|chorus|verse|bridge";
/** "Soften" says "softer". */
const VERBS = "soft|bright|dark|tight|loos|thick|hard|wid|short|deep|fatt|sharp|quiet|weak";
const octaveTo = (_: string, way: string) => `octave_${/down|lower|drop/.test(way) ? "down" : "up"}`;
const PITCHED = "pitch|transpose|shift|move|raise|lower|drop|lift|put|take|bring|play|make";

type Rule = [RegExp, string | ((all: string, ...parts: string[]) => string)];
const rewrite = (text: string, rules: Rule[]) => rules.reduce((out, [say, plain]) => (typeof plain === "string" ? out.replace(say, plain) : out.replace(say, plain)), text).replace(/\s+/g, " ");

/** Names that take several words, and hold one that means something else by itself. */
const NAMES: Rule[] = [
  [/\b(laid|old|new|chill)[ -](back|school|out)\b/g, "$1$2"],
  [/\b(bass|slap|future) house\b/g, "$1-house"],
  [/\b(neo|dungeon|hip|2|two|open|private) (rave|synth|hop|step|air|school)\b/g, "$1-$2"],
  [/\bhard groove\b/g, "hardgroove"],
  [/\blo[ -]?fi\b(?: (?:hip-?hop|beats)\b)?/g, "lofi"],
  [/\b(?:uk ?garage|ukg)\b/g, "garage"],
  [/\b(?:drum ?(?:and|n) ?bass|d ?(?:and|n) ?b)\b/g, "dnb"],
  [/\bjump up\b/g, "jump-up"],
  [/\bpsy trance\b/g, "psytrance"],
  [/\b(?:yanos|(?:ama)?piano music)\b/g, "amapiano"],
  [/\bamen breaks?\b/g, "amen"],
  [/\bbassline garage\b/g, "sheffield garage"],
  [/\bboom[ -]bap\b/g, "boombap"],
  [/\bstranger things\b/g, "synthwave"],
  [/^ funk $/g, " funky house "],
];

const ON = "(?:hits? |played |playing |only |just )*(?:on|in|at) (?:the |every |each |all )*";
/** Rhythms that take several words to name. They become one word in front of the part. */
const RHYTHMS: Rule[] = [
  [/\b(?:(?:kicks?|drums?|beats?) )?(?:(no|not|without|less) )?(?:an? )?(?:(?:four|4)[ -](?:on|to|by|2)[ -](?:the[ -])?floor|4\/4)(?: (?:kicks?|drums?|beats?|rhythm|pattern))*\b/g, (_, no) => `${no ? "broken" : "four_on_the_floor"} kick`],
  [/\boff[ -]?beats?\b/g, "offbeat"],
  [/\b(?:(?:quarter|4th)[ -]notes?|(?:(?:8|16)ths?|eighths?|sixteenths?|1\/(?:4|8|16))(?:[ -]notes?)?)\b/g, (all) => `${/16|six/.test(all) ? "sixteenth" : /8|eig/.test(all) ? "eighth" : "quarter"}_note`],
  [/_note (?:on|in|for) (?:the |my )?(?=(?:hats?|bass|bassline|claps?|snares?)\b)/g, "_note "],
  [new RegExp(`\\bkicks? ${ON}(?:single )?(?:beats?|quarters?|quarter_note)\\b`, "g"), "four_on_the_floor kick"],
  [new RegExp(`\\b(hats?|claps?|snares?) ${ON}(?:single )?(?:beats?|quarters?)\\b`, "g"), "quarter_note $1"],
  [new RegExp(`\\b(claps?|snares?) ${ON}(?:(?:2|two|2nd|second) ?(?:and|,|n|/)? ?(?:the )?(?:4|four|4th|fourth)|backbeats?)\\b`, "g"), "backbeat $1"],
  [new RegExp(`\\b((?:(?:open|closed) )?[a-z0-9-]+) ${ON}(offbeat|(?:quarter|eighth|sixteenth)_note)\\b`, "g"), "$2 $1"],
  [/\b(?:one|single|1)[ -]notes? (?=bass)/g, "one_note "],
  [/\b(bass|bassline) (?:(?:on|with) )?(?:only |just )?(?:one|a single|1) note\b/g, "one_note $1"],
  [/\b(?:octaves?|octaves?[ -]jumping|jumping|jumping octaves?)[ -](?=bass)/g, "octave_jumping "],
  [/\b(stutter|gallop)(?:s|y)?\b/g, "$1ing"],
  [/\bmake the (bass|bassline|hats?) (roll|walk)\b/g, "$2ing $1"],
  [/\b(drums?|kicks?|claps?|snares?) (?:in |to |at )?half[ -]?time\b/g, "half_time $1"],
  [/\bhalf[ -]?time (?=(?:drum|kick|clap|snare)s?\b)/g, "half_time "],
  [/\bhalf[ -]?time\b(?: (?:beats?|rhythms?|grooves?|feel))?/g, "half_time drums"],
  [new RegExp(`\\b(break|broken)[ -]?beats? (${GENRES.join("|")})\\b`, "g"), (_, what, genre) => `${genre === "ambient" ? "ambient techno" : genre} with ${what === "break" ? "breakbeat" : what} drums`],
  [/\bbreak[ -]?beats?\b(?! (?:kick|clap|snare|hat|drum)s?\b)/g, "breakbeat drums"],
  [/\b(broken|breakbeat drums) (?:beats?|rhythms?|grooves?|patterns?)\b/g, (_, name) => `${name.split(" ")[0]} drums`],
  [/\b(?:no|without) (?:broken|breakbeat) (?:drums?|kicks?)\b/g, "four_on_the_floor kick"],
  [/\bghost (?:notes?|hits?|snares?|claps?)\b(?: (?:on|for|to) (?:the )?(?:snares?|claps?))?/g, "ghost_note clap"],
  [/\barpeggiat(?:e|ing)\b/g, "arpeggiated"],
  [/\b(?:arpeggiated|broken|rolled) (?:chords?|keys)\b/g, "arpeggiated lead"],
  [/(\b(?:an?|add|with|some|more|plus) |^ )(?:arps?|arpeggios?|arpeggiators?)(?= (?:,|and|to|for|in|on|over|under|$))/g, "$1arpeggiated lead"],
  // A piano arpeggio and a trance arp. The arp in "louder arp" is there already.
  [/\b([a-z]+) (?:arps?|arpeggios?|arpeggiators?)\b/g, (all, word) => (thingOf(word)?.sound || isStyle(word) ? `arpeggiated ${word} lead` : all)],
];

const PLAYER = "(chords?|keys|pads?|stabs?|melody|lead|hook|riff|bass|bassline|drums|kick|clap|snare|hats?|percussion)";
/** "Strings for the chords" says the same as "string chords". */
const played = (all: string, sound: string, part: string) => (thingOf(sound)?.sound ? `${sound} ${part}` : all);

/** Different ways to say the same, brought into one form. The order matters. */
const SAME: Rule[] = [
  [new RegExp(`\\b([a-z0-9_]+) (?:for|as) (?:the |my |an? )?${PLAYER}\\b`, "g"), played],
  [new RegExp(`\\b${PLAYER} (?:played )?(?:on|by) (?:the |my |an? )?([a-z0-9_]+)\\b`, "g"), (all, part, sound) => played(all, sound, part)],
  [/\b(?:beat|drum)less\b/g, "no drums"],
  [/\bdrop (?:the|that|da) (bass|beat)\b(?! (?:by |down |an? |one ))/g, "more $1"],
  [/\bdrops? out\b/g, "off"],
  [/\b(?:(?:kick|bass) drums?)\b/g, "kick"],
  [/\bsnare drums?\b/g, "snare"],
  [/\bbass lines?\b/g, "bassline"],
  [/\bsynth (?=pads?\b|bass|strings?\b|chords?\b|stabs?\b|leads?\b|drums?\b)/g, ""],
  [/\b(the|this|that|no|without|any|same|keep|mute|more) beats?\b/g, "$1 drums"],
  [/\b(new|another|different|other|change|change the) groove\b/g, "$1 drums"],
  [/\bhigh[ -]hats?\b/g, "hats"],
  [/\blow end\b/g, "bass"],
  [/\b(?:more )?percussive\b/g, "busier percussion"],
  [/\b(?:more )?(?:bassy|bassier|subby|boomier)\b/g, "more bass"],
  [/\b((?:the |my )?[a-z0-9_-]+) (?:groove|swing|bounce|shuffle) (?:(?:a (?:bit|little)|much|way|some) )?more\b/g, "$1 groovier"],
  [/\bmake ((?:the |my )?[a-z0-9_-]+) (?:groove|swing|bounce|shuffle)\b/g, "make $1 groovier"],
  [/\bhighs\b/g, "treble"],
  [new RegExp(`\\b(${VERBS})en(?: up)?\\b`, "g"), "$1er"],
  [/\blengthen\b|\bextend\b/g, "longer"],
  [/\bstrengthen\b/g, "stronger"],
  [/\bsimplify\b/g, "simpler"],
  [/\brandomi[sz]e\b/g, "new"],
  [/\bhumani[sz]e\b/g, "looser"],
  [/\b(long|short)(er)? (?:release|decay|sustain|tail|notes?)s? (?:on|for|in|of)\b/g, "$1$2"],
  [/\bmore (?:release|decay|sustain) (?:on|for|in)\b/g, "longer"],
  // The mix
  [/\b(more|less|no|without|with|some|much|add|reduce|increase|the) pump(?:ing)?\b/g, "$1 sidechain"],
  [/\bsidechain(?:ed|s)? (.+?) (?:to|with|from|against|off) (?:the )?kick\b/g, "more sidechain on $1"],
  [/(?<!(?:more|less|no|without|with|some|the|much|add|reduce|increase) )\bsidechain (?=(?:the|my|all|everything|bass|chords?|pads?|keys|leads?|melody|synths?|air|strings?)\b)/g, "more sidechain on "],
  [/\bpan(?:ned)? (?=(?:hard |far |a bit |slightly |more |fully )?(?:left|right|center|centre)\b)/g, ""],
  [/\b(?:put|move|shift|push|pan|place|set|turn|keep) ((?:the |my )?(?:[a-z0-9_-]+ (?:and )?){1,4}?)(?:(?:to|on|in|at) the )?(hard |far |a bit |slightly |more |fully )?(left|right|center|centre|middle|mono)\b(?: side)?/g,
    (_, what, much = "", side) => `${what}${/hard|far|fully/.test(much) ? "very " : much}${side === "middle" ? "center" : side}`],
  [/\b(?:in|on|to) the (?:middle|center|centre)(?= (?:,|and|but|$))/g, "center"],
  [/\bright (?=before|after|now|at|when|here|there|away)/g, ""],
  // How sections end
  [/\b(?:drum|snare|tom|kick) (fills?|rolls?)\b/g, "$1"],
  [new RegExp(`\\bthe last (?:bars?|beats?|(?:two|2|four|4) (?:bars|beats)) of (?=(?:the )?(?:drop|${SECTION}))`, "g"), "the end of "],
  [/\b(?:mute|cut|stop|drop|silence) (?:everything|all|it all|the music) (?=before|(?:at|in) the end of)/g, "gap "],
  [/\b(?:(?:an? )?(?:(?:short|little|quick|brief) )?(?:moment of )?(?:silence|pause)|an? (?:(?:short|little|quick|brief) )?stop) (?=before|after|at|into)/g, "gap "],
  [new RegExp(`\\b(fills?|rolls?|risers?|sweeps?|uplifters?|gaps?) (?:into (?=(?:the )?(?:${SECTION}))|(?:in)?to (?=(?:the )?drop))`, "g"), "$1 before "],
  // Sections
  [new RegExp(`^ an? (?=(?:drum )?(?:drop|${SECTION})\\b)`), " add a "],
  [new RegExp(`\\b(?:at|near|by|in) the (?:end|middle) of (?=(?:the )?(?:drop|${SECTION}))`, "g"), "in "],
  [/^ drops? (?=with|without|needs?|should|has|have|is|are|comes?|starts?)/g, " climax "],
  [/\b(double|two|second|another|big|bigger|huge|long|longer|short|shorter|a|an|the|my|no|more|each|every|main|first|last|final|bass|add|boost|before|after|until|till|with|without) drops?\b/g, "$1 climax"],
  [/\b(a|an|the|no|my|another|longer|shorter|long|short|big|bigger|more|with|without|add|before|after|until|till) build(?:[ -]?ups?|s)?\b/g, "$1 buildup"],
  [/\bbreak downs?\b/g, "breakdown"],
  [/\bgroove (?:section|part)s?\b/g, "verse"],
  [/\bdrum (breakdown|break)s?\b/g, "$1 with only drums"],
  [new RegExp(`\\bambient (${SECTION})s?\\b`, "g"), "$1 without drums"],
  [new RegExp(`\\b(?:make|turn) (?:the |my )?(${SECTION})s? (?:more |into |to )*ambient\\b`, "g"), "no drums in the $1"],
  [new RegExp(`\\b(?:cut|chop|slice|split) ((?:the |my )?(?:${SECTION})s?) (?:in|by) half\\b`, "g"), "shorter $1"],
  [new RegExp(`\\bhal(?:f|ve) (?:(?:the )?(?:length|size) of )?(?=(?:the |my )?(?:${SECTION}))`, "g"), "shorter "],
  [new RegExp(`\\bdouble (?:(?:the )?(?:length|size) of )?(?=(?:the |my )?(?:${SECTION}))`, "g"), "longer "],
  [new RegExp(`\\b(?:skip|scrap) (?=(?:the |my |all )*(?:${SECTION}))`, "g"), "remove "],
  [/\bstart(?:s|ing)? (?:it |off |straight |directly |immediately |the (?:song|track) )*with\b/g, "in the intro only"],
  [/\b(?:end|finish)(?:s|ing)? (?:it |off |the (?:song|track) )*with\b/g, "in the outro only"],
  [/\bthe (?:very )?(?:start|beginning|opening)\b/g, "the intro"],
  [/\bthe (?:very )?(?:end|finish)\b/g, "the outro"],
  [new RegExp(`\\b(?:a (?:second|third|2nd|3rd)|(?:an )?extra|one more) (?=(?:${SECTION})s?\\b)`, "g"), "another "],
  [new RegExp(`\\b(?:main|next|whole|entire) (?=(?:${SECTION})s?\\b)`, "g"), ""],
  [new RegExp(`\\b(${Object.keys(NTH).join("|")}) (${SECTION})\\b`, "g"), (_, nth, name) => `${name}_${NTH[nth]}`],
  [/\b(\d{1,2})[ -]bars?(?: long)?\b/g, "bars_$1"],
  [new RegExp(`\\badd bars_\\d+ (?:to|on|in) (?:the )?(?=${SECTION})`, "g"), "longer "],
  // Octaves
  [/\b(?:by )?(?:(?:an?|one|1) )?octaves? (up|higher|down|lower)\b/g, octaveTo],
  [/\b(up|higher|down|lower) (?:by )?(?:an?|one|1) octave\b/g, octaveTo],
  [new RegExp(`\\b(${PITCHED}) ((?:[a-z0-9_-]+ ){1,4}?)(?:by )?(?:an?|one|1) octave\\b`, "g"), (_, verb, what) => `${what}${octaveTo("", verb)}`],
  [/\b(?:pitch|transpose) (?!it |this |that |up |down |the song|the track|everything)((?:the |my )?[a-z0-9_-]+) (up|down)\b(?! \d)/g, "$1 octave_$2"],
  [/\b(?:make|play|put) ((?:the |my )?(?!volume|tempo|speed|bpm|pace|key|energy|it |this |that )[a-z0-9_-]+) lower\b/g, "$1 octave_down"],
  [/\b(?:dont|do not) like\b|\bi hate\b|\b(?:sick|tired|bored) of\b/g, "change"],
  [/\b(?:dont|do not|never) (?:want|need|use|play|add)\b|\bno more\b|\bget(?:ting)? rid of\b/g, "no"],
  [new RegExp(`\\b(?:the|this|that) ([a-z_-]+) ${IS}(?:boring|bad|ugly|annoying|terrible|awful|wrong)\\b`, "g"), "change the $1"],
  [/\bgive ((?:[a-z_-]+ ){1,4}?)a (?:rest|break)\b/g, "mute $1"],
  [/\bin the (?:background|back|distance|mix)\b/g, ""],
  [/\bstrip(?:ped)? ((?:[a-z0-9_-]+ ){0,4}?)(?:back|down)\b/g, "less busy $1"],
  [/\bbuild (?:(?:it|this|that|things|the (?:energy|tension)) )?up\b/g, "more energy"],
  [/\bout of\b/g, "out in"],
  [/\bhalf (?:as fast|(?:the )?(?:speed|tempo|time))\b/g, "much slower"],
  [/\b(?:twice as fast|double (?:the )?(?:speed|tempo|time))\b/g, "much faster"],
  [/\bleave ((?:[a-z_-]+ ){1,4}?)(?:alone|as it is|as is|be|untouched)\b/g, "keep $1"],
  [/\bnot enough\b/g, "more"],
  [/\b(?:not )?too (?:much|many)\b|\bnot so (?:much|many)\b/g, "less"],
  [/\btoo (?:quiet|soft|silent)\b/g, "louder"],
  [/\btoo loud\b/g, "quieter"],
  [new RegExp(`\\b${IS}(?:weak|quiet|silent)\\b`, "g"), "louder"],
  [new RegExp(`\\b${IS}(?:harsh|shrill|piercing)\\b`, "g"), "softer"],
  [new RegExp(`\\b${IS}(?:muddy|messy)\\b`, "g"), "drier"],
  [new RegExp(`\\b${IS}boomy\\b`, "g"), "tighter"],
  [/\b(?:too|not so) fast\b/g, "slower"],
  [/\b(?:too|not so) slow\b/g, "faster"],
  [/\bspeed (?:it )?up\b/g, "faster"],
  [/\bslow (?:it )?down\b/g, "slower"],
  [/\b(?:nothing|no one|nobody) but\b/g, "only"],
  [/\b(in the (?:intro|outro) only) (?:just |only )/g, "$1 "],
  [/\b(?<!(?:intro|outro) )(?:just|only) (?=(?:add|make|give|remove|change|turn|mute|unmute|new|another|more|less|louder|quieter|an?|some)\b)/g, ""],
  [/\b(?:the )?(?:everything|all the|all|the) (?:else|other parts|other sounds|others|rest)\b/g, "everything_else"],
  [/\b(everything|all)(?: the parts)? (?:but|besides|apart from|other than)\b/g, "$1 except"],
  [/\ball(?: of)?(?: the)? (?:parts|sounds|instruments)\b/g, "everything"],
  [/\ball (?=(?:of )?(?:the )?(?:drum|kick|hat|clap|perc|pad|chord|melod|synth))/g, ""],
  [/\b(?:an? )?(?:lots?|plenty|loads|tons|heaps|bunch) of\b/g, "much more"],
  [/\bhigh(?:er)? energy\b/g, "more energy"],
  [/\blow(?:er)? energy\b/g, "less energy"],
  [/\bmore melodic\b/g, "busier melody"],
  [/\brandom (?=(?!and |or |but )[a-z])/g, "new "],
  [/\bon top(?: of (?:it|that|this))?\b/g, ""],
  [/\bgimme\b/g, "give me"],
  [/\b(?:make|write|create|compose|build|generate|give|cook|need|want|would like|id like|how about|lets have|lets do|lets hear) (?:me |us |up )?(?:an?|some)\b/g, "make_a"],
  [/((?:\b(?:an?|the) )?[a-z0-9_-]+) instead of ((?:(?:an?|the) )?[a-z0-9_-]+)/g, "swap $2 for $1"],
  [/\bturn ((?:the |my )?(?!it |this |that )[a-z0-9_-]+) (?:in)?to\b/g, "swap $1 for"],
  [new RegExp(`\\b(?:${MOVES}) (up|down|out|off|away|back in|back|on|in)\\b`, "g"), (_, way) => moved(way)],
  // "Turn the bass up" says the same as "turn up the bass".
  [new RegExp(`\\b(?:${MOVES}) ((?:[a-z0-9_-]+ ){1,5}?)(up|down|out|off|away|back in|back|(?:on|in)(?= (?:,|and|but|then|$)))(?= )`, "g"), (_, what, way) => `${moved(way)} ${what.trim()}`],
  [new RegExp(`\\b(?:louder|more|raise|increase|boost|higher) (?:the )?(?:${PACE})\\b|\\b(?:${PACE}) (?:up|higher)\\b`, "g"), "faster"],
  [new RegExp(`\\b(?:quieter|less|lower|reduce|decrease|drop) (?:the )?(?:${PACE})\\b|\\b(?:${PACE}) (?:down|lower)\\b`, "g"), "slower"],
];

/** Sounds with two words in their name. They get an underscore, so that they are read as one. */
const PAIRS = Object.keys(SOUNDS).filter((name) => name.includes(" ")).sort((a, b) => b.length - a.length);

/** Small letters, a space on both sides of every word and every stop, and one word for every name and every rhythm. */
export const cleaned = (text: string) => rewrite(
  ` ${text.toLowerCase().replace(/[’']/g, "").replaceAll("&", " and ").replace(/[^a-z0-9#\-/ ]+/g, " , ").replace(/\s+/g, " ").trim()} `
    .replace(new RegExp(` (?:each|every|all|all the) (?=(?:drop|${SECTION})s? )`, "g"), " the "),
  [...NAMES, ...RHYTHMS],
);

/** Rewrites a wish so that every request starts with one plain word. */
export const plainly = (clean: string) => rewrite(PAIRS.reduce((out, name) => out.replaceAll(` ${name} `, ` ${name.replaceAll(" ", "_")} `), clean), SAME);

export const SCALE_WORDS: Record<string, string> = {
  minor: "minor", min: "minor", m: "minor", major: "major", maj: "major", dorian: "dorian", phrygian: "phrygian", lydian: "lydian", mixolydian: "mixolydian",
  "harmonic minor": "harmonic", harmonic: "harmonic", pentatonic: "pentminor", "minor pentatonic": "pentminor", "major pentatonic": "pentmajor", locrian: "locrian",
};

/** Words that only mean something next to others. */
const GLUE = `pan panned move shift place pump middle side silence pause stop skip scrap halve length size chop slice split boost and or nor but with not except besides apart nothing else rest while when if than about around between out up down off back away turn crank push pull take tone fade
  write create compose build generate cook version remix rework edit mix dont never like id than hate sick tired bored gimme how scratch start over surprise next random twice time fall falling variation movement alive repetitive boring bad ugly annoying terrible awful wrong pretty
  faster slower fast slow tempo speed bpm pace key scale mode flat sharp seed octave half double two three drop drops climax loop looped steady static evolving generative extended arrangement structure
  second third rid end weak harsh shrill piercing muddy messy boomy video videos movie movies game games octaves semitone semitones step steps transpose pitch tune bar bars first last extend lengthen strengthen simplify randomize randomise humanize humanise soften brighten darken tighten loosen thicken harden widen shorten deepen fatten sharpen quieten weaken strip release decay sustain tail show shows series
  beatless drumless same too many plenty loads tons heaps bunch high low higher top as alone untouched ever anymore groove bounce feel feels feeling mood vibe`;

let vocabulary: Set<string> | null = null;
/** True for every word that some rule in here reacts to. */
export function isKnown(word: string): boolean {
  vocabulary ??= new Set([
    ...listOf(GLUE), ...SMALL, ...STRONG, ...WEAK, ...SONG, ...IT, ...PLACES, ...STYLE_WORDS, ...Object.keys(HALVES),
    ...[...FEELINGS, ...TOUCHES].flatMap(([, up, down, things]) => listOf(`${up} ${down} ${things}`)), ...LIKE.keys(),
    ...[...PARTS, ...SECTIONS, ...ENDS].flatMap(([names]) => listOf(names)), ...Object.keys(SIDES),
    ...[...Object.values(BEFORE), ...Object.values(BEHIND)].flatMap(listOf),
    ...[...Object.keys(SOUNDS), ...Object.keys(SCALE_WORDS)].flatMap(listOf),
  ]);
  // Single letters are keys, and what holds a number was read as one.
  return word.length < 2 || /\d|^[a-g]#$/.test(word) || stems(word).some((w) => (vocabulary as Set<string>).has(w)) || vocabulary.has(single(word));
}
