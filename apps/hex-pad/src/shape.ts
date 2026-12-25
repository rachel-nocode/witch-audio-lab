// What a twist does, as a picture: how loud the sound is along the way. Pads and lanes both draw it.
import { TWISTS } from "@repo/suite/twists";
import type { TwistFx } from "@repo/suite/twists";

/** A sound that is struck and fades, `x` from 0 to 1. */
const hit = (x: number) => Math.exp(-3.2 * x);

/** Height from 0 to 1 at a sixteenth of a twist that is `d` long. */
export function shapeAt(fx: TwistFx, size: number, at: number, d: number): number {
  const piece = TWISTS[fx].sizes[size]!, x = (at % piece) / piece;
  switch (fx) {
    case "stutter": return hit(x);
    case "reverse": return hit(1 - x);
    case "echo": return hit(x) * 0.72 ** Math.floor(at / piece);
    case "sweep": return 0.16 + 0.42 * (1 + Math.cos(2 * Math.PI * x));
    case "chop": return x < 0.5 ? 0.9 : 0.06;
    case "stop": return Math.max(0.04, 1 - at / Math.min(piece, d));
    // Rough steps along a wave.
    case "crush": return 0.5 + 0.45 * Math.sin((Math.floor(at / (piece / 2)) + 0.5) * piece * 1.1);
    case "gap": return 0.05;
  }
}

/** Fills a box with the picture, as upright bars. */
export function drawShape(g: CanvasRenderingContext2D, fx: TwistFx, size: number, d: number, box: { x: number; y: number; w: number; h: number }): void {
  const { x, y, w, h } = box, wide = w > 90 ? 3 : 2, count = Math.max(1, Math.floor(w / wide));
  g.beginPath();
  for (let i = 0; i < count; i++) {
    const tall = Math.max(1, h * shapeAt(fx, size, ((i + 0.5) / count) * d, d));
    g.rect(x + (i * w) / count, y + h - tall, wide - 1, tall);
  }
  g.fill();
}

/** Fits a canvas to its place on the page and gives it back empty. */
export function fresh(canvas: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number } {
  const { clientWidth: w, clientHeight: h } = canvas, sharp = Math.min(3, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * sharp) || canvas.height !== Math.round(h * sharp)) {
    canvas.width = Math.round(w * sharp);
    canvas.height = Math.round(h * sharp);
  }
  const g = canvas.getContext("2d")!;
  g.setTransform(sharp, 0, 0, sharp, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}
