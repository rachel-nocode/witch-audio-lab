// Colour sets. Each one colours the screens, the pictures and the eight parts.
import type { Genre, TrackId } from "../types.ts";

export type Rgb = readonly [number, number, number];

export interface Palette {
  id: string;
  name: string;
  /** Genres it suits when the song may choose. */
  for: Genre[];
  ground: string;
  ink: string;
  /** Three steps of the cool colour, dark to light. */
  deep: string;
  main: string;
  light: string;
  dim: string;
  grey: string;
  /** The alarm colour: play button, kick, anything switched on. */
  hot: string;
  warm: string;
}

const make = (id: string, name: string, genres: string, colors: string): Palette => {
  const [ground, ink, deep, main, light, dim, grey, hot, warm] = colors.split(" ").map((c) => `#${c}`);
  return { id, name, for: genres.split(" ") as Genre[], ground, ink, deep, main, light, dim, grey, hot, warm };
};

//                                        ground ink    deep   main   light  dim    grey   hot    warm
export const PALETTES: Palette[] = [
  make("ember", "Ember", "techno", "101111 f2f2f0 0a5a72 088aae 4cc9ee 3b3c3c 8e9090 ff4208 f3e3a6"),
  make("halogen", "Halogen", "techno", "12100d f7f0e2 6b4a12 b77d18 ffc247 3f3a32 978d7c ff5a1f bfe0e2"),
  make("reactor", "Reactor", "techno", "0c110f eef6ee 0d5a3c 12935c 5be39a 34403a 869389 ff4d3d e9ef9a"),
  make("furnace", "Furnace", "techno", "130d0d f8ecea 6d1420 b3202c ff6a5c 40302f 998582 ff3b1a ffd1a1"),
  make("orchid", "Orchid", "house", "120e14 f6eff5 5b2a78 9a49bd d99bf4 3f3743 958a99 ff4d7a ffe08a"),
  make("terrace", "Terrace", "house", "11110f f5f2e8 1c5b56 2f9a8c 7fe0cc 3d3c36 93907f ff5b34 ffd166"),
  make("sorbet", "Sorbet", "house", "14100f fbf1ec 7a3446 c65a72 ff9fb0 433836 9d8e8a ff6a3a f9d98c"),
  make("nightbus", "Night bus", "garage", "0d0f15 eef1fa 26407e 3d68cf 8fb4ff 353a47 868da0 ff5a2e ffd84d"),
  make("pirate", "Pirate radio", "garage", "0f110c f3f6e6 4c5f12 86a81f d3f25a 3a3d32 8e937f ff4a5e 9fe8ff"),
  make("champagne", "Champagne", "garage", "12100f f8f1ea 7a5230 c08a52 f5cd95 3e3936 978d85 ff4f7e a9e4d8"),
  make("cassette", "Cassette", "lofi", "13110e f6efdf 2c5f5c 4d9189 a5d8c6 403b34 958b7c f2704a f0cf8a"),
  make("lamplight", "Lamplight", "lofi", "130f10 f7ece4 6a3a4b a7627a eab0bd 40373a 978a8c f58a3c f7dc9c"),
  make("drizzle", "Drizzle", "lofi", "0f1115 edeff5 3a4a72 6a7fb5 b8c6f0 393d47 8a90a0 f07f62 ecd9a8"),
  make("glacier", "Glacier", "ambient", "0d1114 eef5f8 23506b 4487a8 9ad8ef 353e45 86929a ff7a59 dfe8c8"),
  make("moss", "Moss", "ambient", "0e110e eff3e8 32532f 5c8a4c abd986 373d34 8a917f f2703f e8dfa4"),
  make("dusk", "Dusk", "ambient", "0f0f16 efeff8 34367a 5f63c0 a9adff 383949 8b8ca0 ff6b6b f5d5a8"),
  make("canopy", "Canopy", "jungle", "0b120d eff6ea 1d5a2a 3d9a45 93e383 333d34 86957f ff6a2a f2df7a"),
  make("ragga", "Soundclash", "jungle", "13110b f7f2e0 5e5210 b39a1c ffe04d 3e3a2e 968e76 f23c2e 7fe08a"),
  make("heatwave", "Heatwave", "jungle", "140f0c faeee4 7a3a1c c4692f ffab6b 423833 9c8b80 ff3f5a c9ec8c"),
  make("liquid", "Liquid", "dnb", "0a1215 e9f6f8 125a68 1f98ab 74e2ee 323f43 82959a ff5a4a f4e0a0"),
  make("titanium", "Titanium", "dnb", "101214 f0f3f5 3f4f5c 71899b bdd2e2 383c40 8d9499 ff4a1c d8f06a"),
  make("ultraviolet", "Ultraviolet", "dnb", "100d18 f1edfb 41288c 7450e0 b49cff 3a3548 8f88a4 ff4f64 a8f0d4"),
  make("stratos", "Stratos", "trance", "0b1020 ebf1ff 24489c 3f7af0 8fbcff 333c54 8490ae ff5f8a ffe9a0"),
  make("laser", "Laser", "trance", "0c1213 eafaf5 0f6458 14ab92 6ff5d6 33403f 82988f ff3f7f f6f08a"),
  make("magenta", "Sunrise", "trance", "150d13 fceef5 85245e cf3f92 ff93c8 443540 a0899a ff7a35 ffe59a"),
  make("jacaranda", "Jacaranda", "amapiano", "110f17 f3effa 4c3a86 7f66c8 c3b0ff 3b374a 918ba4 ff7043 ffd98a"),
  make("veld", "Veld", "amapiano", "13100b f8f0e0 6e4c16 b58228 f7c566 403829 988b74 f4502f 9ddfc0"),
  make("braai", "Embers and smoke", "amapiano", "131010 f8eeea 763022 bb5a3f f79c7b 40373a 98898a ff5a22 b8dff0"),
  make("cyanotype", "Cyanotype", "ambient techno", "0a1a33 eaf2ff 1f4f94 3f83d6 9cc8ff 26406b 7f9bc4 ffcf3f f4f7ff"),
];

export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as Rgb;
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as unknown as Rgb;
export const css = (c: Rgb, alpha = 1) => `rgb(${c.map((x) => Math.round(x * 255)).join(" ")} / ${alpha})`;

export function trackColors(p: Palette): Record<TrackId, Rgb> {
  const [hot, warm, light, grey, main, ink, deep] = [p.hot, p.warm, p.light, p.grey, p.main, p.ink, p.deep].map(rgb);
  return { kick: hot, clap: warm, hats: light, perc: mix(grey, ink, 0.25), bass: main, keys: ink, lead: mix(hot, warm, 0.52), air: mix(deep, light, 0.42) };
}

/** The song's own colours, the same every time it is opened. */
export function paletteFor(genre: Genre, seed: number): Palette {
  const fits = PALETTES.filter((p) => p.for.includes(genre));
  return fits[seed % fits.length];
}

export const paletteById = (id: string) => PALETTES.find((p) => p.id === id);

/** The colours as variables for a style sheet. */
export const lookOf = (p: Palette): Record<string, string> => ({
  ...Object.fromEntries((["ground", "ink", "deep", "main", "light", "dim", "grey", "hot", "warm"] as const).map((k) => [`--${k}`, p[k]])),
  ...Object.fromEntries(Object.entries(trackColors(p)).map(([id, c]) => [`--${id}`, css(c)])),
});

/** Hands the colours to the style sheet. */
export function dress(p: Palette) {
  for (const [name, value] of Object.entries(lookOf(p))) document.documentElement.style.setProperty(name, value);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", p.ground);
}
