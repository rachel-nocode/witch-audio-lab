// The performance mode on screen: its button, the way back, and the list of what was played.
import { app } from "../app/app.ts";
import { hands } from "../app/hands.ts";
import { laneOf, movesOf, withoutMoves } from "../brain/moves.ts";
import type { Played } from "../brain/moves.ts";
import { engine } from "../engine/engine.ts";
import { PADS } from "../pictures/pads.ts";
import type { Tool } from "../types.ts";
import { button, fill, h, iconButton } from "./dom.ts";
import { fxName } from "./fx-pads.ts";
import { onFrame } from "./frame.ts";
import { clock, sectionName } from "./words.ts";

/** What a move is called: the name on the pad, or what the finger changes on the picture. */
const nameOf = (tool: Tool) => ("picture" in tool ? PADS[tool.picture].names.join(" + ") : "fx" in tool ? fxName(tool.fx, tool.size) : "Filter");
const takeOut = (id?: string) => app.edit(withoutMoves(app.song, id));

export function performButton(): HTMLButtonElement {
  const el = button("Perform", () => hands.set(!hands.on), { class: "perform", on: false, title: "Keeps every effect that you play in the song, and in the files you save" });
  app.on("view", () => el.setAttribute("aria-pressed", String(hands.on)))();
  return el;
}

/** Takes out the move that was played last. */
export function undoMove(): HTMLButtonElement {
  const el = button("", () => takeOut(movesOf(app.song)[0]?.id));
  app.on("song", () => {
    const [last] = movesOf(app.song);
    el.disabled = !last;
    el.textContent = last ? `Undo ${nameOf(last.tool)}` : "Undo effect";
  })();
  return el;
}

/** The same two buttons for the picture, for when the panel is folded away. */
export function performBar(): HTMLElement {
  app.on("view", () => document.getElementById("app")?.classList.toggle("performs", hands.on));
  onFrame(() => hands.tick());
  return h("div", { class: "perform-bar" }, performButton(), undoMove());
}

/** Every move with a button that takes it out. A tap on its name plays from there. */
export function moveList(): HTMLElement {
  const el = h("div", { class: "moves" });
  let rows: { move: Played; name: HTMLElement }[] = [], shown = "";
  app.on("song", () => {
    const { song } = app, moves = movesOf(song), key = JSON.stringify([song.id, song.bpm, moves]);
    // A finger may be resting on the list while something else changes.
    if (key === shown) return;
    shown = key;
    rows = moves.map((move) => {
      const name = button("", () => { app.goTo(move.section); app.start(); }, { class: "song-row", title: "Play from this section" });
      name.append(h("b", null, nameOf(move.tool)), h("small", null, `${sectionName(song.sections[move.section].kind)}, ${clock((move.bar * 240) / song.bpm)}`));
      return { move, name };
    });
    fill(el, ...(rows.length ? [
      h("p", { class: "note" }, "Effects in this song. They are in the MP3 too."),
      ...rows.map(({ move, name }) => h("div", { class: "list-row" }, name, iconButton("bin", `Take out ${nameOf(move.tool)}`, () => takeOut(move.id)))),
      button("Take out all", () => takeOut()),
    ] : [h("p", { class: "note" }, "Switch on Perform and play the pads, the filter or the picture. Every effect stays in the song and in the MP3.")]));
  })();
  onFrame(() => {
    if (app.tab !== "jam" || !app.open || !rows.length) return;
    // Of each kind of pad only one is heard at a time.
    const now = engine.moment(), playing = new Set<string>(), lanes = new Set<string>();
    const pieces = now?.song === app.song.id ? app.song.sections.find((s) => s.id === now.section)?.moves ?? [] : [];
    for (const { id, tool, from, to } of [...pieces].reverse()) {
      if (!now || now.at < from || now.at >= to || lanes.has(laneOf(tool))) continue;
      lanes.add(laneOf(tool));
      playing.add(id);
    }
    for (const { move, name } of rows) name.toggleAttribute("data-here", playing.has(move.id));
  });
  return el;
}
