// EDIT: one part at a time. Its sounds, its notes, its knobs.
import { app } from "../app/app.ts";
import { reroll, revoice, setChords } from "../brain/compose.ts";
import { voiceAll } from "../brain/harmony.ts";
import { makeLayer } from "../brain/parts.ts";
import { Dice } from "../brain/dice.ts";
import { alone } from "../brain/tasks.ts";
import { VOICES, choicesFor } from "../brain/voices.ts";
import { engine } from "../engine/engine.ts";
import { NO_KNOBS } from "../types.ts";
import type { Chord, KnobId, Layer, Quality } from "../types.ts";
import { button, choice, fill, h, icon, iconButton, slider } from "./dom.ts";
import { onFrame } from "./frame.ts";
import { fader, overlay, stepper } from "./parts.ts";
import { Roll } from "./roll.ts";
import { KNOB_WORDS, TRACK_NAMES } from "./words.ts";

const PLAY_NAMES = { hit: "Hits", note: "Notes", chord: "Chords", bed: "Textures" };
const QUALITIES: [Quality, string][] = [["tri", "Plain"], ["7", "7"], ["9", "9"], ["11", "11"], ["sus2", "sus2"], ["sus4", "sus4"], ["add9", "add9"], ["6", "6"], ["5", "Power"]];

const track = () => app.song.tracks[app.track];
const setLayers = (layers: Layer[], lock = track().lock) => app.editTrack(app.track, { layers, lock });

/** The sound list. Every tap plays the sound and puts it in. */
function pickSound(now: Layer | null, take: (voice: string) => Layer | null) {
  let chosen = now?.voice;
  overlay(now ? `Sound: ${TRACK_NAMES[app.track]}` : `Add to ${TRACK_NAMES[app.track]}`, () => {
    const kinds = (["hit", "note", "chord", "bed"] as const).filter((k) => !now || VOICES[now.voice].play === k);
    return kinds.map((kind) => {
      const list = choicesFor(app.track).filter((id) => VOICES[id].play === kind);
      if (!list.length) return null;
      const grid = h("div", { class: "sounds" });
      const draw = () => fill(grid, ...list.map((id) => button(VOICES[id].label, () => {
        chosen = id;
        const layer = take(id);
        if (layer) void engine.audition(app.song, app.track, layer);
        draw();
      }, { on: chosen === id })));
      draw();
      return h("section", null, kinds.length > 1 ? h("h3", null, PLAY_NAMES[kind]) : null, grid);
    });
  });
}

/** Puts a changed layer in the place of the one before. */
function putBack(layer: Layer): Layer {
  setLayers(track().layers.map((l) => (l.id === layer.id ? layer : l)), true);
  return layer;
}

function pickChord(index: number) {
  const count = Math.max(...app.song.chords.map((c) => c.notes.length));
  const o = overlay(`Chord ${index + 1}`, (close) => {
    const { song } = app, chord = song.chords[index];
    if (!chord) return [];
    const change = (part: Partial<Chord>) => {
      app.edit(setChords(song, song.chords.map((c, i) => (i === index ? { ...c, ...part } : c))), { tag: `chord-${index}` });
      o.redraw();
    };
    const names = [0, 1, 2, 3, 4, 5, 6].map((deg) => [String(deg), voiceAll(song.root, song.scale, [{ deg, acc: 0, q: chord.q, bars: 1 }], { count, center: 62, span: 16 })[0].name] as const);
    return [
      h("section", null, h("h3", null, "Root"), choice(names, chord.acc ? undefined : String(((chord.deg % 7) + 7) % 7), (d) => change({ deg: Number(d), acc: 0 }), "sounds four")),
      h("section", null, h("h3", null, "Color"), choice(QUALITIES, chord.q, (q) => change({ q }), "sounds four")),
      h("section", null, h("h3", null, "Length in bars"), choice([["0.5", "½"], ["1", "1"], ["2", "2"], ["4", "4"], ["8", "8"]], String(chord.bars), (b) => change({ bars: Number(b) }), "seg")),
      h("div", { class: "row even" },
        button("Add one after", () => { app.edit(setChords(song, [...song.chords.slice(0, index + 1), { ...chord, deg: (chord.deg + 3) % 7 }, ...song.chords.slice(index + 1)])); close(); }),
        button("Remove", () => { app.edit(setChords(song, song.chords.filter((_, i) => i !== index))); close(); }, { disabled: song.chords.length < 2 })),
    ];
  });
}

