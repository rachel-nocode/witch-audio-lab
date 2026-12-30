// JAM: play the finished song like a DJ. Everything here springs back when you let go.
import { app } from "../app/app.ts";
import { hands } from "../app/hands.ts";
import { firstPeak } from "../brain/form.ts";
import { engine } from "../engine/engine.ts";
import { fileName, offer } from "../save/files.ts";
import { recorder } from "../save/recorder.ts";
import { feed } from "../pictures/feed.ts";
import { chainButtons } from "./chain-buttons.ts";
import { button, clamp, drag, h } from "./dom.ts";
import { onFrame } from "./frame.ts";
import { fxPads } from "./fx-pads.ts";
import { openKit } from "./kit-view.ts";
import { latch } from "./latch.ts";
import { moveList, performButton, undoMove } from "./moves.ts";
import type { Tool } from "../types.ts";
import { css, rgb } from "./palettes.ts";
import { repeatButton } from "./parts.ts";
import { clock } from "./words.ts";

export function jamView(): HTMLElement {
  const canvas = h("canvas");
  const pad = h("div", { class: "xy", role: "application", "aria-label": "Filter pad. Left closes the sound down, right thins it out, up adds bite." }, canvas, h("span", null, "low pass"), h("span", null, "high pass"));
  const tool: Tool = { filter: true };
  let at: [number, number] = [0.5, 0], down = false;
  const touch = (x: number, y: number) => {
    const k = clamp(x);
    // A little dead space in the middle makes it easy to find neutral.
    at = [Math.abs(k - 0.5) < 0.03 ? 0.5 : k, 1 - clamp(y)];
    engine.xy(...at, true);
    hands.play(tool, ...at);
  };
  drag(pad, {
    start: (d) => { down = true; touch(d.x, d.y); },
    move: (d) => touch(d.x, d.y),
    end: () => { down = false; if (!latch.on) letGo(); },
  });
  const letGo = () => { at = [0.5, 0]; engine.xy(...at, false); hands.letGo(tool); };
  latch.onFree(letGo);
  const keep = button("Hold", () => { latch.set(!latch.on); keep.setAttribute("aria-pressed", String(latch.on)); }, { on: false, title: "What you play on this pad or on the picture goes on after you let go" });

  const draw = () => {
    const w = pad.clientWidth, tall = pad.clientHeight, dpr = Math.min(3, devicePixelRatio || 1);
    if (!w) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(tall * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(tall * dpr); }
    const g = canvas.getContext("2d") as CanvasRenderingContext2D, p = app.palette;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, tall);
    // The curve shows what gets through: everything in the middle, less toward the sides.
    const pass = (x: number) => {
      const [fx, bite] = at, low = clamp(fx * 2), high = clamp(fx * 2 - 1), edge = fx < 0.5 ? 0.04 + low * 0.96 : high * 0.9;
      const d = fx < 0.5 ? x - edge : edge - x, bump = Math.abs(fx - 0.5) > 0.02 ? Math.exp(-((x - edge) ** 2) * 900) * bite * 0.55 : 0;
      return Math.abs(fx - 0.5) < 0.02 ? 1 : clamp(1 - Math.max(0, d) * 7, 0, 1) + bump;
    };
    const n = 56, bw = w / n;
    for (let i = 0; i < n; i++) {
      const v = feed.bands[Math.floor((i / n) * 64)], open = pass(i / n), bar = Math.max(1, v * open * tall * 0.86);
      g.fillStyle = css(rgb(open > 0.6 ? p.main : p.deep), 0.35 + 0.5 * v);
      g.fillRect(i * bw + 0.5, tall - bar, bw - 1.5, bar);
    }
    g.strokeStyle = css(rgb(p.light), 0.9);
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i <= 80; i++) { const y = tall - pass(i / 80) * tall * 0.6; if (i) g.lineTo((i / 80) * w, y); else g.moveTo(0, y); }
    g.stroke();
    const x = at[0] * w, y = (1 - at[1]) * tall, on = down || latch.on, size = on ? 15 : 12, arm = 6;
    g.strokeStyle = css(rgb(p.grey), 0.6);
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, tall); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    // The same frame that locks on to parts of the picture.
    const mid = clamp(y, size + 2, tall - size - 2);
    g.strokeStyle = css(rgb(on ? p.hot : p.ink));
    g.lineWidth = 2;
    g.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      g.moveTo(x + sx * (size - arm), mid + sy * size);
      g.lineTo(x + sx * size, mid + sy * size);
      g.lineTo(x + sx * size, mid + sy * (size - arm));
    }
    g.stroke();
  };

  const jump = (label: string, find: () => number) => button(label, () => { app.goTo(find()); app.start(); });
  const nextOf = (...kinds: string[]) => () => app.nextOf(...kinds) ?? firstPeak(app.song.sections);

  let take: { data: Blob; seconds: number } | null = null, ending = false, title = "";
  const finish = async () => {
    if (ending) return;
    ending = true;
    const { seconds } = recorder;
    try {
      const data = await recorder.stop();
      take = data && { data, seconds };
    } catch (e) {
      app.say((e as Error).message, { bad: true });
    }
    ending = false;
    label();
  };
  const rec = button("", async () => {
    // The last take is still being written, or waits to be saved.
    if (ending || take) return;
    if (recorder.on) return finish();
    app.start();
    // The very first play needs a moment before there is anything to record.
    for (let i = 0; i < 80 && engine.active && !engine.playing; i++) await new Promise((r) => setTimeout(r, 100));
    // A second tap in that moment started it already.
    if (recorder.on) return;
    title = app.song.name;
    if (!engine.playing || !recorder.start(title)) app.say("Press play first, then record.", { bad: true });
    label();
  }, { class: "rec" });
  const save = button("", async () => {
    if (!take) return;
    const r = await offer(take.data, fileName(`${title} take`, "mp3"));
    app.say(r.text, { bad: r.bad });
    if (r.done) drop();
  }, { class: "hot" });
  const drop = () => { take = null; label(); };
  const discard = button("Discard", drop);
  const label = () => {
    rec.classList.toggle("down", recorder.on);
    rec.textContent = recorder.on ? `Stop ${clock(recorder.seconds)}` : "Record";
    if (take) save.textContent = `Save take ${clock(take.seconds)}`;
    rec.hidden = !!take;
    save.hidden = discard.hidden = !take;
  };
  label();
  // Stopping the music ends the take, with the fade still on it.
  app.on("play", () => { if (recorder.on && !engine.active) setTimeout(finish, 200); });

  let last = 0;
  onFrame((ms) => {
    if (app.tab !== "jam" || !app.open) return;
    draw();
    if (recorder.on && ms - last > 500) { last = ms; label(); }
  });
  return h("div", { class: "view jam" }, h("div", { class: "row even" }, performButton(), undoMove()), pad, fxPads(),
    h("div", { class: "row even" }, button("Tap Kit: drum it yourself", openKit)),
    h("div", { class: "row even" }, jump("To the break", nextOf("break", "still")), jump("Build up", nextOf("build", "lift")), jump("To the drop", nextOf("drop"))),
    h("div", { class: "row even" }, keep, repeatButton("Repeat")), h("div", { class: "row even" }, rec, save, discard), chainButtons(), moveList());
}
