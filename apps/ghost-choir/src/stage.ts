// The stage: up is higher, left to right goes from "oo" over "ah" to "ee". Each voice is a ghost.
import { fresh } from "@repo/suite/canvas";
import { LOW, MOUTHS, SPAN } from "./phrase.ts";
import type { Heard } from "./phrase.ts";

/** Where a finger is: a MIDI note with everything in between, and the mouth from 0 to 1. */
export interface Spot {
  at: number;
  x: number;
}

/** A voice that sounds now. */
export interface Ghost {
  id: string;
  midi: number;
  x: number;
  v: number;
  /** Sung by a finger, and not by the phrase. */
  live: boolean;
}

export interface Scene {
  /** The notes that can be sung now, and the pitch class of the bass. */
  notes: number[];
  bass: number;
  ghosts: Ghost[];
  phrase: Heard[];
  steps: number;
  /** Where the chords change, in sixteenths. */
  chords: number[];
  /** Where the song is in the phrase. Null while it stands still. */
  now: number | null;
  part: string;
}

interface Options {
  press(id: string, spot: Spot): void;
  move(id: string, spot: Spot): void;
  lift(id: string): void;
  /** The notes that can be sung now, for the keys 1 to 9. */
  notes(): number[];
}

interface Shown extends Ghost {
  /** Where it is drawn, and how much of it can be seen. */
  px: number;
  py: number;
  seen: number;
  phase: number;
}

const EDGE = 1.2;

