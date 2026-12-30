// Understands a typed wish without any help from the internet: "dark dub techno in F minor,
// no hats, 122" becomes settings for the composer, "darker, add a piano" becomes changes.
import { GENRES, GENRE_NAMES, TRACKS } from "../types.ts";
import type { Genre, Layer, MacroId, Macros, Song, TrackId } from "../types.ts";
import { SECTION_NAMES } from "./form.ts";
import type { SongLength, Where } from "./form.ts";
import { MIDDLE, nearest, refit, reshape, restyle, setChords, transpose } from "./compose.ts";
import type { Wish } from "./compose.ts";
import { leaning, takeApart } from "./grammar.ts";
import type { Ask, Token } from "./grammar.ts";
import { STYLES, styleTitle, stylesOf, weights } from "./styles.ts";
import type { Style } from "./styles.ts";
import { performAll, stepOf } from "./tasks.ts";
import type { Shaping, Task } from "./tasks.ts";
import { SCALES, keyName, rootName } from "./theory.ts";
import { SCALE_WORDS, SMALL, bendOf, cleaned, emotionOf, feelingOf, goesBy, isBlend, isFeeling, isKnown, isRhythm, kindred, listOf, partTouchOf, stems, touchOf, voiceOf } from "./vocabulary.ts";
import type { Act, Thing, Touch } from "./vocabulary.ts";
import { VOICES } from "./voices.ts";

export interface Reading {
  /** What to build from. */
  wish: Wish;
  /** Slider moves against where they are now. */
  nudge: Partial<Macros>;
  /** Tempo change in BPM when only "faster" or "slower" was asked for. */
  push: number;
  /** Jobs on single parts, to do once the song stands. */
  tasks: Task[];
  /** Other chords for the same song. */
  newChords?: boolean;
  /** The number of one very song. */
  seed?: number;
  /** True when the words ask for a new song, false when they ask to change this one. */
  isNew: boolean;
  /** What was understood, in plain words. */
  heard: string[];
  /** Words that mean nothing to this reader. */
  missed: string[];
  /** A section that the wish speaks of, and that the open song does not have. */
  lacks?: string;
}

/** What the empty box shows, one after the other. More than 26 letters do not fit on a small phone. */
export const EXAMPLES = [
  "dub techno, no hats, 122", "add strings and rain", "speed garage at 134", "rainy lofi with a piano", "busier hats, darker bass", "make it ambient", "keep the drums, new melody",
  "swap the lead for bells", "deep house with an organ", "less reverb on the clap", "new chords in F minor", "funkier bass, a bit slower",
  "jungle with a siren", "liquid drum and bass, 174", "uplifting trance", "amapiano with a piano", "add a break, longer intro", "jazzy chords", "offbeat hats, rolling bass",
];

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const LETTERS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const SCALE_NAMES = Object.keys(SCALE_WORDS).sort((a, b) => b.length - a.length);

function tempoIn(text: string): number | undefined {
  // The names of drum machines are numbers too, and so is the length of an intro.
  const counted = text.replace(/\b(808|909|606|707|303)\b|\b\d+[ -]bars?\b/g, " ");
  const bpm = /\b(\d{2,3})(?:\.\d+)? ?bpm\b/.exec(counted) ?? /(?:\bat |\bto |\baround |, |^ )(\d{2,3})(?= )/.exec(counted) ?? /\b(\d{3})\b/.exec(counted);
  return bpm && Number(bpm[1]) >= 50 && Number(bpm[1]) <= 200 ? Number(bpm[1]) : undefined;
}

