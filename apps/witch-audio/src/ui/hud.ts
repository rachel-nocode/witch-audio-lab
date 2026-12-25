// The head-up display: the readings that float on the windshield. The song slides by as a tape,
// energy and loudness are moving scales, a frame locks on to the loudest part, and two notes at
// the foot say what is happening and what comes next.
import { app } from "../app/app.ts";
import { live as set } from "../app/live.ts";
import { sectionStart } from "../engine/conductor.ts";
import { engine } from "../engine/engine.ts";
import { FLOOR, feed } from "../pictures/feed.ts";
import type { Windshield } from "../pictures/windshield.ts";
import { TRACKS, songBars, trackIndex } from "../types.ts";
import { clamp, drag, fill, h, svg } from "./dom.ts";
import { onFrame } from "./frame.ts";
import { Aim, BAR, legsOf, notesOf, wayRound } from "./readings.ts";
import { TRACK_NAMES, sectionName } from "./words.ts";

/** The display is drawn for a stage of this size and grows with it, up to half as big again. */
const WIDE = 390, TALL = 300, MOST = 1.5;
/** An instrument needs this much height to be read. */
const ROOMY = 88;
/** Seconds between two changes of a number, so it can be read. */
const PACE = 0.12;
/** Seconds that the tape stays where a finger left it. */
const LOOK = 2.5;

/** Screen pixels per unit of the display. */
let u = 1;

const write = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
/** How far something moves toward its goal in this moment. */
const pull = (speed: number) => 1 - Math.exp(-feed.dt * speed);

/** The song, sliding by under a fixed mark. Slide it to look ahead, tap a section to go there. */
function tape() {
  const course = h("div", { class: "course" }), number = h("b");
  const el = h("div", { class: "tape", role: "group", "aria-label": "Sections of the song" }, course);
  const box = h("div", { class: "bar-box", "aria-hidden": "true" }, svg(68, 30, "M1 8.5H28L34 1.5L40 8.5H67V29H1Z"), h("small", null, "Bar"), number);
  let legs: HTMLElement[] = [], long = 1, half = 0, shape = "", lit = "";
  let at = 0, from = 0, rest = 0, held = false, touched = -1e9;

  const draw = () => {
    const list = legsOf(app.song, half + 4), next = JSON.stringify(list);
    if (next === shape) return;
    shape = next;
    lit = "";
    long = songBars(app.song);
    legs = list.map(({ i, at, bars, name, full }) => {
      // Before its start and after its end the song goes round. Those copies are only there for the eye.
      const twin = at < 0 || at >= long;
      return h("button", { type: "button", class: "leg", "data-i": i, "data-at": at, "data-twin": twin, tabindex: twin ? -1 : null, "aria-hidden": twin ? "true" : null, "aria-label": `${sectionName(app.song.sections[i].kind)}, ${bars} bars`, style: `--at:${at};--bars:${bars};--full:${full.toFixed(3)}` }, name);
    });
    fill(course, ...legs);
  };

  const legOf = (target: EventTarget | null) => (target as Element | null)?.closest<HTMLElement>(".leg");
  const go = (target: EventTarget | null) => { const leg = legOf(target); if (leg) app.goTo(Number(leg.dataset.i)); };
  drag(el, {
    start: () => { held = true; from = at; },
    move: (d) => { at = from - d.dx / (BAR * u); },
    end: (d, tapped) => {
      held = false;
      touched = performance.now();
      rest = tapped ? 0 : LOOK;
      if (tapped) go(d.target);
    },
  });
  // Keyboards and screen readers send nothing but the click.
  el.addEventListener("click", (e) => { if (performance.now() - touched > 500) go(e.target); });
  el.addEventListener("focusin", (e) => {
    const leg = legOf(e.target);
    if (!leg?.matches(":focus-visible")) return;
    at = Number(leg.dataset.at);
    rest = LOOK;
  });

  /** `goal` is where the song is, in bars from its start. */
  const move = (goal: number, here: number) => {
    rest = Math.max(0, rest - feed.dt);
    const way = wayRound(at, goal, long);
    if (!held && !rest) at += way * pull(9);
    at = ((at % long) + long) % long;
    course.style.transform = `translateX(${(-at * BAR * u).toFixed(2)}px)`;
    write(number, String(Math.floor(Math.abs(way) < 0.5 ? goal + 1e-6 : at) + 1).padStart(3, "0"));
    const wait = engine.nextSection, key = `${here} ${wait}`;
    if (key === lit) return;
    lit = key;
    for (const leg of legs) {
      const i = Number(leg.dataset.i);
      leg.toggleAttribute("data-here", i === here && leg.dataset.twin === undefined);
      leg.toggleAttribute("data-next", i === wait);
    }
  };
  /** `width` is that of the glass, in screen pixels. */
  const fit = (width: number) => {
    half = width / 2 / (BAR * u);
    draw();
  };
  app.on("song", draw);
  return { el, box, fit, move };
}

