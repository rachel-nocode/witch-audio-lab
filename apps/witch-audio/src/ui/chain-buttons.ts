// Buttons that bring up the picture of an effect chain. The picture itself is the pad that plays it.
import { CHAINS } from "../pictures/chains.ts";
import type { Windshield } from "../pictures/windshield.ts";
import { button, h } from "./dom.ts";

let glass: Windshield | null = null;
const buttons = CHAINS.map((panel) => ({ panel, el: button(panel.name, () => glass?.pick(panel), { "aria-pressed": "false", title: panel.tag?.() ?? "" }) }));

/** Connects the buttons with the picture. Runs again whenever another one is up. */
export function chainsFollow(on: Windshield) {
  glass = on;
  for (const { panel, el } of buttons) el.setAttribute("aria-pressed", String(panel === on.panel));
}

export function chainButtons(): HTMLElement {
  return h("div", { class: "chains", role: "group", "aria-label": "Effect chains" }, h("p", null, "Effect chains. Pick one, then drag on the picture."), ...buttons.map((b) => b.el));
}
