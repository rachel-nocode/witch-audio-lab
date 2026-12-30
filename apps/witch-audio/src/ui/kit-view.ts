// Tap Kit: four big pads for two thumbs. What they play is put on the grid and stays in the song.
import { app } from "../app/app.ts";
import { shelf } from "../app/shelf.ts";
import { checkTiming } from "../app/timing.ts";
import type { Check } from "../app/timing.ts";
import { Dice, anySeed } from "../brain/dice.ts";
import { makeLayer } from "../brain/parts.ts";
import { LOOP, TAPS, alone, isAlone, snap, tapIn, withoutTaps } from "../brain/taps.ts";
import type { Tap } from "../brain/taps.ts";
import { VOICES } from "../brain/voices.ts";
import { engine } from "../engine/engine.ts";
import { feed } from "../pictures/feed.ts";
import type { Layer } from "../types.ts";
import { button, clamp, h } from "./dom.ts";
import { onFrame } from "./frame.ts";
import { overlay } from "./parts.ts";
import { TRACK_NAMES } from "./words.ts";

/** For a song that has no such drum. */
const PLAIN: Record<Tap, string> = { kick: "k909", clap: "cp909", hats: "hh909", perc: "rimperc" };
/** The top of a pad is loud, its foot is soft. */
const SOFT = 0.35;

/** The layers that taps go to, for the song that they were made for. */
let kit: { song: string; layers: Record<Tap, Layer> } | null = null;

function layersFor(): Record<Tap, Layer> {
  const { song } = app;
  if (kit?.song !== song.id) {
    const dice = new Dice(anySeed(), "taps");
    // The pads sound like the drums that are in the song already.
    const voice = (id: Tap) => song.tracks[id].layers.find((l) => VOICES[l.voice].play === "hit")?.voice ?? PLAIN[id];
    kit = { song: song.id, layers: Object.fromEntries(TAPS.map((id) => [id, makeLayer(voice(id), dice, { steps: LOOP })])) as Record<Tap, Layer> };
  }
  return kit.layers;
}

/** Call it from a tap. */
export function openKit() {
  const layers = layersFor(), mine = TAPS.map((id) => layers[id].id), held = engine.hold;
  const hits: Partial<Record<Tap, (v: number) => void>> = {};
  let rec = false, check: Check | null = null;
  for (const id of TAPS) void engine.drum(app.song, id, layers[id]).then((play) => { hits[id] = play; }, (e: Error) => { note.textContent = e.message; });

  const record = (on: boolean) => {
    rec = on;
    engine.hold = on || held;
    if (on) app.start();
    refresh();
  };
  const tap = (id: Tap, v: number) => {
    if (check) return check.tap();
    const track = app.song.tracks[id];
    if (track.mute) app.editTrack(id, { mute: false }, { mixer: true });
    hits[id]?.(v);
    const now = rec && engine.where();
    if (!now || now.song.id !== app.song.id) return;
    if (track.code !== undefined) return void (note.textContent = `${TRACK_NAMES[id]} plays code that you wrote, so taps are heard but not kept.`);
    const at = (now.place.cycle + now.at) * 16 - (shelf.prefs.late ?? 0) / engine.sixteenth;
    app.edit(tapIn(app.song, id, layers[id], { s: snap(at, app.song.swing), v: Math.round(v * 100) / 100 }, now.place.section), { tag: "taps" });
  };

  const pads = TAPS.map((id) => {
    const el = h("button", { type: "button", style: `--part:var(--${id})` }, h("b", null, TRACK_NAMES[id]), h("small", null, VOICES[layers[id].voice].label));
    const lit = (on: boolean) => () => el.classList.toggle("down", on);
    el.addEventListener("pointerdown", (e) => {
      if (e.button > 0) return;
      const box = el.getBoundingClientRect();
      tap(id, 1 - (1 - SOFT) * clamp((e.clientY - box.top) / box.height));
      lit(true)();
    });
    for (const gone of ["pointerup", "pointercancel", "pointerleave", "keyup", "blur"]) el.addEventListener(gone, lit(false));
    el.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); tap(id, 0.9); lit(true)(); } });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    return el;
  });
  const cells = TAPS.map((id) => Array.from({ length: LOOP }, () => h("i", { style: `--part:var(--${id})` })));
  const note = h("p", { class: "note", role: "status" });
  const recorder = button("", () => record(!rec), { class: "rec" });
  const only = button("Only my drums", () => app.edit(alone(app.song, mine, !isAlone(app.song))), { on: false });
  const clear = button("Clear mine", () => app.edit(withoutTaps(app.song, mine)));
  const undo = button("Undo", () => app.undo());
  const timing = button("Timing check", () => {
    if (check) return endCheck("");
    record(false);
    check = checkTiming((late) => {
      if (late !== null) shelf.setPrefs({ late: clamp(late, -0.1, 0.4) });
      endCheck(late === null ? "That was too uneven to tell. Try again, with one tap on every click." : `Done. Your taps come ${Math.abs(Math.round(late * 1000))} ms ${late < 0 ? "early" : "late"}, and that is evened out from now on.`);
    });
    refresh();
  });
  const endCheck = (text: string) => { check?.stop(); check = null; refresh(); note.textContent = text || note.textContent; };

  const refresh = () => {
    const { song } = app;
    recorder.textContent = rec ? "Stop recording" : "Record";
    recorder.classList.toggle("down", rec);
    timing.textContent = check ? "Stop the check" : "Timing check";
    recorder.disabled = check !== null;
    only.setAttribute("aria-pressed", String(isAlone(song)));
    const has = TAPS.some((id) => song.tracks[id].layers.some((l) => mine.includes(l.id)));
    clear.disabled = !has;
    undo.disabled = !app.canUndo;
    note.textContent = check ? "Tap any pad on every click, with the sound as loud as you like it." : rec ? "Tap along. The loop is two bars, and every tap lands on the beat. Higher on a pad is louder." : has ? "Your drums are in the song. The Edit screen shows every hit." : "Try the pads, then press Record. Do the timing check first if your taps land in the wrong place.";
    TAPS.forEach((id, row) => cells[row].forEach((el, s) => {
      const at = song.tracks[id].layers.filter((l) => l.on && l.steps).map((l) => ({ own: mine.includes(l.id), v: l.hits.find((x) => x.s === s % l.steps)?.v ?? 0 })), own = at.find((x) => x.own && x.v);
      el.className = own ? "mine" : at.some((x) => x.v) ? "old" : "";
      if (own) el.style.setProperty("--v", String(own.v));
    }));
  };
  let lit = -1;
  const off = onFrame(() => {
    const now = feed.playing ? Math.floor((feed.cycle + (feed.bar % 1)) * 16) % LOOP : -1;
    if (now === lit) return;
    for (const row of cells) { row[lit]?.classList.remove("now"); row[now]?.classList.add("now"); }
    lit = now;
  });
  const follow = app.on("song", refresh);
  // Not the "play" of the app: that also comes when the sounds are there and the first bar is not yet.
  const stopped = engine.on("state", () => { if (rec && !engine.active) record(false); });
  refresh();
  overlay("Tap Kit", () => [
    h("div", { class: "beats", "aria-hidden": "true" }, ...cells.flat()), h("div", { class: "kit-pads" }, ...pads), note,
    h("div", { class: "row even" }, recorder, only), h("div", { class: "row even" }, undo, clear, timing),
  ], "", () => { off(); app.off("song", follow); stopped(); check?.stop(); engine.hold = held; });
}
