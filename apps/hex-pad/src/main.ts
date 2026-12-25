// Hex Pad: twists for the parts of the open song. They are made with the pads or painted into
// the phrase, and the DAW plays them. This page has no sound of its own.
import { PARTS, findLink } from "@repo/suite/link";
import type { Bar, Link, Part } from "@repo/suite/link";
import { NO_TWISTS, TWISTS, addTwist } from "@repo/suite/twists";
import type { Twist, Twists } from "@repo/suite/twists";
import { Lanes } from "./lanes.ts";
import type { Scene } from "./lanes.ts";
import { Pads } from "./pads.ts";
import { held, listed, resized, stepsOf } from "./phrase.ts";
import type { Brush } from "./phrase.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pressed = (el: HTMLElement, on: boolean) => el.setAttribute("aria-pressed", String(on));

const CHANGE = [["Never", 0], ["A little", 0.25], ["Often", 0.6], ["Always", 1]] as const;
const BARS = [["2 bars", 2], ["4 bars", 4], ["8 bars", 8]] as const;
/** A short tap still twists this many sixteenths. */
const LEAST = 2;

const link = findLink();
document.documentElement.classList.toggle("linked", link !== null);
if (link) join(link);
else new Pads($("pads"), { press() {}, release() {}, changed() {} }).draw();

