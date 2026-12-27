// The big picture is a touch pad: a finger on it plays the sound, and every picture does something else.
// A tap still clears the glass, and a quick flick to the side brings another picture.
import { hands } from "../app/hands.ts";
import { shelf } from "../app/shelf.ts";
import { engine } from "../engine/engine.ts";
import { feed } from "../pictures/feed.ts";
import type { Panel } from "../pictures/panels.ts";
import type { Windshield } from "../pictures/windshield.ts";
import { clamp, drag, h, svg } from "./dom.ts";
import type { Drag } from "./dom.ts";
import type { Tool } from "../types.ts";
import { onFrame } from "./frame.ts";
import { Gesture } from "./gesture.ts";
import { latch } from "./latch.ts";

/** Small arrows for the ways a finger can go: sideways, up and down, round the middle, away from it. */
const WAYS = {
  side: "M2 8H22M7 3L2 8l5 5M17 3l5 5-5 5",
  up: "M12 1V15M8 5l4-4 4 4M8 11l4 4 4-4",
  round: "M18 8a6 6 0 1 1-2-4.5M17 0v4.5h-4.5",
  out: "M6 14h.01M9 11L18 2M12 2h6v6",
};
/** How far an arrow key moves the finger, as a share of the picture. */
const STRIDE = 0.05;
const KEYS: Record<string, [across: number, down: number]> = { ArrowLeft: [-STRIDE, 0], ArrowRight: [STRIDE, 0], ArrowUp: [0, -STRIDE], ArrowDown: [0, STRIDE] };

const write = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };

/** Makes the picture playable. `turned` has to run when another one is up. */
export function playPad(canvas: HTMLCanvasElement, glass: Windshield): { el: HTMLElement[]; turned: () => void } {
  const { finger } = glass, names = [h("small"), h("small")], values = [h("b"), h("b")];
  const reading = h("div", { class: "playing", "aria-hidden": "true" }, ...values.map((value, i) => h("p", null, names[i], value)));
  const hint = h("div", { class: "plays", "aria-hidden": "true" });
  const keys = new Set<string>();
  let playing: Tool | null = null;
  let gesture: Gesture | null = null, last: Drag | null = null, down = 0, heard = 0, sent = "", kept = false, shown: Panel | null = null;

  const hold = (on: boolean) => {
    if (on && !finger.held) finger.step = feed.step;
    finger.held = on;
    canvas.parentElement?.classList.toggle("played", on);
  };
  const letGo = () => {
    if (!finger.held) return;
    hold(false);
    sent = "";
    engine.touch({});
    if (playing) hands.letGo(playing);
    playing = null;
  };
  const play = () => {
    if (!glass.pad || !glass.panel) return;
    const { says, ...wish } = glass.pad.play(finger.u, finger.v, { song: feed.song, chord: feed.chord }), key = JSON.stringify(wish);
    values.forEach((el, i) => write(el, says[i]));
    if (key === sent) return;
    sent = key;
    finger.play = wish;
    engine.touch(wish);
  };
  const keep = () => {
    if (glass.panel) hands.play((playing = { picture: glass.panel.id }), finger.u, finger.v);
  };
  drag(canvas, {
    start: (d) => {
      // A second finger would pull it to two places.
      if (gesture) return false;
      gesture = new Gesture();
      // Touches carry the time when they happened, a busy phone may tell of them late. In Safari that clock
      // drifts away from the one of the page, so the two are never mixed.
      down = d.event.timeStamp;
      heard = performance.now();
      last = d;
      kept = finger.held;
    },
    move: (d) => {
      last = d;
      gesture?.move(d.dx, d.dy, d.event.timeStamp - down);
    },
    end: ({ dx, dy, event }) => {
      const wish = event.type === "pointercancel" ? "none" : gesture?.end(dx, dy, event.timeStamp - down);
      gesture = null;
      if (wish !== "play" || !latch.on) letGo();
      // A tap on something that is held only lets it go.
      if (wish === "tap" && !kept) glass.clear();
      if (wish === "flick") glass.flip(dx < 0 ? 1 : -1);
    },
  });

  canvas.addEventListener("keydown", (e) => {
    const { clientWidth: w, clientHeight: tall } = canvas, way = KEYS[e.key];
    if (!way && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (!way) return glass.clear();
    // It starts in the middle of the glass.
    if (!finger.held) Object.assign(finger, { x: w / 2, y: (tall + glass.top) / 2 });
    keys.add(e.key);
    hold(true);
    glass.touch(clamp(finger.x + way[0] * w, 0, w), clamp(finger.y + way[1] * tall, 0, tall));
  });
  const lift = () => { if (!keys.size && !gesture && !latch.on) letGo(); };
  canvas.addEventListener("keyup", (e) => { if (keys.delete(e.key)) lift(); });
  canvas.addEventListener("blur", () => { if (keys.size) { keys.clear(); lift(); } });
  latch.onFree(lift);

  onFrame(() => {
    if (last && gesture?.wait(performance.now() - heard)) {
      if (!shelf.prefs.plays) shelf.setPrefs({ plays: true });
      hold(true);
      glass.touch(last.x * canvas.clientWidth, last.y * canvas.clientHeight);
    }
    if (finger.held) {
      play();
      keep();
    }
  });

  const turned = () => {
    const { pad, panel } = glass;
    if (!pad || !panel || panel === shown) return;
    shown = panel;
    letGo();
    const ways = (pad.round ? (["round", "out"] as const) : (["side", "up"] as const)).map((way) => WAYS[way]);
    names.forEach((el, i) => el.replaceChildren(svg(24, 16, ways[i]), pad.names[i]));
    hint.replaceChildren(...names.map((el) => el.cloneNode(true)));
    hint.animate({ opacity: [0, 1, 1, 0], offset: [0, 0.08, 0.86, 1] }, 3400);
    canvas.setAttribute("aria-label", `Live picture of the music: ${panel.name}. Drag on it, or use the arrow keys, to play the sound: ${pad.names.join(" and ")}. Press it to see it without the readings.`);
  };
  return { el: [reading, hint], turned };
}