/** A scale that slides behind its reading. Its marks stand 24 units apart. */
function scale(side: "left" | "right", name: string, from: number, to: number, step: number) {
  const marks = Array.from({ length: (to - from) / step + 1 }, (_, k) => h("i", { style: `--n:${k}` }, String(from + k * step)));
  const strip = h("div", { class: "marks" }, ...marks), number = h("b");
  const el = h("div", { class: `scale ${side}`, "aria-hidden": "true" },
    h("small", null, name), h("div", { class: "window" }, strip),
    h("div", { class: "reading" }, svg(50, 22, side === "left" ? "M1 1H40L49 11L40 21H1Z" : "M49 1H10L1 11L10 21H49Z"), number));
  return {
    el,
    number,
    move: (v: number) => { strip.style.transform = `translateY(${(((clamp(v, from, to) - from) / step) * 24 * u).toFixed(1)}px)`; },
  };
}

/** The frame that locks on to a part of the picture. */
function target() {
  const frame = svg(42, 42, "M1 12V1H12M30 1H41V12M41 30V41H30M12 41H1V30"), name = h("b"), level = h("span");
  const el = h("div", { class: "target", "aria-hidden": "true" }, frame, h("p", null, name, level));
  const aim = new Aim();
  let x = 0, y = 0;
  /** Waits in the middle until there is something to aim at. */
  const move = (glass: Windshield, slow: boolean) => {
    const { room, spots } = glass;
    if (!room) return;
    const { playing } = feed, silent = playing && feed.energy < 0.015;
    const wish = (app.tab === "edit" || app.tab === "code") && app.open ? trackIndex(app.track) : -1;
    const on = playing ? aim.follow(feed.level, feed.dt, (i) => !!spots[i], wish) : -1;
    const says = !playing ? (app.busy ? "Loading" : "Standby") : silent ? "No signal" : "";
    const middle = [room.x + room.w / 2, room.y + room.h / 2] as const, spot = says ? middle : spots[on];
    // It glides from part to part, but shows up right where it belongs.
    const k = el.classList.contains("on") ? pull(8) : 1;
    el.classList.toggle("on", !!spot);
    if (!spot) return;
    const edge = Math.min(room.h / 2, 21 * u);
    x += (spot[0] - x) * k;
    y += (clamp(spot[1], room.y + edge, room.y + room.h - edge) - y) * k;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    frame.style.transform = `scale(${(says ? 1.35 : 1.12 - 0.2 * feed.level[on]).toFixed(3)})`;
    // The name stands under the frame, near the foot above it, and in a low room beside it.
    const flat = room.h < 100 * u, low = room.y + room.h - (el.dataset.name === "above" ? 52 : 44) * u;
    const place = !flat ? (y > low ? "above" : "below") : x > middle[0] + 4 ? "left" : "right";
    if (el.dataset.name !== place) el.dataset.name = place;
    el.classList.toggle("idle", !!says);
    write(name, says || TRACK_NAMES[TRACKS[on]]);
    if (says || slow) write(level, says ? "" : String(Math.round(feed.level[on] * 100)));
  };
  return { el, move };
}

/** A note at the foot: a few small words, and one line to read at a glance. */
function note(cls: string) {
  const small = h("small"), text = h("b"), el = h("p", { class: cls }, small, text);
  return { el, set: ([a, b]: [string, string]) => { write(small, a); write(text, b); } };
}

