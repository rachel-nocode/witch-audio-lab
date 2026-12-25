// Reads edited Strudel code back into the song. Parts that still say what the grid says stay
// on the grid; a part that was changed by hand keeps the exact text that was typed.
import { parse } from "acorn";
import type { Expression, Node, Program, Statement } from "acorn";
import { TRACKS } from "../types.ts";
import type { Song, TrackId } from "../types.ts";
import { inLines, sharedCode, tempoCode, trackCode } from "./code.ts";

/** Which track a label belongs to when it is not one of ours. */
const GUESSES: [RegExp, TrackId][] = [
  [/kick|bd|drum|beat/i, "kick"],
  [/clap|snare|sd|cp|rim/i, "clap"],
  [/hat|hh|oh|cym|ride|shak/i, "hats"],
  [/perc|tom|conga|bongo|bell|clave/i, "perc"],
  [/bass|sub|low|acid|303/i, "bass"],
  [/pad|chord|key|piano|rhodes|stab|organ|string/i, "keys"],
  [/lead|arp|mel|pluck|synth|bleep|seq/i, "lead"],
  [/air|amb|noise|tex|atmo|fx|vinyl|wind|rain/i, "air"],
];

/** The code of each part, as some text says it. */
export type Said = Partial<Record<TrackId, string>>;

export interface CodeReading {
  /** The very same song when nothing changed. */
  song: Song;
  /** Tracks whose code is different now. */
  changed: TrackId[];
  said: Said;
}

/** Works out plain arithmetic like 124/4. Anything else has no fixed value. */
function amount(e: Expression): number | null {
  if (e.type === "Literal") return typeof e.value === "number" ? e.value : null;
  if (e.type === "UnaryExpression" && e.operator === "-") {
    const x = amount(e.argument);
    return x === null ? null : -x;
  }
  if (e.type !== "BinaryExpression" || e.left.type === "PrivateIdentifier") return null;
  const a = amount(e.left), b = amount(e.right);
  if (a === null || b === null) return null;
  return { "+": a + b, "-": a - b, "*": a * b, "/": a / b }[e.operator as string] ?? null;
}

const call = (s: Statement) => (s.type === "ExpressionStatement" && s.expression.type === "CallExpression" && s.expression.callee.type === "Identifier" ? { name: s.expression.callee.name, args: s.expression.arguments } : null);

/** Remarks and quoted text, where a space means something. */
const QUOTES = /\/\/[^\n]*\n?|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g;

/** Code without its layout, to see whether two pieces say the same. */
const squash = (code: string) => code.replace(new RegExp(`(${QUOTES.source})|\\s+`, "g"), (_, kept?: string) => kept ?? "");

/** A syntax error with the place it was found, counted in characters. */
export class SyntaxProblem extends Error {
  readonly at: number;
  constructor(message: string, at: number) {
    super(message);
    this.at = at;
  }
}

function program(text: string): Program {
  try {
    return parse(text, { ecmaVersion: 2022, allowAwaitOutsideFunction: true });
  } catch (e) {
    const { message, pos } = e as Error & { pos?: number };
    const where = text.slice(0, pos ?? 0).split("\n").length;
    throw new SyntaxProblem(`Line ${where}: ${message.replace(/ \(\d+:\d+\)$/, "").toLowerCase()}`, pos ?? 0);
  }
}

/** Strudel's own way to silence a pattern: an underscore on its label. */
export const bareLabel = (label: string) => label.replace(/^_|_$/g, "");

/** Chooses a home for a label, on a track that nobody else in this code uses. */
function homeFor(label: string, body: string, taken: Set<TrackId>): TrackId {
  const open = (id: TrackId) => !taken.has(id);
  for (const text of [label, body.slice(0, 160)]) for (const [re, id] of GUESSES) if (re.test(text) && open(id)) return id;
  return TRACKS.find(open) ?? "air";
}

const listed = (song: Song): Said => Object.fromEntries(TRACKS.map((id) => [id, trackCode(song, id)]));

/**
 * Reads `text` into the song. `was` is what an earlier version of this text said when it was read.
 * Only what differs from it was changed by hand: a new tempo, for one, also changes numbers in the app's own code.
 */
