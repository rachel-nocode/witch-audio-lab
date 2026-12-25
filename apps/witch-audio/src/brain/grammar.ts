// Takes a typed wish apart: which words ask something of a part, and which describe the whole song.
import { GENRES } from "../types.ts";
import type { Ending, Genre, SectionKind } from "../types.ts";
import type { Where } from "./form.ts";
import { STYLES } from "./styles.ts";
import type { Shaping } from "./tasks.ts";
import { HALVES, IT, PLACES, SMALL, SONG, STRONG, WEAK, actBefore, actBehind, bendOf, endingOf, feelingOf, isBlend, isCompared, isNeutral, isRhythm, isStuff, isStyleWord, listOf, partTouchOf, plainly, sectionOf, sideOf, stems, thingOf, together, touchOf } from "./vocabulary.ts";
import type { Act, Thing } from "./vocabulary.ts";

/** One word, with its job in the sentence as a single letter, so that whole sentences can be matched like text. */
export interface Token {
  /**
   * T a part or a sound. A something to do with it, L the same but also said behind it ("hats louder"), B only said behind it ("hats off").
   * F new, W change, M make me a, H with. D describes ("dark"), C compares ("darker"), S something to have more or less of ("reverb"), Q speed.
   * G a style, V a style or a rhythm for one part ("jazzy chords", "offbeat hats"), N a song, I it, P on, to or for, O a sound, R a rhythm.
   * E a section, K a number of bars, Y before, after or until, @ a place in the song ("in the break"), Z how a section ends ("a riser").
   * "&" and, "!" but, "x" except, "," a stop, "." anything else.
   */
  job: string;
  word: string;
  thing?: Thing;
  act?: Act;
  section?: Pick<Where, "kind" | "nth">;
  side?: Where["side"];
  where?: Where;
  way: 1 | -1;
  /** 1 as said, more for "much", less for "a bit". */
  much: number;
  /** How it reads when the app repeats what it heard. */
  said: string;
  /** "Darker" and "less reverb" speak of a song that is there already. */
  compares?: boolean;
}

/** What is asked of some parts. */
export interface Ask {
  act?: Act;
  things: Thing[];
  /** The sound that takes over: "swap the piano for an organ". */
  to?: Thing;
  /** How they should sound. */
  how: Token[];
  /** Which half of the part is meant. */
  half: "all" | "sound" | "notes";
  much: number;
  /** "A house piano" is another one than "an ambient piano". */
  genre?: Genre;
  /** Words for the style or the rhythm that these parts should have: "jazzy chords", "offbeat hats". */
  flavour?: string;
  /** Where in the song: "no kick in the intro". */
  where?: Where;
  /** How all that plays there should be: "a quieter break". */
  whole?: string;
}

/** What is asked of a section: "a longer intro", "add a break before the drop". */
export interface Shape {
  how: Shaping;
  kind: SectionKind;
  nth?: number;
  times?: number;
  bars?: number;
  where?: Where;
}

/** How sections should hand over: "a riser before the drop", "no fills". */
export interface Close {
  end: Ending;
  act?: Act;
  name: string;
  where?: Where;
}

export interface Sentence {
  asks: Ask[];
  shapes: Shape[];
  closes: Close[];
  /** Words that describe the whole song. */
  moods: Token[];
  /** Words such as "jazzy", that say how the song feels and point to a style as well. */
  colors: Token[];
  /** One letter for every word. */
  jobs: string;
  /** True when something compares with the song that is open, or changes it. */
  changes: boolean;
  /** The words that no part has claimed. */
  free: string;
}

const JOBS: Partial<Record<Act, string>> = { fresh: "F", swap: "W", make: "M", with: "H" };
const JOINS: Record<string, string> = { and: "&", or: "&", nor: "&", but: "!", except: "x", besides: "x", ",": "," };

