// The player: keeps time, asks the conductor for bars and hands every note to Strudel.
import * as dough from "superdough";
import { feelOf } from "../brain/compose.ts";
import { stillAt } from "../brain/form.ts";
import type { Place } from "../brain/performer.ts";
import { STYLES } from "../brain/styles.ts";
import { areReady, loadAll, setBankRate } from "../sound/bank.ts";
import { soundName } from "../sound/names.ts";
import { TRACKS, isOpen, trackIndex } from "../types.ts";
import type { Tick } from "@repo/suite/link";
import type { Hit, Layer, Note, Song, TrackId } from "../types.ts";
import { VOICES } from "../brain/voices.ts";
import ClockWorker from "./clock.worker.ts?worker&inline";
import type { Owners } from "../brain/blend.ts";
import type { TwistFx } from "@repo/suite/twists";
import { DESK_FX, pieceOf, twistsOf } from "../brain/twists.ts";
import { vary } from "../brain/vary.ts";
import type { Vary } from "../brain/vary.ts";
import { actsOf, cuesOf, follow, gainsOf, guestPlace, heardIn, holding, load, needsOf, placeAt, planBar, planShared, sectionStart } from "./conductor.ts";
import type { BarPlan, Item, Loaded, Playing } from "./conductor.ts";
import { Desk } from "./desk.ts";
import { aimFor } from "./loudness.ts";
import type { PerfFx } from "./console-types.ts";
import type { Play } from "./touches.ts";
import { LONG, eventsIn, teach } from "./strudel.ts";
import type { Ev } from "./strudel.ts";
import { gate, registerVoices, silence } from "./voices.ts";

interface Bar extends BarPlan {
  start: number;
  dur: number;
  place: Place;
  loaded: Loaded;
  /** Another song that shares this bar. */
  shared?: Shared & { place: Place };
  /** Its notes as a finger on a picture has changed them. */
  varied?: { how: Vary; list: Item[] };
  /** The same with the moves that are kept in the song. */
  heard?: Item[];
}

/** A song that comes in while another one still plays. */
export interface Shared extends Spot {
  owner: Owners;
  bpm: number;
  /** Bars since it came in, and bars until it is alone. Zero when that is open. */
  at: number;
  left: number;
}

/** Asked before every bar: who shares it, or which song takes over there. */
export type Dj = (last: Place) => { share: Shared } | { take: Spot } | null;

/** A note as it is heard, for the pictures and the code view. */
export interface Seen {
  t: number;
  dur: number;
  track: TrackId;
  ev: Ev;
}

export interface Where {
  song: Song;
  place: Place;
  /** 0..1 through the bar. */
  at: number;
  /** Bars since play was pressed, as a smooth number. */
  count: number;
  line: string;
  bpm: number;
}

type Events = {
  state: () => void;
  song: (song: Song) => void;
  error: (e: Error) => void;
  loading: (busy: boolean) => void;
  end: () => void;
  /** A stretch of time has been filled with notes. Others that play along fill it as well. */
  tick: (tick: Tick) => void;
};

/** A section of a song that can be played from there. */
export interface Spot {
  loaded: Loaded;
  section: number;
}

/** The sounds that it takes to start there. */
const needsAt = ({ loaded, section }: Spot) => needsOf(loaded, sectionStart(loaded.song, section));

/** Voices at once before the oldest give way. */
export const POLYPHONY = 72;

/** A silent engine still costs battery, so it sleeps after this many milliseconds. */
const SLEEP = 9000;

/** Stereo width per track. Kick and bass stay in the middle. */
const WIDE: Record<TrackId, number> = { kick: 0, clap: 0.28, hats: 0.42, perc: 0.34, bass: 0, keys: 0.4, lead: 0.3, air: 0.3 };

/** Overtones that make the low parts audible on a phone's own speaker. */
const SPEAK: Partial<Record<TrackId, number>> = { kick: 0.8, bass: 1.25 };

/** Sends a song's mixer settings to a desk, to take effect at an audio time. */
export function applyMix(desk: Desk, song: Song, at = 0) {
  applyFaders(desk, song, at);
  applyRooms(desk, song, at);
}

