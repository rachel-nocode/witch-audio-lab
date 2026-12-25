// Small jobs on single parts of a song: what "add a piano", "louder bass" and "808 drums" come down to.
import { OFF, TRACKS, isOff, isOpen } from "../types.ts";
import type { Ending, KnobId, Macros, Section, SectionKind, Song, Track, TrackId } from "../types.ts";
import { MOST, addSound, bend, reroll, useSound, withKit } from "./compose.ts";
import { Dice, anySeed } from "./dice.ts";
import { endSections, placesOf, sectionsAt, sizeSections, stillAt, tidy, withSection } from "./form.ts";
import type { Where } from "./form.ts";
import { VOICES } from "./voices.ts";
import { goesBy } from "./vocabulary.ts";

export type Knob = KnobId | "level" | "pan";

/** What can be done to the sections of a kind. "Have" adds one only if there is none. */
export type Shaping = "add" | "have" | "cut" | "size";

export type Task =
  | { do: "show" | "mute" | "keep" | "lock" | "unlock"; id: TrackId }
  /** More of what can be heard already is louder, by this many dB. What is silent comes in. */
  | { do: "raise"; id: TrackId; by: number }
  /** New notes or a new sound, if need be the way another style would play it, or in a rhythm with a name. */
  | { do: "again"; id: TrackId; half: "all" | "notes" | "sound"; style?: string; figure?: string }
  /** Moves the notes by octaves. */
  | { do: "octave"; id: TrackId; by: number }
  /** Longer, shorter, one more or none of them. `times` says how much longer. */
  | { do: "shape"; how: Shaping; kind: SectionKind; nth?: number; times?: number; bars?: number; where?: Where }
  /**
   * Which sections a part plays in: 0 silent, 1 held back, 2 full. Holding back brings nothing in, and neither does `there`.
   * A part that cannot do more in these sections gets louder by this many dB.
   */
  | { do: "place"; id: TrackId; where: Where; on: 0 | 1 | 2; there?: boolean; by?: number }
  /** How sections hand over to the next ones: "a riser before the drop", "no fills". */
  | { do: "end"; how: Ending; on: boolean; where?: Where }
  /** How hard the kick pushes the other parts down, or if it pushes one of them at all. */
  | { do: "pump"; id?: TrackId; by: number }
  /** Moves sliders for this part alone: "busier hats", "funkier bass". */
  | { do: "bend"; id: TrackId; by: Partial<Macros> }
  /** Moves a knob by a part of its way, or the fader by this many dB. */
  | { do: "turn"; id: TrackId; knob: Knob; by: number }
  | { do: "add"; voice: string }
  /** Makes it the main sound, or puts it in for another one. */
  | { do: "use"; voice: string; over?: string }
  | { do: "drop"; id: TrackId; name: string }
  | { do: "kit"; id: TrackId; kit: string };

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
/** How far each knob goes. */
const REACH: Record<Knob, [lo: number, hi: number]> = { level: [OFF, 6], pan: [-1, 1], tone: [-1, 1], length: [-1, 1], drive: [0, 1], room: [-1, 1], echo: [-1, 1] };
export const KNOBS = Object.keys(REACH) as Knob[];
/** How much a plain "louder" or "darker" moves them. */
export const stepOf = (knob: Knob) => (knob === "level" ? 3 : 0.4);
/** Parts that sound best with one voice at a time. */
const ALONE: TrackId[] = ["kick", "bass"];

/** The very same song comes back when the part is like that already. */
const change = (song: Song, id: TrackId, part: Partial<Track>): Song =>
  Object.entries(part).every(([k, v]) => song.tracks[id][k as keyof Track] === v) ? song : { ...song, tracks: { ...song.tracks, [id]: { ...song.tracks[id], ...part } } };
const isEmpty = ({ code, layers }: Track) => code === undefined && !layers.length;

const round = (x: number) => Math.round(x * 100) / 100;

