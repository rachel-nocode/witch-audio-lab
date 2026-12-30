// MAKE: say what the next song should be like, and bend the one that plays.
import { app } from "../app/app.ts";
import { inClaude } from "../app/claude.ts";
import { ask } from "../app/muse.ts";
import { refit, transpose, tune, vary } from "../brain/compose.ts";
import { STYLES, stylesOf } from "../brain/styles.ts";
import { SCALES, rootName } from "../brain/theory.ts";
import { EXAMPLES } from "../brain/wish.ts";
import { GENRES, GENRE_NAMES, TRACKS } from "../types.ts";
import type { MacroId, Song } from "../types.ts";
import { button, choice, fill, h, slider } from "./dom.ts";
import { stepper } from "./parts.ts";
import { MACRO_WORDS, styleInFull } from "./words.ts";

/** These sliders change which notes make sense. The others only change the sound. */
const REWRITE: MacroId[] = ["energy", "density", "groove", "weird"];

export function makeView(): HTMLElement {
  const genres = h("div");
  const styles = h("div", { class: "chips", role: "group", "aria-label": "Style" });
  const drawTaste = () => {
    const { genre, any, style } = app.taste;
    fill(genres, choice((["any", ...GENRES] as const).map((g) => [g, g === "any" ? g : GENRE_NAMES[g]] as const), any ? "any" : genre, (g) => {
      app.setTaste(g === "any" ? { any: true, style: undefined } : { genre: g, any: false, style: undefined });
      app.create();
    }, "seg big genres", "Genre"));
    const pick = (id?: string) => { app.setTaste({ any: false, style: id, genre: id ? STYLES[id].genre : genre }); app.create(); };
    const offered = any ? GENRES.flatMap(stylesOf) : stylesOf(genre);
    fill(styles, !any && button("Any", () => pick(), { on: !style }), ...offered.map((id) => button(STYLES[id].name, () => pick(id), { on: style === id, title: STYLES[id].blurb })));
    const on = styles.querySelector<HTMLElement>('[aria-pressed="true"]');
    // Sideways only: the screen itself stays where the finger left it.
    if (on) styles.scrollLeft = on.offsetLeft - styles.offsetLeft - (styles.clientWidth - on.offsetWidth) / 2;
  };
  app.on("view", drawTaste);

  let done = 0;
  const wish = h("input", { type: "text", placeholder: inClaude ? "a sad robot in the rain" : EXAMPLES[0], "aria-label": "Describe the song, or a change to it", enterkeyhint: "go", autocapitalize: "off", autocomplete: "off", spellcheck: "false" });
  const go = button("Go", () => form.requestSubmit(), { class: "hot" });
  const form = h("form", {
    class: "wish",
    onsubmit: async (e) => {
      e.preventDefault();
      const text = wish.value.trim();
      if (!text) return wish.focus();
      wish.blur();
      go.disabled = true;
      go.textContent = "…";
      try {
        if (!(await ask(text))) return;
        wish.placeholder = EXAMPLES[++done % EXAMPLES.length];
        // What was typed while waiting stays.
        if (wish.value.trim() === text) wish.value = "";
      } finally {
        go.disabled = false;
        go.textContent = "Go";
      }
    },
  }, wish, go);

  const macros = (Object.keys(MACRO_WORDS) as MacroId[]).map((id) => {
    const [label, low, high] = MACRO_WORDS[id];
    const s = slider({
      label, value: app.song.macros[id], rest: 0.5, word: [low, high],
      input: (v) => app.edit(tune(app.song, { ...app.song.macros, [id]: v }), { tag: `macro-${id}` }),
      done: () => { if (REWRITE.includes(id)) app.edit(refit(app.song, { macros: app.song.macros }), { tag: `macro-${id}` }); },
    });
    return { id, ...s };
  });
  const drift = slider({ label: "Drift", value: app.song.drift, rest: 0.4, word: (v) => (v < 0.02 ? "none" : v < 0.35 ? "a little" : v < 0.7 ? "loose" : "wild"), input: (v) => app.edit({ ...app.song, drift: v }, { tag: "drift" }) });

  const bpm = stepper({ label: "BPM", min: 40, max: 200, get: () => Math.round(app.song.bpm * 10) / 10, set: (v) => app.edit({ ...app.song, bpm: v }, { tag: "bpm" }) });
  const key = h("select", { "aria-label": "Key", onchange: () => app.edit(transpose(app.song, Number(key.value))) });
  /** The twelve keys, spelled as they are in this scale. */
  let spelled = "";
  const spellKeys = () => {
    if (spelled === app.song.scale) return;
    spelled = app.song.scale;
    fill(key, ...Array.from({ length: 12 }, (_, i) => h("option", { value: String(i) }, rootName(i, spelled))));
  };
  const scale = h("select", { "aria-label": "Scale", onchange: () => app.edit(transpose(app.song, app.song.root, scale.value)) }, ...Object.entries(SCALES).map(([id, s]) => h("option", { value: id }, s.label)));

  const varied = (song: Song) => TRACKS.reduce((s, id) => (s.tracks[id].lock || s.tracks[id].code !== undefined ? s : vary(s, id, 0.3)), song);
  const note = h("p", { class: "note" });
  const endless = button("Endless", () => { app.endless = !app.endless; endless.setAttribute("aria-pressed", String(app.endless)); app.say(app.endless ? "When this song ends, a new one starts." : "This song will repeat."); }, { on: false });

  const refresh = () => {
    for (const m of macros) m.set(app.song.macros[m.id]);
    drift.set(app.song.drift);
    bpm.refresh();
    spellKeys();
    key.value = String(app.song.root);
    scale.value = app.song.scale;
    const locked = TRACKS.filter((id) => app.song.tracks[id].lock).length;
    note.textContent = `${app.song.ideas ? `Compared ${app.song.ideas.toLocaleString("en")} ideas to write this. ` : ""}${styleInFull(app.song.style)}, seed ${app.song.seed}.${locked ? ` ${locked} locked part${locked > 1 ? "s stay" : " stays"} when you press New.` : ""}`;
  };
  app.on("song", refresh);
  drawTaste();
  refresh();
  return h("div", { class: "view make" },
    genres, styles, form,
    h("div", { class: "sliders" }, ...macros.map((m) => m.el), drift.el),
    h("div", { class: "row fit" }, bpm.el, h("label", { class: "field" }, h("span", null, "Key"), key), h("label", { class: "field wide" }, h("span", null, "Scale"), scale)),
    h("div", { class: "row even" },
      button("Vary a little", () => app.edit(varied(app.song))),
      button("New chords", () => app.edit(refit(app.song, {}, app.song.style))),
      endless),
    note);
}
