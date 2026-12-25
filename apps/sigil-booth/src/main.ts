// Sigil Booth: wires the decks, waveforms, jog wheels and crate to the page.
import { DECK_COLOR, readColors } from "./colors";
import { Deck, type DeckId } from "./deck";
import { FX_NAMES, type FxName } from "./fx";
import { JogWheel } from "./jog";
import { Crate, isAudio } from "./library";
import { LINK, getEngine, wakeAudio } from "./mixer";
import { SongDecks } from "./song";
import { OverviewView, ZoomView } from "./waveform";

const LAYOUT_KEY = "sigil-booth:layout";
const FX_KEY = "sigil-booth:fx";
const FX_KEYS: Record<DeckId, string[]> = {
  A: ["1", "2", "3", "4"],
  B: ["7", "8", "9", "0"],
};
/** a press shorter than this latches the pad on; longer is a momentary hit */
const LATCH_MS = 250;

const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector<T>(sel)!;

function fmt(sec: number, tenths = true): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  const whole = Math.floor(r);
  const base = `${m}:${String(whole).padStart(2, "0")}`;
  return tenths ? `${base}.${Math.floor((r - whole) * 10)}` : base;
}

/** Only touch the DOM when the text actually changes. */
function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

readColors();

const press = (b: HTMLElement, on: boolean) =>
  b.setAttribute("aria-pressed", String(on));

/** The decks beside the open song, only inside witch.audio. */
let song: SongDecks | null = null;

// ---------- audio wake-up ----------
const chip = $("#audioChip");
function showAudioState(state: AudioContextState | "asleep"): void {
  const on = state === "running";
  chip.querySelector("i")!.classList.toggle("on", on);
  setText(
    chip.querySelector("span")!,
    on ? "audio on" : "audio asleep · tap to wake",
  );
}
void getEngine().then(({ ctx }) => {
  showAudioState(ctx.state);
  ctx.addEventListener("statechange", () => showAudioState(ctx.state));
});
for (const ev of ["pointerdown", "keydown", "touchend"] as const) {
  window.addEventListener(ev, wakeAudio, { capture: true, passive: true });
}

// ---------- decks ----------
interface DeckUI {
  deck: Deck;
  root: HTMLElement;
  el: Record<string, HTMLElement>;
  overview: OverviewView;
  zoom: ZoomView;
  jog: JogWheel;
}

const crate = new Crate(
  $("#crateList"),
  $("#crateEmpty"),
  $("#crateCount"),
  (id, f) => loadInto(id, f),
);

function loadInto(id: DeckId, file: File): void {
  wakeAudio();
  crate.markLoaded(id, file);
  void decks[id].deck.load(file);
}

