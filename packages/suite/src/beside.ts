// A finished track beside the open song. It follows the tempo and the beat of the song, parts of
// the song can step aside for it, and a loop of it can stay in the song. For plugins that play files.
import { countedFor, lag, nextBar, songBeat } from "./beat.ts";
import type { Grid } from "./beat.ts";
import type { Bar, Link, Part, Tick } from "./link.ts";
import { keepSound } from "./sounds.ts";

/** How far a track is turned down in the mixer of the DAW. The song needs room beside something finished. */
export const BESIDE_SONG = 0.4;

/** What of the song can step aside. */
const GROUPS = {
  drums: ["kick", "clap", "hats", "perc"],
  bass: ["bass"],
  music: ["keys", "lead", "air"],
} as const satisfies Record<string, Part[]>;
type Group = keyof typeof GROUPS;

interface Kept {
  /** The plugin's own name for this loop. */
  id: string;
  sounds: string[];
}

export interface Loop {
  id: string;
  /** The song it was made for. When another one is open by now, nothing is kept. */
  song: string;
  name: string;
  /** Whole bars at the tempo of the song, one channel. */
  data: Float32Array<ArrayBuffer>;
  bars: number;
}

export interface Options {
  /** The plugin, as in its address. */
  from: string;
  /** Whether the track itself still plays the kept loop. The loop waits that long, so nobody hears it twice. */
  waits(kept: Kept): boolean;
  /** Something has changed that the page shows. */
  tell(): void;
}

export class BesideSong {
  /** The loop that stays in the song. */
  kept: Kept | null = null;
  /** The song has it by now, so when it is gone, somebody took it out. */
  private seen = false;
  private aside = new Set<Group>();
  private bars: Bar[] = [];
  private covered = "";
  private buttons: { group: Group; el: HTMLButtonElement }[] = [];

  constructor(private link: Link, private options: Options) {
    try {
      const last = JSON.parse(localStorage.getItem(this.store) ?? "null") as Kept | null;
      // An earlier version kept it in another shape.
      if (last?.id && last.sounds.every((s) => link.song.sounds.includes(s))) this.kept = last;
    } catch { /* nothing readable there */ }
  }

  private get store() { return `${this.options.from}:kept`; }
  get now(): number { return this.link.ac.currentTime; }

  /** The tempo right now. In a live set it travels from one song to the next. */
  get bpm(): number {
    const { now } = this, bar = this.bars.find((b) => now >= b.start && now < b.start + b.dur);
    return bar ? 240 / bar.dur : this.link.song.bpm;
  }
  /** Where the song is, in beats. Null while it stands still. */
  get beat(): number | null { return this.link.playing ? songBeat(this.bars, this.now) : null; }
  /** When the next bar of the song begins. Null while it stands still. */
  get nextBar(): number | null { return this.link.playing ? nextBar(this.bars, this.now) : null; }

  /** The beats of a track, counted for this song. */
  grid(bpm: number, first: number): Grid { return { bpm: countedFor(bpm, this.bpm), first }; }
  /** How many beats a place in the track lies behind the song right now. */
  behind(grid: Grid, pos: number): number {
    const { beat } = this;
    return beat === null ? 0 : lag(grid, pos, beat);
  }

  tick({ bars }: Tick): void {
    this.bars = [...this.bars.filter((b) => !bars.some((x) => x.start === b.start)), ...bars].slice(-6);
  }

  /** The song has changed, or started, or stopped. */
  changed(): void {
    if (!this.link.playing) this.bars = [];
    if (this.kept) {
      if (this.kept.sounds.every((s) => this.link.song.sounds.includes(s))) this.seen = true;
      // One step back in the DAW took it out, or another song is open.
      else if (this.seen) this.kept = null;
    }
    this.cover();
  }

  /** Tells the DAW what to leave out. Call it when the track starts or stops. */
  cover(): void {
    const loop = this.kept?.sounds ?? [], wait = !!this.kept && this.options.waits(this.kept);
    // The loop is percussion of the song, so that part has to stay open for it.
    const parts = [...this.aside].flatMap((g): readonly Part[] => GROUPS[g]).filter((part) => part !== "perc" || wait || !loop.length);
    const all = wait ? [...parts, ...loop] : parts;
    if (all.join() === this.covered) return;
    this.covered = all.join();
    this.link.cover(all);
  }

  /** Puts a loop into the open song, as percussion, one sound for each bar. */
  async keep({ id, song, name, data, bars }: Loop): Promise<void> {
    if (this.link.song.id !== song) return;
    const rate = this.link.ac.sampleRate, size = Math.floor(data.length / bars), edge = Math.round(rate * 0.003);
    const peak = data.reduce((most, x) => Math.max(most, Math.abs(x)), 0) || 1;
    const sounds: string[] = [];
    for (let bar = 0; bar < bars; bar++) {
      // Short fades, so that nothing clicks where the bars meet.
      const one = data.slice(bar * size, (bar + 1) * size).map((x, i) => (x / peak) * Math.min(1, i / edge, (size - 1 - i) / edge));
      sounds.push(await keepSound({ name: bars > 1 ? `${name} ${bar + 1}` : name, from: this.options.from, rate, data: one }));
    }
    if (this.link.song.id !== song) return;
    this.kept = { id, sounds };
    this.seen = false;
    try { localStorage.setItem(this.store, JSON.stringify(this.kept)); } catch { /* the button only forgets it */ }
    this.cover();
    this.link.give(sounds.map((sound, bar) => ({ part: "perc", sound, steps: bars * 16, hits: [{ s: bar * 16, v: 1 }] })));
  }

  takeOut(): void {
    this.kept = null;
    this.link.give([{ part: "perc", sound: "", steps: 16, hits: [] }]);
    this.cover();
  }

  /** The row of buttons for the parts of the song. */
  addButtons(host: HTMLElement): void {
    this.buttons = (Object.keys(GROUPS) as Group[]).map((group) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "btn";
      el.textContent = group;
      el.addEventListener("click", () => {
        if (!this.aside.delete(group)) this.aside.add(group);
        this.cover();
        this.options.tell();
      });
      host.append(el);
      return { group, el };
    });
  }
  drawButtons(): void {
    for (const { group, el } of this.buttons) el.setAttribute("aria-pressed", String(!this.aside.has(group)));
  }
}
