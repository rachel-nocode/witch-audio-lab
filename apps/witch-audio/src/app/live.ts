// The live set: it keeps the next song ready, leads from one to the other and can do so all night by itself.
import { energyAt, pickNext } from "@repo/suite/set";
import type { Owner, SetSong } from "@repo/suite/set";
import { Blending, inKeyWith, setSong } from "../brain/blend.ts";
import { remake } from "../brain/compose.ts";
import type { Wish } from "../brain/compose.ts";
import { anySeed } from "../brain/dice.ts";
import { firstPeak } from "../brain/form.ts";
import { STYLES } from "../brain/styles.ts";
import { engine } from "../engine/engine.ts";
import type { Dj, Spot } from "../engine/engine.ts";
import type { Song, TrackId } from "../types.ts";
import { app } from "./app.ts";
import { shelf } from "./shelf.ts";
import type { Prefs } from "./shelf.ts";

/** The energy curve is made for a set of this many seconds. */
const SET = 3600;
/** Songs change hands where a phrase of this many bars begins. */
const PHRASE = 4;
/** A style in the pool stands for a song that can still be written. */
const STYLE = "style:";
/** After this many songs a style may come back. */
const MEMORY = 8;

const styles = (): SetSong[] => Object.entries(STYLES).map(([id, { bpm, feel }]) => ({ id: STYLE + id, bpm: (bpm[0] + bpm[1]) / 2, key: 0, energy: feel.energy }));

class Live {
  /** Goes on to the next song by itself. */
  auto = false;
  /** The song that comes next, as it was saved. */
  next: Song | null = null;
  blend: Blending | null = null;
  /** The blend begins with the next phrase. */
  waiting = false;
  /** Bars since this song took over. */
  bars = 0;
  /** Moved into the key of the song that plays, and ready to sound. */
  private spot: Spot | null = null;
  /** The song and key that the next one was made ready for. */
  private fits = "";
  private asked = 0;
  private played: string[] = [];
  /** Seconds that the set has been playing. */
  private seconds = 0;

  constructor() {
    engine.dj = this.turn;
    app.on("leave", () => this.reset());
    app.on("song", () => { if (this.next && !this.blend && this.fits !== this.key) void this.cue(this.next); });
    // Not the "play" of the app: that also comes when the sounds are there and the first bar is not yet.
    engine.on("state", () => { if (!engine.active) this.reset(); });
  }

  get plan(): NonNullable<Prefs["set"]> {
    return shelf.prefs.set ?? { arc: "waves", every: 64, from: "both" };
  }

  setPlan(part: Partial<NonNullable<Prefs["set"]>>) {
    shelf.setPrefs({ set: { ...this.plan, ...part } });
    if (part.every === undefined && !this.blend && !this.waiting) this.another();
    this.tell();
  }

  /** How far the set is, from 0 to 1. */
  get at() {
    return Math.min(1, this.seconds / SET);
  }

  get ready() {
    return this.spot !== null;
  }

  private tell() {
    app.tell("set");
  }

  private reset() {
    this.blend = null;
    this.waiting = false;
    this.bars = 0;
    this.tell();
  }

  /** Changes whenever the next song has to be moved into another key. */
  private get key() {
    return `${app.song.id} ${app.song.root} ${app.song.scale}`;
  }

  // ---- the next song

  /** Lets the set pick: a saved song or a new one, whatever suits the energy and the tempo. */
  another() {
    const { arc, from } = this.plan, now = setSong(app.song);
    const saved = shelf.list.map((k) => k.song).filter((s) => s.id !== app.song.id && s.id !== this.next?.id);
    const skip = [...this.played, STYLE + app.song.style, STYLE + this.next?.style];
    const pick = (pool: SetSong[]) => pickNext(pool, now, energyAt(arc, this.at), skip);
    const fresh = saved.map(setSong).filter((s) => !this.played.includes(s.id));
    const best = (from === "saved" && saved.length ? pick(saved.map(setSong)) : pick([...(from === "both" ? fresh : []), ...styles()])) as SetSong;
    const song = saved.find((s) => s.id === best.id);
    void this.cue(song ?? this.write({ style: best.id.slice(STYLE.length) }));
  }

  write(wish: Wish): Song {
    return remake(null, anySeed(), { length: app.taste.length, ...wish });
  }

  /** Puts a song next. */
  async cue(song: Song) {
    const id = ++this.asked;
    this.next = song;
    this.spot = null;
    // A blend was made for the song that leaves its place here.
    this.blend = null;
    this.fits = this.key;
    this.tell();
    try {
      const spot = await engine.ready(inKeyWith(song, app.song), firstPeak(song.sections));
      if (id !== this.asked) return;
      this.spot = spot;
    } catch (e) {
      if (id !== this.asked) return;
      this.next = null;
      this.waiting = false;
      app.say(`${song.name} can't play: ${(e as Error).message}`, { bad: true });
    }
    this.tell();
  }

  // ---- the way there

  /** Starts to blend, or lets the plan finish what hands have begun. Call it from a tap. */
  mix() {
    if (!this.next) this.another();
    app.start();
    if (this.blend) this.blend.run();
    else this.waiting = true;
    this.tell();
  }

  /** The next song takes over on the next bar line. */
  take() {
    this.begin();
    if (this.blend) this.blend.taking = true;
    this.tell();
  }

  /** Back to the first song alone. */
  back() {
    this.blend = null;
    this.waiting = false;
    this.tell();
  }

  /** Gives a part to one of the two songs, by hand. */
  give(id: TrackId, to: Owner) {
    this.begin();
    this.blend?.give(id, to);
    this.tell();
  }

  private begin(planned = false) {
    if (this.blend || !this.spot || !engine.playing) return;
    this.waiting = false;
    this.blend = new Blending(setSong(app.song), setSong(this.spot.loaded.song));
    if (planned) this.blend.run();
  }

  setAuto(on: boolean) {
    this.auto = on;
    if (on) {
      app.start();
      if (!this.next) this.another();
    }
    this.tell();
  }

  /** Bars until the set goes on by itself. */
  get left() {
    return Math.max(0, this.plan.every - this.bars);
  }

  /** Asked by the player before every bar. */
  private turn: Dj = (last) => {
    this.bars++;
    this.seconds += 240 / app.song.bpm;
    const phrase = (last.bar + 1) % PHRASE === 0 || !last.next;
    // The end of a song is made for this, so it does not have to wait for its turn.
    const due = this.auto && (!this.left || app.song.sections[last.section]?.kind === "outro");
    if (!this.blend && phrase && this.spot && (this.waiting || due)) {
      this.begin(true);
    }
    // Drawn after the player is done with this bar.
    setTimeout(() => this.tell());
    const { blend, spot } = this;
    if (!blend || !spot) return null;
    const bar = blend.next();
    if (bar) return { share: { ...spot, ...bar, at: blend.at - 1 } };
    setTimeout(() => this.arrive(spot));
    return { take: spot };
  };

  private arrive({ loaded: { song }, section }: Spot) {
    this.played = [...this.played, app.song.id, STYLE + app.song.style].slice(-2 * MEMORY);
    this.next = this.spot = null;
    app.load(song, section, { heard: true });
    this.another();
  }
}

export const live = new Live();
