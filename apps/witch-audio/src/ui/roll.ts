// The note editor: drum steps, a piano roll that only offers notes of the key, and a row for
// strengths. One finger does it all: tap, paint, stretch and move.
import { app } from "../app/app.ts";
import { SCALES, pitchName, stepToMidi } from "../brain/theory.ts";
import { VOICES } from "../brain/voices.ts";
import { engine } from "../engine/engine.ts";
import type { Hit, Layer, Note, TrackId } from "../types.ts";
import { feed } from "../pictures/feed.ts";
import { clamp, drag, h } from "./dom.ts";
import type { Drag } from "./dom.ts";
import { css, mix, rgb, trackColors } from "./palettes.ts";
import type { Rgb } from "./palettes.ts";

const GUTTER = 34, LANE = 38, PITCHES = 15;

type Act =
  | { kind: "paint"; add: boolean; last: number }
  | { kind: "power"; at: number; hit: Hit; from: number }
  | { kind: "lane" }
  | { kind: "stretch"; note: Note; from: number }
  | { kind: "move"; note: Note; s: number; p: number }
  | null;

export class Roll {
  readonly canvas = h("canvas", { class: "roll", role: "img", "aria-label": "Note editor. Tap to add or remove, drag to paint, stretch or move." });
  /** Bar on show when the loop is longer than one. */
  page = 0;
  /** Lowest scale step on show. */
  low = 0;
  layer = "";
  private act: Act = null;
  /** The layer while a finger changes it. It goes back into the song at every step. */
  private work: Layer | null = null;
  private timer = 0;
  private lastLen = 2;
  private drawn = "";
  private w = 0;
  private h = 0;

  constructor(private readonly onEdit: () => void) {
    drag(this.canvas, { start: (d) => this.start(d), move: (d) => this.move(d), end: (d, tapped) => this.end(d, tapped) });
  }

  private get track(): TrackId { return app.track; }
  private get layers(): Layer[] { return app.song.tracks[this.track].layers; }
  get current(): Layer | undefined { return this.layers.find((l) => l.id === this.layer) ?? this.layers[0]; }

  /** hits, notes, a chord rhythm, or nothing to draw on. */
  get mode(): "hit" | "note" | "chord" | "bed" {
    return this.current ? VOICES[this.current.voice].play : "bed";
  }

  private get rows(): Layer[] {
    return this.mode === "hit" ? this.layers.filter((l) => VOICES[l.voice].play === "hit") : this.current ? [this.current] : [];
  }

  get pages() {
    return Math.max(1, Math.ceil(Math.max(...this.rows.map((l) => l.steps), 16) / 16));
  }

  private get cols() {
    const steps = Math.max(...this.rows.map((l) => l.steps), 1);
    return steps < 16 ? steps : 16;
  }

  private get rowH() {
    return this.mode === "note" ? 14 : this.mode === "chord" ? 46 : this.rows.length > 3 ? 32 : 42;
  }

  private get gridH() {
    return this.rowH * (this.mode === "note" ? PITCHES : this.rows.length);
  }

  private get stepW() { return (this.w - GUTTER) / this.cols; }

  /** Moves the piano roll so the notes are in view. */
  center() {
    const l = this.current;
    this.page = Math.min(this.page, this.pages - 1);
    if (!l || this.mode !== "note") return;
    const ps = l.notes.map((n) => n.p);
    if (!ps.length) this.low = -2;
    else if (Math.min(...ps) < this.low || Math.max(...ps) >= this.low + PITCHES || !this.drawn) this.low = Math.round((Math.min(...ps) + Math.max(...ps)) / 2) - Math.floor(PITCHES / 2);
  }

  scroll(by: number) {
    this.low = clamp(this.low + by, -14, 28);
    this.draw();
  }

  // ---- touching

  private spot(d: Drag) {
    const x = d.x * this.w - GUTTER, y = d.y * this.h;
    return { s: Math.floor(x / this.stepW) + this.page * 16, x, y, row: Math.floor(y / this.rowH), lane: y > this.gridH, p: this.low + PITCHES - 1 - Math.floor(y / this.rowH) };
  }

  /** Puts the changed layer into the song. The part is locked, because it is now handmade. */
  private commit(layer: Layer) {
    const t = app.song.tracks[this.track];
    app.editTrack(this.track, { layers: t.layers.map((l) => (l.id === layer.id ? layer : l)), lock: true }, { tag: `notes-${layer.id}-${this.gesture}` });
    this.onEdit();
    this.draw();
  }

  private gesture = 0;