function applyFaders(desk: Desk, song: Song, at: number, ids: readonly TrackId[] = TRACKS) {
  const { list, change } = twistsOf(song);
  for (const id of ids) {
    const t = song.tracks[id];
    // A twist may turn around what came before it, so its part has to listen from the start.
    if (change > 0 || list.some(({ part }) => part === id)) desk.later(at, { type: "listen", i: trackIndex(id) });
    desk.later(at, { type: "stem", i: trackIndex(id), gain: 10 ** (t.level / 20), pan: t.pan, on: isOpen(song, id), wide: WIDE[id], speak: SPEAK[id] ?? 0 });
  }
}

/** What all parts share: the halls and the end of the chain. */
function applyRooms(desk: Desk, song: Song, at: number) {
  const feel = feelOf(STYLES[song.style], song.macros);
  const { space } = song;
  desk.later(at, { type: "room", tank: 0, seconds: space.room, tone: Math.min(9000, space.tone * 1.25), shimmer: 0 });
  desk.later(at, { type: "room", tank: 1, seconds: space.hall, tone: space.tone, shimmer: space.shimmer });
  desk.later(at, { type: "master", drive: 0.08 + feel.grit * 0.4 + feel.energy * 0.16, glue: 0.3 + feel.energy * 0.4, tilt: (song.macros.mood - 0.5) * 0.5 });
}

/** Plays one event through Strudel's engine. */
export function fire(track: TrackId, ev: Ev, t: number, barSeconds: number, cps: number, cycle: number) {
  const value: Record<string, unknown> = { ...ev.value, orbit: trackIndex(track) + 1, part: ev.part };
  if (value.rise) {
    // A riser swells for as many bars as it is long, whatever the tempo.
    const seconds = Number(value.rise) * barSeconds * 0.97;
    Object.assign(value, { attack: seconds, bpattack: seconds, bpsustain: 1, bpdecay: 0.01 });
    delete value.rise;
  }
  gate(soundName(value));
  return dough.superdough(value, t, ev.len * barSeconds, cps, cycle + ev.at);
}

/** Ends the notes that a track holds at a time, from one of its layers on. Their echoes ring on. The ones that end within `lasting` seconds do so by themselves. */
export function letGo(track: TrackId, at: number, { part = 0, lasting = 0.05, fade = 0.4 } = {}, seen: Seen[] = []) {
  for (const n of seen) if (n.track === track && (n.ev.part ?? 0) >= part && n.t < at && n.t + n.dur > at + lasting) n.dur = at - n.t;
  return silence(fade, { orbit: trackIndex(track) + 1, part, at, lasting });
}

class Engine {
  ac: AudioContext | null = null;
  desk: Desk | null = null;
  loaded: Loaded | null = null;
  playing = false;
  /** Repeat the current section instead of moving on. */
  hold = false;
  /** Strudel's engine is busy making a file. The live sound has to wait. */
  lent = false;
  /** Someone else plays through the desk too, so the sound stays open while the song stands still. */
  guest = false;
  /** Tracks and names of sounds that a plugin plays by itself for now. The song leaves them out. */
  covered = new Set<string>();
  /** Leads from one song to the next in a live set. */
  dj: Dj | null = null;
  /** Notes on their way to the ears, newest last. */
  readonly seen: Seen[] = [];
  private readonly listeners: { [K in keyof Events]: Set<Events[K]> } = { state: new Set(), song: new Set(), error: new Set(), loading: new Set(), end: new Set(), tick: new Set() };
  private bars: Bar[] = [];
  /** Everything before this moment has been handed to the audio engine. */
  private cursor = 0;
  private count = 0;
  private jumpTo: number | null = null;
  /** The section to start from, while a song and its sounds are still on their way. */
  private coming: number | null = null;
  private swap: Spot | null = null;
  /** When the song that plays took over. Its mix counts from there. */
  private since = 0;
  /** Bars that let go of long notes from before, once all of those are on their way. */
  private ends: Bar[] = [];
  private clock: Worker | null = null;
  private booting: Promise<void> | null = null;
  private edit = 0;
  /** The newest version of the song. Its mix may be ahead of the code that is still being run. */
  private latest: Song | null = null;
  private filterNow: Partial<Record<TrackId, number>> = {};
  private restarted: Partial<Record<TrackId, number>> = {};
  private retry: Partial<Record<TrackId, number>> = {};
  volume = 0.9;
  private sleep = 0;
  /** What a finger on a picture does right now. */
  private finger: Play = {};

