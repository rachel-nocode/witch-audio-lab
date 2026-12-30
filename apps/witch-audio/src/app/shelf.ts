// Keeps songs. Everything stays on this device; inside Claude a copy also goes to the
// viewer's own private space, so songs follow them to their other devices.
import type { SongLength } from "../brain/form.ts";
import type { Arc } from "@repo/suite/set";
import type { Genre, Song } from "../types.ts";
import { claude, inClaude } from "./claude.ts";

/** Where the songs of a live set come from. */
export type Source = "saved" | "new" | "both";

export interface Prefs {
  palette?: string;
  /** Left out, like the style, means that anything may come next. */
  only?: Genre;
  /** The genre of the song that was open last. */
  genre?: Genre;
  style?: string;
  length?: SongLength;
  /** Less movement and glow. */
  calm?: boolean;
  /** How the live set goes on by itself. */
  set?: { arc: Arc; every: number; from: Source };
  /** The hint about the parts was shown. */
  seen?: boolean;
  /** Knows that the picture can be played, from the hint or from doing it. */
  plays?: boolean;
  /** Seconds that taps along with the music come late on this phone. */
  late?: number;
  /** The Tap Kit leaves every tap where it is, without help from the groove. */
  loose?: boolean;
}

export interface Kept {
  song: Song;
  updated: number;
}

interface Doc { id: string; data: () => Kept & { text?: string } }
interface Snapshot { docs: Doc[]; metadata: { fromCache: boolean } }
interface Collection {
  doc: (id: string) => { set: (v: object) => Promise<void>; delete: () => Promise<void> };
  onSnapshot: (next: (s: Snapshot) => void, fail: () => void) => void;
}

// The app's first name. Songs are kept under it, so it stays.
const SONG = "isomer/song/", NOW = "isomer/now", PREFS = "isomer/prefs", GONE = "isomer/gone", PAST = "isomer/past";
/** Kept for as long as the tab is open: the song that someone worked on in it. */
const HANDS = "isomer/hands";
/** This many songs that were not saved can still be found again. */
const MOST_PAST = 20;

function attempt<T>(work: () => T): T | null {
  try {
    return work();
  } catch {
    return null; // storage may be switched off or full
  }
}

const read = <T>(key: string): T | null => attempt(() => JSON.parse(localStorage.getItem(key) ?? "null") as T | null);

const isSong = (s: unknown): s is Song => {
  const x = s as Song | null;
  return !!x && x.v === 1 && !!x.tracks?.kick && Array.isArray(x.sections) && x.sections.length > 0;
};

class Shelf {
  prefs: Prefs = read<Prefs>(PREFS) ?? {};
  /** The song that was open last time. */
  readonly now: Song | null;
  /** Songs that were heard or changed, the latest first. Most of them were never saved. */
  private past: Song[];
  private readonly songs = new Map<string, Kept & { synced?: boolean }>();
  /** Deleted songs whose copy in the account may still be there, with the time of the deletion. */
  private readonly gone = new Map(Object.entries(read<Record<string, number>>(GONE) ?? {}));
  private readonly busy = new Set<string>();
  private cloud: Collection | null = null;
  private tell: () => void = () => {};
  private timer = 0;
  /** The open song, as long as its last change is not kept yet. */
  private open: Song | null = null;

