// A tiny kit for building the screens: elements, drags and sliders.

type Kid = Node | string | number | null | undefined | false;
type Handlers = { [K in keyof HTMLElementEventMap as `on${K}`]?: (e: HTMLElementEventMap[K]) => void };
type Props = Handlers & { class?: string; style?: string; [attr: string]: unknown };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el && (typeof v === "boolean" || k === "value")) Object.assign(el, { [k]: v });
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  add(el, kids);
  return el;
}

function add(el: Element, kids: Kid[]) {
  for (const k of kids) if (k !== null && k !== undefined && k !== false) el.append(typeof k === "number" ? String(k) : k);
}

/** Replaces everything inside an element. */
export function fill(el: Element, ...kids: Kid[]) {
  el.textContent = "";
  add(el, kids);
}

export const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

/** A button. `on` marks it as switched on, for the eye and for screen readers. */
export function button(label: string, onTap: () => void, props: Props & { on?: boolean } = {}): HTMLButtonElement {
  const { on, ...rest } = props;
  return h("button", { type: "button", ...(on === undefined ? {} : { "aria-pressed": String(on) }), ...rest, onclick: onTap }, label);
}

/** A choice between a few things, as a row of buttons. */
export function choice<T extends string>(options: readonly (readonly [T, string])[], now: T | undefined, pick: (v: T) => void, cls = "seg", label?: string): HTMLElement {
  return h("div", { class: cls, role: "group", "aria-label": label }, ...options.map(([v, text]) => button(text, () => pick(v), { on: v === now, "data-v": v })));
}

export interface Drag {
  /** Position inside the element at the start, 0..1 on both axes. */
  x: number;
  y: number;
  /** Movement since the start, in pixels. */
  dx: number;
  dy: number;
  event: PointerEvent;
  target: Element;
}

/** Follows one finger from touch to release. Return false from `start` to ignore it. */
export function drag(el: HTMLElement, on: { start?: (d: Drag) => boolean | void; move?: (d: Drag) => void; end?: (d: Drag, tapped: boolean) => void }) {
  el.addEventListener("pointerdown", (first) => {
    if (first.button > 0) return;
    const box = el.getBoundingClientRect();
    const target = first.target as Element;
    const read = (event: PointerEvent): Drag => ({ x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height, dx: event.clientX - first.clientX, dy: event.clientY - first.clientY, event, target });
    if (on.start?.(read(first)) === false) return;
    let far = false;
    const { signal, abort } = cancel();
    try { el.setPointerCapture(first.pointerId); } catch { /* the finger is already gone */ }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== first.pointerId) return;
      const d = read(e);
      if (Math.hypot(d.dx, d.dy) > 6) far = true;
      on.move?.(d);
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== first.pointerId) return;
      abort();
      on.end?.(read(e), !far && e.type === "pointerup");
    };
    el.addEventListener("pointermove", move, { signal });
    el.addEventListener("pointerup", end, { signal });
    el.addEventListener("pointercancel", end, { signal });
  });
}

function cancel() {
  const c = new AbortController();
  return { signal: c.signal, abort: () => c.abort() };
}

/** Runs `held` when a finger rests on the element, `tapped` when it only touches it. */
export function tapOrHold(el: HTMLElement, tapped: () => void, held: () => void) {
  let timer = 0;
  let done = false;
  drag(el, {
    start: () => {
      done = false;
      timer = window.setTimeout(() => { done = true; held(); navigator.vibrate?.(12); }, 420);
    },
    move: (d) => { if (Math.hypot(d.dx, d.dy) > 10) clearTimeout(timer); },
    end: (_, tap) => {
      clearTimeout(timer);
      if (tap && !done) tapped();
    },
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.shiftKey ? held : tapped)(); }
  });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}

export interface SliderWish {
  label: string;
  value: number;
  min?: number;
  max?: number;
  /** Where the line is filled from. Defaults to the low end. */
  center?: number;
  /** Double tap goes back to this. */
  rest?: number;
  step?: number;
  /** A word that goes with the number: one for each side of the middle, or whatever fits the value. */
  word?: [low: string, high: string] | ((v: number) => string);
  /** The reading, where a number from 0 to 100 would say little. */
  show?: (v: number) => string;
  /** While the finger moves. */
  input: (v: number) => void;
  /** Once, when it lets go. */
  done?: (v: number) => void;
  tall?: boolean;
}

export interface Slider {
  el: HTMLElement;
  set: (v: number) => void;
}

