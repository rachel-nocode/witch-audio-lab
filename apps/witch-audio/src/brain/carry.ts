// Packs a whole song into the text of a link, and reads it again on the other side.
import { TWIST_FX } from "@repo/suite/twists";
import type { Twist, Twists } from "@repo/suite/twists";
import type { PerfFx } from "../engine/console-types.ts";
import { PADS } from "../pictures/pads.ts";
import type { PadId } from "../pictures/pads.ts";
import { GENRES, OFF, TRACKS } from "../types.ts";
import type { Chord, Hit, Knobs, Layer, Macros, Move, Note, Quality, Section, Song, Tool, Track, TrackId } from "../types.ts";
import { Wrong, flag, id, listOf, maybe, number, oneOf, program, shape, whole, words, yes } from "./check.ts";
import type { Check } from "./check.ts";
import { withoutGifts } from "./gifts.ts";
import { isOwn } from "./own.ts";
import { layerId } from "./parts.ts";
import { STYLES } from "./styles.ts";
import { SCALES } from "./theory.ts";
import { VOICES } from "./voices.ts";

/** What a song in a link is called there. */
const KEY = "song";
/** Nobody writes a song this large, so it is a trap. */
const MOST = 3_000_000;
const LONGEST = 1024;

const share = number(0, 1), tilt = number(-1, 1), step = whole(0, 1 << 16);
const perTrack = <T>(check: Check<T>) => shape(Object.fromEntries(TRACKS.map((t) => [t, check])) as never) as Check<Record<TrackId, T>>;
const QUALITIES: Quality[] = ["tri", "7", "9", "11", "sus2", "sus4", "add9", "5", "6", "m7", "m9", "m11", "maj9"];
const PERF: PerfFx[] = ["roll", "reverse", "stop", "gate", "crush", "echo", "wash"];

const picture = shape<{ picture: PadId }>({ picture: oneOf(Object.keys(PADS) as PadId[]) });
const held = shape<{ fx: PerfFx; size: number }>({ fx: oneOf(PERF), size: number(0.25, 64) });
const filter = shape<{ filter: true }>({ filter: yes });
const tool: Check<Tool> = (x) => (Object.hasOwn(Object(x), "picture") ? picture(x) : Object.hasOwn(Object(x), "fx") ? held(x) : filter(x));

/** Every point has a time, a place sideways and one up. */
const path: Check<number[]> = (x) => {
  const all = listOf(number(-1, 1 << 16), 60000, 3)(x);
  if (all.length % 3) throw new Wrong("A move is cut off.");
  return all;
};
const move = shape<Move>({ id: words(60), tool, from: number(0, 1 << 16), to: number(0, 1 << 16), path });

const layer = shape<Layer>({
  id, voice: oneOf(Object.keys(VOICES)), steps: whole(1, LONGEST),
  hits: listOf(shape<Hit>({ s: step, v: number(0, 2), r: maybe(whole(1, 16)) }), LONGEST),
  notes: listOf(shape<Note>({ s: step, d: whole(1, LONGEST), p: whole(-60, 60), a: maybe(whole(-12, 12)), v: number(0, 2), g: maybe(flag) }), LONGEST * 4),
  oct: whole(-1, 9), level: number(0, 4), on: flag, hushed: maybe(yes), tapped: maybe(yes),
  // Only layers from plugins have settings of their own, and those stay behind.
  fx: { maybe: () => ({}) },
  vary: listOf(share, 8),
});

const track = shape<Track>({
  layers: listOf(layer, 32), seed: number(0, 2 ** 53), lock: flag, written: maybe(flag), sound: maybe(words(60)), kit: maybe(words(60)),
  mute: flag, solo: flag, level: number(OFF, 12), pan: tilt,
  knobs: shape<Knobs>({ tone: tilt, length: tilt, drive: tilt, room: tilt, echo: tilt }), code: maybe(program),
});

const twists = shape<Twists>({
  bars: oneOf([1, 2, 4, 8, 16, 32]), change: share,
  list: listOf(shape<Twist>({ part: oneOf(TRACKS), fx: oneOf(TWIST_FX), s: number(0, LONGEST), d: number(0.25, LONGEST), size: whole(0, 3) }), 2000),
});