function read(word: string): Pick<Token, "job"> & Partial<Token> {
  if (JOINS[word]) return { job: JOINS[word] };
  const section = sectionOf(word), side = sideOf(word);
  if (section) return { job: "E", section };
  if (side) return { job: "Y", side };
  if (endingOf(word)) return { job: "Z" };
  if (word.startsWith("bars_")) return { job: "K" };
  const before = actBefore(word), behind = actBehind(word), thing = thingOf(word);
  if (before) return { job: behind ? "L" : JOBS[before] ?? "A", act: before };
  if (behind) return { job: "B", act: behind };
  if (thing) return { job: "T", thing };
  if (/^(fast|slow)(er|est)?$/.test(word)) return { job: "Q", way: word.startsWith("f") ? 1 : -1, compares: word.endsWith("r") };
  if (isStuff(word)) return { job: "S" };
  const color = stems(word).find((w) => isBlend(w) && isStyleWord(w));
  if (color) return { job: "G", word: color, compares: color !== word };
  if (feelingOf(word).length || touchOf(word).length) return { job: isCompared(word) ? "C" : "D" };
  if (HALVES[word]) return { job: HALVES[word] === "sound" ? "O" : "R" };
  if (PLACES.has(word)) return { job: "P" };
  if (SONG.has(word)) return { job: "N" };
  if (IT.has(word)) return { job: "I" };
  return { job: isStyleWord(word) ? "G" : "." };
}

function tokensOf(plain: string): Token[] {
  const out: Token[] = [];
  let much = 1, way: 1 | -1 = 1;
  // "Louder, a lot": what is left over at the end of a thought belongs to the word before.
  const settle = () => { if (out.length) out[out.length - 1].much *= much; };
  for (const word of listOf(plain)) {
    if (JOINS[word]) settle();
    if (STRONG.has(word)) much = way < 0 ? 1 : 1.6;
    else if (WEAK.has(word)) much = 0.5;
    else if (word === "not" || word === "too") way = -1;
    else if (!SMALL.has(word)) {
      const token: Token = { word, way, much, said: way < 0 ? `less ${word}` : word, ...read(word) };
      const last = () => out[out.length - 1];
      // "Less jazzy" points to no style.
      if ("DC".includes(token.job) || (token.job === "G" && isBlend(token.word) && (way < 0 || last()?.word === "less"))) {
        // "Less dark" and "more aggressive" are one thought, and they compare.
        if (last()?.word === "more" || last()?.word === "less") {
          const sign = out.pop() as Token;
          Object.assign(token, { job: "C", way: sign.word === "less" ? -1 : 1, much: much * sign.much, said: `${sign.word} ${word}` });
        } else if (way < 0) token.job = "C";
        token.compares = token.job === "C";
      } else if (token.job === "S") {
        // So are "no reverb", "add some swing" and "with a lot of echo".
        let signed = false;
        while (last()?.act && "AHML".includes(last().job)) {
          const sign = out.pop() as Token, off = sign.act === "out" || sign.act === "down";
          token.compares ||= sign.act !== "with";
          if (!signed || off) Object.assign(token, { way: off ? -1 : 1, said: `${sign.act === "out" ? "no" : off ? "less" : "more"} ${word}` });
          // "No reverb" goes all the way.
          token.much *= sign.act === "out" ? 4 : sign.much;
          signed = true;
        }
        if (!signed && isNeutral(word)) token.job = ".";
      } else if (token.thing && last()?.thing) {
        const both = together(last().thing as Thing, token.thing);
        if (both) {
          Object.assign(last(), { thing: both, word: `${last().word} ${word}` });
          continue;
        }
      }
      out.push(token);
      much = 1;
      way = 1;
    }
  }
  settle();
  return out;
}

/** Several parts in a row. The last one is left alone when it has words of its own behind it: "no kick, hats louder". */
const PARTS = "T(?:,?&?T(?![LBCS]))*";
/** Words behind a part that belong to it. A describing word in front of another part belongs to that one: "bass and dark pads". */
const BEHIND = "(?:[LBCS]|D(?![DCG]*T)|&[LBCDS](?![DCGK]*[TE]))*";

/** What people say about parts, the closest reading first. */
const SAYINGS = new RegExp([
  `[LAFMHB]*[DCK&]*(?<section>E)(?:K|&?[CDL](?![DCGVQOK]*[TSEZ]))*`, // a longer intro; add a break
  `[LAFMHB]*[DC]*(?<ending>Z)`, // add a riser
  `(?<stuff>S(?:&?S)*)P(?<on>${PARTS})`, // more reverb on the clap
  `W[OR]?(?<from>T)[PH](?<to>T)`, // swap the piano for an organ
  `(?<acts>[AFWMHL]+)[OPRN]*(?<how>[DCGVQ&]*)(?<parts>${PARTS})[OR]?(?:(?:!|PN?)?[CS])*`, // add a warm piano and strings
  `(?<own>(?:[DCQV](?:&?[DCQV])*)?)T(?:(?:,T)*,?&T)?P?${BEHIND}`, // dark bass; kick and hats louder
  `I(?<again>L+)`, // add a piano and make it louder
  `(?<other>.)`,
].join("|"), "gs");

