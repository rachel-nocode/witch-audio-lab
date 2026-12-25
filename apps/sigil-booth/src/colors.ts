// The colors for the canvases. They come from the page, and inside witch.audio
// the page takes them from the look of the song.
import type { DeckId } from "./deck";

export const COLORS = {
  ground: "",
  ink: "",
  dim: "",
  grey: "",
  main: "",
  light: "",
  hot: "",
  warm: "",
};
/** The CSS variable with the color of each deck. */
export const DECK_COLOR: Record<DeckId, "warm" | "light"> = {
  A: "warm",
  B: "light",
};

/** Goes up when the colors change, so pictures that were kept are drawn again. */
export let colorsVersion = 0;

export function readColors(): void {
  const css = getComputedStyle(document.documentElement);
  for (const name of Object.keys(COLORS) as (keyof typeof COLORS)[])
    COLORS[name] = css.getPropertyValue(`--${name}`).trim();
  colorsVersion++;
}

const channels = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** A color between two others, `t` from 0 to 1, that lets `alpha` of it through. */
export function between(a: string, b: string, t: number, alpha = 1): string {
  const to = channels(b);
  const c = channels(a).map((v, i) => Math.round(v + (to[i]! - v) * t));
  return `rgba(${c.join()},${alpha})`;
}
export const fade = (color: string, alpha: number): string =>
  between(color, color, 0, alpha);