const song = shape<Song>({
  v: oneOf([1]), id, name: words(40), genre: oneOf(GENRES), style: oneOf(Object.keys(STYLES)), seed: number(0, 2 ** 53),
  macros: shape<Macros>({ energy: share, mood: share, density: share, groove: share, space: share, grit: share, weird: share }),
  bpm: number(20, 400), root: whole(0, 11), scale: oneOf(Object.keys(SCALES)), swing: share,
  chords: listOf(shape<Chord>({ bars: number(0.5, 64), deg: whole(-60, 60), acc: maybe(whole(-12, 12)), q: oneOf(QUALITIES), notes: listOf(number(0, 127), 12, 1), bass: number(0, 127), name: words(20) }), 128, 1),
  tracks: perTrack(track),
  sections: listOf(shape<Section>({
    id, kind: oneOf(["intro", "groove", "lift", "break", "build", "drop", "outro", "still"]), bars: whole(1, 256), on: perTrack(oneOf([0, 1, 2])),
    rise: tilt, end: oneOf(["none", "fill", "roll", "cut", "swell"]), moves: maybe(listOf(move, 2000)),
  }), 128, 1),
  drift: share, twists: maybe(twists),
  space: shape<Song["space"]>({ room: number(0, 60), hall: number(0, 60), tone: number(20, 24000), shimmer: share }),
  pump: shape<Song["pump"]>({ depth: share, beats: number(0, 16), tracks: listOf(oneOf(TRACKS), 8) }),
  ideas: number(0, 1e6), extra: maybe(program), prompt: maybe(words(400)), invented: maybe(yes), made: number(0, 2 ** 53),
});

async function through(data: Uint8Array<ArrayBuffer>, by: GenericTransformStream, most = Infinity): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array<ArrayBuffer>[] = [], reader = new Blob([data]).stream().pipeThrough(by).getReader();
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) {
      await reader.cancel();
      throw new Wrong("This song is too large.");
    }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

function toText(data: Uint8Array): string {
  let raw = "";
  for (let i = 0; i < data.length; i += 8192) raw += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const fromText = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Recorded sounds lie on this device and do not fit into a link. */
function withoutRecordings(from: Song): { song: Song; left: boolean } {
  const tracks = { ...from.tracks };
  let left = false;
  for (const part of TRACKS) {
    if (!tracks[part].layers.some((l) => isOwn(l.voice))) continue;
    left = true;
    tracks[part] = { ...tracks[part], layers: withoutGifts(tracks[part].layers) };
  }
  return { song: { ...from, tracks }, left };
}

/** The end of a link that brings the whole song along. It throws when the song could not be read on the other side. `left` says that recorded sounds had to stay here. */
export async function packSong(from: Song): Promise<{ hash: string; left: boolean }> {
  const { song: plain, left } = withoutRecordings(from);
  const data = await through(new TextEncoder().encode(JSON.stringify(song(plain))), new CompressionStream("deflate-raw"));
  return { hash: `#${KEY}=${toText(data)}`, left };
}

/** The song in the end of a link, if there should be one. */
export const packedIn = (hash: string): string | undefined => (hash.startsWith(`#${KEY}=`) ? hash.slice(KEY.length + 2) : undefined);

/** Reads a packed song. It gets a name of its own, so it never takes the place of a song that is here already. */
export async function unpackSong(text: string): Promise<Song> {
  const data = await through(fromText(text), new DecompressionStream("deflate-raw"), MOST);
  return { ...song(JSON.parse(new TextDecoder().decode(data))), id: `s${layerId()}${Date.now().toString(36)}` };
}

/** Whether someone typed code into the song. Such code can do whatever this page can. */
export const hasCode = (s: Song) => !!s.extra?.trim() || TRACKS.some((t) => s.tracks[t].code !== undefined);

/** The song as the app itself would play it. */
export const withoutCode = ({ extra: _, ...s }: Song): Song => ({ ...s, tracks: Object.fromEntries(TRACKS.map((t) => { const { code: __, ...rest } = s.tracks[t]; return [t, rest]; })) as Song["tracks"] });
