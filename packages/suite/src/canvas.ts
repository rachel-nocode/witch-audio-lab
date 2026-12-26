// Drawing on a canvas that is as sharp as the screen.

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
