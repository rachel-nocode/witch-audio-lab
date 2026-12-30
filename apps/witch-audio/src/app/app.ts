// Everything the screens share: the song, its history, and what is open.
import { remake, staying } from "../brain/compose.ts";
import type { Wish } from "../brain/compose.ts";
import { Dice, anySeed } from "../brain/dice.ts";
import { firstPeak, stillAt } from "../brain/form.ts";
import type { SongLength } from "../brain/form.ts";
import { STYLES, stylesOf } from "../brain/styles.ts";
import { performAll } from "../brain/tasks.ts";
import type { Task } from "../brain/tasks.ts";
import { engine } from "../engine/engine.ts";
import { CodeError } from "../engine/conductor.ts";
import { GENRES } from "../types.ts";
import type { Genre, Song, Track, TrackId } from "../types.ts";
import { paletteById, paletteFor } from "../ui/palettes.ts";
import type { Palette } from "../ui/palettes.ts";
import { shelf } from "./shelf.ts";

export type Tab = "make" | "edit" | "mix" | "song" | "jam" | "set" | "code";

/** What can change. Screens listen only to what they show. "leave" comes just before another song takes over. */
export type Topic = "song" | "leave" | "view" | "play" | "look" | "says" | "shelf" | "set";

export interface Says {
  text: string;
  bad?: boolean;
  /** Where in the code it went wrong. */
  track?: TrackId;
  /** Worth reading slowly. */
  stay?: boolean;
  /** Stays until something else is said. */
  hold?: boolean;
}

/** What the next new song should be like. */
export interface Taste {
  /** The genre whose styles are on offer: that of the open song. */
  genre: Genre;
  /** The next song may be of any genre. */
  any: boolean;
  /** Left out means any style of the genre. */
  style?: string;
  length: SongLength;
}

/** Set on the phone itself: less movement, please. */
const still = matchMedia("(prefers-reduced-motion: reduce)");

const HISTORY = 80;
/** Changes with the same tag inside this time count as one step back. */
const SAME_GESTURE = 1200;

class App {
  song: Song;
  tab: Tab = "make";
  /** False hides the panel under the player, so the picture gets the whole screen. */
  open = true;
  track: TrackId = "bass";
  /** Section that plays next when play is pressed. */
  section = 0;
  taste: Taste;
  /** Keep making new songs when one ends. */
  endless = false;
  /** Code is being typed. An endless stream of songs waits for that. */
  typing = false;
  says: Says | null = null;
  busy = false;
  private past: Song[] = [];
  private future: Song[] = [];
  private lastTag = "";
  private lastAt = 0;
  private quiet = 0;
  private readonly listeners = new Map<Topic, Set<() => void>>();
  /** The style that was picked when each song came on, for the way back. Undefined means any. */
  private readonly picked = new Map<string, string | undefined>();
  /** The open song was heard or changed, so it is worth finding again. */
  private known = false;
  private pace = 0;
  private stale = false;

  constructor() {
    const { prefs, now, atWork } = shelf;
    // A picked style may have moved to another genre since the last visit.
    const picked = prefs.only && STYLES[prefs.style ?? ""];
    this.taste = { genre: picked ? picked.genre : prefs.only ?? prefs.genre ?? "techno", any: !prefs.only, style: prefs.only && prefs.style, length: prefs.length ?? "normal" };
    // Every visit begins with a song that nobody has heard yet. The one from last time is one step back.
    // A link to a plugin is meant for the song that was open.
    const stays = atWork || new URLSearchParams(location.search).has("plugin");
    this.song = stays && now ? now : remake(null, anySeed(), { ...this.roll(now), length: this.taste.length });
    if (this.song !== now) {
      if (now) {
        this.past.push(now);
        shelf.leave(now);
      }
      shelf.keepNow(this.song);
    }
    this.taste.genre = this.song.genre;
    this.section = firstPeak(this.song.sections);
    this.picked.set(this.song.id, this.taste.style);
    engine.on("state", () => { this.hear(); this.tell("play"); });
    engine.on("loading", (busy) => { this.busy = busy; this.tell("play"); });
    engine.on("error", (e) => this.say(e.message, { bad: true, track: e instanceof CodeError ? e.track : undefined }));
    engine.on("end", () => { if (this.endless && !this.typing) this.create({}, { fromStart: true }); });
    shelf.onChange(() => this.tell("shelf"));
  }