function buildDeck(id: DeckId, num: string): DeckUI {
  const deck = new Deck(id);
  const root = $(`#deck${id}`);
  root.append($<HTMLTemplateElement>("#deckTpl").content.cloneNode(true));
  root.style.setProperty("--accent", `var(--${DECK_COLOR[id]})`);
  const el: Record<string, HTMLElement> = {};
  root
    .querySelectorAll<HTMLElement>("[data-el]")
    .forEach((n) => (el[n.dataset.el!] = n));
  el.num!.textContent = num;
  el.label!.textContent = `DECK ${id}`;
  el.dropHint!.textContent = `Drop to load deck ${id}`;

  const ui: DeckUI = {
    deck,
    root,
    el,
    overview: new OverviewView(el.overview as HTMLCanvasElement, deck),
    zoom: new ZoomView(
      $<HTMLCanvasElement>(`.wave-row[data-deck="${id}"] canvas`),
      deck,
    ),
    jog: new JogWheel(el.jog as HTMLCanvasElement, deck),
  };

  // transport
  el.play!.addEventListener("click", () => {
    wakeAudio();
    deck.togglePlay();
  });
  const cue = el.cue!;
  cue.addEventListener("pointerdown", (e) => {
    wakeAudio();
    cue.setPointerCapture(e.pointerId);
    deck.cueDown();
  });
  cue.addEventListener("pointerup", () => deck.cueUp());
  cue.addEventListener("pointercancel", () => deck.cueUp());
  cue.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
      e.preventDefault();
      deck.cueDown();
    }
  });
  cue.addEventListener("keyup", (e) => {
    if (e.key === "Enter" || e.key === " ") deck.cueUp();
  });

  // load
  const input = el.file as HTMLInputElement;
  el.load!.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const f = input.files?.[0];
    if (f) loadInto(id, f);
    input.value = "";
  });

  // drag and drop onto this deck
  root.addEventListener("dragover", (e) => {
    e.preventDefault();
    root.classList.add("drop");
  });
  root.addEventListener("dragleave", (e) => {
    if (!root.contains(e.relatedTarget as Node)) root.classList.remove("drop");
  });
  root.addEventListener("drop", (e) => {
    e.preventDefault();
    e.stopPropagation();
    root.classList.remove("drop");
    const files = [...(e.dataTransfer?.files ?? [])].filter(isAudio);
    if (files[0]) loadInto(id, files[0]);
    crate.add(files.slice(1));
  });

  // BPM correction
  const bpmIn = el.bpm as HTMLInputElement;
  const commitBpm = () => {
    const v = parseFloat(bpmIn.value.replace(",", "."));
    deck.setBpm(Number.isFinite(v) ? v : null);
  };
  bpmIn.addEventListener("change", commitBpm);
  bpmIn.addEventListener("keydown", (e) => {
    if (e.key === "Enter") bpmIn.blur();
    if (e.key === "Escape") {
      deck.setBpm(null);
      bpmIn.blur();
    }
  });
  el.half!.addEventListener(
    "click",
    () => deck.bpm && deck.setBpm(deck.bpm / 2),
  );
  el.double!.addEventListener(
    "click",
    () => deck.bpm && deck.setBpm(deck.bpm * 2),
  );

  // with the song
  el.sync!.addEventListener("click", () => {
    if (song) song.setSync(deck, !song.synced[id]);
  });
  root.querySelectorAll<HTMLButtonElement>("[data-keep]").forEach((b) =>
    b.addEventListener("click", () => {
      song?.keep(deck, Number(b.dataset.keep)).catch((e: unknown) => {
        console.error(e);
        setText($("#songSay"), "No room left on this device to keep the loop.");
      });
    }),
  );

  // effect pads
  root.querySelectorAll<HTMLButtonElement>(".pad").forEach((pad, i) => {
    const name = pad.dataset.fx as FxName;
    el[`k${i + 1}`]!.textContent = FX_KEYS[id][i]!;
    pad.addEventListener("pointerdown", (e) => {
      wakeAudio();
      pad.setPointerCapture(e.pointerId);
      padDown(id, name);
    });
    pad.addEventListener("pointerup", () => padUp(id, name));
    // Enter, Space and screen readers send a click with no pointer (detail 0): toggle.
    pad.addEventListener("click", (e) => {
      if (e.detail !== 0) return;
      padDown(id, name);
      padUp(id, name);
    });
    pad.addEventListener("pointercancel", () => padUp(id, name));
  });
  const amount = el.fxAmount as HTMLInputElement;
  const showFill = () => amount.style.setProperty("--fill", `${amount.value}%`);
  amount.value = String(Math.round(savedFxAmount(id) * 100));
  showFill();
  amount.addEventListener("input", () => {
    showFill();
    const v = Number(amount.value) / 100;
    deck.fx?.setAmount(v);
    saveFxAmount(id, v);
  });

  deck.on(() => renderDeck(ui));
  renderDeck(ui);
  return ui;
}

/** Things that change on events (not every frame). */
function renderDeck({ deck, root, el }: DeckUI): void {
  const t = deck.track;
  root.dataset.status = deck.status;
  root.classList.toggle("playing", deck.playing);
  el.play!.setAttribute("aria-pressed", String(deck.playing));
  setText(el.play!, deck.playing ? "❚❚ PAUSE" : "▶ PLAY");
  setText(
    el.state!,
    {
      empty: "empty",
      loading: "loading…",
      ready: deck.playing ? "playing" : "ready",
      error: "error",
    }[deck.status],
  );
  setText(
    el.title!,
    deck.status === "error" ? deck.error : t ? t.name : "Drop a track here",
  );
  el.title!.title = t?.name ?? "";
  const bpmIn = el.bpm as HTMLInputElement;
  if (document.activeElement !== bpmIn)
    bpmIn.value = deck.bpm ? deck.bpm.toFixed(2) : "";
  const detected = t?.analysis?.bpm;
  setText(
    el.detected!,
    deck.status !== "ready"
      ? ""
      : !t?.analysis
        ? "detecting…"
        : deck.bpmOverride !== null
          ? `typed · found ${detected?.toFixed(2) ?? "none"}`
          : detected
            ? "detected"
            : "no steady beat found",
  );
  setText(el.length!, fmt(deck.duration, false));
  const ready = deck.status === "ready";
  for (const k of ["play", "cue", "half", "double"])
    (el[k] as HTMLButtonElement).disabled = !ready;
  bpmIn.disabled = !ready;
  if (song) {
    press(el.sync!, song.synced[deck.id]);
    root.querySelectorAll<HTMLButtonElement>("[data-keep]").forEach((b) => {
      const here = song!.isKept(deck, Number(b.dataset.keep));
      b.disabled = !here && (!ready || !deck.bpm);
      press(b, here);
    });
  }
  if (deck.fx && !fxReady.has(deck.id)) {
    fxReady.add(deck.id);
    deck.fx.setAmount(savedFxAmount(deck.id));
  }
  root.querySelectorAll<HTMLButtonElement>(".pad").forEach((pad) => {
    pad.disabled = !deck.fx;
    pad.setAttribute(
      "aria-pressed",
      String(!!deck.fx?.isOn(pad.dataset.fx as FxName)),
    );
  });
}

