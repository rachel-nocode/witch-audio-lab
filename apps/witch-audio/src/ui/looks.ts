// The colour picker.
import { app } from "../app/app.ts";
import { shelf } from "../app/shelf.ts";
import { button, h } from "./dom.ts";
import { PALETTES } from "./palettes.ts";
import type { Palette } from "./palettes.ts";
import { overlay } from "./parts.ts";

export const SWATCH = ["deep", "main", "light", "grey", "ink", "warm", "hot"] as const;

const stripes = (p: Palette) => h("span", { class: "stripes" }, ...SWATCH.map((c) => h("i", { style: `background:${p[c]}` })));

export function openLooks() {
  const o = overlay("Colors", () => {
    const now = shelf.prefs.palette;
    const pick = (id?: string) => () => { app.setPalette(id); o.redraw(); };
    const card = (p: Palette) => { const b = button("", pick(p.id), { on: now === p.id }); b.append(stripes(p), p.name); return b; };
    return [
      h("div", { class: "looks" }, button("Let the song choose", pick(), { on: !now, class: "wide" }), ...PALETTES.map(card)),
      h("section", null, h("h3", null, "Pictures"), h("div", { class: "row even" }, button("Calm", () => { shelf.setPrefs({ calm: !shelf.prefs.calm }); o.redraw(); }, { on: !!shelf.prefs.calm })),
        h("p", { class: "note" }, "Calm means less glow, half the frames and no changing pictures. It also saves battery.")),
    ];
  });
}
