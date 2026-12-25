// Two views of a deck's track:
// - Overview: the whole song, click or drag to jump.
// - Zoom: a few seconds around the playhead, scrolling past a fixed centre line.
import { FitCanvas } from "./canvas";
import { COLORS, DECK_COLOR, between, colorsVersion, fade } from "./colors";
import type { Deck } from "./deck";

const LEVELS = 10;
let BRIGHT: string[] = [];
let DIM: string[] = [];
let paletteVersion = -1;
/** Lows in the main color of the song's look, mids in its light one, highs in white. */
function palettes(): void {
  if (paletteVersion === colorsVersion) return;
  paletteVersion = colorsVersion;
  const { main, light, ink } = COLORS;
  [BRIGHT, DIM] = [1, 0.35].map((alpha) =>
    Array.from({ length: LEVELS }, (_, i) => {
      const t = (i / (LEVELS - 1)) * 2;
      return t < 1
        ? between(main, light, t, alpha)
        : between(light, ink, t - 1, alpha);
    }),
  ) as [string[], string[]];
}

function level(tone: number): number {
  return Math.min(LEVELS - 1, Math.max(0, Math.round(tone * (LEVELS - 1))));
}

/** Draw mirrored bars, batched by colour so each frame is only a few fills. */
function drawBars(
  g: CanvasRenderingContext2D,
  bars: { x: number; w: number; p: number; lv: number }[],
  mid: number,
  half: number,
  palette: string[],
): void {
  const paths = palette.map(() => new Path2D());
  for (const b of bars) {
    const hgt = Math.max(1, Math.pow(b.p, 0.8) * half);
    paths[b.lv]!.rect(b.x, mid - hgt, b.w, hgt * 2);
  }
  paths.forEach((p, i) => {
    g.fillStyle = palette[i]!;
    g.fill(p);
  });
}

export class OverviewView {
  private fc: FitCanvas;
  private cache: HTMLCanvasElement | null = null;
  private cacheKey = "";
  private dragging = false;

  constructor(
    el: HTMLCanvasElement,
    private deck: Deck,
  ) {
    this.fc = new FitCanvas(el);
    el.addEventListener("pointerdown", (e) => {
      if (!this.deck.track?.duration) return;
      this.dragging = true;
      el.setPointerCapture(e.pointerId);
      this.seekTo(e);
    });
    el.addEventListener("pointermove", (e) => this.dragging && this.seekTo(e));
    const stop = () => (this.dragging = false);
    el.addEventListener("pointerup", stop);
    el.addEventListener("pointercancel", stop);
  }

  private seekTo(e: PointerEvent): void {
    const r = this.fc.el.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    this.deck.seek(f * this.deck.duration);
  }

  private renderCache(): void {
    const a = this.deck.track?.analysis;
    const { w, h } = this.fc;
    const key = `${this.fc.version}:${colorsVersion}:${a ? a.peak.length : 0}:${this.deck.track?.name}`;
    if (key === this.cacheKey) return;
    palettes();
    this.cacheKey = key;
    if (!a) {
      this.cache = null;
      return;
    }
    const make = (palette: string[]) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d")!;
      const bars = [];
      const per = a.peak.length / w;
      for (let x = 0; x < w; x++) {
        const c0 = Math.floor(x * per);
        const c1 = Math.max(c0 + 1, Math.floor((x + 1) * per));
        let p = 0;
        let t = 0;
        for (let i = c0; i < c1 && i < a.peak.length; i++) {
          if (a.peak[i]! > p) p = a.peak[i]!;
          t += a.tone[i]!;
        }
        bars.push({ x, w: 1, p, lv: level(t / (c1 - c0)) });
      }
      drawBars(g, bars, h / 2, h / 2 - 1, palette);
      return c;
    };
    // two copies: dim (not yet played) and bright (played)
    const dim = make(DIM);
    const bright = make(BRIGHT);
    const both = document.createElement("canvas");
    both.width = w;
    both.height = h * 2;
    const g = both.getContext("2d")!;
    g.drawImage(dim, 0, 0);
    g.drawImage(bright, 0, h);
    this.cache = both;
  }

  draw(): void {
    const { g, w, h, dpr } = this.fc;
    g.clearRect(0, 0, w, h);
    const deck = this.deck;
    const dur = deck.duration;
    if (!dur) return;
    this.renderCache();
    const pos = deck.position();
    const px = Math.round((pos / dur) * w);
    if (this.cache) {
      g.drawImage(this.cache, 0, 0, w, h, 0, 0, w, h);
      if (px > 0) g.drawImage(this.cache, 0, h, px, h, 0, 0, px, h);
    }
    // cue point
    const cx = Math.round((deck.cuePoint / dur) * w);
    g.fillStyle = COLORS.hot;
    g.beginPath();
    g.moveTo(cx - 4 * dpr, 0);
    g.lineTo(cx + 4 * dpr, 0);
    g.lineTo(cx, 5 * dpr);
    g.fill();
    // playhead
    g.fillStyle = COLORS.ink;
    g.fillRect(px - dpr, 0, 2 * dpr, h);
  }
}