function turn(song: Song, id: TrackId, knob: Knob, by: number): Song {
  const track = song.tracks[id], mixer = knob === "level" || knob === "pan";
  const now = mixer ? track[knob] : track.knobs[knob], to = clamp(round(now + by), ...REACH[knob]);
  return to === now ? song : change(song, id, mixer ? { [knob]: to } : { knobs: { ...track.knobs, [knob]: to } });
}

/** What it takes to hear a part again. A fader that is off goes back to where it rests. */
const opened = ({ tracks }: Song, id: TrackId): Partial<Track> => ({ mute: false, solo: TRACKS.some((t) => tracks[t].solo), level: tracks[id].level > OFF ? tracks[id].level : 0 });

/** A tap on a part: what is silent comes in, what is heard goes out. The last part that was alone brings the others back. */
export const tapped = (song: Song, id: TrackId): Partial<Track> => (!isOpen(song, id) ? opened(song, id) : song.tracks[id].solo ? { solo: false } : { mute: true });
/** Hears a part alone, or ends that. It stays muted for afterwards. */
export const alone = (song: Song, id: TrackId): Partial<Track> => (song.tracks[id].solo ? { solo: false } : { ...opened(song, id), mute: song.tracks[id].mute, solo: true });

/** Lets a part be heard in the section that plays now, and writes it first when there is nothing yet. */
function show(song: Song, id: TrackId, here: number): Song {
  let next = isEmpty(song.tracks[id]) ? reroll(song, id) : song;
  if (next.sections[here].on[id] < 2) next = { ...next, sections: next.sections.map((s, i) => (i === here ? { ...s, on: { ...s.on, [id]: 2 } } : s)) };
  return change(next, id, opened(next, id));
}

/** Which octaves the notes of a part can move to. */
const OCTAVES: [lo: number, hi: number] = [0, 7];

function octave(song: Song, id: TrackId, by: number): Song {
  const { layers, code } = song.tracks[id], free = (oct: number) => clamp(oct + by, ...OCTAVES);
  // Code that someone wrote is theirs to change.
  if (code !== undefined) return song;
  const next = layers.map((l) => (["note", "chord"].includes(VOICES[l.voice].play) && free(l.oct) !== l.oct ? { ...l, oct: free(l.oct) } : l));
  return next.every((l, i) => l === layers[i]) ? song : change(song, id, { layers: next, written: true });
}

/** Lets a part play in some sections, or keeps it out of them. A part that was silent everywhere plays only there. */
function placed(song: Song, { id, where, on, there = on < 2, by }: Extract<Task, { do: "place" }>, was: Section[]): Song {
  const at = sectionsAt(song.sections, where, was), track = song.tracks[id], silent = isOff(track) || isEmpty(track);
  if (!at.length || (silent && there)) return song;
  const next = there ? song : change(isEmpty(track) ? reroll(song, id) : song, id, opened(song, id));
  const want = (i: number, now: 0 | 1 | 2) => (at.includes(i) ? (there && !now ? 0 : on) : silent ? 0 : now);
  if (next.sections.some((s, i) => want(i, s.on[id]) !== s.on[id])) return { ...next, sections: next.sections.map((s, i) => ({ ...s, on: { ...s.on, [id]: want(i, s.on[id]) } })) };
  return by ? turn(next, id, "level", by) : next;
}

/** The kick pushes all parts on its list down by the same amount. */
function pumped(song: Song, id: TrackId | undefined, by: number): Song {
  const { depth, tracks } = song.pump, listed = !id || tracks.includes(id), to = clamp(round(depth + by), 0, 1);
  if (id === "kick" || (listed ? !(id && by < 0) && to === depth : by < 0)) return song;
  const next = id && by < 0 ? { tracks: tracks.filter((t) => t !== id) } : listed ? { depth: to } : { tracks: [...tracks, id], depth: Math.max(depth, 0.4) };
  return { ...song, pump: { ...song.pump, ...next } };
}