const IMPORTANT: Act[] = ["only", "out"];
/** These go on with what was said before: "the drop needs more bass and less hats". */
const GOES_ON: (Act | undefined)[] = ["up", "down", "out", "only"];

/** How a section is asked for. "Another" adds one, and "a new one" says nothing that can be done. */
const SHAPINGS: Partial<Record<Act, Shaping>> = { bring: "add", make: "add", up: "add", with: "have", out: "cut" };

/** "Longer" is twice as long, "a bit longer" half as much again. */
const timesOf = (how: Token[]) => how.reduce((times, t) => {
  const long = stems(t.word).includes("long"), short = stems(t.word).includes("short"), longer = (long ? 1 : -1) * t.way > 0;
  return long || short ? times * (1 + t.much) ** (longer ? 1 : -1) : times;
}, 1);

/** "A fuller intro" and "darker bass in the break": whether something comes forward in a section or holds back. */
export function leaning({ word, way, act }: Token): number {
  if (act) return act === "up" ? 1 : -1;
  const hit = feelingOf(word).find(({ what }) => what === "energy" || what === "density") ?? touchOf(word).find(({ what }) => what === "level" || what === "tone");
  return hit ? hit.way * way : 0;
}
/** "More breaks" asks for another one, while "louder breaks" and "boost the break" do not. */
const isLoudness = (t: Token) => (t.act === "up" || t.act === "down") && !/^(more|less|fewer)$/.test(t.word);
const EVERYTHING = thingOf("everything") as Thing;