export function readCode(song: Song, text: string, was = listed(song)): CodeReading {
  const found = new Map<TrackId, string>();
  const strays: { label: string; body: string }[] = [];
  const muted = new Set<TrackId>();
  const extra: string[] = [];
  let bpm: number | null = null;
  let swing: number | null = null;
  const swingNow = sharedCode(song);

  const source = (n: Node) => text.slice(n.start, n.end).replace(/;$/, "").trim();
  for (const s of program(text).body as Statement[]) {
    if (s.type === "EmptyStatement") continue;
    if (s.type === "LabeledStatement") {
      const name = s.label.name;
      const id = bareLabel(name) as TrackId;
      if (id !== name && TRACKS.includes(id)) muted.add(id);
      if (TRACKS.includes(id) && !found.has(id)) found.set(id, source(s.body));
      else if (id === name) strays.push({ label: name, body: source(s.body) });
      continue;
    }
    const c = call(s);
    const first = c?.args[0];
    const x = first && first.type !== "SpreadElement" ? amount(first) : null;
    if (c && x !== null && /^setcpm$/i.test(c.name)) bpm = x * 4;
    else if (c && x !== null && /^setcps$/i.test(c.name)) bpm = x * 240;
    else if (c?.name === "all" && squash(source(s)) === squash(swingNow)) swing = song.swing;
    else {
      const own = c?.name === "all" ? /swingBy\(\s*([\d.]+)\s*,\s*8\s*\)\s*\)$/.exec(source(s)) : null;
      if (own) swing = Number(own[1]);
      else extra.push(source(s));
    }
  }
  // Code from elsewhere may be one bare pattern at the end, without a label.
  const last = extra[extra.length - 1];
  if (!found.size && !strays.length && last && !/^(const|let|var|function|await|samples|all|each)\b/.test(last)) strays.push({ label: "$", body: extra.pop() as string });

  const taken = new Set(found.keys());
  for (const { label, body } of strays) {
    const id = homeFor(label, body, taken);
    const have = found.get(id);
    found.set(id, have ? `stack(\n  ${have},\n  ${body}\n)` : body);
    taken.add(id);
  }

  const tracks = { ...song.tracks }, said: Said = {};
  let changed: TrackId[] = [];
  for (const id of TRACKS) {
    const next = found.get(id) ?? "";
    said[id] = next;
    const same = squash(was[id] ?? "") === squash(next), mute = found.has(id) ? muted.has(id) : tracks[id].mute;
    if (same && mute === tracks[id].mute) continue;
    changed.push(id);
    tracks[id] = { ...tracks[id], mute, ...(same ? {} : { code: next }) };
  }
  const tempo = bpm !== null && squash(tempoCode({ ...song, bpm })) !== squash(tempoCode(song)) ? Math.max(20, Math.min(300, bpm)) : song.bpm;
  const more = inLines(extra);
  // A swing too small to hear is not in the code, so its absence says nothing.
  swing ??= swingNow ? 0 : song.swing;
  if (more !== (song.extra ?? "") || swing !== song.swing) changed = [...TRACKS];
  const same = !changed.length && tempo === song.bpm;
  return { song: same ? song : { ...song, tracks, bpm: tempo, swing, extra: more || undefined }, changed, said };
}

const differences = <T extends object>(from: T, to: T) => Object.fromEntries(Object.entries(to).filter(([k, v]) => from[k as keyof T] !== v)) as Partial<T>;

/** Takes what changed between `from` and `to` over to `now`, a version of the song that moved on in the meantime. */
export function rebase(from: Song, to: Song, now: Song): Song {
  if (now === from) return to;
  const tracks = { ...now.tracks };
  for (const id of TRACKS) tracks[id] = { ...tracks[id], ...differences(from.tracks[id], to.tracks[id]) };
  return { ...now, ...differences(from, to), tracks };
}

/** Where every quoted pattern sits in a piece of code, without the quotes. */
export function literals(code: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  for (const m of code.matchAll(QUOTES)) if (m[0][0] === '"' || m[0][0] === "`") out.push({ start: m.index + 1, end: m.index + m[0].length - 1 });
  return out;
}
