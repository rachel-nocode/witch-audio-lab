// Packs a whole song into the text of a link, and reads it again on the other side.
import { TRACKS } from "../types.ts";
import type { Song } from "../types.ts";
import { Wrong } from "./check.ts";
import { withoutGifts } from "./gifts.ts";
import { isOwn } from "./own.ts";
import { layerId } from "./parts.ts";
import { follow, recipeOf, sumOf } from "./recipe.ts";
import { song } from "./song-check.ts";

/** What a song in a link is called there: a recipe, or every note of it, as in the first links. */
const SHORT = "#s=", WHOLE = "#song=";
/** Nobody writes a song this large, so it is a trap. */
const MOST = 3_000_000;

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

const squeeze = async (x: unknown) => toText(await through(new TextEncoder().encode(JSON.stringify(x)), new CompressionStream("deflate-raw")));

/** The end of a link that brings the whole song along. It throws when the song could not be read on the other side. `left` says that recorded sounds had to stay here. */
export async function packSong(from: Song): Promise<{ hash: string; left: boolean }> {
  const { song: plain, left } = withoutRecordings(from), checked = song(plain);
  const hash = SHORT + (await squeeze(recipeOf(checked)));
  // Only a link that was seen to work leaves the house.
  const works = await unpackSong(hash).then((r) => r.same, () => false);
  return { hash: works ? hash : WHOLE + (await squeeze(checked)), left };
}

/** The end of a link, if there is a song in it. */
export const packedIn = (hash: string): string | undefined => (hash.startsWith(SHORT) || hash.startsWith(WHOLE) ? hash : undefined);

/** Reads a packed song. It gets a name of its own, so it never takes the place of a song that is here already. `same` is false when the composer has learned to write it differently since. */
export async function unpackSong(hash: string): Promise<{ song: Song; same: boolean }> {
  const short = hash.startsWith(SHORT), data = await through(fromText(hash.slice((short ? SHORT : WHOLE).length)), new DecompressionStream("deflate-raw"), MOST);
  const x = JSON.parse(new TextDecoder().decode(data)), there = song(short ? follow(x) : x);
  return { song: { ...there, id: `s${layerId()}${Date.now().toString(36)}` }, same: !short || sumOf(there) === x.sum };
}

/** Whether someone typed code into the song. Such code can do whatever this page can. */
export const hasCode = (s: Song) => !!s.extra?.trim() || TRACKS.some((t) => s.tracks[t].code !== undefined);

/** The song as the app itself would play it. */
export const withoutCode = ({ extra: _, ...s }: Song): Song => ({ ...s, tracks: Object.fromEntries(TRACKS.map((t) => { const { code: __, ...rest } = s.tracks[t]; return [t, rest]; })) as Song["tracks"] });