export function editView(): HTMLElement {
  const roll = new Roll(() => drawChips());
  const mute = button("M", () => app.editTrack(app.track, { mute: !track().mute }, { mixer: true }), { "aria-label": "Mute this part" });
  const solo = button("S", () => app.editTrack(app.track, alone(app.song, app.track), { mixer: true }), { "aria-label": "Hear only this part" });
  const lock = button("", () => { app.editTrack(app.track, { lock: !track().lock }, { mixer: true }); app.say(track().lock ? "Locked: New leaves this part alone." : "Unlocked."); }, { "aria-label": "Lock this part", class: "round" });
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Sounds in this part" });
  const chords = h("div", { class: "chords", role: "group", "aria-label": "Chords" });
  const pager = h("div", { class: "row fit tools" });
  const byHand = h("div", { class: "empty" });
  const body = h("div", { class: "grid-box" }, roll.canvas);

  const drawChips = () => {
    const { layers } = track(), cur = roll.current;
    fill(chips, ...layers.map((l) => {
      const on = l.id === cur?.id;
      const b = button(VOICES[l.voice].label, () => {
        if (on) return pickSound(l, (v) => putBack(revoice(track().layers.find((x) => x.id === l.id) ?? l, v)));
        roll.layer = l.id;
        roll.center();
        refresh();
      }, { on, title: on ? "Tap again to change the sound" : "Show this sound" });
      if (on) b.append(h("i", { class: "more" }));
      b.classList.toggle("dimmed", !l.on);
      return b;
    }), iconButton("plus", "Add a sound", () => {
      let added = "";
      pickSound(null, (voice) => {
        const cur = track().layers.find((l) => l.id === added);
        const layer = { ...makeLayer(voice, new Dice(Date.now()), {}), ...(cur ? { id: cur.id, hits: cur.hits, notes: cur.notes } : {}) };
        added = roll.layer = layer.id;
        setLayers(cur ? track().layers.map((l) => (l.id === cur.id ? layer : l)) : [...track().layers, layer], true);
        return layer;
      });
    }));
  };

  const steps = stepper({
    label: "Steps", min: 1, max: 128, get: () => roll.current?.steps ?? 16,
    set: (v) => change((l) => ({ ...l, steps: Math.round(v), hits: l.hits.filter((x) => x.s < v), notes: l.notes.filter((n) => n.s < v).map((n) => ({ ...n, d: Math.min(n.d, v - n.s) })) }), "steps"),
  });
  const change = (fn: (l: Layer) => Layer, tag?: string) => {
    const cur = roll.current;
    if (cur) app.editTrack(app.track, { layers: track().layers.map((l) => (l.id === cur.id ? fn(l) : l)), lock: true }, { tag: tag && `${tag}-${cur.id}` });
  };
  const double = () => change((l) => ({ ...l, steps: l.steps * 2, hits: [...l.hits, ...l.hits.map((x) => ({ ...x, s: x.s + l.steps }))], notes: [...l.notes, ...l.notes.map((n) => ({ ...n, s: n.s + l.steps }))] }));
  const drawTools = () => {
    const cur = roll.current, { mode } = roll;
    fill(pager,
      ...(roll.pages > 1 ? [choice(Array.from({ length: Math.min(8, roll.pages) }, (_, i) => [String(i), String(i + 1)] as const), String(roll.page), (p) => { roll.page = Number(p); drawTools(); roll.draw(); }, "seg pages", "Bar")] : []),
      ...(mode === "note" ? [h("div", { class: "seg pages" }, button("▲", () => roll.scroll(7), { "aria-label": "Higher notes" }), button("▼", () => roll.scroll(-7), { "aria-label": "Lower notes" }))] : []),
      mode !== "bed" && steps.el,
      mode !== "bed" && button("×2", double, { "aria-label": "Double the loop", disabled: !cur || cur.steps > 64 }),
      mode !== "bed" && button("Clear", () => change((l) => ({ ...l, hits: [], notes: [] }))),
      cur && button(cur.on ? "Off" : "On", () => change(({ hushed: _, ...l }) => ({ ...l, on: !l.on })), { "aria-label": cur.on ? "Switch this sound off" : "Switch this sound on" }),
      cur && iconButton("bin", "Remove this sound", () => { setLayers(track().layers.filter((l) => l.id !== cur.id), true); }));
  };

  const knobs = (Object.keys(KNOB_WORDS) as KnobId[]).map((id) => {
    const [label, low, high] = KNOB_WORDS[id];
    const oneWay = id === "drive";
    return { id, ...slider({ label, value: track().knobs[id], min: oneWay ? 0 : -1, max: 1, center: 0, rest: 0, word: [low, high], input: (v) => app.editTrack(app.track, { knobs: { ...track().knobs, [id]: v } }, { tag: `knob-${id}-${app.track}` }) }) };
  });
  const level = fader("Level", () => app.track, { center: 0, unit: " dB" });

  const again = (what: "all" | "notes" | "sound") => () => {
    const next = reroll(app.song, app.track, what);
    if (next === app.song) return app.say("This sound is only held, so it has no other notes. Try a new sound.");
    if (track().lock && what !== "sound") app.say("This part was locked. You asked for a new one, so here it is.");
    app.edit(next);
  };

  const refresh = () => {
    if (app.tab !== "edit") return;
    const t = track();
    mute.setAttribute("aria-pressed", String(t.mute));
    solo.setAttribute("aria-pressed", String(t.solo));
    lock.setAttribute("aria-pressed", String(t.lock));
    fill(lock, icon(t.lock ? "lock" : "open"));
    const hand = t.code !== undefined;
    byHand.hidden = !hand && t.layers.length > 0;
    body.hidden = pager.hidden = hand;
    chips.style.visibility = hand ? "hidden" : "";
    if (hand) {
      fill(byHand, h("p", null, "This part plays code you wrote yourself."), h("div", { class: "row even" }, button("Open the code", () => app.openTab("code")), button("Back to the grid", () => app.editTrack(app.track, { code: undefined }), { disabled: !t.layers.length })));
    } else if (!t.layers.length) fill(byHand, h("p", null, "Nothing plays here yet."), button("Write something", again("all"), { class: "hot" }));
    roll.center();
    drawChips();
    drawTools();
    steps.refresh();
    const showChords = !hand && (app.track === "keys" || app.track === "bass");
    chords.hidden = !showChords;
    if (showChords) fill(chords, ...app.song.chords.map((c, i) => { const b = button(c.name, () => pickChord(i), { style: `flex-grow:${c.bars}` }); b.append(h("small", null, c.bars === 0.5 ? "½" : String(c.bars))); return b; }));
    for (const k of knobs) k.set(t.knobs[k.id]);
    level.set(t.level);
    roll.draw();
  };
  app.on(["song", "view"], refresh);
  onFrame(() => {
    if (app.tab === "edit" && app.open) roll.frame();
  });
  new ResizeObserver(() => roll.draw()).observe(roll.canvas);
  queueMicrotask(refresh);

  return h("div", { class: "view edit" },
    h("div", { class: "head" }, chips, h("div", { class: "seg" }, mute, solo), lock),
    chords, byHand, body,
    h("div", { class: "row even" }, button("New notes", again("notes")), button("New sound", again("sound")), button("New part", again("all"))),
    pager,
    h("div", { class: "sliders" }, ...knobs.map((k) => k.el), level.el),
    h("div", { class: "row even" }, button("Reset knobs", () => app.editTrack(app.track, { knobs: { ...NO_KNOBS } }))));
}
