// CODE: the song as Strudel code. Drag a number to turn it like a knob, or type.
import { app } from "../app/app.ts";
import { songCode } from "../brain/code.ts";
import { SyntaxProblem, bareLabel, readCode, rebase } from "../brain/parse.ts";
import type { Said } from "../brain/parse.ts";
import { tracer } from "../brain/trace.ts";
import type { Tracer } from "../brain/trace.ts";
import { load } from "../engine/conductor.ts";
import { engine } from "../engine/engine.ts";
import { TRACKS } from "../types.ts";
import type { Song } from "../types.ts";
import { copyText, strudelLink } from "../save/files.ts";
import { button, clamp, drag, h } from "./dom.ts";
import { onFrame } from "./frame.ts";

const KEYS = ['"', "(", ")", ".", ",", "<", ">", "[", "]", "*", "~", "@", "!", ":", "/", "-", "=", "{", "}"];
const WORD = /(\/\/[^\n]*)|("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|(^|(?<=\n))([\w$]+:)(?=\s)|(\.[a-zA-Z]\w*)|(-?(?:\d+\.?\d*|\.\d+))(?![\w])|([a-zA-Z_$][\w$]*)|[\s\S]/g;
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?![\w#])/g;

/** Moves a number by dragging, in steps that suit its size. */
function nudge(text: string, px: number): string {
  const now = Number(text), places = text.split(".")[1]?.length ?? 0, size = Math.abs(now);
  const step = places ? 10 ** -Math.min(places, 3) : size >= 1000 ? 25 : size >= 200 ? 5 : 1;
  const next = now + Math.round(px / (places > 1 ? 3 : 7)) * step;
  const out = clamp(next, now >= 0 ? 0 : -Infinity, Infinity).toFixed(places);
  return places ? out.replace(/^(-?)0\./, "$1.").replace(/^-?\.0+$/, "0") : out;
}

/** The song that a text says, and its parts as the text has them. What differs from this was changed by hand. */
interface Base {
  song: Song;
  said?: Said;
}

export function codeView(): HTMLElement {
  const paper = h("pre", { "aria-hidden": "true" });
  const box = h("textarea", { "aria-label": "Strudel code", spellcheck: "false", autocapitalize: "off", autocomplete: "off", autocorrect: "off", wrap: "soft" });
  const scroller = h("div", { class: "listing" }, h("div", { class: "sheet-of-code" }, paper, box));
  const problem = h("p", { class: "problem", role: "alert", hidden: true });
  let text = "";
  let base: Base = { song: app.song };
  /** The text is not what the app would write for this song. */
  let stale = true;
  let trace: Tracer | null = null;
  let nodes: { node: Text; start: number; end: number }[] = [];
  let typing = false;
  /** The text was changed by hand and is not in the song yet. */
  let unread = false;
  /** Such text of songs that were put away, by song. It comes back with them. */
  const drafts = new Map<string, { text: string; base: Base }>();
  /** Where the code was wrong. */
  let wrong: number | undefined;

  /** Colours the code and remembers which piece of text sits where. */
  const paint = () => {
    paper.textContent = "";
    nodes = [];
    let line = h("div");
    let at = 0;
    const put = (s: string, cls?: string) => {
      if (!s) return;
      const node = document.createTextNode(s);
      nodes.push({ node, start: at, end: at + s.length });
      at += s.length;
      line.append(cls ? h("span", { class: cls }, node) : node);
    };
    const flow = (s: string, cls?: string) => {
      s.split("\n").forEach((piece, i) => {
        if (i) {
          paper.append(line);
          line = h("div");
          at++;
        }
        put(piece, cls);
      });
    };
    for (const m of text.matchAll(WORD)) {
      const [all, note, quote, , label, call, number, word] = m;
      if (note) flow(note, "note");
      else if (label) flow(label, `label ${TRACKS.find((id) => id === bareLabel(label.slice(0, -1))) ?? ""}`);
      else if (number) flow(number, "num");
      else if (call || word) flow(all, "word");
      else if (quote) {
        let from = 0;
        for (const n of quote.matchAll(NUMBER)) {
          flow(quote.slice(from, n.index), "str");
          flow(n[0], "str num");
          from = n.index + n[0].length;
        }
        flow(quote.slice(from), "str");
      } else flow(all);
    }
    paper.append(line);
  };

  const show = (next: string) => {
    text = next;
    if (box.value !== next) {
      const at = box.selectionStart;
      box.value = next;
      if (typing) box.setSelectionRange(at, at);
    }
    paint();
  };
  /** Shows the song that is open, unless that would throw away what is being changed by hand. */
  const follow = () => {
    const { song } = app, draft = drafts.get(song.id);
    if (draft) {
      drafts.delete(song.id);
      show(draft.text);
      base = draft.base;
      unread = true;
    }
    if (app.tab !== "code" || held) return;
    if (unread) {
      if (!typing) write(wrong);
      return;
    }
    if (song === base.song && !stale) return;
    base = { song };
    stale = false;
    const listing = songCode(song);
    trace = tracer(song, listing);
    if (listing !== text) show(listing);
    problem.hidden = true;
  };

  const fail = (e: unknown) => {
    problem.textContent = (e as Error).message;
    problem.hidden = false;
    wrong = e instanceof SyntaxProblem ? e.at : undefined;
    if (wrong !== undefined && typing) box.setSelectionRange(wrong, wrong);
  };

  /** The number that is being dragged. */
  let held: { start: number; end: number; was: string } | null = null;

  let turn = 0;
  /**
   * Reads the text into the song. Broken code never reaches the player: the answer is false then.
   * It is null when newer code or another song came in while this was loading.
   */
  const run = async (tag?: string): Promise<boolean | null> => {
    const mine = ++turn, before = base.song, code = text;
    try {
      const { song, said } = readCode(before, code, base.said);
      await load(song);
      if (mine !== turn) return null;
      problem.hidden = true;
      if (text === code) unread = false;
      base = { song, said };
      if (song === before) follow();
      else {
        trace = tracer(song, code);
        app.edit(rebase(before, song, app.song), { tag });
      }
      return true;
    } catch (e) {
      if (mine !== turn) return null;
      fail(e);
      return false;
    }
  };

  /** Reads the text a last time and puts it the way the app writes it. Broken code stays, also while another screen is open. */
  const settle = async (tag?: string) => {
    const ok = await run(tag);
    if (ok) stale = true;
    if (ok !== null) follow();
  };

  // ---- dragging numbers

  const spot = (el: Element) => nodes.find((n) => n.node === el.firstChild);
  /** The last touch turned a number. The click that ends it means nothing more. */
  let turned = false;
  drag(paper, {
    start: (d) => {
      turned = false;
      const el = d.target.closest(".num");
      const n = el && spot(el);
      if (!n) return false;
      held = { start: n.start, end: n.end, was: n.node.data };
      el.classList.add("held");
    },
    move: (d) => {
      if (!held || Math.abs(d.dx) < 5) return;
      turned = true;
      const next = nudge(held.was, d.dx - Math.sign(d.dx) * 4), now = text.slice(held.start, held.end);
      if (next === now) return;
      const el = nodes.find((n) => n.start === held?.start)?.node;
      text = text.slice(0, held.start) + next + text.slice(held.end);
      const by = next.length - now.length;
      if (el) el.data = next;
      for (const n of nodes) if (n.start >= held.end) { n.start += by; n.end += by; } else if (n.start === held.start) n.end += by;
      held.end += by;
      box.value = text;
      void run(`number-${held.start}`);
    },
    end: () => {
      paper.querySelector(".held")?.classList.remove("held");
      const tag = held && `number-${held.start}`;
      held = null;
      if (tag && turned) void settle(tag);
      else follow();
    },
  });

  // ---- typing

  const typebar = h("div", { class: "typebar" }, ...KEYS.map((k) => h("button", { type: "button", tabindex: -1, onpointerdown: (e) => { e.preventDefault(); box.setRangeText(k, box.selectionStart, box.selectionEnd, "end"); box.dispatchEvent(new Event("input")); } }, k)));
  const type = button("Type", () => (typing ? done() : write()));
  const setTyping = (on: boolean) => {
    typing = app.typing = on;
    view.classList.toggle("typing", on);
    document.getElementById("app")?.classList.toggle("typing", on && matchMedia("(pointer: coarse)").matches);
    type.textContent = on ? "Done" : "Type";
    type.setAttribute("aria-pressed", String(on));
    if (on) box.focus({ preventScroll: true });
    else box.blur();
  };
  const write = (at?: number) => {
    setTyping(true);
    if (at !== undefined) box.setSelectionRange(at, at);
  };
  const done = () => {
    setTyping(false);
    void settle();
  };
  const reset = () => {
    turn++;
    setTyping(false);
    unread = false;
    stale = true;
    app.edit({ ...app.song, extra: undefined, tracks: Object.fromEntries(TRACKS.map((id) => [id, { ...app.song.tracks[id], code: undefined }])) as Song["tracks"] });
    app.say("Back to what the grid says.");
  };
  box.addEventListener("input", () => { text = box.value; unread = true; paint(); problem.hidden = true; });
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey || e.altKey)) { e.preventDefault(); void run(); }
    if (e.key === "Escape") done();
    if (e.key === "Tab") { e.preventDefault(); box.setRangeText("  ", box.selectionStart, box.selectionEnd, "end"); box.dispatchEvent(new Event("input")); }
  });
  // With a mouse, a click puts the cursor there. On a phone a stray tap must not open the keyboard.
  paper.addEventListener("click", (e) => {
    if (turned || matchMedia("(pointer: coarse)").matches || (e.target as Element).closest(".num")) return;
    const doc = document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null };
    const r = doc.caretRangeFromPoint?.(e.clientX, e.clientY);
    const n = r && nodes.find((x) => x.node === r.startContainer);
    write(n && r ? n.start + r.startOffset : undefined);
  });

  // ---- lighting up what plays

  const glow = (globalThis as { Highlight?: new (...r: Range[]) => { clear: () => void; add: (r: Range) => void } }).Highlight;
  const marks = glow ? TRACKS.map((id) => { const m = new glow(); (CSS as unknown as { highlights: Map<string, unknown> }).highlights.set(`live-${id}`, m); return m; }) : [];
  let lit = "";
  onFrame(() => {
    if (!marks.length || app.tab !== "code" || !app.open) return;
    const now = engine.heardAt, on: [number, number, number][] = [];
    if (engine.playing && trace && !typing) for (const s of engine.seen) {
      if (s.t > now || s.t + Math.max(0.09, Math.min(s.dur, 2)) < now) continue;
      for (const src of s.ev.src) {
        const at = trace(s.track, s.ev.part, src);
        if (at) on.push([TRACKS.indexOf(s.track), at.start, at.end]);
      }
    }
    const key = on.join();
    if (key === lit) return;
    lit = key;
    for (const m of marks) m.clear();
    for (const [i, start, end] of on) {
      // A pattern word can be cut into several pieces of text.
      for (const n of nodes) {
        if (n.end <= start || n.start >= end) continue;
        const r = document.createRange();
        r.setStart(n.node, Math.max(0, start - n.start));
        r.setEnd(n.node, Math.min(n.node.length, end - n.start));
        marks[i].add(r);
      }
    }
  });

  const jumpTo = () => {
    const el = paper.querySelector(`.label.${app.track}`);
    if (el) scroller.scrollTo({ top: (el.parentElement as HTMLElement).offsetTop - 6, behavior: "smooth" });
  };
  let last = app.track;
  app.on("song", follow);
  app.on("leave", () => {
    // Code that is still loading or being typed belongs to the song that goes.
    turn++;
    if (unread) drafts.set(app.song.id, { text, base });
    unread = false;
    wrong = undefined;
    problem.hidden = true;
    setTyping(false);
  });
  app.on("view", () => {
    if (app.tab !== "code") {
      if (typing) done();
      return;
    }
    follow();
    if (last !== app.track) jumpTo();
    last = app.track;
  });

  const strudel = h("a", { class: "button", target: "_blank", rel: "noopener", title: "Open this song on strudel.cc", href: "https://strudel.cc/", onpointerdown: () => { strudel.href = strudelLink(text); }, onfocus: () => { strudel.href = strudelLink(text); } }, "Open ↗");
  const view = h("div", { class: "view code" },
    h("div", { class: "row even tools" }, type, button("Run", () => void run().then((ok) => ok && app.say("Running.")), { class: "hot" }), button("Copy", async () => app.say((await copyText(text)) ? "Code copied." : "Copying is blocked here.")), strudel,
      button("Reset", reset)),
    problem, scroller, typebar);
  queueMicrotask(follow);
  return view;
}