export class Stage {
  private readonly shown = new Map<string, Shown>();
  private readonly lines = new Map<number, number>();
  private colors: Record<string, string> = {};
  private last = 0;
  private keyX = 0.5;
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(private readonly canvas: HTMLCanvasElement, private readonly strip: HTMLCanvasElement, options: Options) {
    const fingers = new Set<number>(), idOf = (e: PointerEvent) => `finger${e.pointerId}`;
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      canvas.setPointerCapture(e.pointerId);
      fingers.add(e.pointerId);
      options.press(idOf(e), this.spot(e));
    });
    canvas.addEventListener("pointermove", (e) => { if (fingers.has(e.pointerId)) options.move(idOf(e), this.spot(e)); });
    const lift = (e: PointerEvent) => { if (fingers.delete(e.pointerId)) options.lift(idOf(e)); };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) canvas.addEventListener(type, lift);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    const keys = new Map<string, number>(), spotOf = (at: number) => ({ at, x: this.keyX });
    addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const note = options.notes()[Number(e.key) - 1], by = { ArrowLeft: -0.125, ArrowRight: 0.125 }[e.key];
      if (by) {
        this.keyX = Math.max(0, Math.min(1, this.keyX + by));
        for (const [key, at] of keys) options.move(`key${key}`, spotOf(at));
      } else if (note !== undefined && !e.repeat) {
        keys.set(e.key, note);
        options.press(`key${e.key}`, spotOf(note));
      }
    });
    addEventListener("keyup", (e) => { if (keys.delete(e.key)) options.lift(`key${e.key}`); });
    // A finger or key that is lifted somewhere else is never heard of here.
    addEventListener("blur", () => {
      for (const id of fingers) options.lift(`finger${id}`);
      for (const key of keys.keys()) options.lift(`key${key}`);
      fingers.clear();
      keys.clear();
    });
  }

  private spot(e: PointerEvent): Spot {
    const box = this.canvas.getBoundingClientRect(), up = 1 - (e.clientY - box.top) / box.height;
    // The outer mouths are easy to reach, also with a case around the phone.
    const x = ((e.clientX - box.left) / box.width - 0.12) / 0.76;
    return { at: LOW - EDGE + Math.max(0, Math.min(1, up)) * (SPAN + 2 * EDGE), x: Math.max(0, Math.min(1, x)) };
  }

  /** Call it when the page or the song has other colors. */
  dress() {
    const css = getComputedStyle(document.documentElement);
    for (const name of ["ground", "dim", "grey", "ink", "hot", "light", "air", "keys", "lead"]) this.colors[name] = css.getPropertyValue(`--${name}`).trim();
  }

  draw(scene: Scene, time: number) {
    const seconds = Math.min(0.1, (time - this.last) / 1000);
    this.last = time;
    const { g, w, h } = fresh(this.canvas), { colors: c } = this, t = this.still.matches ? 0 : time / 1000;
    const near = 1 - Math.exp(-seconds / 0.07), y = (midi: number) => h * (1 - (midi - LOW + EDGE) / (SPAN + 2 * EDGE)), x = (place: number) => w * (0.12 + place * 0.76);

    // The mouths, and between them where one turns into the next.
    g.font = `13px ${getComputedStyle(document.body).fontFamily}`;
    g.textAlign = "center";
    MOUTHS.forEach((name, i) => {
      const at = x(i / (MOUTHS.length - 1));
      g.fillStyle = c.dim!;
      for (let dot = 4; dot < h - 22; dot += 9) g.fillRect(at, dot, 1, 2);
      g.fillStyle = c.grey!;
      g.fillText(name, at, h - 5);
    });

    // One line per note. A line swings when somebody sings on it.
    const loud = new Map<number, number>();
    for (const { midi, v } of scene.ghosts) loud.set(midi, Math.max(v, loud.get(midi) ?? 0));
    for (const midi of new Set([...this.lines.keys(), ...scene.notes])) {
      const had = this.lines.get(midi) ?? 0, seen = had + ((scene.notes.includes(midi) ? 1 : 0) - had) * near;
      if (seen < 0.02) { this.lines.delete(midi); continue; }
      this.lines.set(midi, seen);
      const home = midi % 12 === scene.bass, sung = loud.get(midi) ?? 0, swing = sung * 4;
      g.globalAlpha = seen * (sung ? 1 : home ? 0.9 : 0.55);
      g.strokeStyle = sung ? c[scene.part]! : home ? c.light! : c.grey!;
      g.lineWidth = home ? 1.5 : 1;
      g.beginPath();
      for (let i = 0, of = swing ? 60 : 1; i <= of; i++) {
        const at = (i / of) * w;
        g.lineTo(at, y(midi) + swing * Math.sin((at / w) * Math.PI) * Math.sin(at / 23 + t * (9 + midi / 9)));
      }
      g.stroke();
    }
    g.globalAlpha = 1;

    // The ghosts float to where they sing, and fade when they are done.
    for (const ghost of scene.ghosts) {
      const px = x(ghost.x), py = y(ghost.midi), had = this.shown.get(ghost.id);
      this.shown.set(ghost.id, had ? Object.assign(had, ghost) : { ...ghost, px, py, seen: 0, phase: (ghost.midi * 1.7) % 6 });
    }
    const here = new Set(scene.ghosts.map((s) => s.id));
    for (const [id, s] of [...this.shown].sort(([, a], [, b]) => Number(a.live) - Number(b.live))) {
      s.seen += ((here.has(id) ? 1 : 0) - s.seen) * (here.has(id) ? near : near * 0.35);
      if (!here.has(id) && s.seen < 0.03) { this.shown.delete(id); continue; }
      s.px += (x(s.x) - s.px) * near;
      s.py += (here.has(id) ? y(s.midi) - s.py : -60 * seconds) * (here.has(id) ? near : 1);
      this.ghost(g, s, t, c[s.live ? "hot" : scene.part]!);
    }
    g.globalAlpha = 1;
    this.phrase(scene);
  }

  private ghost(g: CanvasRenderingContext2D, { px, py, x, seen, live, v, phase }: Shown, t: number, color: string) {
    const r = (live ? 19 : 12) * (0.75 + 0.35 * v), float = Math.sin(t * 1.6 + phase) * 2.5, hem = r * 1.5;
    // It hovers over its line, so that a finger does not hide it.
    const cx = px + Math.sin(t * 0.9 + phase) * 3, cy = Math.max(r + 4, py - hem - (live ? 26 : 2) + float);
    g.globalAlpha = seen * (live ? 1 : 0.9);
    g.beginPath();
    g.arc(cx, cy, r, Math.PI, 0);
    for (let i = 0; i <= 12; i++) {
      const k = i / 12;
      g.lineTo(cx + r - 2 * r * k, cy + hem + Math.sin(k * Math.PI * 6 + t * 5 + phase) * r * 0.16);
    }
    g.closePath();
    g.fillStyle = this.colors.ground!;
    g.fill();
    g.globalAlpha *= 0.25;
    g.fillStyle = color;
    g.fill();
    g.globalAlpha = seen;
    g.strokeStyle = color;
    g.lineWidth = live ? 2 : 1.4;
    g.stroke();
    // The mouth has the shape of the sound.
    const [wide, tall] = x < 0.5 ? [0.16 + x * 0.24, 0.18 + x * 0.52] : [0.28 + (x - 0.5) * 0.44, 0.44 - (x - 0.5) * 0.62];
    g.fillStyle = color;
    g.beginPath();
    for (const side of [-1, 1]) g.ellipse(cx + side * r * 0.38, cy - r * 0.12, r * 0.12, r * 0.19, 0, 0, 7);
    g.fill();
    g.beginPath();
    g.ellipse(cx, cy + r * 0.55, r * wide, r * tall, 0, 0, 7);
    g.fill();
  }

  /** The whole phrase, small, from left to right. */
  private phrase({ phrase, steps, chords, now, part }: Scene) {
    const { g, w, h } = fresh(this.strip), { colors: c } = this, x = (s: number) => (s / steps) * w;
    const midis = phrase.map((n) => n.midi), low = Math.min(LOW, ...midis), high = Math.max(LOW + SPAN, ...midis);
    g.fillStyle = c.dim!;
    for (const s of chords) g.fillRect(Math.round(x(s)), 0, 1, h);
    g.fillRect(0, h - 1, w, 1);
    for (const n of phrase) {
      const sounds = now !== null && now >= n.s && now < n.s + n.d;
      g.globalAlpha = sounds ? 1 : 0.35 + n.v * 0.45;
      g.fillStyle = sounds ? c.ink! : c[part]!;
      g.fillRect(x(n.s) + 1, 3 + (h - 9) * (1 - (n.midi - low) / (high - low)), Math.max(2, x(n.d) - 2), 3);
    }
    g.globalAlpha = 1;
    if (now === null) return;
    g.fillStyle = c.hot!;
    g.fillRect(x(now) - 1, 0, 2, h);
  }
}