export function hud(glass: Windshield): HTMLElement {
  const song = tape(), energy = scale("left", "ENERGY", 0, 100, 10), loud = scale("right", "LOUD dB", FLOOR, 0, 2), lock = target();
  const ladder = svg(160, 100, "M4 50H56M104 50H156", "M22 14V8H58M102 8H138V14", "M22 86V92H34M40 92H46M52 92H58M102 92H108M114 92H120M126 92H138V86");
  const craft = svg(40, 28, "M1 14H13M27 14H39M20 7V1M13 14a7 7 0 1 0 14 0a7 7 0 1 0 -14 0");
  const view = h("div", { class: "view-port", "aria-hidden": "true" }, h("div", { class: "horizon" }, ladder), craft);
  const now = note("now"), next = note("next");
  const el = h("div", { class: "hud" }, song.el, song.box, energy.el, view, loud.el, h("div", { class: "foot" }, now.el, next.el), lock.el);

  /** Tells the pictures where they are free of readings. */
  const measure = () => {
    if (!glass.shown) return;
    const all = el.getBoundingClientRect(), free = view.getBoundingClientRect();
    const top = Math.max(free.top, song.box.getBoundingClientRect().bottom);
    glass.room = { x: free.left - all.left, y: top - all.top, w: free.width, h: free.bottom - top };
    glass.top = song.el.offsetHeight;
    glass.low = free.height < ROOMY;
  };
  new ResizeObserver(([{ contentRect: { width, height } }]) => {
    if (!width) return;
    u = clamp(Math.min(width / WIDE, height / TALL), 1, MOST);
    el.parentElement?.style.setProperty("--u", `${u}px`);
    song.fit(width);
    measure();
  }).observe(el);

  let wait = 0, power = 0, wide = false;
  onFrame(() => {
    // Cleared away, the display rests. Where there is no place for the picture, its tape is up all the same.
    if (glass.bare && glass.shown) return;
    const { song: { sections, macros, drift }, calm } = app, here = app.here;
    // While another song is still on its way, the display shows where that one will start.
    const live = feed.playing && feed.song.id === app.song.id, at = live ? feed.sectionAt * sections[here].bars : 0;
    wait -= feed.dt;
    const slow = wait <= 0;
    if (slow) wait = PACE;
    song.move(sectionStart(app.song, here) + at, here);
    // Pictures go on moving a little without sound, the reading does not.
    power += ((feed.playing ? feed.energy : 0) - power) * pull(8);
    energy.move(power * 100);
    loud.move(feed.loud);
    lock.move(glass, slow);
    if (wide !== !!glass.panel?.bleed) {
      wide = !wide;
      el.classList.toggle("wide", wide);
      measure();
    }
    if (wide) {
      const sway = calm ? 0 : drift, hit = calm ? 0 : feed.pulse[0], { now: t } = feed;
      ladder.style.transform = `translateY(${((macros.mood - 0.5) * 0.4 * (glass.room?.h ?? 0)).toFixed(1)}px) rotate(${((macros.groove - 0.5) * -26 + Math.sin(t * 0.35) * sway * 3).toFixed(2)}deg)`;
      craft.style.transform = `translate(${(Math.sin(t * 0.5) * sway * 9 * u).toFixed(1)}px, ${(-hit * 2.5 * u).toFixed(1)}px)`;
    }
    if (!slow) return;
    write(energy.number, String(Math.round(power * 100)));
    write(loud.number, feed.loud <= FLOOR ? "--" : String(Math.round(feed.loud) || 0));
    const notes = notesOf(app.song, here, Math.min(sections[here].bars - 1, Math.floor(at + 1e-6)), { says: live ? feed.line : "start at", jump: engine.nextSection, hold: engine.hold, endless: app.endless });
    now.set(notes.now);
    const { blend, waiting, next: coming } = set, mixing = (blend || waiting) && coming;
    next.set(mixing ? [blend?.length ? `mix ${blend.at}/${blend.length}` : "mix", mixing.name] : notes.next);
    next.el.dataset.kind = notes.next[0];
  });
  return el;
}