/** A ruler with a pointer. Tap sets it, sliding moves it, two taps reset it. */
export function slider(w: SliderWish): Slider {
  const { min = 0, max = 1, step = 0.01, center = min } = w, middle = w.rest ?? center;
  let value = w.value;
  let from = value;
  let lastTap = 0;
  const line = h("i", { class: "line" });
  const word = h("small"), number = h("b"), out = h("output", null, word, number);
  const name = h("span", { class: "name" }, w.label);
  const el = h("div", { class: w.tall ? "slider tall" : "slider", role: "slider", tabindex: 0, "aria-label": w.label, "aria-valuemin": min, "aria-valuemax": max, "aria-orientation": w.tall ? "vertical" : "horizontal" }, name, line, out);
  const place = (v: number) => clamp((v - min) / (max - min));
  const wordFor = (v: number) => (typeof w.word === "function" ? w.word(v) : !w.word || Math.abs(v - middle) < 0.02 ? "" : w.word[v < middle ? 0 : 1]);
  line.style.setProperty("--rest", String(place(middle)));
  const draw = () => {
    const a = place(value), b = place(center);
    line.style.setProperty("--at", String(a));
    line.style.setProperty("--from", String(Math.min(a, b)));
    line.style.setProperty("--to", String(Math.max(a, b)));
    word.textContent = wordFor(value);
    number.textContent = w.show ? w.show(value) : String(Math.round((Math.abs(value - center) / (max - center)) * 100));
    el.setAttribute("aria-valuenow", String(Math.round(value * 1000) / 1000));
    el.setAttribute("aria-valuetext", `${word.textContent} ${number.textContent}`.trim());
  };
  const set = (v: number, tell = true) => {
    const next = clamp(Math.round(v / step) * step, min, max);
    if (next === value) return;
    value = next;
    draw();
    if (tell) w.input(value);
  };
  drag(el, {
    start: () => { from = value; el.classList.add("held"); },
    move: (d) => {
      const box = line.getBoundingClientRect();
      const by = w.tall ? -d.dy / box.height : d.dx / box.width;
      if (Math.abs(w.tall ? d.dy : d.dx) > 3) set(from + by * (max - min));
    },
    end: (d, tapped) => {
      el.classList.remove("held");
      if (tapped) {
        const box = line.getBoundingClientRect();
        const at = w.tall ? 1 - (d.event.clientY - box.top) / box.height : (d.event.clientX - box.left) / box.width;
        const now = performance.now();
        if (w.rest !== undefined && now - lastTap < 320) set(w.rest);
        else if (at > -0.05 && at < 1.05) set(min + clamp(at) * (max - min));
        lastTap = now;
      }
      if (value !== from) w.done?.(value);
    },
  });
  el.addEventListener("keydown", (e) => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    set(value + dir * Math.max(step, (max - min) / 25));
    w.done?.(value);
  });
  draw();
  return { el, set: (v) => set(v, false) };
}

/** Small line drawings. All share one 24 by 24 grid. */
const ICONS = {
  play: "M7 4.5v15l12-7.5z", stop: "M6 6h12v12H6z", dice: "M4.5 4.5h15v15h-15zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01",
  menu: "M4 7h16M4 12h16M4 17h16", close: "M6 6l12 12M18 6L6 18", lock: "M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v8.5h-13z", open: "M7 11V8a5 5 0 0 1 9.6-2M5.5 11h13v8.5h-13z",
  undo: "M9 14L4 9l5-5M4 9h9a6.5 6.5 0 0 1 0 13h-2", redo: "M15 14l5-5-5-5M20 9h-9a6.5 6.5 0 0 0 0 13h2", left: "M14.5 5.5L8 12l6.5 6.5", right: "M9.5 5.5L16 12l-6.5 6.5",
  plus: "M12 5v14M5 12h14", minus: "M5 12h14", loop: "M4 11V9a4 4 0 0 1 4-4h11M16 2l3 3-3 3M20 13v2a4 4 0 0 1-4 4H5M8 22l-3-3 3-3",
  plugins: "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM16.5 13.5v6M13.5 16.5h6",
  down: "M5.5 9L12 15.5 18.5 9",
  bin: "M5 7h14M9.5 7V4.5h5V7M7 7l1 12.5h8L17 7", save: "M12 4v11M7.5 10.5L12 15l4.5-4.5M4.5 19.5h15",
};

/** A line drawing made of paths, on a grid of `w` by `h`. The style sheet can size it with --w and --h. */
export function svg(w: number, h: number, ...paths: string[]): SVGSVGElement {
  const make = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const el = make("svg", { viewBox: `0 0 ${w} ${h}`, "aria-hidden": "true", style: `--w:${w};--h:${h}` });
  el.append(...paths.map((d) => make("path", { d })));
  return el;
}

export function icon(name: keyof typeof ICONS): SVGSVGElement {
  const el = svg(24, 24, ICONS[name]);
  el.classList.add("icon", name);
  return el;
}

/** A button that shows a drawing and speaks its name. */
export function iconButton(name: keyof typeof ICONS, label: string, onTap: () => void, props: Props & { on?: boolean } = {}): HTMLButtonElement {
  const b = button("", onTap, { "aria-label": label, title: label, ...props });
  b.classList.add("round");
  b.append(icon(name));
  return b;
}
