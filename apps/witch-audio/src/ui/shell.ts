// The frame around everything: header, windshield, player, parts and tabs.
import { app } from "../app/app.ts";
import type { Tab } from "../app/app.ts";
import { shelf } from "../app/shelf.ts";
import { alone, tapped } from "../brain/tasks.ts";
import { engine } from "../engine/engine.ts";
import { TRACKS, isOpen, trackIndex } from "../types.ts";
import { feed } from "../pictures/feed.ts";
import { Windshield } from "../pictures/windshield.ts";
import { NAME } from "../name.ts";
import { button, fill, h, icon, iconButton, svg, tapOrHold } from "./dom.ts";
import { onFrame } from "./frame.ts";
import { hud } from "./hud.ts";
import { openMenu } from "./menu.ts";
import { dress } from "./palettes.ts";
import { SWATCH, openLooks } from "./looks.ts";
import { codeView } from "./code-view.ts";
import { editView } from "./edit-view.ts";
import { jamView } from "./jam-view.ts";
import { makeView } from "./make-view.ts";
import { mixView } from "./mix-view.ts";
import { setView } from "./set-view.ts";
import { songView } from "./song-view.ts";
import { chainsFollow } from "./chain-buttons.ts";
import { performBar } from "./moves.ts";
import { playPad } from "./play-pad.ts";
import { pluginButton } from "./plugins.ts";
import { TRACK_NAMES, songLine } from "./words.ts";

const TABS: [Tab, string, () => HTMLElement][] = [
  ["make", "Make", makeView],
  ["edit", "Edit", editView],
  ["mix", "Mix", mixView],
  ["song", "Song", songView],
  ["jam", "Jam", jamView],
  ["set", "Set", setView],
  ["code", "Code", codeView],
];

/** On these screens a tap on a part picks it; elsewhere it mutes it. */
const PICKS: Tab[] = ["edit", "code"];

/** The name. Its dot is a small lamp that lights up with the kick. */
function logo() {
  const [before, after] = NAME.split("."), glow = h("i");
  onFrame(() => { glow.style.opacity = (feed.playing && !app.calm ? 0.25 + 0.75 * feed.pulse[0] : 0.4).toFixed(2); });
  return h("h1", { class: "logo", "aria-label": NAME }, h("span", null, before, h("i", { class: "lamp" }, glow, svg(14, 16, "M7 .5l6.5 3.75v7.5L7 15.5.5 11.75v-7.5z")), after));
}

function header(menu: () => void) {
  const undo = iconButton("undo", "Undo", () => app.undo());
  const redo = iconButton("redo", "Redo", () => app.redo());
  const swatch = button("", openLooks, { class: "swatch", "aria-label": "Colors" });
  swatch.append(...SWATCH.map((c) => h("i", { style: `background:var(--${c})` })));
  app.on("song", () => {
    undo.disabled = !app.canUndo;
    redo.disabled = !app.canRedo;
  })();
  pluginButton(document.querySelector(".to-plugins"));
  document.querySelector(".top")?.append(logo(), undo, redo, swatch, iconButton("menu", "Songs and saving", menu));
}

/** The live picture with the readings on it. A finger plays it, see play-pad.ts. */
function stage(): { el: HTMLElement; glass: Windshield } {
  const canvas = h("canvas", { tabindex: 0, role: "button", "aria-label": "Live picture of the music" });
  const name = h("b"), tag = h("span");
  const nav = h("div", { class: "flip", hidden: true }, iconButton("left", "Previous picture", () => glass.flip(-1)), h("p", null, name, tag), iconButton("right", "Next picture", () => glass.flip(1)), iconButton("close", "Back to the readings", () => glass.clear(false)));
  const says = h("p", { class: "says", role: "status", hidden: true });
  const glass = new Windshield(canvas, () => {
    nav.hidden = !glass.bare;
    el.classList.toggle("bare", glass.bare);
    name.textContent = glass.panel?.name ?? "";
    pad.turned();
    chainsFollow(glass);
  });
  const pad = playPad(canvas, glass), el = h("main", { class: "stage" }, canvas, hud(glass), ...pad.el, performBar(), nav, says);
  if (!glass.works) el.classList.add("plain");
  let read = 0;
  onFrame((ms) => {
    glass.frame(ms);
    if (!glass.bare || ms - read < 250) return;
    read = ms;
    tag.textContent = glass.panel?.tag?.() ?? "";
  });
  app.on("says", () => {
    says.hidden = !app.says;
    says.classList.toggle("bad", !!app.says?.bad);
    if (app.says) says.textContent = app.says.text;
  });
  says.addEventListener("click", () => app.hush());
  return { el, glass };
}

