// Finds the rendered sound behind a Strudel sound name, and the pitch behind its controls.
import { ownSound } from "../brain/own.ts";
import { KITS, ONE_SHOTS } from "./drums.ts";
import { INSTRUMENTS, zoneFor } from "./tones.ts";

/** A sound by address: `hit` for drums, `tone` for a pitched zone, `own` for one that was recorded in a plugin. */
export type Need = { kind: "own"; id: string } | Made;
/** The ones that this app makes itself. */
export type Made = { kind: "hit"; kit: string; name: string; index: number } | { kind: "tone"; name: string; midi: number };

/** Each machine answers to its short and its full name, like on strudel.cc. */
const BANKS: Record<string, string> = {
  tr909: "tr909", rolandtr909: "tr909",
  tr808: "tr808", rolandtr808: "tr808",
  tr606: "tr606", rolandtr606: "tr606",
  tr707: "tr707", rolandtr707: "tr707",
  linndrum: "linndrum",
  compurhythm78: "compurhythm78", rolandcompurhythm78: "compurhythm78",
};

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Works out which rendered sound a Strudel event wants. */
export function needFor(s: string, n: number, midi: number | undefined): Need | null {
  const name = s.toLowerCase();
  if (name in INSTRUMENTS) return { kind: "tone", name, midi: zoneFor(name, midi ?? 60) };
  const own = ownSound(name);
  if (own) return { kind: "own", id: own };
  const index = Math.round(n) || 0;
  if (name in ONE_SHOTS) return { kind: "hit", kit: "", name, index: mod(index, ONE_SHOTS[name].length) };
  const cut = name.lastIndexOf("_");
  // A drum name without a machine plays the 909.
  const [bank, hit] = cut < 0 ? ["tr909", name] : [name.slice(0, cut), name.slice(cut + 1)];
  const kit = BANKS[bank];
  if (!kit || !KITS[kit][hit]) return null;
  return { kind: "hit", kit, name: hit, index: mod(index, KITS[kit][hit].length) };
}

/** The full name of the sound that a set of Strudel controls plays. Without one Strudel takes a triangle. */
export const soundName = ({ bank, s }: Record<string, any>) => `${bank ? `${bank}_` : ""}${s ?? "triangle"}`.toLowerCase();

const noteToMidi = (n: string) => {
  const m = /^([A-Ga-g])([#bs]*)(-?\d*)$/.exec(n);
  if (!m) return 60;
  const pc = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()] as number;
  return 12 * (Number(m[3] || 3) + 1) + pc + [...m[2]].reduce((x, c) => x + (c === "b" ? -1 : 1), 0);
};

/** Strudel's own sounds that have a pitch. */
const SYNTHS = /^(tri|triangle|sqr|square|saw|sawtooth|sin|sine|supersaw|pulse|user|one)$/;

/** The MIDI note that a set of Strudel controls plays. Drums, noise and textures have none unless they are tuned. */
export function pitchOf(value: Record<string, any>): number | undefined {
  const { freq, note } = value;
  if (freq) return 69 + 12 * Math.log2(freq / 440);
  if (note !== undefined) return typeof note === "string" ? noteToMidi(note) : note;
  // Without a note the synths play a C2, and the instruments in here a C4.
  const name = soundName(value), tones = INSTRUMENTS[name];
  return SYNTHS.test(name) ? 36 : tones && tones.lo < tones.hi ? 60 : undefined;
}

/** Which drum a sound is, whatever machine it comes from: "bd" for every kick. Nothing for all other sounds. */
export function drumOf(name: string): string | undefined {
  const need = needFor(name, 0, undefined);
  return need?.kind === "hit" ? need.name : undefined;
}

/** Drums and recorded sounds ring out by themselves unless the code says how long. Everything else is held for the length of its note. */
export const ringsOut = (name: string, { clip, decay, release }: Record<string, any>) =>
  clip == null && decay == null && release == null && (drumOf(name) ?? ownSound(name)) !== undefined;

/** Every name the engine can play, for registration and for the sound pickers. */
export function allSoundNames(): string[] {
  const names = [...Object.keys(INSTRUMENTS), ...Object.keys(ONE_SHOTS), ...Object.keys(KITS.tr909)];
  for (const [alias, kit] of Object.entries(BANKS)) for (const hit of Object.keys(KITS[kit])) names.push(`${alias}_${hit}`);
  return names;
}
