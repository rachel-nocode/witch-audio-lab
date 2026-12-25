// Every note of the whole performance, for files that hold notes instead of sound.
import { load, follow, placeAt, planBar } from "../engine/conductor.ts";
import type { Playing } from "../engine/conductor.ts";
import { drumOf, pitchOf, soundName } from "../sound/names.ts";
import { TRACKS, isOpen } from "../types.ts";
import type { Song, TrackId } from "../types.ts";

export interface Struck {
  /** In bars from the start. */
  at: number;
  len: number;
  /** A pitch, or the General MIDI number of a drum. */
  note: number;
  drum: boolean;
  gain: number;
  /** Which layer of the track plays it. */
  part: number;
}

/** General MIDI numbers of the drums. */
const DRUMS: Record<string, number> = {
  bd: 36, rim: 37, sd: 38, cp: 39, lt: 41, hh: 42, oh: 46, mt: 47, cr: 49, ht: 50, rd: 51, metal: 53, tb: 54, cb: 56, glitch: 58, bongo: 60, perc: 62, conga: 63,
  gm_agogo: 67, sh: 70, shaker_large: 70, shaker_small: 70, clave: 75, woodblock: 76,
};
/** What noise, blips and unknown sounds count as on a drum track: a deep kick, a second snare, a soft hat and a squeak. */
const OTHERS: Partial<Record<TrackId, number>> = { kick: 35, clap: 40, hats: 44, perc: 78 };

/** What a sound is on paper: a drum, or a note with a pitch. Textures are neither. */
function onPaper(value: Record<string, any>, track: TrackId, typed: boolean): Pick<Struck, "note" | "drum"> | null {
  const hit = drumOf(soundName(value)), pitch = pitchOf(value), other = OTHERS[track];
  // Typed code can play a tune on a drum track. A tone that dives is no tune, that is how a synth makes a kick or a zap.
  const tune = pitch !== undefined && (other === undefined || (typed && hit === undefined && !value.penv));
  const note = tune ? Math.round(pitch) : hit !== undefined ? DRUMS[hit] : other;
  return note !== undefined && note > 0 && note < 128 ? { note, drum: !tune } : null;
}

export async function eventsOf(song: Song): Promise<Record<TrackId, Struck[]>> {
  const loaded = await load(song), out = Object.fromEntries(TRACKS.map((id) => [id, [] as Struck[]])) as Record<TrackId, Struck[]>;
  const letGo = (track: TrackId, at: number, part = 0) => { for (const n of out[track]) if (n.part >= part && n.at < at) n.len = Math.min(n.len, at - n.at); };
  let was: Playing | undefined;
  let bar = 0;
  for (let place = placeAt(song, 0) as ReturnType<typeof follow>; place; place = follow(song, place, false), bar++) {
    const plan = planBar(loaded, place, was);
    was = plan.playing;
    for (const [id, part] of plan.over) letGo(id, bar, part);
    for (const { track, ev } of plan.list) {
      // The file has what is heard, and nobody hears a part that the mixer holds back.
      if (!isOpen(song, track)) continue;
      const { value: v } = ev, said = v.rise ? null : onPaper(v, track, song.tracks[track].code !== undefined);
      if (said) out[track].push({ at: bar + ev.at, len: ev.len, ...said, gain: Math.min(1, Number(v.gain ?? 0.8) * Number(v.velocity ?? 1)), part: ev.part ?? 0 });
    }
  }
  for (const id of TRACKS) letGo(id, bar);
  return out;
}