function player(menu: () => void) {
  const play = button("", () => app.toggle(), { class: "play" });
  const title = h("b"), sub = h("small");
  const box = button("", menu, { class: "now", "aria-label": "Songs and saving" });
  box.append(title, sub);
  const fresh = button("", () => app.create(), { class: "fresh", "aria-label": "Make a new song" });
  fresh.append(icon("dice"), "New");
  app.on("song", () => {
    title.textContent = app.song.name;
    sub.textContent = songLine(app.song);
  })();
  app.on("play", () => {
    const on = engine.playing;
    play.setAttribute("aria-label", on ? "Stop" : "Play");
    play.classList.toggle("busy", app.busy);
    fill(play, icon(on ? "stop" : "play"));
  })();
  return h("section", { class: "player", "aria-label": "Player" }, play, box, fresh);
}

/** The eight parts with their meters. */
function parts() {
  const cells = TRACKS.map((id) => {
    const meter = h("i");
    const el = h("button", { type: "button", style: `--part:var(--${id})` }, h("span", null, TRACK_NAMES[id]), h("span", { class: "meter" }, meter));
    const solo = () => app.editTrack(id, alone(app.song, id), { mixer: true });
    tapOrHold(el, () => {
      if (PICKS.includes(app.tab) && app.open) app.select(id);
      else app.editTrack(id, tapped(app.song, id), { mixer: true });
    }, solo);
    return { id, el, meter };
  });
  const draw = () => {
    const { tracks } = app.song;
    const picking = PICKS.includes(app.tab) && app.open;
    for (const { id, el } of cells) {
      const t = tracks[id], silent = !isOpen(app.song, id);
      el.classList.toggle("off", silent);
      el.classList.toggle("solo", t.solo);
      el.classList.toggle("lock", t.lock);
      el.classList.toggle("none", !t.layers.length && !t.code);
      el.classList.toggle("pick", picking && app.track === id);
      el.setAttribute("aria-pressed", String(picking ? app.track === id : !silent));
      el.setAttribute("aria-label", `${TRACK_NAMES[id]}${picking ? "" : silent ? ", muted" : ", on"}${t.solo ? ", alone" : ""}`);
    }
  };
  app.on(["song", "view"], draw)();
  onFrame(() => {
    for (const { id, meter } of cells) {
      const i = trackIndex(id);
      meter.style.transform = `scaleX(${feed.level[i].toFixed(3)})`;
      meter.style.opacity = String(0.55 + 0.45 * feed.pulse[i]);
    }
  });
  return h("div", { class: "parts", role: "group", "aria-label": "Parts" }, ...cells.map((c) => c.el));
}

function tabs(sheet: HTMLElement) {
  const made = new Map<Tab, HTMLElement>();
  const buttons = TABS.map(([id, label]) => button(label, () => app.openTab(id), { "data-tab": id }));
  const draw = () => {
    const root = document.getElementById("app") as HTMLElement;
    root.dataset.tab = app.tab;
    root.classList.toggle("folded", !app.open);
    for (const b of buttons) {
      const on = b.dataset.tab === app.tab && app.open;
      b.setAttribute("aria-pressed", String(on));
    }
    if (!made.has(app.tab)) {
      const view = (TABS.find(([id]) => id === app.tab) as (typeof TABS)[number])[2]();
      made.set(app.tab, view);
      sheet.append(view);
    }
    for (const [id, view] of made) view.hidden = id !== app.tab;
  };
  app.on("view", draw)();
  return h("nav", { class: "tabs", "aria-label": "Screens" }, ...buttons);
}

export function shell(root: HTMLElement) {
  const recolor = () => dress(app.palette);
  app.on("look", recolor)();
  const { el, glass } = stage(), menu = () => openMenu(glass);
  header(menu);
  const sheet = h("section", { class: "sheet", "aria-label": "Controls" });
  const nav = tabs(sheet);
  root.append(el, player(menu), parts(), sheet, nav);
  hint();
  return glass;
}

/** Lines of help. Each one shows once, some seconds after the music has started. */
const HELP: [known: "plays" | "seen", text: string][] = [
  ["plays", "Drag on the picture to play the sound. Every picture does something else."],
  ["seen", "Tap a part to mute it. Hold it to hear it alone."],
];
function hint() {
  let was = false;
  app.on("play", () => {
    const { playing } = engine, started = playing && !was;
    was = playing;
    if (started) window.setTimeout(() => {
      const next = HELP.find(([known]) => !shelf.prefs[known]);
      if (!next || !engine.playing) return;
      shelf.setPrefs({ [next[0]]: true });
      app.say(next[1], { stay: true });
    }, 6000);
  });
}