  private start(d: Drag): boolean | void {
    const at = this.spot(d);
    const layer = this.mode === "hit" ? this.rows[clamp(at.row, 0, this.rows.length - 1)] : this.current;
    if (!layer || this.mode === "bed") return false;
    this.gesture++;
    if (this.mode === "hit" && !at.lane && layer.id !== this.layer) {
      this.layer = layer.id;
      this.onEdit();
    }
    this.act = null;
    if (at.x < 0) return;
    this.work = layer;
    if (at.lane) {
      this.work = this.current ?? layer;
      this.act = { kind: "lane" };
      this.power(d);
      return;
    }
    const s = at.s % layer.steps;
    if (this.mode === "hit") {
      const hit = layer.hits.find((x) => x.s === s);
      this.act = hit ? { kind: "power", at: at.s, hit, from: hit.v } : { kind: "paint", add: true, last: at.s };
      if (!hit) this.paint(s, true);
      else {
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.roll(hit), 430);
      }
      return;
    }
    const p = this.mode === "chord" ? 0 : at.p;
    const note = layer.notes.find((n) => (this.mode === "chord" || n.p === p) && s >= n.s && s < n.s + n.d);
    if (note) {
      const tail = (note.s + note.d - this.page * 16) * this.stepW - at.x;
      this.act = tail < Math.min(16, note.d * this.stepW * 0.45) ? { kind: "stretch", note, from: note.d } : { kind: "move", note, s: note.s, p: note.p };
      return;
    }
    if (s >= layer.steps) return;
    const room = Math.min(...layer.notes.filter((n) => n.s > s && (this.mode === "chord" || n.p === p)).map((n) => n.s), layer.steps) - s;
    const made: Note = { s, d: Math.min(this.lastLen, room), p, v: s % 4 === 0 ? 0.85 : 0.7 };
    this.commit((this.work = { ...layer, notes: [...layer.notes, made].sort((a, b) => a.s - b.s) }));
    this.act = { kind: "stretch", note: made, from: 1 };
    this.hear(made);
  }

  private hear(what: Note | Hit) {
    if (this.work) void engine.audition(app.song, this.track, this.work, what);
  }

  private paint(s: number, add: boolean) {
    const layer = this.work;
    if (!layer) return;
    const has = layer.hits.some((x) => x.s === s);
    if (has === add) return;
    const made: Hit = { s, v: s % 4 === 0 ? 0.9 : 0.7 };
    this.work = { ...layer, hits: add ? [...layer.hits, made].sort((a, b) => a.s - b.s) : layer.hits.filter((x) => x.s !== s) };
    this.commit(this.work);
    if (add) this.hear(made);
  }

  /** Resting on a hit turns it into a quick run, and back. */
  private roll(hit: Hit) {
    const layer = this.work;
    if (!layer || this.act?.kind !== "power") return;
    const next = ({ 1: 2, 2: 3, 3: 4, 4: 1 } as Record<number, number>)[hit.r ?? 1] ?? 1;
    const made = { ...hit, r: next === 1 ? undefined : next };
    this.commit((this.work = { ...layer, hits: layer.hits.map((x) => (x.s === hit.s ? made : x)) }));
    this.act = null;
    navigator.vibrate?.(12);
    this.hear(made);
  }

  private power(d: Drag) {
    const layer = this.work;
    if (!layer) return;
    const at = this.spot(d), s = at.s % layer.steps, v = clamp(1 - (at.y - this.gridH - 4) / (LANE - 6), 0.05, 1);
    const set = <T extends { s: number; v: number }>(list: T[]) => list.map((n) => (n.s === s ? { ...n, v: Math.round(v * 20) / 20 } : n));
    this.commit((this.work = { ...layer, hits: set(layer.hits), notes: set(layer.notes) }));
  }

  private move(d: Drag) {
    const { act, work: layer } = this;
    if (!act || !layer) return;
    const at = this.spot(d);
    if (Math.hypot(d.dx, d.dy) > 7) clearTimeout(this.timer);
    if (act.kind === "lane") this.power(d);
    else if (act.kind === "paint") {
      // A quick finger jumps over steps, so everything on its way is painted too.
      const to = clamp(at.s, this.page * 16, this.page * 16 + this.cols - 1);
      while (act.last !== to) {
        act.last += Math.sign(to - act.last);
        this.paint(act.last % layer.steps, act.add);
      }
    } else if (act.kind === "power") {
      if (Math.abs(d.dx) > this.stepW * 0.7 && Math.abs(d.dx) > Math.abs(d.dy)) {
        // Sliding sideways from a hit wipes hits away.
        this.act = { kind: "paint", add: false, last: act.at };
        this.paint(act.hit.s, false);
      } else if (Math.abs(d.dy) > 7) {
        const v = clamp(Math.round((act.from - d.dy / 90) * 20) / 20, 0.05, 1);
        this.commit((this.work = { ...layer, hits: layer.hits.map((x) => (x.s === act.hit.s ? { ...x, v } : x)) }));
      }
    } else if (act.kind === "stretch") {
      const to = clamp(Math.round((at.x / this.stepW + this.page * 16 - act.note.s) * 1) || 1, 1, layer.steps - act.note.s);
      if (to !== act.note.d && Math.abs(d.dx) > 5) this.swap(act, { ...act.note, d: to });
    } else if (act.kind === "move" && Math.hypot(d.dx, d.dy) > 7) {
      const s = clamp(act.s + Math.round(d.dx / this.stepW), 0, layer.steps - 1), p = this.mode === "chord" ? 0 : act.p - Math.round(d.dy / this.rowH);
      if (s !== act.note.s || p !== act.note.p) {
        const loud = p !== act.note.p;
        this.swap(act, { ...act.note, s, p, d: Math.min(act.note.d, layer.steps - s) });
        if (loud) this.hear(act.note);
      }
    }
  }

  private swap(act: { note: Note }, note: Note) {
    const layer = this.work as Layer;
    this.work = { ...layer, notes: layer.notes.map((n) => (n === act.note ? note : n)) };
    act.note = note;
    this.commit(this.work);
  }

  private end(_: Drag, tapped: boolean) {
    clearTimeout(this.timer);
    const { act, work: layer } = this;
    if (tapped && layer && act) {
      if (act.kind === "power") this.paint(act.hit.s, false);
      if (act.kind === "move") this.commit({ ...layer, notes: layer.notes.filter((n) => n !== act.note) });
    }
    if (act?.kind === "stretch") {
      this.lastLen = act.note.d;
      this.tidy(act.note);
    }
    this.act = null;
    this.work = null;
  }

  /** Two notes of the same pitch must not overlap, so the older one gives way. */
  private tidy(note: Note) {
    const layer = this.work as Layer;
    const same = (n: Note) => n !== note && (this.mode === "chord" || n.p === note.p) && n.s < note.s + note.d && n.s + n.d > note.s;
    if (!layer.notes.some(same)) return;
    this.commit({ ...layer, notes: layer.notes.flatMap((n) => (!same(n) ? [n] : n.s < note.s ? [{ ...n, d: note.s - n.s }] : [])) });
  }

  // ---- drawing

  /** Called with every picture, but only draws when the playhead reaches a new step. */
  frame() {
    const on = feed.playing && this.canvas.offsetParent !== null;
    const key = on ? String(Math.floor(this.playhead())) : "-";
    if (key !== this.drawn) {
      this.drawn = key;
      this.draw();
    }
  }

  private playhead() {
    return (feed.cycle + (feed.bar % 1)) * 16;
  }

  draw() {
    const { canvas } = this, layers = this.rows, cur = this.current;
    const w = canvas.clientWidth;
    if (!w || !cur) return;
    this.w = w;
    const lane = this.mode === "bed" ? 0 : LANE, tall = this.mode === "bed" ? 0 : this.gridH + lane;
    this.h = tall;
    const dpr = Math.min(3, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(tall * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(tall * dpr);
      canvas.style.height = `${tall}px`;
    }
    const g = canvas.getContext("2d");
    if (!g || !tall) return;
    const pal = app.palette, color = trackColors(pal)[this.track], ink = rgb(pal.ink), ground = rgb(pal.ground), grey = rgb(pal.grey), hot = rgb(pal.hot);
    const { stepW, rowH, gridH, cols, page } = this, playing = feed.playing, head = Math.floor(this.playhead());
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, tall);
    g.font = '10px "Share Tech Mono", monospace';
    g.textBaseline = "middle";
    const box = (x: number, y: number, bw: number, bh: number, c: Rgb, a = 1) => { g.fillStyle = css(c, a); g.fillRect(x, y, bw, bh); };
    const label = (text: string, y: number, c: Rgb, a = 1) => { g.fillStyle = css(c, a); g.fillText(text, 2, y, GUTTER - 5); };
    const x0 = (s: number) => GUTTER + s * stepW;

    if (this.mode === "note") {
      const { song } = app, n = SCALES[song.scale].steps.length;
      for (let r = 0; r < PITCHES; r++) {
        const p = this.low + PITCHES - 1 - r, root = ((p % n) + n) % n === 0, midi = stepToMidi(song.root, song.scale, cur.oct, p);
        for (let s = 0; s < cols; s++) box(x0(s) + 0.5, r * rowH + 0.5, stepW - 1, rowH - 1, ink, page * 16 + s >= cur.steps ? 0.015 : root ? 0.13 : s % 8 < 4 ? 0.07 : 0.045);
        label(pitchName(midi, song.root, song.scale), (r + 0.5) * rowH + 0.5, root ? ink : grey);
      }
    } else {
      layers.forEach((l, r) => {
        const mine = l.id === cur.id;
        for (let s = 0; s < cols; s++) box(x0(s) + 1, r * rowH + 1, stepW - 2, rowH - 2, ink, page * 16 + s >= l.steps ? 0.025 : s % 8 < 4 ? 0.1 : 0.06);
        if (this.mode === "hit") {
          const name = VOICES[l.voice].label.toUpperCase().split(" ");
          label(name[0].slice(0, 6), r * rowH + rowH / 2 - (name[1] ? 5.5 : 0), mine ? color : grey);
          if (name[1]) label(name.slice(1).join(" ").slice(0, 6), r * rowH + rowH / 2 + 6, mine ? color : grey);
          if (mine && layers.length > 1) box(GUTTER - 3, r * rowH + 2, 1.5, rowH - 4, color);
        } else label("PLAY", rowH / 2, color);
      });
    }

    const lit = (l: Layer, s: number, d = 1) => playing && head % l.steps >= s && head % l.steps < s + d;
    for (const [r, l] of layers.entries()) {
      for (let c = 0; c < cols; c++) {
        const s = page * 16 + c, ghost = s >= l.steps, hit = l.hits.find((x) => x.s === s % l.steps);
        if (!hit || this.mode !== "hit") continue;
        const top = r * rowH + 2, full = rowH - 4, tallness = Math.max(3, full * hit.v), now = lit(l, hit.s);
        box(x0(c) + 1.5, top, stepW - 3, full, color, ghost ? 0.05 : 0.16);
        box(x0(c) + 1.5, top + full - tallness, stepW - 3, tallness, now ? mix(color, ink, 0.65) : color, ghost ? 0.25 : l.on ? 1 : 0.35);
        for (let k = 1; k < (hit.r ?? 1); k++) box(x0(c) + 1.5 + (k / (hit.r ?? 1)) * (stepW - 3) - 0.75, top, 1.5, full, ground);
      }
      if (this.mode === "hit") continue;
      for (const n of l.notes) {
        const from = Math.max(n.s, page * 16), to = Math.min(n.s + n.d, page * 16 + cols), row = this.mode === "chord" ? 0 : this.low + PITCHES - 1 - n.p;
        if (to <= from || row < 0 || row >= PITCHES) continue;
        const now = lit(l, n.s, n.d);
        box(x0(from - page * 16) + 1, row * rowH + 1, (to - from) * stepW - 2, rowH - 2, now ? mix(color, ink, 0.6) : color, 0.45 + 0.55 * n.v);
        box(x0(to - page * 16) - 3.5, row * rowH + 3, 1.5, rowH - 6, ground, 0.55);
        if (n.a) { g.fillStyle = css(ground); g.fillText(n.a > 0 ? "#" : "b", x0(from - page * 16) + 4, (row + 0.5) * rowH); }
        if (n.g) box(x0(from - page * 16) + 1, row * rowH + 1, 3, rowH - 2, hot);
      }
    }
    if (this.mode === "chord" && !cur.notes.length) { g.fillStyle = css(grey); g.fillText("Held for the whole chord. Tap to play a rhythm.", GUTTER + 8, rowH / 2); }

    box(GUTTER, gridH + 3, w - GUTTER, 1, ink, 0.12);
    label("FORCE", gridH + LANE / 2 + 2, grey);
    for (let c = 0; c < cols; c++) {
      const s = page * 16 + c, on = [...cur.hits, ...cur.notes].filter((n) => n.s === s % cur.steps).reduce((m, n) => Math.max(m, n.v), 0);
      if (!on) continue;
      const tallness = on * (LANE - 8);
      box(x0(c) + 1.5, gridH + LANE - tallness, stepW - 3, tallness, color, s >= cur.steps ? 0.15 : 0.42);
      box(x0(c) + 1.5, gridH + LANE - tallness, stepW - 3, 2, ink, s >= cur.steps ? 0.25 : 0.95);
    }
    if (playing && (this.pages === 1 || Math.floor((head % (this.pages * 16)) / 16) === page || cols < 16)) {
      const c = cols < 16 ? head % cols : head % 16;
      box(x0(c), 0, stepW, tall, ink, 0.12);
    }
  }
}
