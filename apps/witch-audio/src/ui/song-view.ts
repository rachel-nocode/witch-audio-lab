// SONG: which part plays in which section, and how the sections follow each other.
import { app } from "../app/app.ts";
import { reshape } from "../brain/compose.ts";
import { FORMS, character } from "../brain/form.ts";
import type { SongLength } from "../brain/form.ts";
import { Dice } from "../brain/dice.ts";
import { layerId } from "../brain/parts.ts";
import { engine } from "../engine/engine.ts";
import { TRACKS, songBars } from "../types.ts";
import type { Ending, Section, SectionKind, TrackId } from "../types.ts";
import { feed } from "../pictures/feed.ts";
import { button, choice, drag, fill, h, iconButton } from "./dom.ts";
import { onFrame } from "./frame.ts";
import { kindName, repeatButton, stepper } from "./parts.ts";
import { ENDINGS, KINDS, TRACK_NAMES, clock, sectionName } from "./words.ts";

const STATES = ["silent", "held back", "full"];

export function songView(): HTMLElement {
  let picked = app.section;
  const table = h("div", { class: "arrange" });
  const tools = h("div", { class: "section-tools" });
  const total = h("p", { class: "note" });

  const put = (sections: Section[], tag?: string) => app.edit({ ...app.song, sections }, { tag });
  const change = (part: Partial<Section>, tag?: string) => put(app.song.sections.map((s, i) => (i === picked ? { ...s, ...part } : s)), tag);

  // Painting across cells sets them all to what the first one became.
  let brush: 0 | 1 | 2 = 0;
  const cellAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-cell]") as HTMLElement | null)?.dataset.cell?.split(" ");
  const paint = (cell: string[] | undefined, first: boolean) => {
    if (!cell) return;
    const at = Number(cell[0]), id = cell[1] as TrackId, section = app.song.sections[at];
    if (!section) return;
    if (first) brush = ((section.on[id] + 2) % 3) as 0 | 1 | 2;
    if (section.on[id] === brush) return;
    put(app.song.sections.map((s, i) => (i === at ? { ...s, on: { ...s.on, [id]: brush } } : s)), "arrange");
  };
  drag(table, {
    start: (d) => {
      const cell = (d.target.closest("[data-cell]") as HTMLElement | null)?.dataset.cell?.split(" ");
      if (!cell) return false;
      paint(cell, true);
    },
    move: (d) => paint(cellAt(d.event.clientX, d.event.clientY), false),
  });

  const bars = () => app.song.sections[picked]?.bars ?? 8;
  const length = stepper({ label: "Bars", min: 1, max: 64, step: () => (bars() >= 8 ? 4 : bars() >= 4 ? 2 : 1), get: bars, set: (v) => change({ bars: Math.round(v) }, `bars-${picked}`) });

  let tooled = "";
  const drawTools = () => {
    const { sections } = app.song, s = sections[picked], key = [picked, sections.length, s.kind, s.end].join();
    length.refresh();
    // A finger may be resting on these buttons, so they only change when they have to.
    if (key === tooled) return;
    tooled = key;
    const list = () => [...app.song.sections];
    const kind = h("select", { "aria-label": "Kind of section", onchange: () => change(character(kind.value as SectionKind, app.song.genre, new Dice(Date.now()))) }, ...KINDS.map((k) => h("option", { value: k, selected: k === s.kind }, sectionName(k))));
    const end = h("select", { "aria-label": "How it ends", onchange: () => change({ end: end.value as Ending }) }, ...Object.entries(ENDINGS).map(([k, t]) => h("option", { value: k, selected: k === s.end }, t)));
    const move = (by: number) => { const next = list(); next.splice(picked + by, 0, ...next.splice(picked, 1)); picked += by; put(next); };
    const copy = () => { const next = list(), own = next[picked]; next.splice(picked + 1, 0, { ...own, id: layerId(), on: { ...own.on } }); put(next); };
    fill(tools,
      h("div", { class: "row fit" },
        button("Go here", () => { app.goTo(picked); app.start(); }, { class: "hot" }),
        h("label", { class: "field" }, h("span", null, "Kind"), kind),
        h("label", { class: "field wide" }, h("span", null, "End"), end)),
      h("div", { class: "row fit" }, length.el,
        iconButton("left", "Move earlier", () => move(-1), { disabled: picked === 0 }),
        iconButton("right", "Move later", () => move(1), { disabled: picked === sections.length - 1 }),
        button("Copy", copy),
        iconButton("bin", "Remove section", () => put(list().filter((_, i) => i !== picked)), { disabled: sections.length < 2 })));
  };

  let heads: HTMLElement[] = [];
  const draw = () => {
    const { sections, tracks } = app.song;
    picked = Math.min(picked, sections.length - 1);
    table.style.setProperty("--cols", String(sections.length));
    heads = sections.map((s, i) => {
      const b = button("", () => { picked = i; draw(); }, { on: i === picked, "aria-label": `${sectionName(s.kind)}, ${s.bars} bars${s.moves ? ", with effects you played" : ""}`, "data-moves": !!s.moves });
      b.append(kindName(s.kind), h("small", null, String(s.bars)));
      return b;
    });
    fill(table, h("span"), ...heads, ...TRACKS.flatMap((id) => {
      const none = !tracks[id].layers.length && !tracks[id].code;
      return [h("span", { class: none ? "none" : "", style: `color:var(--${id})` }, TRACK_NAMES[id]), ...sections.map((s, i) => h("i", { "data-cell": `${i} ${id}`, "data-on": String(s.on[id]), class: none ? "none" : "", style: `--part:var(--${id})`, role: "button", "aria-label": `${TRACK_NAMES[id]} in ${sectionName(s.kind)}: ${STATES[s.on[id]]}` }))];
    }));
    drawTools();
    const all = songBars(app.song);
    total.textContent = `${all} bars, ${clock((all * 240) / app.song.bpm)}. Tap a box: full, held back, silent.`;
  };
  app.on("song", draw);
  draw();

  onFrame(() => {
    if (app.tab !== "song" || !app.open) return;
    const at = engine.playing ? app.here : -1;
    heads.forEach((b, i) => {
      const here = i === at;
      b.toggleAttribute("data-here", here);
      if (here) b.style.setProperty("--at", feed.sectionAt.toFixed(3));
    });
  });

  const shape = (form?: string, length?: SongLength) => {
    if (length) app.setTaste({ length });
    picked = 0;
    app.edit(reshape(app.song, form, app.taste.length));
  };
  const lengths = h("div");
  const drawLength = () => fill(lengths, choice([["short", "Short"], ["normal", "Normal"], ["long", "Long"]], app.taste.length, (l) => shape(undefined, l as SongLength), "seg", "Length"));
  app.on("view", drawLength);
  drawLength();
  const forms = h("div", { class: "chips", role: "group", "aria-label": "Song shapes" }, ...Object.entries(FORMS).map(([id, f]) => button(f.name, () => shape(id))));
  return h("div", { class: "view song" }, table, tools, h("div", { class: "row even" }, lengths, repeatButton("Repeat section")), forms, total);
}
