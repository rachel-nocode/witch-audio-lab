// The jog wheel. In phase 1 it is a display: a dotted platter that turns with
// the music (33⅓ turns a minute) and carries one glowing marker.
// Phase 2 makes it grabbable for scratching, searching and nudging.
import { FitCanvas } from "./canvas";
import { COLORS, DECK_COLOR, colorsVersion, fade } from "./colors";
import type { Deck } from "./deck";

const RPS = 100 / 3 / 60; // 33⅓ rpm in turns per second

export class JogWheel {
  private fc: FitCanvas;
  private platter: HTMLCanvasElement | null = null;
  private platterKey = "";

  constructor(
    el: HTMLCanvasElement,
    private deck: Deck,
  ) {
    this.fc = new FitCanvas(el);
  }

  /** dotted rings, drawn once per size */
  private buildPlatter(size: number, dpr: number): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d")!;
    const r = size / 2;
    const rings = 9;
    for (let k = 0; k < rings; k++) {
      const rr = r * (0.36 + (0.6 * k) / (rings - 1));
      const dot = Math.max(1, dpr * (k === rings - 1 ? 1.6 : 1.1));
      const count = Math.round((2 * Math.PI * rr) / (dot * 4.2));
      // a few dots on each ring glow a bit brighter, so turning is visible
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const lit = (i + k * 3) % 23 === 0;
        g.fillStyle = lit
          ? fade(COLORS.ink, 0.6)
          : fade(COLORS.grey, 0.3 + 0.1 * (k % 2));
        g.beginPath();
        g.arc(r + Math.cos(a) * rr, r + Math.sin(a) * rr, dot, 0, Math.PI * 2);
        g.fill();
      }
    }
    return c;
  }

  draw(): void {
    const { g, w, h, dpr, version } = this.fc;
    g.clearRect(0, 0, w, h);
    const size = Math.min(w, h);
    const accent = COLORS[DECK_COLOR[this.deck.id]];
    const key = `${version}:${colorsVersion}`;
    if (this.platterKey !== key) {
      this.platter = this.buildPlatter(size, dpr);
      this.platterKey = key;
    }
    const cx = w / 2;
    const cy = h / 2;
    const r = size / 2;
    const angle = this.deck.position() * RPS * Math.PI * 2;
    g.save();
    g.translate(cx, cy);
    g.rotate(angle);
    if (this.platter) g.drawImage(this.platter, -r, -r);
    // the one glowing marker
    const mr = r * 0.96 - 3 * dpr;
    g.shadowColor = accent;
    g.shadowBlur = 14 * dpr;
    g.fillStyle = accent;
    g.beginPath();
    g.arc(0, -mr, 4 * dpr, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // centre hub
    g.fillStyle = COLORS.ground;
    g.beginPath();
    g.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = COLORS.dim;
    g.lineWidth = dpr;
    g.stroke();
    g.fillStyle = this.deck.playing ? accent : COLORS.grey;
    g.font = `700 ${Math.round(r * 0.22)}px Rajdhani, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(this.deck.id, cx, cy + dpr);
  }
}
