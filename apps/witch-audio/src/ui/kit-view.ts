// Tap Kit: four big pads for two thumbs. What they play is put on the grid and stays in the song.
import { app } from "../app/app.ts";
import { shelf } from "../app/shelf.ts";
import { checkTiming } from "../app/timing.ts";
import type { Check } from "../app/timing.ts";
import { Dice, anySeed } from "../brain/dice.ts";
import { layersOn } from "../brain/form.ts";
import { makeLayer } from "../brain/parts.ts";
import { LOOP, TAPS, grooveFor, isTapped, makeRoom, roomIn, snap, tapIn, withoutTaps } from "../brain/taps.ts";
import type { Room, Tap } from "../brain/taps.ts";
import { VOICES } from "../brain/voices.ts";
import { engine } from "../engine/engine.ts";
import { feed } from "../pictures/feed.ts";
import type { Hit, Layer, Song } from "../types.ts";
import { button, choice, clamp, fill, h } from "./dom.ts";
import { onFrame } from "./frame.ts";
import { overlay } from "./parts.ts";
import { TRACK_NAMES } from "./words.ts";

/** For a song that has no such drum. */
const PLAIN: Record<Tap, string> = { kick: "k909", clap: "cp909", hats: "hh909", perc: "rimperc" };
/** The top of a pad is loud, its foot is soft. */
const SOFT = 0.35;
/** A finger that rests this long on a pad wants it to go on by itself, in milliseconds. */
const REST = 260;
/** A drum of the song stays away for so many bars after its pad was last played. */
const AWAY = 2;
const ROOMS: [Room, string][] = [["room", "Make room"], ["all", "Keep all"], ["mine", "Only mine"]];

/** A hit that sounds in the song from the next round on. It waits until its step has passed, or it would sound twice now. Times are those of the audio clock, because the steps start over when the song does. */
interface Waiting { id: Tap; hit: Hit; here: number; at: number }

/** The layers of a part that play in a section. Code that was typed plays instead of them all. */
function sounding({ tracks, sections }: Song, id: Tap, section: number): Layer[] {
  const live = tracks[id].code === undefined ? tracks[id].layers.filter((l) => l.on) : [];
  return live.slice(0, layersOn(live.length, sections[section]?.on[id] ?? 0));
}

/** The layers that taps go to: those of the last time, or fresh ones that sound like the drums in the song. */
function layersFor({ tracks }: Song): Record<Tap, Layer> {
  const dice = new Dice(anySeed(), "taps");
  const layer = (id: Tap) => {
    const { layers } = tracks[id];
    return layers.find((l) => l.tapped) ?? makeLayer(layers.find((l) => VOICES[l.voice].play === "hit")?.voice ?? PLAIN[id], dice, { steps: LOOP });
  };
  return Object.fromEntries(TAPS.map((id) => [id, layer(id)])) as Record<Tap, Layer>;
}