function join(link: Link) {
  const { twists } = link;
  let song = "", bars: Bar[] = [], keeps = true, last: Twists[] = [], live: { from: number; brush: Brush; parts: Part[] } | null = null;
  let beats = {} as Scene["beats"], round = -1, scene: Scene;
  /** The parts that the pads twist. The floor stays steady at first. */
  const picked = new Set<Part>(PARTS.filter((p) => p !== "kick" && p !== "bass"));
  const say = (text: string) => { $("say").textContent = text; };
  const parts = () => PARTS.filter((p) => picked.has(p) && beats[p]);
  const hint = () => say(parts().length ? `Hold a pad to twist ${parts().length === PARTS.length ? "everything" : listed(parts())}` : "Pick a part on the left for the pads");

  /** Puts twists into the song. */
  const set = (next: Twists, news?: string) => {
    last = [...last.slice(-30), twists.now];
    twists.set(next);
    if (news) say(news);
  };

  const pads = new Pads($("pads"), {
    press(brush) {
      if (!parts().length) return hint();
      const from = twists.hold(parts(), brush.fx, brush.size);
      if (from === null) {
        link.play();
        return say(`The song starts. ${TWISTS[brush.fx].name}: ${TWISTS[brush.fx].about.toLowerCase()}`);
      }
      live = { from, brush, parts: parts() };
      say(`${TWISTS[brush.fx].name} on ${listed(live.parts)}`);
    },
    release() {
      const to = twists.release(LEAST), was = live;
      live = null;
      if (!was || to === null || !keeps) return;
      const { now } = twists, place = held(was.from, to, stepsOf(now));
      const list = was.parts.reduce((all, part) => addTwist(all, { part, ...was.brush, ...place }), now.list);
      set({ ...now, list }, `${TWISTS[was.brush.fx].name} on ${listed(was.parts)} stays in the song`);
    },
    changed: () => {},
  });
  const lanes = new Lanes($<HTMLCanvasElement>("lanes"), $("roll"), { scene: () => scene, brush: () => pads.brush, set: (list, news) => set({ ...twists.now, list }, news) });

  // ---- the parts

  const heads = PARTS.map((part) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = part;
    b.style.setProperty("--part", `var(--${part})`);
    b.addEventListener("click", () => {
      if (!picked.delete(part)) picked.add(part);
      pressed(b, picked.has(part));
      hint();
    });
    pressed(b, picked.has(part));
    $("heads").append(b);
    return { part, el: b };
  });

  // ---- the row of tools

  const choice = (id: string, options: readonly (readonly [string, number])[], pick: (n: number) => void) => options.map(([name, n]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = name;
    b.addEventListener("click", () => pick(n));
    $(id).append(b);
    return { n, el: b };
  });
  const change = choice("change", CHANGE, (n) => set({ ...twists.now, change: n }, n ? "New twists come and go by themselves, shown in red" : "Every round plays what is written"));
  const length = choice("bars", BARS, (n) => set(resized(twists.now, n), `The twists come round every ${n} bars`));
  $("surprise").addEventListener("click", () => {
    const list = twists.invent();
    set({ ...twists.now, list }, list.length ? `New: ${listed(list.map((t) => `${TWISTS[t.fx].name.toLowerCase()} on ${t.part}`))}` : "This song has no parts to twist yet");
    if (!link.playing) link.play();
  });
  $("keep").addEventListener("click", () => {
    keeps = !keeps;
    pressed($("keep"), keeps);
    say(keeps ? "What you play on the pads stays in the song" : "What you play on the pads is only heard once");
  });
  $("undo").addEventListener("click", () => {
    const back = last.pop();
    if (back) twists.set(back);
    say(back ? "One step back" : "Nothing to take back");
  });
  $("clear").addEventListener("click", () => set({ ...twists.now, list: [], change: 0 }, "All twists are out of the song"));
  pressed($("keep"), keeps);

  // ---- the song

  /** The song, its look or its twists have changed. */
  const changed = () => {
    for (const [name, value] of Object.entries(link.look)) document.documentElement.style.setProperty(name, value);
    const { now } = twists;
    let news = false;
    if (link.song.id !== song) {
      song = link.song.id;
      last = [];
      news = true;
    }
    if (!link.playing) bars = [];
    beats = Object.fromEntries(PARTS.map((p) => [p, twists.beats(p)])) as Scene["beats"];
    if (news) hint();
    round = -1;
    for (const { part, el } of heads) el.classList.toggle("none", !beats[part]);
    for (const { n, el } of change) pressed(el, n === now.change);
    for (const { n, el } of length) pressed(el, n === now.bars);
    ($("undo") as HTMLButtonElement).disabled = !last.length;
    ($("clear") as HTMLButtonElement).disabled = !now.list.length && !now.change;
    lanes.dress();
    look();
    lanes.list();
    pads.draw();
  };

  /** Where the song is, in sixteenths from its start. */
  const place = (): number | null => {
    const t = link.ac.currentTime - Math.min(0.3, link.ac.outputLatency || 0), bar = bars.find((b) => t >= b.start && t < b.start + b.dur);
    return bar ? (bar.cycle + (t - bar.start) / bar.dur) * 16 : null;
  };

  const look = () => {
    const { now } = twists, steps = stepsOf(now), at = place(), turn = at === null ? 0 : Math.floor(at / steps);
    if (!scene || turn !== round || scene.list !== now.list) {
      scene = { steps, list: now.list, round: twists.round(turn * now.bars), beats, now: null, live: [] };
      const fresh = scene.round.filter((t) => t.fresh);
      if (fresh.length && turn !== round && !live) say(`This round: ${listed(fresh.map((t) => `${TWISTS[t.fx].name.toLowerCase()} on ${t.part}`))}`);
      round = turn;
    }
    scene.beats = beats;
    scene.now = at === null ? null : at % steps;
    scene.live = live && at !== null ? live.parts.map((part): Twist => ({ part, ...live!.brush, ...held(live!.from, Math.max(live!.from + 1, at), steps) })) : [];
  };

  const frame = () => {
    look();
    lanes.draw();
    for (const { part, el } of heads) el.style.setProperty("--level", twists.level(part).toFixed(3));
    next = requestAnimationFrame(frame);
  };
  let next = 0;
  scene = { steps: stepsOf(NO_TWISTS), list: [], round: [], beats, now: null, live: [] };
  changed();
  frame();

  const offs = [link.onChange(changed), link.onTick((tick) => { bars = [...bars.filter((b) => !tick.bars.some((x) => x.start === b.start)), ...tick.bars].slice(-6); })];
  addEventListener("resize", () => pads.draw());
  void document.fonts.ready.then(() => pads.draw());
  addEventListener("pagehide", () => {
    cancelAnimationFrame(next);
    twists.release();
    for (const off of offs) off();
  });
}
