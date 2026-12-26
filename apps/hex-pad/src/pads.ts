// The eight pads. Hold one to twist the picked parts right now. Slide sideways on it for another size.
import { fresh } from "@repo/suite/canvas";
import { TWISTS, TWIST_FX } from "@repo/suite/twists";
import type { TwistFx } from "@repo/suite/twists";
import { sizeName } from "./phrase.ts";
import type { Brush } from "./phrase.ts";
import { drawShape } from "./shape.ts";

const SIZES_KEY = "hex-pad:sizes";
/** How far a finger slides for the next size, in pixels. */
const SLIDE = 26;
/** What the picture on a pad shows, in sixteenths. */
const SHOWN = 16;

interface Pad {
  fx: TwistFx;
  el: HTMLButtonElement;
  picture: HTMLCanvasElement;
  size: HTMLElement;
}

export class Pads {
  /** What lanes are painted with: the pad that was touched last. */
  fx: TwistFx = "stutter";
  /** The pad that is held. */
  down: TwistFx | null = null;
  private readonly sizes: Record<string, number> = { stutter: 1, reverse: 1, echo: 1, sweep: 1, chop: 2, stop: 1, crush: 1, gap: 0 };
  private readonly pads: Pad[];
  private finger: { id: number; x: number; size: number } | null = null;

  constructor(host: HTMLElement, private readonly options: { press(brush: Brush): void; release(): void; changed(): void }) {
    try { Object.assign(this.sizes, JSON.parse(localStorage.getItem(SIZES_KEY) ?? "{}")); } catch { /* storage is switched off */ }
    this.pads = TWIST_FX.map((fx, i) => this.build(host, fx, i));
    addEventListener("keydown", (e) => {
      const fx = TWIST_FX[Number(e.key) - 1];
      if (fx && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) this.press(fx);
    });
    addEventListener("keyup", (e) => { if (this.down && TWIST_FX[Number(e.key) - 1] === this.down) this.release(); });
    // A finger or key that is lifted somewhere else is never heard of here.
    addEventListener("blur", () => this.release());
  }

  get brush(): Brush { return { fx: this.fx, size: this.sizes[this.fx]! }; }

  private build(host: HTMLElement, fx: TwistFx, i: number): Pad {
    const el = document.createElement("button"), picture = document.createElement("canvas"), name = document.createElement("b"), size = document.createElement("small");
    el.type = "button";
    el.title = `${TWISTS[fx].about} (key ${i + 1})`;
    name.textContent = TWISTS[fx].name;
    el.append(picture, name, size);
    host.append(el);
    el.addEventListener("pointerdown", (e) => {
      if (this.finger) this.release();
      el.setPointerCapture(e.pointerId);
      this.finger = { id: e.pointerId, x: e.clientX, size: this.sizes[fx]! };
      this.press(fx);
    });
    el.addEventListener("pointermove", (e) => {
      if (this.finger?.id === e.pointerId && this.down === fx) this.resize(fx, this.finger.size + Math.round((e.clientX - this.finger.x) / SLIDE));
    });
    for (const end of ["pointerup", "pointercancel"] as const) el.addEventListener(end, (e) => { if (this.finger?.id === e.pointerId) this.release(); });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (by) this.resize(fx, this.sizes[fx]! + by);
      else if ((e.key === " " || e.key === "Enter") && !e.repeat) this.press(fx);
      else if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
    });
    el.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") this.release(); });
    return { fx, el, picture, size };
  }

  private press(fx: TwistFx) {
    this.fx = this.down = fx;
    this.options.press(this.brush);
    this.draw();
  }

  private release() {
    this.finger = null;
    if (!this.down) return;
    this.down = null;
    this.options.release();
    this.draw();
  }

  private resize(fx: TwistFx, to: number) {
    const { sizes } = TWISTS[fx], size = Math.max(0, Math.min(sizes.length - 1, to));
    if (size === this.sizes[fx] || fx === "gap") return;
    this.sizes[fx] = size;
    try { localStorage.setItem(SIZES_KEY, JSON.stringify(this.sizes)); } catch { /* only forgotten next time */ }
    if (this.down === fx) this.options.press(this.brush);
    this.options.changed();
    this.draw();
  }

  draw() {
    const css = getComputedStyle(document.documentElement);
    for (const { fx, el, picture, size } of this.pads) {
      const sixteenths = TWISTS[fx].sizes[this.sizes[fx]!]!, { g, w, h } = fresh(picture);
      el.classList.toggle("down", this.down === fx);
      el.setAttribute("aria-pressed", String(this.fx === fx));
      size.textContent = fx === "gap" ? "off" : sizeName(sixteenths);
      g.fillStyle = css.getPropertyValue(this.down === fx ? "--ground" : this.fx === fx ? "--hot" : "--light").trim();
      drawShape(g, fx, this.sizes[fx]!, Math.max(SHOWN, sixteenths), { x: 0, y: 0, w, h });
    }
  }
}