/** The very same song comes back when its sections are like that already. */
const arranged = (song: Song, next: Section[]): Song =>
  next.length === song.sections.length && next.every((s, i) => s === song.sections[i] || (s.id === song.sections[i].id && s.bars === song.sections[i].bars && s.end === song.sections[i].end)) ? song : { ...song, sections: next };

function shaped(song: Song, { how, kind, nth, ...size }: Extract<Task, { do: "shape" }>): Song {
  const { sections } = song, own = placesOf(sections, kind, nth), dice = new Dice(anySeed(), "section");
  const next = how === "cut" ? sections.filter((_, i) => !own.includes(i))
    : how === "add" || (how === "have" && !own.length) ? tidy(withSection(sections, kind, song.genre, dice, size), song.tracks)
      : size.times || size.bars ? sizeSections(sections, own, size) : sections;
  return next.length ? arranged(song, next) : song;
}

const isHeard = (song: Song, id: TrackId, here: number) => isOpen(song, id) && !isEmpty(song.tracks[id]) && song.sections[here].on[id] > 0;

/** @param was The sections before the first job. */
function perform(song: Song, task: Task, here: number, was = song.sections): Song {
  if (task.do === "shape") return shaped(song, task);
  if (task.do === "end") return arranged(song, endSections(song.sections, task.how, task.on, task.where, was));
  if (task.do === "pump") return pumped(song, task.id, task.by);
  const id = "voice" in task ? VOICES[task.voice].track : task.id, track = song.tracks[id];
  switch (task.do) {
    case "show": return show(song, id, here);
    case "raise": return isHeard(song, id, here) ? turn(song, id, "level", task.by) : show(song, id, here);
    case "mute": return change(song, id, { mute: true, solo: false });
    case "keep": return change(song, id, { written: true });
    case "lock": return change(song, id, { lock: true });
    case "unlock": return change(song, id, { lock: false });
    case "again": return show(reroll(song, id, isEmpty(track) ? "all" : task.half, undefined, task), id, here);
    case "octave": return octave(song, id, task.by);
    case "place": return placed(song, task, was);
    case "bend": {
      if (isEmpty(track)) return show(song, id, here);
      if (track.code !== undefined) return song;
      // More drive is a bit more of everything.
      const { energy = 0, density = 0, ...by } = task.by;
      return show(bend(energy ? turn(song, id, "level", Math.sign(energy) * 1.5) : song, id, { ...by, density: density + energy * 0.7 }), id, here);
    }
    case "turn": return turn(song, id, task.knob, task.by);
    case "add": {
      const there = track.layers.some((l) => VOICES[l.voice].label === VOICES[task.voice].label);
      if (there) return perform(song, { do: "raise", id, by: stepOf("level") }, here);
      if (ALONE.includes(id) || track.layers.length >= MOST) return perform(song, { do: "use", voice: task.voice }, here);
      return show(addSound(song, task.voice, track.mute), id, here);
    }
    case "use": {
      const { over, voice } = task;
      if (!over && track.layers.some((l) => l.voice === voice)) return show(change(song, id, { sound: voice }), id, here);
      const next = useSound(song, voice, over ? (v) => goesBy(v, over) : undefined);
      return show(change(song, id, next.tracks[id]), id, here);
    }
    case "drop": {
      const left = track.layers.filter((l) => !goesBy(l.voice, task.name));
      if (left.length === track.layers.length) return song;
      return left.length ? change(song, id, { layers: left, code: undefined, written: true }) : perform(song, { do: "mute", id }, here);
    }
    case "kit": {
      const layers = withKit(track.layers, task.kit), same = layers.every((l, i) => l === track.layers[i]);
      return show(change(song, id, { layers: same ? track.layers : layers, kit: task.kit, code: undefined }), id, here);
    }
  }
}

/** Does one job after the other. `here` is the section that can be heard, also when others come in before it. */
export const performAll = (song: Song, tasks: Task[], here: number): Song => tasks.reduce((now, task) => perform(now, task, stillAt(song.sections, now.sections, here), song.sections), song);
