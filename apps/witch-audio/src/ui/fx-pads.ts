// Effects that last as long as a finger holds them. The Jam and Set screens share them.
import type { PerfFx } from "../engine/console-types.ts";
import { hands } from "../app/hands.ts";
import { engine } from "../engine/engine.ts";
import { drag, h } from "./dom.ts";

/** Held effects, with their length in sixteenths. */
const PADS: [PerfFx, string, string, number][] = [
  ["roll", "Roll 1/8", "Repeats the last eighth", 2],
  ["roll", "Roll 1/16", "Repeats the last sixteenth", 1],
  ["reverse", "Reverse", "Plays backwards", 32],
  ["stop", "Tape stop", "Winds down to silence", 8],
  ["gate", "Gate", "Chops the sound in time", 1],
  ["crush", "Crush", "Breaks the sound into steps", 1],
  ["echo", "Echo out", "Throws the last beat into an echo", 3],
  ["wash", "Wash", "Drowns everything in the hall", 4],
];

/** What a pad is called. */
export const fxName = (fx: PerfFx, size: number) => PADS.find(([id, , , length]) => id === fx && length === size)?.[1] ?? fx;

/** The pads with these names, or all of them. */
export function fxPads(...only: string[]): HTMLElement {
  return h("div", { class: "pads" }, ...PADS.filter(([, label]) => !only.length || only.includes(label)).map(([fx, label, about, length]) => {
    const el = h("button", { type: "button", title: about }, label);
    const tool = { fx, size: length }, set = (on: boolean) => {
      el.classList.toggle("down", on);
      engine.perf(fx, on, length);
      if (on) hands.play(tool);
      else hands.letGo(tool);
    };
    drag(el, { start: () => set(true), end: () => set(false) });
    el.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); set(true); } });
    el.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") set(false); });
    el.addEventListener("blur", () => { if (el.classList.contains("down")) set(false); });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    return el;
  }));
}
