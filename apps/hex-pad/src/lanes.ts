// The phrase of the song: one lane per part, with where the part plays and the twists on it.
// Tap or drag in a lane to paint one, drag one to move it, tap it to take it out.
import { fresh } from "@repo/suite/canvas";
import { PARTS } from "@repo/suite/link";
import type { Part } from "@repo/suite/link";
import { TWISTS, addTwist } from "@repo/suite/twists";
import type { Played, Twist } from "@repo/suite/twists";
import { at, moved, painted } from "./phrase.ts";
import type { Brush } from "./phrase.ts";
import { drawShape } from "./shape.ts";

export interface Scene {
  steps: number;
  /** As written, and as this round plays them. */
  list: Twist[];
  round: Played[];
  beats: Record<Part, number[] | null>;
  /** Where the song is in the phrase, in sixteenths. Null while it stands still. */
  now: number | null;
  /** What a pad does right now. */
  live: Twist[];
}

interface Touch {
  id: number;
  part: Part;
  from: number;
  to: number;
  /** The twist under the finger, when there was one. */
  old?: Twist;
}

export class Lanes {
  private touch: Touch | null = null;
  private colors: Record<string, string> = {};

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** Buttons for everyone who does not see or touch the canvas. */
    private readonly host: HTMLElement,
    private readonly options: { scene(): Scene; brush(): Brush; set(list: Twist[], news: string): void },
  ) {
    canvas.addEventListener("pointerdown", (e) => {
      if (this.touch) return;
      const spot = this.spot(e);
      canvas.setPointerCapture(e.pointerId);
      this.touch = { id: e.pointerId, ...spot, from: spot.step, to: spot.step, old: at(options.scene().list, spot.part, spot.step) };
    });
    canvas.addEventListener("pointermove", (e) => {
      if (this.touch?.id === e.pointerId) this.touch.to = this.spot(e).step;
    });
    canvas.addEventListener("pointerup", (e) => {
      if (this.touch?.id === e.pointerId) this.finish(this.touch);
    });
    canvas.addEventListener("pointercancel", () => { this.touch = null; });
  }

  private spot(e: PointerEvent): { part: Part; step: number } {
    const box = this.canvas.getBoundingClientRect(), row = Math.floor(((e.clientY - box.top) / box.height) * PARTS.length);
    return { part: PARTS[Math.max(0, Math.min(PARTS.length - 1, row))]!, step: ((e.clientX - box.left) / box.width) * this.options.scene().steps };
  }

  /** What the finger makes of the list. */
  private draft({ part, from, to, old }: Touch): Twist {
    const { steps } = this.options.scene();
    return old ? moved(old, to - from, steps) : painted(part, this.options.brush(), from, to, steps);
  }

  private finish(touch: Touch) {
    const { list } = this.options.scene(), { old } = touch, next = this.draft(touch), name = TWISTS[next.fx].name;
    this.touch = null;
    const rest = old ? list.filter((t) => t !== old) : list;
    if (old && next.s === old.s) {
      if (Math.abs(touch.to - touch.from) < 1) this.options.set(rest, `${name} is out of the ${next.part}`);
    } else this.options.set(addTwist(rest, next), `${name} is on the ${next.part}`);
  }

  /** Call it when the page or the song has other colors. */
  dress() {
    const css = getComputedStyle(document.documentElement);
    for (const name of [...PARTS, "ground", "dim", "grey", "ink", "hot"]) this.colors[name] = css.getPropertyValue(`--${name}`).trim();
  }

  /** The twists as buttons, one after the other. */
  list() {
    const { list, steps } = this.options.scene();
    this.host.querySelectorAll("button").forEach((b) => b.remove());
    for (const t of [...list].sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part) || a.s - b.s)) {
      const b = document.createElement("button"), { name } = TWISTS[t.fx];
      b.type = "button";
      b.setAttribute("aria-label", `Take out ${name} on ${t.part}, bar ${Math.floor(t.s / 16) + 1}, beat ${Math.floor((t.s % 16) / 4) + 1}`);
      Object.assign(b.style, { left: `${(t.s / steps) * 100}%`, width: `${(t.d / steps) * 100}%`, top: `${(PARTS.indexOf(t.part) / PARTS.length) * 100}%`, height: `${100 / PARTS.length}%` });
      b.addEventListener("click", () => this.options.set(this.options.scene().list.filter((x) => x !== t), `${name} is out of the ${t.part}`));
      this.host.append(b);
    }
  }

  draw() {
    const { steps, list, round, beats, now, live } = this.options.scene(), { colors: c, touch } = this;
    const { g, w, h } = fresh(this.canvas), row = h / PARTS.length, x = (step: number) => (step / steps) * w;
    g.fillStyle = c.dim!;
    for (let s = 0; s <= steps; s += 4) {
      g.globalAlpha = s % 16 ? 0.35 : 1;
      g.fillRect(Math.min(w - 1, Math.round(x(s))), 0, 1, h);
    }
    PARTS.forEach((part, i) => {
      g.globalAlpha = 0.5;
      g.fillStyle = c[part]!;
      for (const s of beats[part] ?? []) g.fillRect(x(s) + 1, (i + 0.5) * row - 1, Math.max(1.5, x(1) - 2), 2);
    });
    const block = (t: Played, { alpha = 1, line = c[t.part]! } = {}) => {
      const box = { x: x(t.s) + 1, y: PARTS.indexOf(t.part) * row + 2, w: x(t.d) - 2, h: row - 4 };
      g.globalAlpha = 1;
      g.fillStyle = c.ground!;
      g.fillRect(box.x, box.y, box.w, box.h);
      g.globalAlpha = alpha * 0.22;
      g.fillStyle = line;
      g.fillRect(box.x, box.y, box.w, box.h);
      g.globalAlpha = alpha;
      drawShape(g, t.fx, t.size, t.d, { x: box.x + 2, y: box.y + 2, w: box.w - 4, h: box.h - 4 });
      g.fillRect(box.x, box.y, 1.5, box.h);
    };
    const shown = touch ? list.filter((t) => t !== touch.old) : list;
    for (const t of shown) if (!round.includes(t)) block(t, { alpha: 0.3 });
    for (const t of round) if (t !== touch?.old) block(t, t.fresh ? { line: c.hot! } : undefined);
    for (const t of live) block(t, { line: c.ink! });
    if (touch) block(this.draft(touch), { line: c.ink! });
    g.globalAlpha = 1;
    if (now === null) return;
    g.fillStyle = c.ink!;
    g.fillRect(x(now) - 1, 0, 2, h);
  }
}