/** Call it from a tap. */
export function openKit() {
  const layers = layersFor(app.song), heldBefore = engine.hold;
  const hits: Partial<Record<Tap, (v: number, at?: number) => void>> = {};
  const groovesNow = () => { const seed = anySeed(); return Object.fromEntries(TAPS.map((id) => [id, grooveFor(withoutTaps(app.song), id, seed)])) as Record<Tap, Hit[]>; };
  let grooves = groovesNow(), room = roomIn(app.song), waiting: Waiting[] = [];
  /** Pads under a finger: how hard, since when, and the time of the last step they played. */
  const held = new Map<Tap, { v: number; since: number; at: number }>();
  /** Drums of the song that are silent while their pad is played, until a time. */
  const away = new Map<Tap, number>();
  let rec = false, check: Check | null = null;
  for (const id of TAPS) void engine.drum(app.song, id, layers[id]).then((play) => { hits[id] = play; }, (e: Error) => { note.textContent = e.message; });

  const record = (on: boolean) => {
    rec = on;
    engine.hold = on || heldBefore;
    if (on) app.start();
    refresh();
  };
  const comeBack = (id: Tap) => { if (away.delete(id)) engine.covered.delete(id); };
  /** Lets the drum of the song step aside for its pad, as long as nothing was recorded for it. */
  const giveWay = (id: Tap, now: number) => {
    if (room === "all" || app.song.tracks[id].layers.some((l) => l.tapped)) return comeBack(id);
    if (!away.has(id) && engine.covered.has(id)) return;
    engine.covered.add(id);
    away.set(id, now + AWAY * 16 * engine.sixteenth);
  };
  /** Puts hits into the song whose step has passed. */
  const keep = (all = false) => {
    const time = engine.nextStep()?.at ?? Infinity, now = waiting.filter((w) => all || time > w.at + 1.5 * engine.sixteenth);
    if (!now.length) return;
    waiting = waiting.filter((w) => !now.includes(w));
    app.edit(makeRoom(now.reduce((song, { id, hit, here }) => tapIn(song, id, layers[id], hit, here), app.song), room), { tag: "taps" });
    for (const { id } of now) comeBack(id);
  };
  /** Records a hit, if there is a recording. */
  const write = (id: Tap, s: number, v: number, here: number, at: number) => {
    if (!rec) return;
    if (app.song.tracks[id].code !== undefined) return void (note.textContent = `${TRACK_NAMES[id]} plays code that you wrote, so taps are heard but not kept.`);
    waiting.push({ id, hit: { s, v: Math.round(v * 100) / 100 }, here, at });
  };
  /** When a step sounds, on the audio clock. */
  const timeOf = ({ at, step }: { at: number; step: number }) => at + (step % 2 ? app.song.swing * engine.sixteenth : 0);

  const tap = (id: Tap, v: number) => {
    if (check) return check.tap();
    if (app.song.tracks[id].mute) app.editTrack(id, { mute: false }, { mixer: true });
    const now = engine.where();
    if (!now || now.song.id !== app.song.id) return hits[id]?.(v);
    const help = !shelf.prefs.loose, at = (now.place.cycle + now.at) * 16 - (shelf.prefs.late ?? 0) / engine.sixteenth;
    const s = snap(at, app.song.swing, help ? grooves[id] : undefined), next = engine.nextStep(), early = next && next.step % LOOP === s ? next : null;
    // A tap that comes early waits for its step. One that comes late is heard at once, and is on time in the next round.
    hits[id]?.(v, help && early ? timeOf(early) : undefined);
    const time = (next?.at ?? 0) - (early ? 0 : engine.sixteenth);
    giveWay(id, time);
    write(id, s, v, now.place.section, time);
    if (help) held.set(id, { v, since: performance.now(), at: time });
  };
  /** A pad that is held plays the groove by itself. Every step is handed over shortly before it sounds. */
  const goOn = () => {
    const next = engine.nextStep(), now = engine.where();
    if (!next || !now || now.song.id !== app.song.id) return;
    for (const [id, finger] of held) {
      if (performance.now() - finger.since < REST || next.at < finger.at + engine.sixteenth / 2) continue;
      finger.at = next.at;
      const s = next.step % LOOP, hit = grooves[id].find((x) => x.s === s);
      // What was recorded on this step sounds anyway.
      if (!hit || sounding(app.song, id, next.section).some((l) => l.tapped && l.hits.some((x) => x.s === s))) continue;
      const v = clamp(hit.v * (0.4 + 0.6 * finger.v));
      hits[id]?.(v, timeOf(next));
      giveWay(id, next.at);
      write(id, s, v, now.place.section, next.at);
    }
  };

  const pads = TAPS.map((id) => {
    const el = h("button", { type: "button", style: `--part:var(--${id})` }, h("b", null, TRACK_NAMES[id]), h("small", null, VOICES[layers[id].voice].label));
    const lit = (on: boolean) => () => { el.classList.toggle("down", on); if (!on) held.delete(id); };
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
  const rooms = h("div");
  const help = button("Groove help", () => { shelf.setPrefs({ loose: !shelf.prefs.loose }); held.clear(); refresh(); }, { on: false });
  const clear = button("Clear mine", () => { waiting = []; app.edit(withoutTaps(app.song)); grooves = groovesNow(); refresh(); });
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
    room = roomIn(song, room);
    fill(rooms, choice(ROOMS, room, (r) => {
      room = r;
      for (const id of [...away.keys()]) comeBack(id);
      const next = makeRoom(app.song, r);
      if (JSON.stringify(next.tracks) !== JSON.stringify(app.song.tracks)) app.edit(next);
      refresh();
    }, "seg", "The drums of the song"));
    const has = isTapped(song), helps = !shelf.prefs.loose;
    help.setAttribute("aria-pressed", String(helps));
    clear.disabled = !has;
    undo.disabled = !app.canUndo;
    note.textContent = check ? "Tap any pad on every click, with the sound as loud as you like it." : rec ? (helps ? "Tap when a pad lights up, or hold it and it plays the groove for you. Higher on a pad is louder." : "Tap along. The loop is two bars, and every tap lands on the beat. Higher on a pad is louder.") : has ? "Your drums are in the song. The Edit screen shows every hit." : helps ? "Tap when a pad lights up, or hold it and it plays the groove for you. Record keeps it in the song." : "Try the pads, then press Record. Do the timing check first if your taps land in the wrong place.";
    TAPS.forEach((id, row) => cells[row].forEach((el, s) => {
      const at = song.tracks[id].layers.filter((l) => l.on && l.steps).map((l) => ({ own: !!l.tapped, v: l.hits.find((x) => x.s === s % l.steps)?.v ?? 0 })), own = at.find((x) => x.own && x.v);
      el.className = own ? "mine" : at.some((x) => x.v) ? "old" : helps && grooves[id].some((x) => x.s === s) ? "hint" : "";
      if (own) el.style.setProperty("--v", String(own.v));
    }));
  };
  let lit = -1;
  const off = onFrame(() => {
    keep();
    goOn();
    const time = engine.nextStep()?.at ?? Infinity;
    for (const [id, until] of away) if (time >= until) comeBack(id);
    const now = feed.playing ? Math.floor((feed.cycle + (feed.bar % 1)) * 16) % LOOP : -1;
    if (now === lit) return;
    TAPS.forEach((id, i) => pads[i].classList.toggle("cue", !shelf.prefs.loose && !check && grooves[id].some((x) => x.s === now)));
    for (const row of cells) { row[lit]?.classList.remove("now"); row[now]?.classList.add("now"); }
    lit = now;
  });
  const follow = app.on("song", refresh);
  // Not the "play" of the app: that also comes when the sounds are there and the first bar is not yet.
  const stopped = engine.on("state", () => { if (rec && !engine.active) record(false); });
  const leave = () => { keep(true); for (const id of [...away.keys()]) comeBack(id); };
  refresh();
  overlay("Tap Kit", () => [
    h("div", { class: "beats", "aria-hidden": "true" }, ...cells.flat()), h("div", { class: "kit-pads" }, ...pads), note,
    h("div", { class: "row even" }, recorder, rooms), h("div", { class: "row even" }, help, undo, clear, timing),
  ], "", () => { leave(); off(); app.off("song", follow); stopped(); check?.stop(); engine.hold = heldBefore; });
}
