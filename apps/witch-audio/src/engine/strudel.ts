// Runs Strudel code and hands back one pattern per track.
import * as core from "@strudel/core";
import * as mini from "@strudel/mini";
import * as tonal from "@strudel/tonal";
import { registerTranspilerPlugin, transpiler } from "@strudel/transpiler";
import type { TranspilerNode } from "@strudel/transpiler";
import type { Hap, Pattern } from "@strudel/core";

export interface Program {
  /** Patterns by label, in the order they were written. */
  tracks: Map<string, Pattern>;
  /** Cycles per second, if the code sets a tempo. */
  cps?: number;
}

type Change = (p: Pattern) => Pattern;

let ready: Promise<unknown> | null = null;
let extra: object = {};

/** Adds words from the sound engine (like samples()). Called once, before the first run. */
export function teach(words: object) {
  extra = words;
}

/** Text in double quotes arrives as a pattern. This is what it says. */
const plain = (v: any) => (v?._Pattern ? v.firstCycleValues[0] : v);

/** Puts Strudel's words into scope, plus a few that normally come from its editor. */
function prepare() {
  const proto = core.Pattern.prototype;
  proto.q = () => core.silence;
  // Drawing words from the Strudel editor do nothing here: the windshield does the drawing.
  for (const name of ["scope", "tscope", "fscope", "spectrum", "pianoroll", "punchcard", "spiral", "pitchwheel", "wordfall", "color", "markcss", "onPaint", "draw"]) {
    if (!proto[name] || name !== "color") proto[name] ??= function (this: Pattern) { return this; };
    proto[`_${name}`] ??= function (this: Pattern) { return this; };
  }
  const silent = () => core.silence;
  const slider = (v: number) => core.pure(v);
  return core.evalScope(core, mini, tonal, extra, { hush: silent, slider, sliderWithID: (_: string, v: number) => slider(v), initHydra: silent, clearHydra: silent });
}

// Strudel turns every label into a call: `kick: x` becomes `x.p("kick")`. Here that call goes to a word that
// each program has for itself, so a program that is slow or late never talks into another one.
registerTranspilerPlugin({
  walk: () => ({
    leave(node) {
      if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression" || node.callee.property.name !== "p") return false;
      this.replace({ type: "CallExpression", callee: { type: "Identifier", name: "__track" }, arguments: [node.callee.object, ...node.arguments] } as TranspilerNode);
      return true;
    },
  }),
});

/** Code that waits for something, such as sounds from the web, gets this long in ms. */
const PATIENCE = 15000;

/** Evaluates code. Throws with a readable message when the code is wrong. */
export function run(code: string): Promise<Program> {
  let timer: ReturnType<typeof setTimeout>;
  const end = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("This code waits for something that does not come.")), PATIENCE); });
  return Promise.race([evaluate(code), end]).finally(() => clearTimeout(timer));
}

async function evaluate(code: string): Promise<Program> {
  await (ready ??= prepare());
  const tracks = new Map<string, Pattern>(), changes: Change[] = [];
  let cps: number | undefined;
  const setcps = (v: unknown) => { cps = Number(plain(v)); return core.silence; };
  const setcpm = (v: unknown) => setcps(Number(plain(v)) / 60);
  const all = (change: Change) => { changes.push(change); return core.silence; };
  const words = {
    setcps, setCps: setcps, setcpm, setCpm: setcpm, all, each: all,
    __track: (pattern: Pattern, id: unknown) => {
      const name = String(plain(id));
      if (name.startsWith("_") || name.endsWith("_")) return core.silence;
      tracks.set(name.includes("$") ? `${name}${tracks.size}` : name, pattern);
      return pattern;
    },
  };
  const program = new Function(...Object.keys(words), `"use strict"; return (async () => {${transpiler(code).output}})()`);
  const last = await program(...Object.values(words));
  // A bare expression without a label still counts as a track.
  if (!tracks.size && last?._Pattern && last !== core.silence) tracks.set("$", last);
  return { tracks: new Map([...tracks].map(([id, p]) => [id, changes.reduce((x, change) => change(x), p)])), cps };
}

/** One event of a bar: where it sits (0..1), how long it lasts in bars, and what to play. */
export interface Ev {
  at: number;
  len: number;
  value: Record<string, any>;
  /** Where in the code it came from. */
  src: { start: number; end: number }[];
  /** Which of the track's sounds it belongs to, when it comes from the grid. */
  part?: number;
}

function toEvent(hap: Hap, cycle: number): Ev | null {
  const v = hap.value;
  if (v === undefined || v === null) return null;
  const value = typeof v === "object" ? { ...v } : typeof v === "number" || /^[a-g][#bs]*\d*$/i.test(String(v)) ? { note: v } : { s: v };
  return { at: hap.whole.begin.valueOf() - cycle, len: hap.duration.valueOf(), value, src: hap.context.locations ?? [] };
}

const query = (pattern: Pattern, from: number, to: number, cps: number) => pattern.queryArc(from, to, { _cps: cps, cyclist: "witch-audio" }).filter((h) => h.whole);
const isEvent = (e: Ev | null): e is Ev => e !== null;

/** All events that start inside bar `cycle`. */
export const eventsIn = (pattern: Pattern, cycle: number, cps: number): Ev[] =>
  query(pattern, cycle, cycle + 1, cps).filter((h) => h.hasOnset()).map((h) => toEvent(h, cycle)).filter(isEvent).sort((a, b) => a.at - b.at);

/** What is left of a note, in bars, has to be longer than this to count as a long one. */
export const LONG = 0.3;

/** Long events that began earlier and still sound at `cycle + at`, cut down to what is left of them. */
export function ringingAt(pattern: Pattern, cycle: number, at: number, cps: number): Ev[] {
  const now = cycle + at;
  // Swing cuts long notes into pieces and shifts every other one, so only the piece with the beginning counts.
  // It lies no further back than what can be seen from here, and one more bar covers notes that outlast their place.
  const from = Math.max(0, Math.min(now, ...query(pattern, now, now + 1 / 64, cps).map((h) => h.whole.begin.valueOf())) - 1);
  return query(pattern, from, now, cps)
    .filter((h) => h.hasOnset() && h.whole.begin.valueOf() < now - 1e-6 && h.endClipped.valueOf() - now > LONG)
    .map((h) => toEvent(h, cycle))
    .filter(isEvent)
    .map((e) => ({ ...e, len: e.at + e.len - at, at }));
}