function keyIn(text: string): { root?: number; scale?: string } {
  const names = SCALE_NAMES.join("|"), sign = "( ?sharp| ?flat|#|b)?";
  const key = new RegExp(`(?: (?:in|key)(?: the key)?(?: of| to)? ([a-g])${sign}(?: (${names}))? | ([a-g])${sign} ?(${names}) )`).exec(text);
  const letter = key?.[1] ?? key?.[4], bent = (key?.[2] ?? key?.[5] ?? "").trim(), named = key?.[3] ?? key?.[6];
  // "In a minor way" is no key, but "in a minor" at the end is.
  if (letter && !(letter === "a" && !named)) return { root: (LETTERS[letter] + (/^(sharp|#)$/.test(bent) ? 1 : bent ? 11 : 0)) % 12, scale: named && SCALE_WORDS[named] };
  const mode = / (?:in|to|it) (minor|major) | (minor|major) (?:key|scale|mode|chords) /.exec(text);
  const other = SCALE_NAMES.find((name) => name.length > 3 && !/^(minor|major)$/.test(name) && text.includes(` ${name} `));
  return { scale: mode?.[1] ?? mode?.[2] ?? (other && SCALE_WORDS[other]) };
}

const COUNT = ["zero", "one", "two", "three", "four", "five", "six", "seven"];
/** "Transpose up 3", "a semitone lower", "raise the key": how far the whole song moves, in semitones. */
function shiftIn(text: string): number {
  if (!/ (?:transpose|pitch|tune|semitones?|half steps?|key (?:up|down|higher|lower)|(?:raise|lower|higher) (?:the )?key) /.test(text)) return 0;
  const way = / (?:down|lower|drop) /.test(text) ? -1 : / (?:up|higher|raise) /.test(text) ? 1 : 0;
  const far = /(?: up| down| by|^|,) (\d{1,2}|an?|[a-z]+) (?:semitones?|(?:half )?steps?) /.exec(text)?.[1] ?? / (?:up|down|by) (\d{1,2}) /.exec(text)?.[1] ?? "2";
  return way * (/^an?$/.test(far) ? 1 : Number(far) || Math.max(1, COUNT.indexOf(far)));
}

/** True when a style likes to use this sound. */
const plays = (s: Style, voice: string) => [s.kickSound, s.clapSound, s.bassSound, s.keySound, s.leadSound, s.air].some((list) => voice in weights(list));
const NOT = /\b(less|not so|not too|not|no|without)( \w+)?$/;
/** Whether a text asks for something: "berlin-school" does ask for "berlin school", and "not so deep" not for "deep". */
const saysIn = (text: string) => (phrase: string) => [text, text.replaceAll("-", " ")].some((t) => t.includes(` ${phrase} `) && !NOT.test(t.slice(0, t.indexOf(` ${phrase} `)).trimEnd()));
/** The words that point to a style, without the small ones that a wish leaves behind. */
const phrasesOf = (style: string) => listOf(STYLES[style].words).map((w) => w.split("_").filter((x) => !SMALL.has(x)).join(" ")).filter(Boolean);
const PHRASES = [...new Set(Object.keys(STYLES).flatMap(phrasesOf))];
/** Those that a text has. "Berlin school" is no wish for "Berlin". */
function phrasesIn(text: string): Set<string> {
  const all = PHRASES.filter(saysIn(text)), plain = (phrase: string) => ` ${phrase.replaceAll("-", " ")} `;
  return new Set(all.filter((p) => !all.some((q) => q.length > p.length && plain(q).includes(plain(p)))));
}
const isLofi = (word: string) => word === "lofi";
/** The genres with the widest names. The others also say how these should sound. */
const BROAD = new Set<Genre>(["techno", "house", "ambient"]);
const isTint = (genre: Genre) => !BROAD.has(genre);

/** "Lofi house" is house, and "garage techno" is techno. */
const NAMED_FIRST: Genre[] = [...GENRES].sort((a, b) => Number(isTint(a)) - Number(isTint(b)));
/** Which genre and style the words point to. `things` are the parts and sounds that a new song should have. */
function styleIn(text: string, open?: Song, things?: Thing[]): Pick<Wish, "genre" | "style"> {
  const says = saysIn(text), said = phrasesIn(text);
  let genre = NAMED_FIRST.find(says), style: string | undefined, best = 0.5;
  if (says("tech house")) genre = "house";
  if (says("ambient jungle")) genre = "jungle";
  if (says("ambient techno") || says("ambient house")) genre = "ambient";
  for (const [id, s] of Object.entries(STYLES)) {
    if (genre && s.genre !== genre) continue;
    // Next to a song of another genre, "hard" and "deep" say how the music feels. "Jazzy" does, too, unless it asks for a new song. Only "lofi" names a style everywhere.
    const near = !!genre || !open || s.genre === open.genre, counts = (word: string) => near || !isFeeling(word) || (!!things && isBlend(word)) || isLofi(word);
    // The id of a style can be the name of a genre, and then it says nothing about the style.
    let score = [s.name.toLowerCase(), id].some((name) => !(GENRES as readonly string[]).includes(name) && says(name) && counts(name)) ? 2.5 : 0;
    for (const phrase of phrasesOf(id)) {
      // Words like "dark" point to a style too, but only weakly, and never away from the song that is open.
      if (said.has(phrase) && counts(phrase)) score += !isFeeling(phrase) ? 2 : !things ? 0 : isBlend(phrase) ? 1 : 0.6;
      else if (near && things?.some((t) => t.name === phrase)) score += 1;
    }
    if (things && (genre || score)) for (const t of things) if (t.sound && !t.kit && plays(s, voiceOf(t, s.genre))) score += 0.7;
    // All else being equal, a song stays in its genre.
    if (score && !genre && s.genre === open?.genre) score += things ? 0.5 : 3;
    if (score > best) [best, style] = [score, id];
  }
  return { genre: style ? STYLES[style].genre : genre, style };
}

/** What a song borrows from a style to sound a bit like it: "jazzy techno" gets the chords of deep house, and "latin techno" the drums of afro house. */
const LENDS: Record<string, TrackId[]> = {
  peak: ["keys"], hypnotic: ["perc", "lead"], acid: ["bass"], dub: ["keys"], melodic: ["lead", "keys"], hard: ["kick"], minimal: ["perc"], detroit: ["keys", "lead"],
  deep: ["keys"], classic: ["keys"], tech: ["bass"], garage: ["kick", "hats"], french: ["keys"], lofi: ["keys", "air"], progressive: ["lead"], afro: ["perc"],
  speedgarage: ["bass"], sheffield: ["bass"], sunday: ["keys"], futuregarage: ["lead", "air"], darkgarage: ["bass"], breakstep: ["kick", "clap"], newwave: ["lead"],
  study: ["keys", "air"], boombap: ["kick", "clap"], jazzhop: ["keys"], rainy: ["keys", "air"], sleepy: ["keys", "air"], bossalofi: ["keys"], tapesoul: ["keys", "lead"], chillwave: ["keys"],
  drift: ["keys", "air"], drone: ["air"], space: ["lead", "air"], pulse: ["perc", "lead"], dubamb: ["keys"], glass: ["lead"], dawn: ["keys", "air"], dark: ["keys", "air"],
  jungle: ["kick", "clap"], ragga: ["lead", "keys"], atmospheric: ["kick", "clap", "air"], dnb: ["kick", "clap", "bass"], liquid: ["keys", "lead"], neuro: ["bass"], jumpup: ["bass"],
  trance: ["keys", "lead"], progtrance: ["lead"], psytrance: ["bass", "lead"], acidtrance: ["lead"], amapiano: ["bass", "perc"], privateschool: ["keys"], sgija: ["bass"],
};

/** Words that point to another style than the song has, each with the style that it borrows from. One of the same genre goes best with it. */
function lentIn(text: string, own?: string, genre?: Genre): [phrase: string, style: string][] {
  const mine = own ? phrasesOf(own) : [], order = [...(genre ? stylesOf(genre) : []), ...Object.keys(STYLES)];
  const tints = GENRES.filter((g) => isTint(g) && g !== genre && g !== own && saysIn(text)(g)), others = [...phrasesIn(text)].filter((p) => !mine.includes(p) && !GENRES.some((g) => g === p) && (!isFeeling(p) || isBlend(p)));
  // All of these genres have a style of the same name, which says best what they are about.
  return [...tints.map((g): [string, string] => [g, g]), ...others.map((p): [string, string] => [p, order.find((id) => phrasesOf(id).includes(p)) as string])];
}

/** A piano that plays the melody here is "the piano", although most songs play their chords on one. "Add a piano" asks for another one, and only chords can be "offbeat". */
function locate(ask: Ask, open: Song): Ask {
  if (ask.genre || (["bring", "make", "with"].includes(ask.act ?? "") && !ask.where)) return ask;
  return { ...ask, things: ask.things.map((thing) => {
    if (!thing.sound || thing.part || thing.kit || thing.placed) return thing;
    const own = (id: TrackId) => open.tracks[id].layers.find((l) => goesBy(l.voice, thing.name)), isDrum = TRACKS.indexOf(thing.tracks[0]) < 4;
    const at = [...thing.tracks, ...(ask.flavour || isDrum ? [] : TRACKS)].find(own);
    return at ? { ...thing, tracks: [at], voice: own(at)?.voice } : thing;
  }) };
}

const SAID: Record<Act, string> = { out: "no", only: "only", keep: "keep", lock: "lock", unlock: "unlock", up: "louder", down: "quieter", fresh: "new", make: "new", swap: "new", bring: "add", with: "with", be: "" };
const SHAPED: Record<Shaping, string> = { add: "add", have: "with", cut: "no", size: "" };
const ORDINALS: Record<number, string> = { 1: "first ", 2: "second ", 3: "third ", [-1]: "last " };
const sectionName = ({ kind, nth }: Pick<Where, "kind" | "nth">) => (nth ? ORDINALS[nth] : "") + SECTION_NAMES[kind].toLowerCase();
const placeOf = (where: Where): string => `${where.side} the ${sectionName(where)}${where.or ? ` and ${placeOf(where.or)}` : ""}`;
/** What it says when it heard how a part should be. */
function told({ job, word, said }: Token, names: string): string {
  if (job === "S") return `${said} on ${names}`;
  if (word.startsWith("octave_")) return `${names} an octave ${word.slice(7)}`;
  if (word === "left" || word === "right") return `${names} to the ${word}`;
  return touchOf(word)[0]?.what === "center" ? `${names} in the middle` : `${said} ${names}`;
}

/** @param open The song that plays. It decides what "add a piano" sounds like, and which style is close. */
export function readWish(text: string, open?: Song): Reading {
  const clean = cleaned(text), has = (...phrases: string[]) => phrases.some((p) => clean.includes(` ${p} `));
  const { shapes, closes, moods, colors, jobs, changes, free, ...said } = takeApart(clean);
  const wish: Wish = { prompt: text.trim() }, nudge: Partial<Macros> = {}, tasks: Task[] = [], heard: string[] = [];
  const say = (s: string) => { if (s && !heard.includes(s)) heard.push(s); };

  // Speed and key
  const shift = / (\d{1,2}) ?bpm (faster|slower|up|down) | (faster|slower) by (\d{1,2}) /.exec(clean);
  wish.bpm = shift ? undefined : has("same tempo", "same speed", "same bpm") ? open?.bpm : tempoIn(clean);
  if (wish.bpm) say(`${wish.bpm} BPM`);
  const { root, scale } = has("same key") && open ? open : keyIn(clean);
  if (root !== undefined) wish.root = root;
  if (scale && scale in SCALES) wish.scale = scale;
  if (root !== undefined) say(wish.scale ? keyName(root, wish.scale) : `key of ${rootName(root, open?.scale ?? "minor")}`);
  else say(wish.scale ?? "");
  const semitones = open && root === undefined && !said.asks.length ? shiftIn(clean) : 0;
  if (open && semitones) {
    wish.root = (((open.root + semitones) % 12) + 12) % 12;
    say(`${Math.abs(semitones)} semitone${Math.abs(semitones) > 1 ? "s" : ""} ${semitones > 0 ? "up" : "down"} to ${keyName(wish.root, open.scale)}`);
  }
  // "Chords in F minor" is about the key.
  let asks = said.asks.filter((a) => a.act || !a.things[0].name.startsWith("chord") || (root === undefined && !wish.scale));

  // A new song, or a change to this one?
  const seed = / seed (\d{1,6}) /.exec(clean);
  const asked = !!seed || has("surprise", "from scratch", "start over", "start again") || /[FM][DCG]*(?:N(?!PT)|G(?![DCG]*T))|^N/.test(jobs);
  const pointed = / (make (it|this|them)|turn (it|this)|switch (it )?to|change (it |this )?to|version|remix|rework|this (song|track|one|beat)) /.test(clean);
  const named = styleIn(free, open), described = styleIn(free, open, []);
  const describes = !!(described.genre || described.style) || (moods.some((t) => isFeeling(t.word)) && !changes);
  // A wish that starts with a style is a description, whatever comes behind it.
  const isNew = asked || (!pointed && describes && (!changes || /^[DGST.&]*G/.test(jobs)));

  // Genre and style
  if (open && !isNew) asks = asks.map((a) => locate(a, open));
  const things = asks.flatMap((a) => (a.act === "out" || a.act === "down" || a.flavour ? [] : a.to ?? a.things));
  Object.assign(wish, isNew ? styleIn(free, open, things) : named);
  // "Make it ambient": the style of that genre that is closest to this song.
  if (!isNew && wish.genre && !wish.style && open && wish.genre !== open.genre) wish.style = nearest(open.style, wish.genre);
  const genre = wish.genre ?? open?.genre;
  if (wish.genre) heard.unshift(wish.style ? styleTitle(wish.style).toLowerCase().replace("uk ", "UK ") : GENRE_NAMES[wish.genre]);
  else if (isNew) heard.unshift("a new song");

  // Feelings and speed
  let push = 0;
  const title = wish.style ? ` ${STYLES[wish.style].name.toLowerCase()} ${wish.style} ${wish.genre} ` : "";
  const feel = (t: Token) => {
    const length = stems(t.word).find((w) => w === "short" || w === "long");
    if (t.job === "Q") push += t.way * t.much;
    else if (length) wish.length = length as SongLength;
    // "Hard techno" already is a style. It should not push the slider as well.
    else if (t.job !== "C" && title.includes(` ${t.word} `)) return;
    const senses = feelingOf(t.word);
    for (const { what, way } of senses) {
      const by = way * t.way * t.much * 0.24;
      if (what === "pump") tasks.push({ do: "pump", by });
      else nudge[what] = clamp((nudge[what] ?? 0) + by, -0.5, 0.5);
    }
    const emotion = emotionOf(t.word) * t.way;
    if (emotion) wish.minor = emotion < 0;
    if (senses.length || length || t.job === "Q") say(t.said);
  };
  for (const t of moods) if (!shift || t.job !== "Q") feel(t);
  // "Jazzy" next to techno: the song stays what it is, and borrows a part or two.
  const lent = lentIn(free, wish.style ?? (isNew ? undefined : open?.style), genre), own = [...(wish.genre ? [wish.genre as string] : []), ...(wish.style ? phrasesOf(wish.style) : [])];
  for (const t of colors) if (!own.includes(t.word)) feel(t);
  for (const [phrase] of lent) if (!colors.some((t) => t.word === phrase)) say(phrase);
  if (shift) {
    push = (Number(shift[1] ?? shift[4]) / 4) * (/faster|up/.test(shift[2] ?? shift[3]) ? 1 : -1);
    say(`${Math.abs(push * 4)} BPM ${push > 0 ? "faster" : "slower"}`);
  }
  if (isNew && push) wish.pace = push;

  // The parts
  const without = new Set<TrackId>(), keep = new Set<TrackId>(), only = new Set<TrackId>(), sounds: Partial<Record<TrackId, string>> = {};
  let newChords = false;
  /** New chords, from another style if need be. */
  const reharmonize = (style?: string) => {
    newChords = true;
    if (style) wish.harmony = style;
  };
  const all = asks.flatMap((a) => a.things.flatMap((t) => t.tracks));
  const label = (voice: string) => VOICES[voice].label.toLowerCase();
  const liked = Object.keys(weights(STYLES[wish.style ?? open?.style ?? ""]?.keySound ?? "")), chords = isNew ? [] : open?.tracks.keys.layers.map((l) => l.voice) ?? [];
  /** The sound that a name stands for. Where a part has its own piano, that one is meant. */
  const soundOf = (thing: Thing, kind?: Genre, part?: TrackId): string | undefined => {
    if (!thing.sound) return kindred(thing.name, kind, liked, chords);
    const voice = voiceOf(thing, kind);
    return part && VOICES[voice].track !== part ? Object.keys(VOICES).find((v) => VOICES[v].track === part && goesBy(v, thing.name)) ?? voice : voice;
  };
  const nameOf = (a: Ask, thing: Thing) => (thing.sound && !thing.kit && !thing.voice && a.act !== "out" ? label(voiceOf(thing, a.genre ?? genre)) : thing.name);
  /** The style behind "jazzy chords" and "house drums". */
  const styleFor = (flavour: string) => {
    const { style, genre: kind } = styleIn(` ${flavour} `, open, []), from = wish.style ?? open?.style;
    return style ?? (kind && (from ? (STYLES[from].genre === kind ? from : nearest(from, kind)) : stylesOf(kind)[0]));
  };
  /** The rhythm and the style that a part should have. In "offbeat hats and a piano", the piano plays what it likes. */
  const tasteOf = ({ act, flavour = "", things }: Ask, thing: Thing) => {
    const words = ["out", "down", "only", "keep", "lock", "unlock"].includes(act ?? "") || (!thing.part && thing !== things[0]) ? [] : listOf(flavour);
    const figure = words.find((w) => isRhythm(w, thing.tracks[0])), rest = words.filter((w) => w !== figure), style = thing.part ? styleFor(rest.join(" ")) : undefined;
    return { figure, style, lost: style ? [] : rest };
  };
  const flavours = listOf(asks.map((a) => a.flavour ?? "").join(" ")), lost = asks.flatMap((a) => tasteOf(a, a.things[0]).lost);
  const strange = listOf(clean).flatMap((w) => (isKnown(w) || flavours.includes(w) ? [] : w.split(/[-/]/))).filter((w) => /[a-z]/.test(w) && !isKnown(w));
  const missed = [...new Set([...strange, ...lost])].map((w) => w.replaceAll("_", " "));
  /** A bare "bass" next to a word that nobody knows: what is asked of the bass stays open. */
  const isVague = ({ act, how, where, flavour }: Ask, thing: Thing) => !act && !how.length && !where && (!flavour || lost.length > 0) && !isNew && thing.part && missed.length > 0;
  /** Turns one request into jobs. Returns true when they are only about the sections that were named. */
  const follow = (ask: Ask, thing: Thing): boolean => {
    const { act, how, half, much, to, where, whole } = ask, { figure, style } = tasteOf(ask, thing);
    const ids = thing.name === "everything else" ? TRACKS.filter((id) => !all.includes(id)) : thing.tracks, everything = ids.length === TRACKS.length;
    // "Add pads" brings one if there is none, and "new pads" another one. "Louder pads" are the chords, whatever plays them.
    const isKind = !thing.sound && !!kindred(thing.name, genre, liked), there = isKind && chords.some((v) => goesBy(v, thing.name));
    const voice = thing.kit || (!thing.sound && (there ? act !== "fresh" && act !== "swap" : ![undefined, "bring", "with", "make", "fresh"].includes(act))) ? undefined : soundOf(thing, ask.genre ?? genre);
    const each = (make: (id: TrackId) => Task, some = ids) => void tasks.push(...some.map(make));
    // Many parts at once leave the locked ones out. One part by its name is meant.
    const free = ids.filter((id) => ids.length === 1 || !open?.tracks[id].lock);
    const rewrite = () => each((id) => ({ do: "again", id, half: style ? half : "notes", style, figure }), free.filter((id) => !figure || isRhythm(figure, id)));
    const over = thing.sound || isKind ? thing.name : undefined;
    const sing = (v: string) => {
      const id = VOICES[v].track;
      // The first sound that a new song should have is its main one, and the others join in.
      if (!isNew) tasks.push(act === "bring" || act === "with" || act === "up" || where ? { do: "add", voice: v } : { do: "use", voice: v, over: there ? over : undefined });
      else if (sounds[id]) tasks.push({ do: "add", voice: v });
      else sounds[id] = v;
    };
    if (to) {
      const next = soundOf(to, genre, ids[0]), home = next ? VOICES[next].track : to.tracks[0];
      // Bells play the melody, so a piano that they take the place of has to go by itself.
      if (home !== ids[0]) tasks.push(thing.sound && !thing.part ? { do: "drop", id: ids[0], name: thing.name } : { do: "mute", id: ids[0] });
      if (next) tasks.push({ do: "use", voice: next, over: home === ids[0] ? over : undefined });
      else if (home !== ids[0]) tasks.push({ do: "show", id: home });
      return false;
    }
    if (thing.kit) each((id) => ({ do: "kit", id, kit: thing.kit as string }));
    // A rhythm is written for the sound that was asked for with it, so that one comes first.
    const later = figure && voice && !style;
    if (style || (figure && !later)) rewrite();
    // Jazzy chords are other chords, too, and not only other sounds.
    if (style && ids[0] === "keys" && half === "all" && !figure) reharmonize(style);
    // A section only knows which parts play in it, and which of them hold back. All else is for the whole song.
    const calm = !act || act === "be", lean = calm ? how.map(leaning).find(Boolean) ?? 0 : 0;
    const local = !!where && !["fresh", "swap", "lock", "unlock"].includes(act ?? "") && (!!lean || !calm || !how.length);
    if (local) {
      const named = ask.things.flatMap((t) => t.tracks), up = act === "up" || lean > 0;
      if (act === "only") tasks.push(...TRACKS.filter((id) => !named.includes(id)).map((id): Task => ({ do: "place", id, where, on: 0 })));
      const on = act === "out" ? 0 : act === "down" || lean < 0 ? 1 : 2;
      if (on === 2 && voice && !thing.part && (isNew || !open?.tracks[ids[0]].layers.some((l) => goesBy(l.voice, thing.name)))) sing(voice);
      // "A louder intro" brings nothing in that does not play there.
      each((id) => ({ do: "place", id, where, on, ...(whole ? { there: true } : up ? { by: much * stepOf("level") } : {}) }));
    } else if (!style && (!figure || later)) switch (act) {
      case "out":
        // "No pads" leaves the stabs.
        if (thing.part && !(there && chords.some((v) => !goesBy(v, thing.name)))) ids.forEach((id) => without.add(id));
        else tasks.push({ do: "drop", id: ids[0], name: thing.name });
        break;
      case "only": ids.forEach((id) => only.add(id)); break;
      case "keep": ids.forEach((id) => keep.add(id)); break;
      case "lock": case "unlock":
        if (isNew) ids.forEach((id) => keep.add(id));
        each((id) => ({ do: act, id }));
        break;
      case "up": case "down":
        // All parts louder is no change at all, so it counts as a wish for more energy.
        if (everything) feel({ job: "C", word: "loud", way: act === "up" ? 1 : -1, much, said: "" });
        else if (act === "up" && voice) sing(voice);
        else each((id) => (act === "up" && !isNew ? { do: "raise", id, by: much * stepOf("level") } : { do: "turn", id, knob: "level", by: (act === "up" ? much : -much) * stepOf("level") }));
        break;
      case "fresh": case "make": case "swap":
        if (isNew) break;
        if (/^(chord|harmon|progression)/.test(thing.name) && half === "all") {
          reharmonize();
          break;
        }
        if (voice && (act !== "swap" || isKind)) sing(voice);
        if (isKind && voice) break;
        each((id) => ({ do: "again", id, half: voice && act !== "swap" ? "notes" : half }), free);
        break;
      case "be": break;
      default:
        if (voice) sing(voice);
        else if (!thing.kit && (act || !how.length || isNew)) each((id) => (isNew || everything ? { do: "show", id } : { do: "raise", id, by: stepOf("level") }));
    }
    if (later) rewrite();
    const touch = (id: TrackId, what: Touch, by: number, much: number): Task => {
      switch (what) {
        case "octave": return { do: what, id, by };
        case "pump": return { do: what, id, by: by * much * 0.24 };
        case "center": return { do: "turn", id, knob: "pan", by: -(open?.tracks[id].pan ?? 0) };
        default: return { do: "turn", id, knob: what, by: by * much * stepOf(what) };
      }
    };
    // "Sad chords" and "a beautiful melody" take more than a knob.
    const moody = thing.part && !local && how.filter((t) => t.job !== "S" && touchOf(t.word).length + bendOf(t.word).length === 0 && feelingOf(t.word).some(({ what }) => what === "mood"));
    if (moody && moody.length && ids[0] === "keys") {
      const emotion = moody.map((t) => emotionOf(t.word) * t.way).find(Boolean);
      if (emotion) wish.minor = emotion < 0;
      if (!isNew) reharmonize();
    } else if (moody && moody.length && ids[0] === "lead" && !isNew) each((id) => ({ do: "again", id, half: "notes" }), free);
    for (const t of how) if (!local || !lean || !leaning(t)) {
      const touches = (thing.part ? partTouchOf : touchOf)(t.word);
      if (everything) feel(t);
      else if (touches.length) for (const { what, way } of touches) each((id) => touch(id, what, way * t.way, t.much));
      else each((id) => ({ do: "bend", id, by: Object.fromEntries(bendOf(t.word).map(({ what, way }) => [what, clamp(way * t.way * t.much * 0.3, -0.5, 0.5)])) }));
    }
    return local;
  };
  for (const { how, ...shape } of shapes) {
    const { bars, times = 1, where } = shape;
    tasks.push({ do: "shape", how, ...shape });
    say([SHAPED[how], bars ? `${bars} bar` : times > 1 ? "longer" : times < 1 ? "shorter" : "", sectionName(shape), where && placeOf(where)].filter(Boolean).join(" "));
  }
  for (const ask of asks) {
    const { act, how, half, to, where, flavour, whole } = ask, things = ask.things.filter((t) => !isVague(ask, t));
    if (!things.length) continue;
    const local = things.map((t) => follow(ask, t)).some(Boolean);
    const names = whole && where ? sectionName(where) : [flavour?.replaceAll("_", " "), things.map((t) => nameOf(ask, t)).join(" and "), local && where && placeOf(where)].filter(Boolean).join(" ");
    if (to) say(`${to.sound ? label(soundOf(to, genre, things[0].tracks[0]) as string) : to.name} instead of ${names}`);
    else if (act !== "be" && (act || !how.length)) say([whole ?? (act === "up" && (things[0].sound || where || flavour) ? "more" : act && SAID[act]), names, half !== "all" && half].filter(Boolean).join(" "));
    for (const t of how) say(told(t, names));
  }
  for (const { end, act, name, where } of closes) {
    const on = act !== "out" && act !== "down";
    tasks.push({ do: "end", how: end, on, where });
    say([act === "up" ? "more" : on ? act && SAID[act] : "no", name, where && placeOf(where)].filter(Boolean).join(" "));
  }

  for (const [, from] of lent) for (const id of LENDS[from]) if (!all.includes(id) && (isNew || !open?.tracks[id].lock)) {
    tasks.push({ do: "again", id, half: "all", style: from });
    if (id === "keys") reharmonize(from);
  }

  if (only.size) for (const id of TRACKS) if (!only.has(id)) without.add(id);
  if (without.size) wish.without = TRACKS.filter((id) => without.has(id));
  if (Object.keys(sounds).length) wish.sounds = sounds;
  // "Keep the kick" and nothing else means from now on.
  if (keep.size && !isNew && asks.every((a) => a.act === "keep") && !moods.length && !wish.style && !push) for (const id of keep) tasks.push({ do: "lock", id });
  else if (keep.size) wish.keep = [...keep];
  if (only.size && !isNew) for (const id of only) tasks.unshift({ do: "show", id });

  // Shape and movement
  if (has("extended")) wish.length = "long";
  if (has("double drop", "two drops")) {
    wish.form = "double";
    say("two drops");
  }
  const drifts = [
    [0.75, "evolving", ["evolving", "generative", "more variation", "more movement", "more alive", "less repetitive"]],
    [0.1, "steady", ["loop", "steady", "static", "less variation", "less movement", "more repetitive"]],
  ] as const;
  for (const [drift, word, words] of drifts) if (has(...words)) {
    wish.drift = drift;
    say(word);
  }
  // A happy song takes a major key, and a sad one a minor key.
  if (wish.scale || root !== undefined) delete wish.minor;
  else if (!isNew && wish.minor !== undefined) {
    if (open && wish.minor !== SCALES[open.scale].minor) {
      wish.scale = wish.minor ? "minor" : "major";
      say(wish.scale);
      reharmonize();
    }
    delete wish.minor;
  }
  if (seed) say(`seed ${seed[1]}`);
  if (Object.keys(nudge).length) wish.macros = Object.fromEntries(Object.entries(nudge).map(([k, d]) => [k, clamp(MIDDLE[k as MacroId] + d)]));
  // Settings that nobody asked for are left out, so that they do not hide what the buttons say.
  for (const k of Object.keys(wish) as (keyof Wish)[]) if (wish[k] === undefined) delete wish[k];
  const present = [...(open?.sections ?? []), ...shapes.filter((s) => s.how === "add" || s.how === "have")];
  const absent = isNew ? undefined : [...shapes, ...tasks.flatMap((t) => ("where" in t && t.where) || [])].find(({ kind }) => !present.some((s) => s.kind === kind));
  return { wish, nudge, push: isNew ? 0 : push * 4, tasks, newChords, seed: seed ? Number(seed[1]) : undefined, isNew, heard, missed, lacks: absent && SECTION_NAMES[absent.kind].toLowerCase() };
}

/** Bends the song that is open toward what was asked for. `here` is the section that can be heard. The very same song comes back when it is like that already. */
export function applyReading(song: Song, r: Reading, here = 0, length: SongLength = "normal"): Song {
  const { wish } = r, { keep = [], without = [], sounds = {}, parts = {} } = wish;
  let next = performAll(song, keep.map((id) => ({ do: "keep", id })), here);
  const macros = { ...song.macros };
  for (const [k, d] of Object.entries(r.nudge)) macros[k as MacroId] = clamp(macros[k as MacroId] + d);
  const { root = song.root, scale = song.scale } = wish, other = wish.style !== undefined && wish.style !== song.style;
  if (other) next = restyle(next, wish.style as string, macros, wish.length ?? length);
  if (r.newChords) next = refit(next, { macros, root, scale }, wish.harmony ?? next.style);
  else if (!other && Object.keys(r.nudge).length) next = refit(next, { macros });
  next = transpose(next, root, scale);
  if (wish.shapes?.length) next = setChords(next, wish.shapes);
  const bpm = clamp(wish.bpm ?? next.bpm + r.push, 40, 200), drift = wish.drift ?? next.drift;
  if (bpm !== next.bpm || drift !== next.drift) next = { ...next, bpm, drift };
  if (wish.form || wish.length) next = reshape(next, wish.form, wish.length ?? length);
  for (const [id, layers] of Object.entries(parts) as [TrackId, Layer[]][]) next = { ...next, tracks: { ...next.tracks, [id]: { ...next.tracks[id], layers, written: true, code: undefined } } };
  next = performAll(next, [
    ...without.map((id): Task => ({ do: "mute", id })),
    ...Object.values(sounds).map((voice): Task => ({ do: "use", voice })),
    ...Object.keys(parts).map((id): Task => ({ do: "show", id: id as TrackId })),
    ...r.tasks,
  ], here);
  return next === song ? song : { ...next, prompt: wish.prompt ?? next.prompt };
}
