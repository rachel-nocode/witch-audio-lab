// Pieces that several screens share.
import { app } from "../app/app.ts";
import { engine } from "../engine/engine.ts";
import { OFF } from "../types.ts";
import type { SectionKind, TrackId } from "../types.ts";
import { button, clamp, fill, h, icon, slider } from "./dom.ts";
import type { SliderWish } from "./dom.ts";
import { sectionName, sectionShort } from "./words.ts";

/** A number with minus and plus, that can also be typed. `step` may depend on the number itself. */
export function stepper(o: { label: string; min: number; max: number; step?: () => number; get: () => number; set: (v: number) => void }) {
  const box = h("input", { type: "text", inputmode: "decimal", "aria-label": o.label, enterkeyhint: "done", onfocus: () => box.select(), onchange: () => { const v = Number(box.value.replace(",", ".")); if (v) o.set(clamp(v, o.min, o.max)); refresh(); box.blur(); } });
  const refresh = () => { if (document.activeElement !== box) box.value = String(o.get()); };
  const side = (name: "minus" | "plus", way: 1 | -1) => {
    let timer = 0, held = false;
    const go = () => { o.set(clamp(o.get() + way * (o.step?.() ?? 1), o.min, o.max)); box.value = String(o.get()); };
    const again = () => { held = true; go(); timer = window.setTimeout(again, 120); };
    const stop = () => clearTimeout(timer);
    // A tap counts once, however slow it is. A finger that stays keeps counting.
    const b = button("", () => { if (!held) go(); held = false; }, {
      "aria-label": `${o.label} ${name === "plus" ? "up" : "down"}`,
      onpointerdown: () => { stop(); held = false; timer = window.setTimeout(again, 400); }, onpointerup: stop, onpointercancel: stop, onpointerleave: stop,
    });
    b.append(icon(name));
    return b;
  };
  const el = h("div", { class: "stepper" }, side("minus", -1), h("label", null, h("span", null, o.label), box), side("plus", 1));
  refresh();
  return { el, refresh };
}

/** The fader of a part, or of the one that is picked. */
export const fader = (label: string, id: () => TrackId, { unit = "", ...look }: Partial<SliderWish> & { unit?: string } = {}) => slider({
  label, value: app.song.tracks[id()].level, min: OFF, max: 6, rest: 0, step: 0.5,
  show: (v) => (v <= OFF ? "off" : `${v > 0 ? "+" : ""}${Math.round(v * 10) / 10}${unit}`),
  input: (v) => app.editTrack(id(), { level: v }, { tag: `level-${id()}`, mixer: true }), ...look,
});

/** Keeps the song on the section that plays. Several screens have this button, and all show the same. */
export function repeatButton(label: string) {
  const b = button("", () => {
    engine.hold = !engine.hold;
    show();
    app.say(engine.hold ? "This section repeats until you switch it off." : "The song moves on again.");
  }, { class: "with-icon" });
  const show = app.on("view", () => b.setAttribute("aria-pressed", String(engine.hold)));
  b.append(icon("loop"), label);
  show();
  return b;
}

/** The name of a section. The style sheet swaps in the short one where there is no room. */
export const kindName = (kind: SectionKind) => h("span", { class: `kind n${sectionName(kind).length}`, "data-short": sectionShort(kind) }, sectionName(kind));

let openNow: (() => void) | null = null;

export interface Overlay {
  close: () => void;
  redraw: () => void;
}

/** A sheet that slides over everything. `gone` runs when it closes. */
export function overlay(title: string, build: (close: () => void) => (Node | string | false | null)[], cls = "", gone?: () => void): Overlay {
  openNow?.();
  const before = document.activeElement as HTMLElement | null;
  const body = h("div", { class: "body" });
  const close = () => {
    if (openNow !== close) return;
    openNow = null;
    root.remove();
    document.removeEventListener("keydown", onKey);
    before?.focus({ preventScroll: true });
    gone?.();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  const shut = button("", close, { class: "round", "aria-label": "Close" });
  shut.append(icon("close"));
  const card = h("div", { class: "card", role: "dialog", "aria-modal": "true", "aria-label": title }, h("header", null, h("h2", null, title), shut), body);
  const root = h("div", { class: `overlay ${cls}`, onclick: (e) => { if (e.target === root) close(); } }, card);
  const redraw = () => {
    const spots = () => [...body.querySelectorAll<HTMLElement>("button, input, a")], at = spots().indexOf(document.activeElement as HTMLElement);
    fill(body, ...build(close));
    if (at >= 0) spots()[at]?.focus({ preventScroll: true });
  };
  redraw();
  document.body.append(root);
  document.addEventListener("keydown", onKey);
  openNow = close;
  shut.focus({ preventScroll: true });
  return { close, redraw };
}