  on(topics: Topic | Topic[], fn: () => void) {
    for (const t of [topics].flat()) {
      if (!this.listeners.has(t)) this.listeners.set(t, new Set());
      this.listeners.get(t)?.add(fn);
    }
    return fn;
  }

  off(topic: Topic, fn: () => void) {
    this.listeners.get(topic)?.delete(fn);
  }

  tell(...topics: Topic[]) {
    for (const t of topics) for (const fn of this.listeners.get(t) ?? []) fn();
  }

  // ---- the song

  /**
   * Puts a changed song in place. `tag` groups the many small changes of one gesture into one
   * step back, `mixer` skips the code for fader moves.
   */
  edit(next: Song, o: { tag?: string; mixer?: boolean } = {}) {
    const now = performance.now();
    if (o.tag === undefined || o.tag !== this.lastTag || now - this.lastAt > SAME_GESTURE) this.remember();
    this.future = [];
    shelf.touch(next);
    this.lastTag = o.tag ?? "";
    this.lastAt = now;
    this.put(next, o.mixer);
    this.know();
  }

  private know() {
    if (!this.known) shelf.remember(this.song);
    this.known = true;
  }

  /** A saved song that is only played is safe already. */
  private hear() {
    if (engine.active && !shelf.has(this.song.id)) this.know();
  }

  /** Keeps the song as it is now for the undo button. */
  private remember() {
    this.past.push(this.song);
    if (this.past.length > HISTORY) this.past.shift();
  }

  /** Shorthand for a change to one track. */
  editTrack(id: TrackId, part: Partial<Track>, o: { tag?: string; mixer?: boolean } = {}) {
    this.edit({ ...this.song, tracks: { ...this.song.tracks, [id]: { ...this.song.tracks[id], ...part } } }, o);
  }

  private put(next: Song, mixer = false) {
    const turned = next.style !== this.song.style;
    this.section = stillAt(this.song.sections, next.sections, this.section);
    this.song = next;
    shelf.keepNow(next);
    if (mixer) engine.mix(next);
    else this.sync();
    this.tell("song");
    if (turned) this.lean(this.taste.style && next.style);
  }

  /** Lets the buttons for the next song show what is open now. */
  private lean(style?: string) {
    this.taste = { ...this.taste, genre: this.song.genre, style: this.taste.any ? undefined : style };
    this.savePrefs();
    this.tell("view");
  }

  /** Hands edits to the player at a pace this phone can follow, always ending on the latest one. */
  private sync() {
    if (this.pace) {
      this.stale = true;
      return;
    }
    this.stale = false;
    const began = performance.now();
    void engine.update(this.song);
    this.pace = window.setTimeout(() => {
      // This runs as soon as the screen is free again. It stays free for at least twice as long as the work took.
      this.pace = window.setTimeout(() => {
        this.pace = 0;
        if (this.stale) this.sync();
      }, Math.max(110, 2 * (performance.now() - began)));
    });
  }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  undo() { this.step(this.past, this.future); }
  redo() { this.step(this.future, this.past); }

  private step(from: Song[], to: Song[]) {
    const back = from.pop();
    if (!back) return;
    to.push(this.song);
    this.lastTag = "";
    if (back.id === this.song.id) this.put(back);
    else this.show(back, Math.min(this.section, back.sections.length - 1));
  }

  /** Puts another song on, and keeps the music going if it was going. With `heard` it plays already. */
  private show(song: Song, section: number, style = this.picked.get(song.id), heard = false) {
    this.tell("leave");
    if (song.id !== this.song.id) {
      shelf.leave(this.song);
      this.known = false;
    }
    shelf.touch(song);
    this.section = section;
    this.song = song;
    this.hear();
    this.picked.set(song.id, style);
    shelf.keepNow(song);
    this.tell("song", "look");
    this.lean(style);
    if (heard) return;
    if (engine.active) void engine.play(song, section);
    else void engine.warm(song);
  }

