// SET: two songs side by side. Parts change hands one by one, or the set does it by itself.
import { ARCS } from "@repo/suite/set";
import type { Arc } from "@repo/suite/set";
import { app } from "../app/app.ts";
import { live } from "../app/live.ts";
import { shelf } from "../app/shelf.ts";
import type { Source } from "../app/shelf.ts";
import { STYLES, stylesOf } from "../brain/styles.ts";
import { engine } from "../engine/engine.ts";
import { GENRES, GENRE_NAMES, TRACKS, isOpen } from "../types.ts";
import type { Song } from "../types.ts";
import { button, choice, fill, h, iconButton, svg } from "./dom.ts";
import { fxPads } from "./fx-pads.ts";
import { overlay } from "./parts.ts";
import { TRACK_NAMES, songLine } from "./words.ts";

const ARC_NAMES: [Arc, string][] = [["rise", "Rise"], ["peak", "Peak"], ["waves", "Waves"]];
const FROM: [Source, string][] = [["saved", "My songs"], ["new", "New ones"], ["both", "Both"]];
const EVERY: ["32" | "64" | "128", string][] = [["32", "32 bars"], ["64", "64"], ["128", "128"]];

export function setView(): HTMLElement {
  const deck = (label: string) => {
    const name = h("b"), line = h("small");
    return { kids: [h("small", null, label), name, line], show: (song: Song | null, empty = "") => { name.textContent = song?.name ?? empty; line.textContent = song ? songLine(song) : ""; } };
  };
  const now = deck("Now"), next = deck("Next");
  const choose = button("", openChoice, { class: "deck", "aria-label": "Choose the next song" });
  choose.append(...next.kids);

  // One column for each part, right below the names of the parts.
  const cells = (["from", "to"] as const).flatMap((side) => TRACKS.map((id) => {
    const el = button("", () => { app.start(); live.give(id, side); }, { style: `--part:var(--${id})`, "data-side": side });
    return { id, side, el };
  }));
  const decks = h("div", { class: "decks", role: "group", "aria-label": "Which song plays which part" },
    h("p", { class: "deck" }, ...now.kids),
    h("div", { class: "hands" }, ...cells.map((c) => c.el)),
    h("div", { class: "row" }, choose, iconButton("dice", "Another next song", () => live.another())));

  const mix = button("", () => live.mix(), { class: "hot" }), take = button("Drop it", () => live.take()), back = button("Go back", () => live.back());
  const auto = button("Auto", () => live.setAuto(!live.auto), { on: false });
  const wait = h("p", { class: "note" });
  const slot = { arc: h("div"), from: h("div"), every: h("div") }, dot = h("i");
  const curve = h("div", { class: "curve", "aria-hidden": "true" });

  const draw = () => {
    const { blend, waiting, plan } = live, song = live.next, active = engine.playing;
    now.show(app.song);
    next.show(song, "Tap to choose");
    choose.classList.toggle("busy", !!song && !live.ready);
    for (const { id, side, el } of cells) {
      const owner = blend ? blend.owner[id] : "from", of = side === "from" ? app.song : song, silent = !of || !isOpen(of, id) || (!of.tracks[id].layers.length && !of.tracks[id].code);
      el.setAttribute("aria-pressed", String(owner === side));
      el.setAttribute("aria-label", `${TRACK_NAMES[id]} from ${side === "from" ? "this song" : "the next song"}`);
      el.classList.toggle("none", silent);
      el.disabled = !active || !live.ready;
    }
    mix.textContent = blend?.length ? `Mixing ${blend.at}/${blend.length}` : waiting ? "Mix starts..." : blend ? "Finish the mix" : "Mix";
    mix.disabled = !!blend?.length || waiting;
    take.disabled = !active || !live.ready || !!blend?.taking;
    back.disabled = !blend && !waiting;
    auto.setAttribute("aria-pressed", String(live.auto));
    wait.textContent = !live.auto ? "Tap for a set that plays on by itself" : blend || waiting ? "On the way" : live.left ? `Next song in ${live.left} bars` : "Next song any moment";
    dot.style.left = `${live.at * 100}%`;
    dot.style.bottom = `${ARCS[plan.arc](live.at) * 100}%`;
  };
  const drawPlan = () => {
    const { arc, from, every } = live.plan;
    fill(slot.arc, choice(ARC_NAMES, arc, (v) => { live.setPlan({ arc: v }); drawPlan(); }, "seg", "Energy of the set"));
    fill(slot.from, choice(FROM, from, (v) => { live.setPlan({ from: v }); drawPlan(); }, "seg", "Where the songs come from"));
    fill(slot.every, choice(EVERY, String(every) as (typeof EVERY)[number][0], (v) => { live.setPlan({ every: Number(v) }); drawPlan(); }, "seg", "Length of a song in the set"));
    fill(curve, svg(100, 100, `M${Array.from({ length: 51 }, (_, i) => `${i * 2} ${(100 - ARCS[arc](i / 50) * 100).toFixed(1)}`).join("L")}`), dot);
    curve.firstElementChild?.setAttribute("preserveAspectRatio", "none");
    draw();
  };
  drawPlan();
  app.on(["set", "song", "play"], draw);
  if (!live.next) live.another();
  return h("div", { class: "view set" }, decks,
    h("div", { class: "row even" }, mix, take, back),
    fxPads("Roll 1/8", "Echo out", "Wash", "Tape stop"),
    h("div", { class: "row auto" }, auto, wait),
    curve, slot.arc, slot.every, slot.from);
}

/** All songs that can come next: the saved ones, and new ones in any style. */
function openChoice() {
  overlay("Next song", (close) => {
    const put = (song: Song) => { void live.cue(song); close(); };
    const saved = shelf.list.filter(({ song }) => song.id !== app.song.id);
    return [
      h("section", null, h("h3", null, "Saved songs"), ...(saved.length ? saved.map(({ song }) => {
        const b = button("", () => put(song), { class: "song-row", on: song.id === live.next?.id });
        b.append(h("b", null, song.name), h("small", null, songLine(song)));
        return b;
      }) : [h("p", { class: "note" }, "Save songs in the menu, and they show up here.")])),
      ...GENRES.map((genre) => h("section", null, h("h3", null, `New ${GENRE_NAMES[genre]}`),
        h("div", { class: "sounds" }, ...stylesOf(genre).map((style) => button(STYLES[style].name, () => put(live.write({ style }))))))),
    ];
  }, "tall");
}
