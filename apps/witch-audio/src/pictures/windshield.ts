// The windshield: one live picture that fills the stage. Every section of a song has its own,
// so the view changes with the music. The readings of ui/hud.ts float on top of it.
import { app } from "../app/app.ts";
import { Dice } from "../brain/dice.ts";
import { NAME } from "../name.ts";
import { rgb, trackColors } from "../ui/palettes.ts";
import type { Palette, Rgb } from "../ui/palettes.ts";
import { songLine } from "../ui/words.ts";
import { TRACKS } from "../types.ts";
import type { Song } from "../types.ts";
import { feed } from "./feed.ts";
import { PADS } from "./pads.ts";
import type { Pad } from "./pads.ts";
import { PANELS } from "./panels.ts";
import type { Colors, Finger, Panel, Spot, Spots } from "./scene.ts";
import { Pen } from "./pen.ts";
import type { Rect } from "./pen.ts";
import { viewsOf } from "./views.ts";

/** Seconds that a new picture takes to wipe over the one before. */
const WIPE = 0.6;
const SCENERY = PANELS.filter((p) => p.bleed);
/** The share of the picture at its top and foot where a control has reached its end. */
const EDGE = 0.06;
/** Where the caption of a film ends. The apps that show it put their own words and buttons below. */
const FOOT = 0.8;
/** Pixels at the top of a film that those apps cover as well, how large the caption is written there, and its height. */
const HEAD = 40, LARGE = 1.2, TAPE = 44;

const ease = (x: number) => 1 - (1 - x) ** 3;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

const colorsOf = (p: Palette): Colors => {
  const parts = trackColors(p);
  return { ground: rgb(p.ground), ink: rgb(p.ink), deep: rgb(p.deep), main: rgb(p.main), light: rgb(p.light), dim: rgb(p.dim), grey: rgb(p.grey), hot: rgb(p.hot), warm: rgb(p.warm), part: TRACKS.map((id) => parts[id]) };
};

/** A picture that is up, with what it remembers from moment to moment. */
type Live = { panel: Panel; draw: ReturnType<Panel["make"]> };

export class Windshield {
  /** Clear glass: the picture alone, without the readings. */
  bare = false;
  /** The part of the stage that the readings leave free, in stage pixels. */
  room: Rect | null = null;
  /** While a film is made, the size to draw at. The stage itself is out of sight then. */
  private film: { w: number; h: number; dpr: number } | null = null;
  /** The free room is too low to read an instrument in it, so scenery takes its place. */
  low = false;
  /** Where each part can be seen right now, in stage pixels. */
  spots: Spots = [];
  /** Height of the tape at the top. It has touches of its own. */
  top = 0;
  /** Where the picture is played, in stage pixels. While somebody plays it, it stays. */
  readonly finger: Finger = { x: 0, y: 0, u: 0.5, v: 0.5, on: 0, held: false, step: 0, play: {} };
  /** Picked by hand. It stays until another song comes on. */
  private picked: Panel | null = null;
  private pen: Pen | null = null;
  private live: Live | null = null;
  /** The picture on its way out, and how far the change has come. */
  private old: Live | null = null;
  private change = 1;
  private views: Panel[] = [];
  private scenery: Panel[] = [];
  private dealt = "";
  private song = "";
  private section = 0;
  /** The free room as it is drawn. It glides when the real one jumps. */
  private inner: Rect | null = null;
  private colors = colorsOf(app.palette);
  private sharp = 1;
  private slow = 0;
  private skip = false;