// ---------- effect pads ----------
const fxReady = new Set<DeckId>();
const padPress = new Map<string, { at: number; turnedOn: boolean }>();

function savedFxAmount(id: DeckId): number {
  try {
    const v = (
      JSON.parse(localStorage.getItem(FX_KEY) ?? "{}") as Record<string, number>
    )[id];
    return typeof v === "number" ? v : 0.7;
  } catch {
    return 0.7;
  }
}
function saveFxAmount(id: DeckId, v: number): void {
  let all: Record<string, number> = {};
  try {
    all = JSON.parse(localStorage.getItem(FX_KEY) ?? "{}") as Record<
      string,
      number
    >;
  } catch {
    /* start fresh */
  }
  all[id] = v;
  localStorage.setItem(FX_KEY, JSON.stringify(all));
}

/** Tap to latch on, tap again to turn off. Hold past LATCH_MS for a momentary hit. */
function padDown(id: DeckId, name: FxName): void {
  const ui = decks[id];
  const fx = ui.deck.fx;
  const key = `${id}:${name}`;
  if (!fx || padPress.has(key)) return;
  const turnedOn = !fx.isOn(name);
  fx.set(name, turnedOn);
  padPress.set(key, { at: performance.now(), turnedOn });
  renderDeck(ui);
}
function padUp(id: DeckId, name: FxName): void {
  const ui = decks[id];
  const key = `${id}:${name}`;
  const p = padPress.get(key);
  if (!p) return;
  padPress.delete(key);
  if (p.turnedOn && performance.now() - p.at > LATCH_MS)
    ui.deck.fx?.set(name, false);
  renderDeck(ui);
}
function releaseAllPads(): void {
  for (const key of [...padPress.keys()]) {
    const [id, name] = key.split(":") as [DeckId, FxName];
    padUp(id, name);
  }
}

const decks: Record<DeckId, DeckUI> = {
  A: buildDeck("A", "01"),
  B: buildDeck("B", "03"),
};

// ---------- with the open song ----------
function joinSong(link: NonNullable<typeof LINK>): void {
  document.documentElement.classList.add("linked");
  const both = [decks.A, decks.B];
  const render = () => {
    song!.beside.drawButtons();
    setText($("#songSay"), song!.news || `${Math.round(link.song.bpm)} BPM`);
    both.forEach(renderDeck);
  };
  for (const { deck } of both) deck.on(() => render());
  song = new SongDecks(
    link,
    both.map((ui) => ui.deck),
    render,
  );
  song.beside.addButtons($("#songParts"));
  const changed = () => {
    for (const [name, value] of Object.entries(link.look))
      document.documentElement.style.setProperty(name, value);
    readColors();
    song!.changed();
    render();
  };
  changed();
  const offs = [
    link.onChange(changed),
    link.onTick((tick) => song!.tick(tick)),
  ];
  window.addEventListener("pagehide", () => {
    for (const off of offs) off();
    for (const { deck } of both) deck.close();
    void getEngine().then((engine) => engine.close());
  });
}
if (LINK) joinSong(LINK);