  constructor() {
    const now = read<Song>(NOW);
    this.now = isSong(now) ? now : null;
    // Before there was such a list, the open song was the only one that could get lost.
    this.past = (read<unknown[]>(PAST) ?? [now]).filter(isSong);
    attempt(() => {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(SONG)) continue;
        const kept = read<Kept>(key);
        if (kept && isSong(kept.song)) this.songs.set(kept.song.id, kept);
      }
    });
  }

  onChange(fn: () => void) {
    this.tell = fn;
  }

  setPrefs(part: Partial<Prefs>) {
    this.prefs = { ...this.prefs, ...part };
    attempt(() => localStorage.setItem(PREFS, JSON.stringify(this.prefs)));
  }

  /** Remembers the open song, so closing the page loses nothing. Many small changes in a row are kept once. */
  keepNow(song: Song) {
    this.open = song;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.settle(), 400);
  }

  /** Keeps what is still waiting, because the page may not be there for much longer. */
  settle() {
    const { open } = this;
    if (open) attempt(() => localStorage.setItem(NOW, JSON.stringify(open)));
    this.open = null;
  }

  /** Remembers a song that was heard or changed, so that nothing is lost when nobody saves it. */
  remember(song: Song) {
    this.past = [song, ...this.past.filter((s) => s.id !== song.id)].slice(0, MOST_PAST);
    attempt(() => localStorage.setItem(PAST, JSON.stringify(this.past)));
  }

  /** Remembers how a song was left, if it is one of those. */
  leave(song: Song) {
    if (this.past.some((s) => s.id === song.id)) this.remember(song);
  }

  /** Earlier songs that are not saved the way they were left. */
  get earlier(): Song[] {
    return this.past.filter((s) => JSON.stringify(this.songs.get(s.id)?.song) !== JSON.stringify(s));
  }

  /** Notes that someone chose or changed the open song, or that it is as it was rolled. */
  touch(song: Song | null) {
    attempt(() => (song ? sessionStorage.setItem(HANDS, song.id) : sessionStorage.removeItem(HANDS)));
  }

  /** True when this tab was at work on the song that was open last. Phones reload a tab whenever they need the room. */
  get atWork(): boolean {
    return !!this.now && attempt(() => sessionStorage.getItem(HANDS)) === this.now.id;
  }

  get list(): Kept[] {
    return [...this.songs.values()].sort((a, b) => b.updated - a.updated);
  }

  has(id: string) {
    return this.songs.has(id);
  }

  /** Returns false when this device has no room left. */
  save(song: Song): boolean {
    this.noteGone(song.id);
    const ok = this.put({ song, updated: Date.now() });
    void this.sync(song.id);
    this.tell();
    return ok;
  }

  private put(kept: Kept & { synced?: boolean }) {
    this.songs.set(kept.song.id, kept);
    return attempt(() => { localStorage.setItem(SONG + kept.song.id, JSON.stringify(kept)); return true; }) ?? false;
  }

  remove(id: string) {
    if (inClaude) this.noteGone(id, Date.now());
    this.drop(id);
    void this.sync(id);
    this.tell();
  }

  private drop(id: string) {
    this.songs.delete(id);
    attempt(() => localStorage.removeItem(SONG + id));
  }

  /** Remembers a deletion until the account has done it too, also when the page closes. Without a time it is settled. */
  private noteGone(id: string, when?: number) {
    if (when) this.gone.set(id, when);
    else if (!this.gone.delete(id)) return;
    attempt(() => localStorage.setItem(GONE, JSON.stringify(Object.fromEntries(this.gone))));
  }

  /** Makes the account's copy of a song like the one here. One write at a time; what changed meanwhile follows. */
  private async sync(id: string) {
    const kept = this.songs.get(id);
    if (!this.cloud || this.busy.has(id) || (!kept && !this.gone.has(id))) return;
    this.busy.add(id);
    const doc = this.cloud.doc(id);
    let done = true;
    try {
      // Songs are nested deeper than the store allows, so they travel as text.
      await (kept ? doc.set({ text: JSON.stringify(kept.song), updated: kept.updated }) : doc.delete());
    } catch {
      done = false; // Not reachable: this device still knows what to do when the account answers again.
    }
    this.busy.delete(id);
    if (this.songs.get(id) !== kept) void this.sync(id);
    else if (!done) return;
    else if (kept) this.put({ ...kept, synced: true });
    else this.noteGone(id);
  }

  /** Looks for the viewer's own private space. Only there when the page runs inside Claude. */
  async connect() {
    const [db, user] = await Promise.all([claude<{ collection: (p: string) => Collection }>("db"), claude<{ id: () => Promise<string> }>("user")]);
    const viewer = await user?.id().catch(() => "");
    if (!db || !viewer) return;
    this.cloud = db.collection(`data/users/${viewer}`);
    this.cloud.onSnapshot((s) => this.receive(s), () => { this.cloud = null; });
  }

  private receive({ docs, metadata }: Snapshot) {
    const there = new Map<string, number>();
    for (const doc of docs) {
      const { text, updated } = doc.data();
      there.set(doc.id, updated);
      const song = attempt(() => JSON.parse(text ?? "") as Song);
      // Whatever happened last counts, be it a change there or a change or deletion here.
      if (isSong(song) && updated > (this.songs.get(doc.id)?.updated ?? this.gone.get(doc.id) ?? 0)) {
        this.noteGone(doc.id);
        this.put({ song, updated, synced: true });
      }
    }
    // A copy from memory may be old, so only a fresh answer can show what is missing there.
    if (!metadata.fromCache) {
      for (const id of [...this.gone.keys()]) {
        if (there.has(id)) void this.sync(id);
        else if (!this.busy.has(id)) this.noteGone(id);
      }
      for (const [id, kept] of [...this.songs]) {
        const updated = there.get(id);
        if (updated === undefined && kept.synced) this.drop(id); // deleted on another device
        else if (updated === undefined || updated < kept.updated) void this.sync(id);
      }
    }
    this.tell();
  }

  get inAccount() {
    return this.cloud !== null;
  }
}

export const shelf = new Shelf();