/** Takes a wish apart. */
export function takeApart(clean: string): Sentence {
  let tokens = tokensOf(plainly(clean));
  const letters = () => tokens.map((t) => t.job).join("");
  // "Everything except the kick" is one thing, also in "everything louder except the kick".
  for (let m; (m = /T([LBCDS&]*)x(T(?:,?&?T)*)/.exec(letters())); ) {
    const [all, ...others] = tokens.slice(m.index, m.index + m[0].length).flatMap((t) => t.thing ?? []);
    const thing = { ...all, name: `${all.name} except ${others.map((o) => o.name).join(" and ")}`, tracks: all.tracks.filter((id) => !others.some((o) => o.tracks.includes(id))) };
    tokens.splice(m.index + 1 + m[1].length, 1 + m[2].length);
    tokens[m.index] = { ...tokens[m.index], thing };
  }
  tokens = tokens.filter((t) => t.job !== "x");
  // "In the break", "until the drop" and "in the intro and outro" are one word as well.
  for (let m; (m = /(?:P*Y|P+)E(?:,?&?P*E(?![CDKLHA]))*/.exec(letters())); ) {
    const all = tokens.slice(m.index, m.index + m[0].length), side = all.find((t) => t.side)?.side ?? "in";
    const where = all.reduceRight<Where | undefined>((or, { section }) => (section ? { ...section, side, ...(or ? { or } : {}) } : or), undefined);
    tokens.splice(m.index, all.length, { job: "@", word: "", way: 1, much: 1, said: "", where });
  }
  // "The reverb is too much" speaks of less reverb.
  for (let m; (m = /S[ALB](?![DCGVOPRNQ]*[TEZ])/.exec(letters())); ) {
    const [stuff, sign] = tokens.slice(m.index, m.index + 2), off = sign.act === "out" || sign.act === "down";
    tokens.splice(m.index, 2, { ...stuff, way: off ? -1 : 1, much: sign.act === "out" ? 4 : sign.much, said: `${off ? "less" : "more"} ${stuff.word}`, compares: true });
  }
  // "Faster hats" have more notes. The song keeps its speed.
  tokens.forEach((t, i) => { if (t.job === "Q" && tokens[i + 1]?.job === "T") Object.assign(t, { job: "C", word: "busy" }); });
  // "Offbeat hats" and "make the hats offbeat" ask for a rhythm with a name.
  const suits = (t: Token, part?: Token) => t.way > 0 && !!part?.thing && isRhythm(t.word, part.thing.tracks[0]);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], next = (skip: string) => tokens.findIndex((x, k) => k > i && !skip.includes(x.job)), far = next("DCGV,"), rhythm = { ...t, job: "V" };
    // "Kick broken and hats offbeat" is one for each, and "hats and bass offbeat" one for both.
    let first = i - 1;
    while (tokens[first - 1]?.job === "&" && tokens[first - 2]?.thing && tokens[first - 3]?.job !== "V") first -= 2;
    const before = tokens.slice(Math.max(first, 0), i);
    if (suits(t, tokens[next("DCGV")])) tokens[i] = rhythm;
    else if (before[0]?.thing && before.every((x) => x.job === "&" || suits(t, x))) tokens.splice(first, before.length + 1, rhythm, ...before);
    // "Rolling, dark bass"
    else if (suits(t, tokens[far])) tokens.splice(i, far - i, rhythm, ...tokens.slice(i + 1, far).filter((x) => x.job !== ","));
  }
  // "Jazzy chords" and "make the drums more house" ask for a part in that style, and nothing else. "House piano" is a song with one.
  const parts = tokens.every((t) => !t.thing || t.thing.part), onlyParts = /^(?:[DCV]*G+[DCV]*T@?[&,]*)+$/.test(letters()), turned = /^ (?:make|turn|get|give) (?:the|my) |^ [a-z]+ (?:more|like|in) /.test(clean) && /^(?:T@?)+[AP]*G+$/.test(letters());
  if (parts && (onlyParts || turned)) for (const t of tokens) if (t.job === "G") t.job = "V";
  if (parts && turned) tokens = [...tokens.filter((t) => t.job === "V"), ...tokens.filter((t) => "T@".includes(t.job))];

  const jobs = letters(), asks: Ask[] = [], shapes: Shape[] = [], closes: Close[] = [], moods: Token[] = [], claimed = new Set<Token>();
  // A place at the start of a thought counts for what follows, any other one for what was asked right before.
  // `inside` is the section that was named last, as in "a break without drums". It counts until the next thought.
  let ahead: Where | undefined, inside: Where | undefined, last: Ask | Shape | Close | undefined;
  /** "A quieter break" and "darker in the break" are about all that plays there. */
  const stage = (t: Token, where: Where) => {
    const lean = leaning(t), said = "DC".includes(t.job) ? t.said : lean > 0 ? "louder" : "quieter";
    // Nothing holds back in a drop. It takes more energy to make it bigger.
    if (!lean || (lean > 0 && where.kind === "drop")) moods.push(lean ? { ...t, job: "C", word: "loud", way: 1, said, compares: t.compares || !!t.act } : t);
    else asks.push(last = { act: lean > 0 ? "up" : "down", things: [EVERYTHING], how: [], half: "all", much: t.much, where, whole: said });
  };
  for (const m of jobs.matchAll(SAYINGS)) {
    const all = tokens.slice(m.index, m.index + m[0].length), g = m.groups as Record<string, string | undefined>;
    const named = all.filter((t) => t.job === "T"), acts = all.filter((t) => t.act), first = acts.find((t) => IMPORTANT.includes(t.act as Act)) ?? acts[acts.length - 1];
    const touch = named.every((t) => t.thing?.part) ? partTouchOf : touchOf, fits = (t: Token) => touch(t.word).length + bendOf(t.word).length > 0, start = m[0].indexOf("T");
    if (g.section) {
      const { section } = all.find((t) => t.section) as Token;
      const how = all.filter((t) => "DC".includes(t.job) || isLoudness(t)), bars = all.find((t) => t.job === "K")?.word.slice(5), times = timesOf(how);
      const again = all.some((t) => t.word === "another"), size = bars || times !== 1 ? "size" : undefined, act = acts.find((t) => !isLoudness(t))?.act;
      const doing = again ? "add" : act ? SHAPINGS[act] : size;
      if (doing) shapes.push(last = { how: doing, ...(section as Pick<Where, "kind">), ...(bars ? { bars: Number(bars) } : times !== 1 ? { times } : {}) });
      const own: Where = { ...(section as Pick<Where, "kind">), side: "in", ...(doing === "add" ? { fresh: true } : {}) };
      for (const t of how) if (timesOf([t]) === 1) stage(t, own);
      for (const t of all) claimed.add(t);
      const after = tokens.slice(m.index + all.length).find((t) => t.job !== "@");
      inside = after && (["with", "without"].includes(after.word) || after.act === "only" || (!doing && !how.length && !"&,!".includes(after.job))) ? own : undefined;
      continue;
    }
    if (g.ending) {
      const name = all[all.length - 1].word;
      closes.push(last = { end: endingOf(name) as Ending, act: first?.act, name, where: ahead ?? inside });
      for (const t of all) claimed.add(t);
      continue;
    }
    const said = all.filter((t) => "DCS".includes(t.job)), how = said.filter(fits), inFront = how.filter((t) => all.indexOf(t) < start).length;
    // "A warm pad" asks for one. "A warmer pad" and "the pad should be warm" speak of the one that is there.
    const compares = how.length > inFront || said.some((t) => t.job !== "D");
    // "Add a break and a piano" adds both.
    const goesOn = !said.length && last && !("things" in last) && ("kind" in last ? last.how === "add" : last.act === "bring") && "&,".includes(tokens[m.index - 1]?.job ?? "-");
    const act = compares && (!first?.act || first.act === "make") ? "be" : first?.act ?? (goesOn ? "bring" : undefined);
    const flavour = all.filter((t) => t.job === "V" || (t.job === "G" && named.every((n) => n.thing?.part))).map((t) => t.word).join(" ");
    const ask = (part: Partial<Ask>) => asks.push(last = {
      things: named.map((t) => t.thing as Thing), how: [], half: m[0].includes("O") ? "sound" : m[0].includes("R") ? "notes" : "all",
      much: [first, ...named].reduce((much, t) => much * (t?.much ?? 1), 1), genre: GENRES.find((name) => all.some((t) => t.word === name)),
      ...(flavour ? { flavour } : {}), ...(ahead ?? inside ? { where: ahead ?? inside } : {}), ...part,
    });
    if (g.other === "@") {
      const where = all[0].where as Where, before = tokens[m.index - 1], shape = shapes[shapes.length - 1];
      if (before && moods[moods.length - 1] === before && where.side === "in") stage(moods.pop() as Token, where);
      else if (!last || /(?:^|[,&!])$/.test(jobs.slice(0, m.index))) ahead = where;
      else if (!("things" in last)) last.where = where;
      // "Add a break with pads before the drop"
      else if (last.where?.fresh && shape) shape.where = where;
      // "No kick and no hats in the intro" means both.
      else for (let i = asks.length - 1; asks[i] && !asks[i].where && asks[i].act === last.act; i--) asks[i].where = where;
      continue;
    }
    if (g.other) {
      if ("DCSLQ".includes(g.other)) moods.push(all[0]);
      if (",!".includes(g.other) || (g.other === "&" && !GOES_ON.includes(tokens[m.index + 1]?.act))) inside = undefined;
      continue;
    }
    if (g.again) {
      const last = asks[asks.length - 1];
      if (last?.act && !["out", "keep", "lock"].includes(last.act)) ask({ act: first.act, things: last.things });
      else moods.push(...all.slice(1));
      continue;
    }
    // A piano cannot be sad by itself. That takes a sad song.
    moods.push(...said.filter((t) => !fits(t)));
    if (g.to) ask({ act: "swap", things: [named[0].thing as Thing], to: named[1].thing });
    // What stands in front describes the first part: in "warm pads and rain" the rain stays as it is.
    else if (inFront && named.length > 1) named.forEach((t, i) => ask({ act, things: [t.thing as Thing], how: i ? how.slice(inFront) : how }));
    else ask({ act, how });
    // A bare "acid" can still be a style.
    for (const t of all) if (m[0] !== "T" || !Object.hasOwn(STYLES, t.word)) claimed.add(t);
  }
  const changes = [...tokens, ...moods].some((t) => t.compares) || moods.some((t) => t.job === "L") || /[ALW][DC]*G/.test(jobs) || shapes.length + closes.length > 0 || asks.some(({ act }) => act && !["out", "with", "only"].includes(act));
  const left = tokens.filter((t) => !claimed.has(t));
  return { asks, shapes, closes, moods, colors: left.filter((t) => t.job === "G" && isBlend(t.word)), jobs: tokens.map((t) => (t.job === "G" && t.compares ? "C" : t.job)).join(""), changes, free: ` ${left.map((t) => (t.job === "G" && t.compares ? t.word : t.said)).join(" ")} ` };
}