  constructor(readonly canvas: HTMLCanvasElement, private readonly onTurn: () => void) {
    this.pen = this.start();
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.pen = null; });
    canvas.addEventListener("webglcontextrestored", () => { this.pen = this.start(); });
    void document.fonts?.ready.then(() => this.pen?.clearAtlas());
    app.on("look", () => { this.colors = colorsOf(app.palette); });
  }

  private start() {
    try {
      return new Pen(this.canvas);
    } catch (e) {
      console.warn(e);
      return null;
    }
  }

  get works() {
    return this.pen !== null;
  }

  get panel(): Panel | null {
    return this.live?.panel ?? null;
  }

  /** What a finger on this picture does. */
  get pad(): Pad | null {
    return this.live && PADS[this.live.panel.id];
  }

  /** Whether the layout has a place for the picture. Next to the notes or the code a short phone has none. */
  get shown() {
    return this.canvas.clientHeight > 0;
  }

  /** Nothing floats on top right now. */
  private get clean() {
    return this.bare || this.film !== null;
  }

  /** Draws at another size than the stage, signed and without readings, until it is told `null`. */
  shoot(film: Windshield["film"]) {
    this.film = film;
    // The room jumps to its new size instead of gliding there.
    this.inner = null;
  }

  /** The pictures that can be read in the room there is. */
  private get fitting() {
    return this.low && !this.clean ? SCENERY : PANELS;
  }

  /** Gives every section its picture. The very first one is the pressure map. */
  private deal(song: Song) {
    const shape = [song.id, song.genre, ...song.sections.map((s) => s.kind)].join();
    if (shape === this.dealt) return;
    this.dealt = shape;
    this.views = viewsOf(song, PANELS);
    this.scenery = viewsOf(song, SCENERY);
    if (song.id === this.song) return;
    if (!this.song) this.views[feed.sectionIndex] = PANELS[0];
    this.song = song.id;
    this.section = feed.sectionIndex;
    this.picked = null;
  }

  /** The picture that belongs here now. */
  private wanted(calm: boolean): Panel {
    if (this.live && this.finger.held) return this.live.panel;
    this.deal(feed.song);
    if (!calm) this.section = feed.sectionIndex;
    const own = this.picked ?? this.views[this.section] ?? PANELS[0];
    return this.fitting.includes(own) ? own : this.scenery[this.section] ?? SCENERY[0];
  }

  private turn(panel: Panel) {
    if (this.live?.panel === panel) return;
    this.old = this.live;
    this.change = this.old ? 0 : 1;
    this.live = { panel, draw: panel.make(new Dice(feed.song.seed, panel.id)) };
    this.finger.on = 0;
    this.onTurn();
  }

  /** Takes the readings off the glass, or puts them back. */
  clear(bare = !this.bare) {
    this.bare = bare;
    this.onTurn();
  }

  /** Shows the next or the previous picture that fits. */
  flip(by: number) {
    const all = this.fitting, at = all.indexOf(this.panel ?? all[0]);
    this.pick(all[(at + by + all.length) % all.length]);
  }

  /** Brings up a certain picture. It stays until another song comes on. */
  pick(panel: Panel) {
    this.picked = panel;
    this.turn(panel);
  }

  frame(ms: number, signed = false) {
    const { pen, canvas, film } = this, { w, h, dpr } = film ?? { w: canvas.clientWidth, h: canvas.clientHeight, dpr: Math.min(3, devicePixelRatio || 1) };
    if (!pen || w < 40 || h < 40) return;
    const { calm } = app;
    // Half the pictures are enough when a phone struggles or the viewer wants calm.
    this.skip = !signed && !film && !this.skip && (this.sharp < 0.6 || calm);
    if (this.skip) return;
    this.turn(this.wanted(calm));
    pen.resize(w, h, Math.max(1, dpr * this.sharp));
    pen.glow = calm ? 0.45 : 0.95;
    pen.grain = calm ? 0.05 : 0.1;
    this.tune();
    this.settle(w, h);
    this.change = Math.min(1, this.change + feed.dt / WIPE);
    if (this.change >= 1) this.old = null;
    const cut = ease(this.change) * h;
    if (this.old) this.paint(pen, this.old, w, h, { x: 0, y: cut, w, h: h - cut });
    if (this.live) this.spots = this.paint(pen, this.live, w, h, { x: 0, y: 0, w, h: cut });
    this.point(pen, w, h);
    if (this.old) pen.box(0, cut - 1.5, w, 2, this.colors.hot, 1 - this.change * 0.6);
    if (film) this.sign(pen, w, h * FOOT, LARGE, 20, w - 42);
    else if (signed) this.sign(pen, w, h);
    pen.show(this.colors.ground, ms / 1000);
  }

  /** Lets the drawing glide into the room that is free. */
  private settle(w: number, h: number) {
    const all = this.film ? { x: 0, y: HEAD, w, h: h * FOOT - TAPE * LARGE - HEAD } : { x: 0, y: 0, w, h };
    const goal = this.clean || !this.room ? all : this.room, now = (this.inner ??= { ...goal }), k = 1 - Math.exp(-feed.dt * 11);
    for (const key of ["x", "y", "w", "h"] as const) {
      const d = goal[key] - now[key];
      now[key] = Math.abs(d) < 0.4 ? goal[key] : now[key] + d * k;
    }
  }

  /** Where a picture is drawn. Scenery has the whole stage, an instrument the room that is free. */
  private areaOf({ bleed }: Panel, w: number, h: number): Rect {
    const inner = this.inner ?? { x: 0, y: 0, w, h }, edge = this.clean ? 14 : 6;
    return bleed ? { x: 0, y: 0, w, h } : { x: inner.x + edge, y: inner.y + edge, w: inner.w - edge * 2, h: inner.h - edge * 2 };
  }

  /** Puts the finger on a place of the stage. */
  touch(x: number, y: number) {
    const { finger, live, pad } = this;
    if (!live) return;
    const all = this.areaOf(live.panel, this.canvas.clientWidth, this.canvas.clientHeight);
    // Scenery goes on behind the tape, where no finger can get.
    const top = live.panel.bleed && !this.bare ? this.top : 0, area = { ...all, y: all.y + top, h: Math.max(1, all.h - top) };
    Object.assign(finger, { x, y });
    if (pad?.round) {
      const dx = x - area.x - area.w / 2, dy = y - area.y - area.h / 2;
      finger.u = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1;
      finger.v = clamp(Math.hypot(dx, dy) / (Math.min(area.w, area.h) * 0.41));
      return;
    }
    finger.u = clamp((x - area.x) / area.w);
    finger.v = clamp(1 - (y - area.y) / area.h);
    // Nobody can hit the very edge, so an amount is all or nothing a little before it.
    if (!pad?.exact) finger.v = clamp((finger.v - EDGE) / (1 - EDGE * 2));
  }

  /** Marks the place of the finger with the frame that locks on to things, and two thin lines that a hand cannot cover. */
  private point(pen: Pen, w: number, h: number) {
    const { finger, colors: { hot, ink } } = this, { x, y, on } = finger, size = 17 + 9 * (1 - on), arm = 7;
    finger.on += ((finger.held ? 1 : 0) - finger.on) * (1 - Math.exp(-feed.dt * (finger.held ? 16 : 6)));
    if (finger.on < 0.004) finger.on = 0;
    pen.open({ x: 0, y: 0, w, h });
    if (!on) return;
    pen.line(0, y, w, y, 1, ink, on * 0.3);
    pen.line(x, 0, x, h, 1, ink, on * 0.3);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pen.line(x + sx * (size - arm), y + sy * size, x + sx * size, y + sy * size, 2, hot, on);
      pen.line(x + sx * size, y + sy * (size - arm), x + sx * size, y + sy * size, 2, hot, on);
    }
  }

  /** Draws one picture and says where on the stage its parts are. */
  private paint(pen: Pen, { panel, draw }: Live, w: number, h: number, clip: Rect): Spots {
    const inner = this.inner as Rect, area = this.areaOf(panel, w, h), finger = { ...this.finger, x: this.finger.x - area.x, y: this.finger.y - area.y, on: panel === this.panel ? this.finger.on : 0 };
    if (clip.h < 1 || area.w < 10 || area.h < 10) return [];
    pen.open(area, 1, clip);
    const spots = draw({ pen, w: area.w, h: area.h, c: this.colors, u: Math.max(8, Math.min(13, Math.min(area.w * 0.045, area.h * 0.075))), room: panel.bleed ? inner : { x: 0, y: 0, w: area.w, h: area.h }, bare: this.clean, finger });
    return spots ? spots.map((s): Spot | undefined => s && [s[0] + area.x, s[1] + area.y]) : [];
  }

  /** Gives up some sharpness when the phone cannot keep up. */
  private tune() {
    this.slow += ((feed.dt > 0.03 ? 1 : 0) - this.slow) * 0.02;
    if (this.slow > 0.5 && this.sharp > 0.45) {
      this.sharp *= 0.8;
      this.slow = 0;
    }
  }

  /** The caption of a saved picture or film: the song, and where it was made. It ends at `foot` and is `k` times as large as usual. */
  private sign(pen: Pen, w: number, foot: number, k = 1, left = 14, right = w - 14) {
    const { ground, ink, hot, light } = this.colors, [before, after] = NAME.split("."), size = 17 * k, base = foot - 14 * k;
    pen.box(0, foot - TAPE * k, w, TAPE * k, ground, 0.78);
    const dot = right - pen.text(after, right, base, size, ink, 1, { align: "right", font: "bold" });
    pen.disc(dot - 5 * k, base - size * 0.3, 2.6 * k, hot);
    const room = dot - 18 * k - pen.text(before, dot - 10 * k, base, size, ink, 1, { align: "right", font: "bold" }) - left;
    // A long name gets smaller letters instead of running into the logo.
    const line = (text: string, y: number, high: number, c: Rgb) => pen.text(text, left, foot - y * k, high * k * Math.min(1, room / pen.text(text, left, 0, high * k, c, 0)), c);
    line(app.song.name, 25, 13, ink);
    line(songLine(app.song), 11, 10, light);
  }

  /** The picture as a file, drawn fresh so nothing is missing. */
  async picture(): Promise<Blob | null> {
    this.frame(performance.now(), true);
    return new Promise((done) => this.canvas.toBlob(done, "image/png"));
  }
}
