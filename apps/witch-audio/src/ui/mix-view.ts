// MIX: eight faders, the rooms they share, and how hard the kick pushes.
import { app } from "../app/app.ts";
import { alone } from "../brain/tasks.ts";
import { engine } from "../engine/engine.ts";
import { TRACKS, trackIndex } from "../types.ts";
import type { Song } from "../types.ts";
import { feed } from "../pictures/feed.ts";
import { button, h, slider } from "./dom.ts";
import { onFrame } from "./frame.ts";
import { fader } from "./parts.ts";
import { TRACK_NAMES } from "./words.ts";

const seconds = (v: number) => `${v.toFixed(1)} s`;

export function mixView(): HTMLElement {
  const strips = TRACKS.map((id) => {
    const at = () => app.song.tracks[id];
    const level = fader(TRACK_NAMES[id], () => id, { tall: true });
    const pan = slider({ label: `${TRACK_NAMES[id]} left and right`, value: at().pan, min: -1, max: 1, center: 0, rest: 0, word: ["left", "right"], input: (v) => app.editTrack(id, { pan: v }, { tag: `pan-${id}`, mixer: true }) });
    pan.el.classList.add("pan");
    const mute = button("M", () => app.editTrack(id, { mute: !at().mute }, { mixer: true }), { "aria-label": `Mute ${TRACK_NAMES[id]}` });
    const solo = button("S", () => app.editTrack(id, alone(app.song, id), { mixer: true }), { "aria-label": `Hear only ${TRACK_NAMES[id]}` });
    return { id, level, pan, mute, solo, el: h("div", { class: "strip8", style: `--part:var(--${id})` }, level.el, pan.el, h("div", { class: "ms" }, mute, solo)) };
  });

  const space = (key: "room" | "hall" | "tone" | "shimmer", label: string, min: number, max: number, show: (v: number) => string) =>
    slider({ label, value: app.song.space[key], min, max, step: (max - min) / 100, show, input: (v) => app.edit({ ...app.song, space: { ...app.song.space, [key]: v } }, { tag: `space-${key}`, mixer: true }) });
  const room = space("room", "Room", 0.2, 3, seconds);
  const hall = space("hall", "Hall", 1, 14, seconds);
  const tone = space("tone", "Hall tone", 800, 12000, (v) => (v < 3000 ? "dark" : v < 6500 ? "warm" : "bright"));
  const shimmer = space("shimmer", "Shimmer", 0, 0.7, (v) => (v < 0.02 ? "off" : `${Math.round(v * 100)}`));
  const setPump = (part: Partial<Song["pump"]>, tag: string) => app.edit({ ...app.song, pump: { ...app.song.pump, ...part } }, { tag });
  const pump = slider({ label: "Pump", value: app.song.pump.depth, step: 0.02, show: (v) => (v < 0.03 ? "off" : `${Math.round(v * 100)}`), input: (v) => setPump({ depth: v }, "pump") });
  const length = slider({ label: "Pump length", value: app.song.pump.beats, min: 0.2, max: 2, step: 0.05, show: (v) => `${v.toFixed(2)} beats`, input: (v) => setPump({ beats: v }, "pump-length") });
  const swing = slider({ label: "Swing", value: app.song.swing, max: 0.6, step: 0.01, show: (v) => (v < 0.015 ? "straight" : `${Math.round(v * 100)}`), input: (v) => app.edit({ ...app.song, swing: v }, { tag: "swing" }) });
  const volume = slider({ label: "Volume", value: 0.9, step: 0.01, rest: 0.9, input: (v) => engine.setVolume(v) });

  const refresh = () => {
    const { tracks, space: s, pump: p } = app.song;
    for (const x of strips) {
      const t = tracks[x.id];
      x.level.set(t.level);
      x.pan.set(t.pan);
      x.mute.setAttribute("aria-pressed", String(t.mute));
      x.solo.setAttribute("aria-pressed", String(t.solo));
      x.el.classList.toggle("none", !t.layers.length && !t.code);
    }
    room.set(s.room);
    hall.set(s.hall);
    tone.set(s.tone);
    shimmer.set(s.shimmer);
    pump.set(p.depth);
    length.set(p.beats);
    swing.set(app.song.swing);
  };
  app.on("song", refresh);
  refresh();
  onFrame(() => {
    if (app.tab !== "mix" || !app.open) return;
    for (const x of strips) x.el.style.setProperty("--level", feed.level[trackIndex(x.id)].toFixed(3));
  });
  const flat = () => app.edit({ ...app.song, tracks: Object.fromEntries(TRACKS.map((id) => [id, { ...app.song.tracks[id], level: 0, pan: 0, mute: false, solo: false }])) as Song["tracks"] }, { mixer: true });
  return h("div", { class: "view mix" },
    h("div", { class: "faders" }, ...strips.map((s) => s.el)),
    h("div", { class: "sliders" }, ...[volume, swing, pump, length, room, hall, tone, shimmer].map((s) => s.el)),
    h("div", { class: "row even" }, button("Back to the original mix", flat)));
}