export class ZoomView {
  private fc: FitCanvas;
  /** seconds shown across the full width */
  span = 8;

  constructor(
    el: HTMLCanvasElement,
    private deck: Deck,
  ) {
    this.fc = new FitCanvas(el);
    el.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey && Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
        e.preventDefault();
        this.zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15);
      },
      { passive: false },
    );
  }

  zoom(factor: number): void {
    this.span = Math.min(32, Math.max(2, this.span * factor));
  }

  draw(): void {
    const { g, w, h, dpr } = this.fc;
    g.clearRect(0, 0, w, h);
    const deck = this.deck;
    const a = deck.track?.analysis;
    palettes();
    const mid = h / 2;
    const cx = Math.floor(w / 2);
    // centre rail
    g.fillStyle = fade(COLORS.ink, 0.06);
    g.fillRect(0, mid, w, 1);
    if (!deck.duration) {
      this.drawPlayhead();
      return;
    }
    const pos = deck.position();
    const step = dpr; // one bar per CSS pixel
    const secPerBar = this.span / (w / step);
    // anchor bars to a fixed time grid so the picture scrolls without shimmer
    const base = Math.floor(pos / secPerBar);
    const frac = pos / secPerBar - base;
    const bars = [];
    if (a) {
      const colDur = a.hop / a.sampleRate;
      const n = Math.ceil(w / step) + 2;
      const half = Math.floor(n / 2);
      for (let k = -1; k < n; k++) {
        const t0 = (base + k - half) * secPerBar;
        if (t0 < 0 || t0 > deck.duration) continue;
        const c0 = Math.floor(t0 / colDur);
        const c1 = Math.max(c0 + 1, Math.floor((t0 + secPerBar) / colDur));
        let p = 0;
        let t = 0;
        for (let i = c0; i < c1 && i < a.peak.length; i++) {
          if (a.peak[i]! > p) p = a.peak[i]!;
          t += a.tone[i]!;
        }
        const x = cx + (k - half - frac) * step;
        bars.push({ x, w: step, p, lv: level(t / (c1 - c0)) });
      }
      // played side dimmer, upcoming side bright
      const played = bars.filter((b) => b.x + b.w <= cx);
      const ahead = bars.filter((b) => b.x + b.w > cx);
      drawBars(g, played, mid, mid - 2 * dpr, DIM);
      drawBars(g, ahead, mid, mid - 2 * dpr, BRIGHT);
    } else {
      g.fillStyle = COLORS.grey;
      g.font = `${11 * dpr}px "Share Tech Mono", ui-monospace, monospace`;
      g.textAlign = "center";
      g.fillText("reading the waveform…", cx, mid - 8 * dpr);
    }
    const toX = (t: number) => cx + ((t - pos) / this.span) * w;
    // beat grid
    const bpm = deck.bpm;
    if (bpm && a) {
      const beat = 60 / bpm;
      const first = deck.firstBeat;
      const kStart = Math.ceil((pos - this.span / 2 - first) / beat);
      const kEnd = Math.floor((pos + this.span / 2 - first) / beat);
      for (let k = Math.max(0, kStart); k <= kEnd; k++) {
        const x = Math.round(toX(first + k * beat));
        const bar = k % 4 === 0;
        g.fillStyle = fade(COLORS.ink, bar ? 0.42 : 0.16);
        g.fillRect(x, 0, dpr, bar ? h : 6 * dpr);
        if (!bar) g.fillRect(x, h - 6 * dpr, dpr, 6 * dpr);
      }
    }
    // cue point
    const cue = Math.round(toX(deck.cuePoint));
    if (cue > -10 && cue < w + 10) {
      g.fillStyle = COLORS.hot;
      g.fillRect(cue, 0, dpr, h);
      g.beginPath();
      g.moveTo(cue - 5 * dpr, 0);
      g.lineTo(cue + 6 * dpr, 0);
      g.lineTo(cue + 0.5 * dpr, 7 * dpr);
      g.fill();
    }
    this.drawPlayhead();
  }

  private drawPlayhead(): void {
    const { g, w, h, dpr } = this.fc;
    const cx = Math.floor(w / 2);
    g.save();
    g.shadowColor = COLORS[DECK_COLOR[this.deck.id]];
    g.shadowBlur = 8 * dpr;
    g.fillStyle = COLORS.ink;
    g.fillRect(cx - dpr, 0, 2 * dpr, h);
    g.restore();
  }
}
