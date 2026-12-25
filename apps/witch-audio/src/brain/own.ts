// Sounds that were recorded or made in a plugin. They lie in the store that all apps of the site
// share. A song only holds the id of the voice, and that alone tells its part and its sound.
import { DRUMS, PARTS, TUNED } from "@repo/suite/link";
import type { Drum, Part } from "@repo/suite/link";
import { OWN_LEVEL } from "@repo/suite/sounds";
import type { OwnSound } from "@repo/suite/sounds";
import type { Voice } from "./voices.ts";

const VOICE = new RegExp(`^own_(${PARTS.join("|")})_([a-z0-9]{14})$`), SOUND = /^own_([a-z0-9]{14})$/;

export const ownVoice = (part: Part, sound: string) => `own_${part}_${sound}`;
/** The name of a shared sound in Strudel code. */
export const ownName = (sound: string) => `own_${sound}`;
export const isOwn = (voice: string) => VOICE.test(voice);
/** The id in the shared store behind a Strudel sound name. */
export const ownSound = (name: string) => SOUND.exec(name)?.[1];

const isDrum = (part: string): part is Drum => (DRUMS as readonly string[]).includes(part);

/** Recorded drums are kept with their peak at full level, so these put them among the others. Instruments are kept as loud as their plugin plays them. */
const LEVELS: Record<string, number> = { kick: -6, clap: -8, hats: -14, perc: -11, ...Object.fromEntries(TUNED.map((part) => [part, OWN_LEVEL])) };
export const ownLevel = (voice: string): number | undefined => LEVELS[VOICE.exec(voice)?.[1] ?? ""];

const names = new Map<string, string>();
/** The latest sound behind each name, for drums and for instruments. */
const newest = { drum: new Map<string, string>(), tuned: new Map<string, string>() };
/** Learns what the sounds are called, from the oldest to the newest. */
export function learn(sounds: Pick<OwnSound, "id" | "name" | "zones">[]) {
  for (const { id, name, zones } of sounds) {
    names.set(id, name);
    newest[zones ? "tuned" : "drum"].set(name, id);
  }
}
/** The recorded sounds as voices for a part, each name once with its latest version. Drum parts get the recordings, the others the instruments. */
export const ownVoicesFor = (part: Part) => [...newest[isDrum(part) ? "drum" : "tuned"].values()].map((id) => ownVoice(part, id));

/** The voice behind an id, also for a sound that this device does not have. */
export function readOwn(voice: string): Voice | undefined {
  const [, part, sound] = VOICE.exec(voice) ?? [];
  if (!sound) return undefined;
  const track = part as Part, s = ownName(sound);
  // A set length keeps an instrument from ringing out like a drum.
  return isDrum(track) ? { label: names.get(sound) ?? "Recorded sound", track, play: "hit", s, fx: {} } : { label: names.get(sound) ?? "Plugin sound", track, play: "note", s, fx: { clip: 1 }, oct: 3 };
}