  on<K extends keyof Events>(name: K, fn: Events[K]) {
    this.listeners[name].add(fn);
    return () => this.listeners[name].delete(fn);
  }

  private tell<K extends keyof Events>(name: K, ...args: Parameters<Events[K]>) {
    for (const fn of this.listeners[name]) (fn as (...a: Parameters<Events[K]>) => void)(...args);
  }

  /** Gets the sounds of a song ready, so the first tap on play is answered at once. */
  async warm(song: Song) {
    const id = ++this.edit;
    try {
      await this.boot();
      const loaded = await load(song);
      if (id !== this.edit) return;
      this.loaded = loaded;
      this.applyMix(song);
      await loadAll(needsOf(loaded, 0));
    } catch (e) {
      if (id === this.edit) this.tell("error", e as Error);
    }
  }

  boot(): Promise<void> {
    return (this.booting ??= this.start().catch((e) => {
      this.booting = null;
      throw e;
    }));
  }

  private async start() {
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    // Without this an iPhone's silent switch mutes the page.
    if (session) session.type = "playback";
    const ac = new AudioContext({ latencyHint: "playback" });
    this.ac = ac;
    setBankRate(ac.sampleRate);
    dough.setAudioContext(ac);
    const [desk] = await Promise.all([Desk.create(ac, { auto: true, trim: 1 }), dough.initAudio({ maxPolyphony: POLYPHONY })]);
    this.desk = desk;
    dough.setSuperdoughAudioController(desk);
    teach(dough);
    registerVoices();
    this.clock = new ClockWorker();
    this.clock.onmessage = () => this.pump();
    ac.onstatechange = () => this.tell("state");
    // A phone call or another app can take the sound away. Coming back or touching the screen gets it back.
    const revive = () => { if (this.playing && ac.state !== "running") void ac.resume(); };
    // Fingers count as a wish for sound when they lift, a mouse when it presses.
    for (const touch of ["pointerdown", "pointerup"]) document.addEventListener(touch, revive);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) revive(); });
    if (this.loaded) applyMix(desk, this.loaded.song);
  }

  get song() {
    return this.swap?.loaded.song ?? this.loaded?.song ?? null;
  }

  /** True from the tap on play, also while the sounds are still on their way. */
  get active() {
    return this.playing || this.coming !== null;
  }

  /** Puts a new song on. While playing it takes over on the next bar line. From silence it can begin at any `bar` of the section. */
  async play(song: Song, section: number, bar = 0) {
    if (this.lent) return this.tell("error", new Error("A file is being made. Play works again when it is ready."));
    const id = ++this.edit;
    this.coming = section;
    this.tell("loading", true);
    try {
      // Phones only allow sound from inside a tap, so this comes before anything that waits.
      const booting = this.boot();
      void this.ac?.resume();
      await booting;
      const loaded = await load(song), from = () => this.coming ?? section;
      await this.prepare(id, loaded, () => sectionStart(song, from()) + bar);
      if (id !== this.edit) return;
      const spot = { loaded, section: from() };
      this.arrived();
      if (this.playing) {
        this.swap = spot;
      } else {
        this.loaded = loaded;
        applyMix(this.desk as Desk, song);
        this.begin(spot.section, bar);
      }
    } catch (e) {
      if (id !== this.edit) return;
      this.arrived();
      this.tell("error", e as Error);
    }
  }

  /** Gets a section of another song ready, so that it can join at any time. */
  async ready(song: Song, section: number): Promise<Spot> {
    await this.boot();
    const loaded = await load(song), from = sectionStart(song, section);
    await loadAll(Array.from({ length: song.sections[section].bars }, (_, i) => needsOf(loaded, from + i)).flat());
    return { loaded, section };
  }

  /** The mixer of the song that plays, or of both while two share it. Rooms belong to the one with more parts. */
  private applyMix(song: Song, at = 0) {
    const { desk } = this, shared = this.bars[this.bars.length - 1]?.shared;
    if (!desk) return;
    if (!shared) return applyMix(desk, song, at);
    const guests = TRACKS.filter((id) => shared.owner[id] === "to"), other = shared.loaded.song;
    applyFaders(desk, song, at, TRACKS.filter((id) => !guests.includes(id)));
    applyFaders(desk, other, at, guests);
    applyRooms(desk, guests.length * 2 > TRACKS.length ? other : song, at);
  }

  /** Waits for the sounds of a bar. Which bar that is can change while they are made: another section is picked, or the music goes on. */
  private async prepare(id: number, loaded: Loaded, cycle: () => number) {
    let at: number;
    do {
      at = cycle();
      await loadAll(needsOf(loaded, at));
    } while (id === this.edit && at !== cycle());
  }

  private arrived() {
    this.coming = null;
    this.tell("loading", false);
  }

  private begin(section: number, bar: number) {
    const ac = this.ac as AudioContext;
    void ac.resume();
    const loaded = this.loaded as Loaded;
    this.playing = true;
    this.count = 0;
    this.swap = null;
    this.jumpTo = null;
    this.ends = [];
    this.since = 0;
    this.filterNow = {};
    this.seen.length = 0;
    // Echoes and plans of what was stopped a moment ago end here.
    this.desk?.send({ type: "panic" });
    this.desk?.send({ type: "master", volume: this.volume });
    // It may rest on the picture already.
    this.touch(this.finger);
    const start = ac.currentTime + 0.12;
    this.cursor = start;
    this.bars = [this.makeBar(loaded, placeAt(loaded.song, section, true, bar), start)];
    this.clock?.postMessage(25);
    this.pump();
    this.tell("state");
  }

  stop() {
    if (!this.active) return;
    this.edit++;
    if (this.coming !== null) this.arrived();
    if (!this.playing) return;
    this.playing = false;
    this.clock?.postMessage(0);
    this.desk?.send({ type: "master", volume: 0 });
    silence(0.06);
    setTimeout(() => {
      if (this.playing) return;
      this.desk?.send({ type: "panic" });
      if (this.guest) this.wake();
    }, 160);
    if (this.swap) this.loaded = this.swap.loaded;
    this.swap = null;
    this.bars = [];
    this.tire();
    this.tell("state");
  }

  /** Keeps everything live away from Strudel's engine while a file is made with it. */
  lend(on: boolean) {
    if (on) this.stop();
    this.lent = on;
  }

  /** Puts the live sound to sleep, unless a recording still needs it. */
  async rest() {
    if (!this.playing && !this.desk?.onChunk && this.ac?.state === "running") await this.ac.suspend();
  }

  /** Opens the sound without the song. Phones allow that only from inside a tap. */
  wake() {
    if (this.playing || this.lent) return;
    void this.ac?.resume();
    this.desk?.send({ type: "master", volume: this.volume });
    this.tire();
  }

  /** Goes to sleep in a while, if nothing happens until then. */
  tire() {
    clearTimeout(this.sleep);
    this.sleep = window.setTimeout(() => { if (!this.guest) void this.rest(); }, SLEEP);
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.playing) this.desk?.send({ type: "master", volume: v });
  }

  /** Goes to a section on the next bar line. */
  jump(section: number) {
    if (this.coming !== null) this.coming = section;
    else if (this.swap) this.swap.section = section;
    else if (this.playing) this.jumpTo = section;
    if (this.next) void loadAll(needsAt(this.next));
  }

  get nextSection() {
    return this.jumpTo;
  }

  /** Where the next bar line leads, if that is another song or another section. */
  private get next(): Spot | null {
    const { swap, jumpTo, loaded } = this;
    return swap ?? (jumpTo !== null && loaded ? { loaded, section: Math.min(jumpTo, loaded.song.sections.length - 1) } : null);
  }

  /** Takes over an edited version of the same song without missing a beat. */
  async update(song: Song) {
    if (this.coming !== null) return this.play(song, this.coming);
    const id = ++this.edit;
    this.latest = song;
    try {
      const { parts } = await load(song);
      if (this.ac) await this.prepare(id, { song, parts }, () => this.bars[this.bars.length - 1]?.place.cycle ?? 0);
      if (id !== this.edit) return;
      // A fader may have moved in the meantime.
      const loaded = { song: this.latest, parts };
      const moved = (section: number, was: Song) => stillAt(was.sections, loaded.song.sections, section);
      if (this.swap) this.swap = { loaded, section: moved(this.swap.section, this.swap.loaded.song) };
      else {
        if (this.jumpTo !== null && this.loaded) this.jumpTo = moved(this.jumpTo, this.loaded.song);
        this.applyMix(loaded.song, this.since);
        this.loaded = loaded;
        if (this.playing) this.replan(loaded);
      }
      this.tell("song", loaded.song);
    } catch (e) {
      // A newer version may have mended it already.
      if (id === this.edit) this.tell("error", e as Error);
    }
  }

  /** Mixer moves skip the code entirely, so faders feel instant. */
  mix(song: Song) {
    if (this.coming !== null) return void this.play(song, this.coming);
    this.latest = song;
    if (this.swap) this.swap.loaded = { ...this.swap.loaded, song };
    else {
      if (this.loaded) this.loaded = { ...this.loaded, song };
      this.applyMix(song, this.since);
    }
  }

  /** What a layer plays on its first step when it is all alone, with its sounds ready. */
  private async single(song: Song, id: TrackId, layer: Layer): Promise<Ev[]> {
    const alone: Song = { ...song, extra: undefined, tracks: { ...song.tracks, [id]: { ...song.tracks[id], layers: [layer], code: undefined } } };
    for (const other of TRACKS) if (other !== id) alone.tracks[other] = { ...alone.tracks[other], layers: [], code: undefined };
    const loaded = await load(alone);
    await loadAll(needsOf(loaded, 0));
    return loaded.parts[id].flatMap((p) => eventsIn(p, 0, song.bpm / 240)).filter((ev) => ev.at < 1 / 32).map((ev) => ({ ...ev, len: Math.min(ev.len, 1) }));
  }

  /** Gets a drum ready to be played by hand, with nothing left to wait for: right away, or `at` a time of the audio clock. Call it from a tap, because it opens the sound. */
  async drum(song: Song, id: TrackId, layer: Layer): Promise<(v: number, at?: number) => void> {
    const booting = this.boot();
    void this.ac?.resume();
    await booting;
    const evs = await this.single(song, id, { ...layer, on: true, steps: 16, hits: [{ s: 0, v: 1 }] }), dur = 240 / song.bpm;
    return (v, at = 0) => {
      if (this.lent) return;
      this.wake();
      const now = (this.ac as AudioContext).currentTime + 0.004;
      for (const ev of evs) fire(id, { ...ev, value: { ...ev.value, gain: Number(ev.value.gain ?? 1) * v } }, Math.max(at, now), dur, 1 / dur, 0).catch((e: Error) => this.tell("error", e));
    };
  }

  /** Plays one note of a layer right away, so an edit can be heard while it is made. */
  async audition(song: Song, id: TrackId, layer: Layer, what?: Hit | Note) {
    // While the song plays, the edit is heard in its place soon enough.
    if ((this.playing && what) || this.lent) return;
    try {
      const booting = this.boot();
      void this.ac?.resume();
      await booting;
      const hits = what && !("p" in what) ? [{ ...what, s: 0 }] : [{ s: 0, v: 0.85 }];
      const notes = [{ d: 4, p: 0, v: 0.8, ...(what && "p" in what ? what : {}), s: 0 }];
      const play = VOICES[layer.voice].play, one: Layer = { ...layer, on: true, steps: 16, hits: play === "hit" ? hits : [], notes: play === "note" || play === "chord" ? notes : [] };
      const evs = await this.single(song, id, one);
      if (this.lent) return;
      const ac = this.ac as AudioContext, dur = 240 / song.bpm;
      if (!this.playing) this.desk?.send({ type: "master", volume: this.volume });
      this.tire();
      silence(0.05, { orbit: trackIndex(id) + 1 });
      for (const ev of evs) await fire(id, ev, ac.currentTime + 0.03, dur, 1 / dur, 0);
    } catch (e) {
      this.tell("error", e as Error);
    }
  }

  /** Takes an edit into the bar that is being handed over, which is always the last one. */
  private replan(loaded: Loaded) {
    const last = this.bars.length - 1, bar = this.bars[last], dur = bar.shared ? bar.dur : 240 / loaded.song.bpm;
    // Sections may have come or gone before this one.
    const { sections } = loaded.song, section = stillAt(bar.loaded.song.sections, sections, bar.place.section);
    const place = { ...bar.place, section, next: sections[this.hold || bar.shared ? section : section + 1] };
    // The point in the bar that the notes have got to stays where it is, and time bends around it.
    const start = this.cursor - ((this.cursor - bar.start) / bar.dur) * dur;
    const plan = this.plan(loaded, place, bar.shared, bar.playing, bar.playing);
    this.bars[last] = { ...plan, start, dur, place, loaded, shared: bar.shared };
    this.cue(this.bars[last]);
    this.lookAhead(loaded, place);
    // The same code always gives the same pattern. A different one means that it was edited, switched on or switched off.
    const same = (a: Playing[TrackId], b: Playing[TrackId]) => a.length === b.length && a.every((p, i) => p === b[i]);
    for (const id of TRACKS) if (!same(bar.playing[id], plan.playing[id])) this.restart(id);
  }

  /** A long note would hide an edit until it ends. So it stops, and what the track holds now starts from where it is. */
  private restart(id: TrackId) {
    clearTimeout(this.retry[id]);
    const wait = 320 - (performance.now() - (this.restarted[id] ?? 0));
    if (wait > 0) {
      // While a slider moves, a few times per second is enough.
      this.retry[id] = window.setTimeout(() => this.restart(id), wait);
      return;
    }
    const { ac } = this, bar = this.bars[this.bars.length - 1];
    if (!ac || !this.playing) return;
    const at = Math.max(this.cursor, ac.currentTime + 0.01);
    const long = holding(bar.playing[id], bar.place.cycle, (this.cursor - bar.start) / bar.dur, 1 / bar.dur);
    if (letGo(id, at, { lasting: LONG * bar.dur, fade: 0.12 }, this.seen) || long.length) this.restarted[id] = performance.now();
    for (const ev of long) this.send(id, { ...ev, value: { ...ev.value, attack: Math.min(0.08, Number(ev.value.attack ?? 0.08)) } }, at, bar);
  }

  /** `was` and `then` are what played before, for each of the songs that follows right on from there. */
  private plan(loaded: Loaded, place: Place, shared?: Bar["shared"], was?: Playing, then?: Playing): BarPlan {
    const plan = planBar(loaded, place, was);
    return shared ? planShared(plan, planBar(shared.loaded, shared.place, then), shared.owner, this.bars[this.bars.length - 1].playing) : plan;
  }

  private makeBar(loaded: Loaded, place: Place, start: number, was?: Playing, shared?: Bar["shared"]): Bar {
    const before = this.bars[this.bars.length - 1], goesOn = !!shared && before?.shared?.loaded === shared.loaded && shared.place.cycle === before.shared.place.cycle + 1;
    const bar: Bar = { ...this.plan(loaded, place, shared, was, goesOn ? before.playing : undefined), start, dur: 240 / (shared?.bpm ?? loaded.song.bpm), place, loaded, shared };
    for (const id of TRACKS) {
      const value = bar.filters[id];
      if (Math.abs((this.filterNow[id] ?? 0.5) - value) < 0.004) continue;
      this.filterNow[id] = value;
      this.desk?.later(start, { type: "filter", i: trackIndex(id), value, glide: place.fresh ? 0.01 : bar.dur * 0.3 });
    }
    this.desk?.later(start, { type: "master", aim: this.aim(bar) });
    this.desk?.later(start, { type: "grid", from: start, frames: ((this.ac as AudioContext).sampleRate * bar.dur) / 16 });
    this.cue(bar);
    this.lookAhead(loaded, place);
    return bar;
  }

  /** Tells the desk about the twists and the recorded hands of a bar. */
  private cue(bar: Bar) {
    this.desk?.later(bar.start, { type: "cues", list: cuesOf(bar, bar.start, bar.dur) });
    this.desk?.later(bar.start, { type: "acts", list: actsOf(bar, bar.start, bar.dur) });
  }

  /** How loud a bar should be. While two songs share it, it moves from one to the other with the parts. */
  private aim({ loaded: { song }, place, shared }: Bar) {
    const own = aimFor(song, song.sections[place.section]);
    if (!shared) return own;
    const other = shared.loaded.song, share = TRACKS.filter((id) => shared.owner[id] === "to").length / TRACKS.length;
    return own + (aimFor(other, other.sections[shared.section]) - own) * share;
  }

  /** Hand-written code can bring a new sound in any bar, so the two after this one are looked at in time. */
  private lookAhead(loaded: Loaded, place: Place) {
    const next = this.after(loaded.song, place);
    for (const { cycle } of [next, this.after(loaded.song, next)]) void loadAll(needsOf(loaded, cycle));
  }

  /** The bar after this one. After the last one the song starts again. */
  private after(song: Song, place: Place, hold = this.hold): Place {
    return follow(song, place, hold) ?? placeAt(song, 0, false);
  }

  private planNext() {
    const last = this.bars[this.bars.length - 1], start = last.start + last.dur;
    // Hand-written code can need sounds that are not there yet. Then the music goes on for another bar.
    const wanted = this.next, ready = wanted && areReady(needsAt(wanted)) ? wanted : null;
    // A song that was put on by hand comes before the live set.
    const turn = (this.coming === null && !this.swap && this.dj?.(last.place)) || null, take = turn && "take" in turn ? turn.take : null;
    const next = take ?? ready, swap = take ?? (ready && this.swap), share = turn && "share" in turn ? turn.share : null;
    const loaded = next?.loaded ?? (this.loaded as Loaded), { song } = loaded;
    const place = next ? placeAt(song, next.section, false) : this.after(song, last.place, this.hold || !!share);
    if (next) this.swap = this.jumpTo = null;
    if (swap) {
      this.loaded = loaded;
      // An edit of the song before that is still on its way comes too late.
      if (take) this.edit++;
    }
    const shared = share ? { ...share, place: guestPlace(share.loaded.song, share.section, share.at, share.left) } : undefined;
    const jumps = swap || place.cycle !== last.place.cycle + 1, bar = this.makeBar(loaded, place, start, jumps ? undefined : last.playing, shared);
    this.count++;
    this.bars.push(bar);
    if (swap || shared || last.shared) {
      this.since = start;
      this.applyMix(song, start);
    }
    if (swap) this.tell("song", song);
    this.ends.push(bar);
    if (this.bars.length > 5) this.bars.shift();
    // Told one bar early, so that another song can be ready to take over.
    if (!shared && !follow(song, place, this.hold)) this.tell("end");
  }

  private pump() {
    const ac = this.ac;
    if (!ac || !this.playing) return;
    const horizon = ac.currentTime + (document.hidden ? 1.6 : 0.2);
    for (;;) {
      const last = this.bars[this.bars.length - 1];
      if (last.start + last.dur > horizon) break;
      this.planNext();
    }
    if (horizon <= this.cursor) return;
    for (const bar of this.bars) {
      if (bar.start > horizon || bar.start + bar.dur * 1.1 < this.cursor) continue;
      for (const { track, ev } of this.notes(bar)) {
        const t = bar.start + ev.at * bar.dur;
        if (t < this.cursor - 1e-9 || t >= horizon) continue;
        // After a stall, notes that are only a little late still play. Older ones are dropped.
        if (t < ac.currentTime + 0.004) {
          if (ac.currentTime - t < 0.06) this.send(track, ev, ac.currentTime + 0.006, bar);
          continue;
        }
        this.send(track, ev, t, bar);
      }
    }
    const from = this.cursor, near = this.bars.filter((b) => b.start < horizon && b.start + b.dur > from);
    this.tell("tick", { from, to: horizon, swing: near[0]?.loaded.song.swing ?? 0, bars: near.map(({ start, dur, place }) => ({ start, dur, cycle: place.cycle })) });
    this.cursor = horizon;
    // All notes from before are on their way by now.
    for (const { start, over } of this.ends.splice(0)) for (const [id, part] of over) letGo(id, start, { part }, this.seen);
  }

  /** The notes of a bar, the way that a finger on a picture wants them. */
  private notes(bar: Bar): Item[] {
    const { touch, lean, vary: how } = this.finger, { cycle } = bar.place, { swing } = bar.loaded.song;
    if (!how) return touch || lean ? bar.list : (bar.heard ??= heardIn(bar, cycle, swing));
    if (bar.varied?.how !== how) bar.varied = { how, list: vary(bar.list, how, cycle, swing) };
    return bar.varied.list;
  }

  private send(track: TrackId, ev: Ev, t: number, bar: Bar) {
    if (!this.covered.has(track) && !this.covered.has(soundName(ev.value))) fire(track, ev, t, bar.dur, 1 / bar.dur, bar.place.cycle).catch((e: Error) => this.tell("error", e));
    this.seen.push({ t, dur: ev.len * bar.dur, track, ev });
    if (this.seen.length > 600) this.seen.splice(0, 200);
  }

  /** The audio time that reaches the ears right now. */
  get heardAt() {
    const ac = this.ac;
    if (!ac) return 0;
    return ac.currentTime - Math.min(0.3, ac.outputLatency || ac.baseLatency || 0);
  }

  where(): Where | null {
    if (!this.playing) return null;
    const t = this.heardAt;
    const i = this.bars.findIndex((b) => t < b.start + b.dur);
    const bar = this.bars[i] ?? this.bars[this.bars.length - 1];
    if (!bar) return null;
    const at = Math.max(0, Math.min(1, (t - bar.start) / bar.dur));
    return { song: bar.loaded.song, place: bar.place, at, count: this.count - (this.bars.length - 1 - this.bars.indexOf(bar)) + at, line: bar.line, bpm: 240 / bar.dur };
  }

  /** Where a hand that plays right now can be found again: the section, and sixteenths since its start. Notes are handed over a little before they sound. */
  moment(notes = false): { song: string; section: string; at: number } | null {
    const t = notes ? this.cursor : this.ac?.currentTime ?? 0, bar = this.playing ? this.bars.findLast((b) => b.start <= t) : undefined;
    if (!bar) return null;
    const { song } = bar.loaded, { section, bar: inSection } = bar.place;
    return { song: song.id, section: song.sections[section].id, at: (inSection + Math.min(1, (t - bar.start) / bar.dur)) * 16 };
  }

  /** Seconds per sixteenth, for effects that follow the beat. */
  get sixteenth() {
    return (this.bars[this.bars.length - 1]?.dur ?? 240 / (this.song?.bpm ?? 120)) / 16;
  }

  perf(fx: PerfFx, on: boolean, sixteenths = 2) {
    this.desk?.send({ type: "perf", fx, on, frames: (this.ac?.sampleRate ?? 48000) * this.sixteenth * sixteenths });
  }

  /** Gets every part ready for twists by hand. */
  listen() {
    for (const id of TRACKS) this.desk?.send({ type: "listen", i: trackIndex(id) });
  }

  /** The next sixteenth, on the audio clock and counted from the start of the song, which starts over at its end. Null while nothing plays. */
  nextStep(): { at: number; step: number; section: number } | null {
    const { ac } = this, soon = (ac?.currentTime ?? 0) + 0.005;
    const bar = this.bars.find((b) => b.start + b.dur > soon) ?? this.bars[this.bars.length - 1];
    if (!this.playing || !bar) return null;
    const n = Math.max(0, Math.ceil(((soon - bar.start) / bar.dur) * 16));
    return { at: bar.start + (n * bar.dur) / 16, step: bar.place.cycle * 16 + n, section: bar.place.section };
  }

  /** Twists parts by hand between two audio times. The same twist again changes its end or its size. */
  twist(ids: TrackId[], fx: TwistFx, size: number, at: number, to = Infinity) {
    for (const id of ids) this.desk?.later(at, { type: "hold", i: trackIndex(id), fx: DESK_FX[fx], piece: pieceOf(fx, size) * this.sixteenth, to });
  }

  /** The filter pad. Without `held` nobody is on it. */
  xy(x: number, y: number, held: boolean) {
    this.desk?.send({ type: "xy", x, y, held });
  }

  /** A finger plays a picture. An empty play lets go. */
  touch(play: Play) {
    const { finger: was, playing } = this, gains = gainsOf(play);
    this.finger = play;
    if (!playing) return;
    if (play.touch || was.touch) this.desk?.send({ type: "touch", fx: null, ...play.touch });
    if (gains || gainsOf(was)) this.desk?.send({ type: "lean", gains });
  }

  get levels() {
    return this.playing ? this.desk?.levels ?? null : null;
  }
}

export const engine = new Engine();