// ---------- crate ----------
const crateFile = $<HTMLInputElement>("#crateFile");
$("#crateAdd").addEventListener("click", () => crateFile.click());
crateFile.addEventListener("change", () => {
  crate.add(crateFile.files ?? []);
  crateFile.value = "";
});
// Dropping anywhere that is not a deck adds to the crate (and never opens the file in the tab).
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files ?? [])].filter(isAudio);
  crate.add(files);
  // fill empty decks so a first drop just works
  for (const id of ["A", "B"] as const) {
    if (decks[id].deck.status === "empty" && files.length)
      loadInto(id, files.shift()!);
  }
});

// ---------- keyboard ----------
const KEYS: Record<string, { deck: DeckId; act: "play" | "cue" }> = {
  q: { deck: "A", act: "play" },
  a: { deck: "A", act: "cue" },
  p: { deck: "B", act: "play" },
  l: { deck: "B", act: "cue" },
};
function fxKey(key: string): { deck: DeckId; name: FxName } | null {
  for (const deck of ["A", "B"] as const) {
    const i = FX_KEYS[deck].indexOf(key);
    if (i >= 0) return { deck, name: FX_NAMES[i]! };
  }
  return null;
}
function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  if (t instanceof HTMLInputElement) return t.type !== "range";
  return t.tagName === "TEXTAREA" || t.isContentEditable;
}
window.addEventListener("keydown", (e) => {
  if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  const f = fxKey(e.key);
  if (f) {
    e.preventDefault();
    if (!e.repeat) padDown(f.deck, f.name);
    return;
  }
  const k = KEYS[e.key.toLowerCase()];
  if (!k || e.repeat) return;
  e.preventDefault();
  const d = decks[k.deck].deck;
  if (k.act === "play") d.togglePlay();
  else d.cueDown();
});
window.addEventListener("keyup", (e) => {
  const f = fxKey(e.key);
  if (f) padUp(f.deck, f.name);
  const k = KEYS[e.key.toLowerCase()];
  if (k?.act === "cue") decks[k.deck].deck.cueUp();
});

// A key released in another app never reaches us: let go of held cues on blur.
window.addEventListener("blur", () => {
  for (const id of ["A", "B"] as const) decks[id].deck.cueUp();
  releaseAllPads();
});

// ---------- waveform zoom ----------
document.querySelectorAll<HTMLButtonElement>("[data-zoom]").forEach((b) =>
  b.addEventListener("click", () => {
    const f = b.dataset.zoom === "in" ? 1 / 1.4 : 1.4;
    for (const id of ["A", "B"] as const) decks[id].zoom.zoom(f);
  }),
);

// ---------- resizable waveform band ----------
const booth = $("#booth");
const splitter = $("#splitter");
function setWaveHeight(px: number): void {
  const max = Math.max(120, window.innerHeight * 0.6);
  const v = Math.round(Math.min(max, Math.max(72, px)));
  booth.style.setProperty("--wave-h", `${v}px`);
  localStorage.setItem(LAYOUT_KEY, JSON.stringify({ waveH: v }));
}
try {
  const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}") as {
    waveH?: number;
  };
  if (saved.waveH) booth.style.setProperty("--wave-h", `${saved.waveH}px`);
} catch {
  /* ignore a bad saved layout */
}
splitter.addEventListener("pointerdown", (e) => {
  splitter.setPointerCapture(e.pointerId);
  const waves = $("#waves");
  const startY = e.clientY;
  const startH = waves.getBoundingClientRect().height;
  const move = (m: PointerEvent) => setWaveHeight(startH + m.clientY - startY);
  const up = () => {
    splitter.removeEventListener("pointermove", move);
    splitter.removeEventListener("pointerup", up);
    splitter.removeEventListener("pointercancel", up);
  };
  splitter.addEventListener("pointermove", move);
  splitter.addEventListener("pointerup", up);
  splitter.addEventListener("pointercancel", up);
});
splitter.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
  e.preventDefault();
  setWaveHeight(
    $("#waves").getBoundingClientRect().height +
      (e.key === "ArrowDown" ? 16 : -16),
  );
});

// ---------- frame loop ----------
function frame(): void {
  for (const id of ["A", "B"] as const) {
    const { deck, el, overview, zoom, jog } = decks[id];
    overview.draw();
    zoom.draw();
    jog.draw();
    const pos = deck.position();
    setText(el.elapsed!, fmt(pos));
    setText(el.remain!, `-${fmt(deck.duration - pos)}`);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// let QA scripts reach the decks
(window as unknown as { sigil: unknown }).sigil = {
  decks: { A: decks.A.deck, B: decks.B.deck },
  getEngine,
};