  /** Opens another song. With `heard` the player has moved on to it by itself. */
  load(song: Song, section = firstPeak(song.sections), { heard = false } = {}) {
    this.remember();
    this.future = [];
    this.lastTag = "";
    this.show(song, section, this.taste.style && song.style, heard);
  }

  /** What a new song is made of when nobody asks for anything: a style that was picked, or else any but the one just heard. */
  private roll(last: Song | null): Wish {
    const { genre, any, style } = this.taste;
    if (style) return { style };
    const styles = (any ? GENRES : [genre]).flatMap(stylesOf);
    return { style: new Dice(anySeed(), "roll").pick(styles.filter((id) => id !== last?.style)) };
  }

  /** Writes a new song, and does what is asked of its parts. Locked parts stay, and the answer says which. */
  create(wish: Wish = {}, { fromStart = false, seed, tasks = [] }: { fromStart?: boolean; seed?: number; tasks?: Task[] } = {}): string {
    const { genre, style, length } = this.taste;
    const kept = staying(this.song, wish).filter((id) => this.song.tracks[id].lock);
    // A wish that names only a genre must not keep a style of the old one.
    const mine = wish.genre && wish.genre !== genre ? undefined : style;
    const free = Object.keys(wish).every((k) => k === "prompt") && !seed && !tasks.length;
    const plain = remake(this.song, seed ?? anySeed(), { ...(free ? this.roll(this.song) : { genre, style: mine }), length, drift: this.song.drift, ...wish }), song = performAll(plain, tasks, firstPeak(plain.sections));
    this.taste = { ...this.taste, style: wish.style ?? mine };
    this.load(song, fromStart ? 0 : firstPeak(song.sections));
    // Nobody asked for more than something new, so the next visit may bring something else.
    if (free) shelf.touch(null);
    const note = kept.length ? `Kept your locked ${kept.join(", ")}.` : "";
    if (note) this.say(note);
    return note;
  }

  setTaste(part: Partial<Taste>) {
    this.taste = { ...this.taste, ...part };
    this.savePrefs();
    this.tell("view");
  }

  // ---- playing

  /** Call these two straight from a tap: phones only start sound then. */
  toggle() {
    if (engine.active) engine.stop();
    else this.start();
  }

  start() {
    if (!engine.active) void engine.play(this.song, this.section);
  }

  /** The section of this song that can be heard, or the one to start from. After "New", the old song plays on for a moment. */
  get here() {
    const now = engine.where();
    return now?.song.id === this.song.id ? Math.min(now.place.section, this.song.sections.length - 1) : this.section;
  }

  /** The next section of these kinds, going round. Undefined when there is none. */
  nextOf(...kinds: string[]): number | undefined {
    const { sections } = this.song;
    return sections.map((_, i) => (this.here + 1 + i) % sections.length).find((i) => kinds.includes(sections[i].kind));
  }

  goTo(section: number) {
    this.section = section;
    engine.jump(section);
    this.tell("play");
  }

  // ---- the screens

  openTab(tab: Tab) {
    // Tapping the open tab again folds the panel away.
    this.open = this.tab === tab ? !this.open : true;
    this.tab = tab;
    this.tell("view");
  }

  /** Picks the part that the edit and code screens work on. */
  select(id: TrackId) {
    this.track = id;
    this.tell("view");
  }

  say(text: string, o: Omit<Says, "text"> = {}) {
    this.says = { text, ...o };
    this.tell("says");
    clearTimeout(this.quiet);
    if (!o.hold) this.quiet = window.setTimeout(() => this.hush(), o.bad || o.stay ? 7000 : 3200);
  }

  hush() {
    if (!this.says) return;
    this.says = null;
    this.tell("says");
  }

  /** Less movement and glow, wished for here or in the settings of the phone. */
  get calm(): boolean {
    return !!shelf.prefs.calm || still.matches;
  }

  get palette(): Palette {
    return paletteById(shelf.prefs.palette ?? "") ?? paletteFor(this.song.genre, this.song.seed);
  }

  setPalette(id: string | undefined) {
    shelf.setPrefs({ palette: id });
    this.tell("look");
  }

  private savePrefs() {
    const { genre, any, style, length } = this.taste;
    shelf.setPrefs({ genre, only: any ? undefined : genre, style, length });
  }
}

export const app = new App();
