// The sounds that the plugins have recorded or made. All apps of this site share one store,
// so a door slam from the street sampler can play in a song.

export interface OwnSound {
  /** Made from the sound itself. The same recording always has the same id, and it never changes under a song. */
  id: string;
  name: string;
  /** The plugin it came from. */
  from: string;
  rate: number;
  data: Float32Array<ArrayBuffer>;
  /** Its pitch, if it has a clear one. */
  hz?: number;
  /** An instrument: the same sound played on these MIDI notes, one after the other in equal lengths. */
  zones?: number[];
  /** Seconds that a note of the instrument rings on after it is let go. */
  release?: number;
  made: number;
}

/** How far an instrument is turned down in the song, in dB. A plugin that plays it live does the same, so nobody hears who plays. */
export const OWN_LEVEL = -4;

const DATABASE = "witch-audio", STORE = "sounds";

/** A short name for a recording: letters and digits only, so that it can be typed in Strudel code. */
export function soundId(data: Float32Array<ArrayBuffer>, rate: number): string {
  // Two different FNV-1a hashes together make an accidental match very unlikely.
  let a = 0x811c9dc5 ^ rate, b = 0x01000193 ^ data.length;
  for (const byte of new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) {
    a = Math.imul(a ^ byte, 0x01000193);
    b = Math.imul(b ^ byte, 0x5bd1e995) ^ (b >>> 15);
  }
  return [a, b].map((x) => (x >>> 0).toString(36).padStart(7, "0")).join("");
}

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const ask = indexedDB.open(DATABASE, 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore(STORE, { keyPath: "id" });
    ask.onsuccess = () => resolve(ask.result);
    ask.onerror = () => reject(ask.error);
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

/** Runs one request, and answers once the store has really kept the change. */
async function within<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const deal = (await open()).transaction(STORE, mode), ask = work(deal.objectStore(STORE));
  return new Promise((resolve, reject) => {
    deal.oncomplete = () => resolve(ask.result);
    deal.onabort = () => reject(deal.error);
  });
}

/** Keeps a sound for all apps and tells its id. Throws when this device has no room left. */
export async function keepSound(sound: Omit<OwnSound, "id" | "made">): Promise<string> {
  // A view into a longer recording would drag all of it into the store.
  const data = sound.data.slice(), id = soundId(data, sound.rate);
  await within("readwrite", (s) => s.put({ ...sound, data, id, made: Date.now() } satisfies OwnSound));
  return id;
}

export const getSound = (id: string): Promise<OwnSound | undefined> => within("readonly", (s) => s.get(id));
export const allSounds = (): Promise<OwnSound[]> => within("readonly", (s) => s.getAll());
