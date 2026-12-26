// Ghost Choir: fingers sing, on the chords of the open song. What is recorded stays in the song,
// as instruments that the DAW plays by itself. On its own the page brings a few chords along.
import { songBeat } from "@repo/suite/beat";
import { chordAt, loopBars } from "@repo/suite/chords";
import { findLink, stepsIn } from "@repo/suite/link";
import type { Bar, Gift, Tick, Tuned } from "@repo/suite/link";
import { alone } from "./alone.ts";
import type { Host } from "./alone.ts";
import { CHOIRS, ECHO_TIME, PLACES, byId } from "./choirs.ts";
import { MOUTHS, compose, grab, hear, justSung, lengthOf, mouthAt, placeOf, reach, under, write } from "./phrase.ts";
import type { Heard, Sung } from "./phrase.ts";
import { Sound } from "./sound.ts";
import { Stage } from "./stage.ts";
import type { Ghost, Spot } from "./stage.ts";

interface Line {
  notes: Sung[];
  choir: string;
  place: string;
  part: Tuned;
  /** What the song had in this part is off. */
  alone: boolean;
}

/** What is remembered for a song on this device. */
interface Kept extends Line {
  sounds: string[];
  at: number;
}

/** A finger on the stage, and the notes it sings from high to low. */
interface Finger extends Spot {
  notes: number[];
}

/** A voice that is being recorded. */
interface Take {
  midi: number;
  mouth: number;
  v: number;
  slide: number;
  /** Where it began, in sixteenths of the song. */
  from: number;
  /** It did not slide here from another note. */
  first: boolean;
}

const STORE = "ghost-choir/songs", KEEP = 40;
/** How loud the voices under a finger are, the finger's own note first. */
const LOUD = [0.8, 0.55, 0.5];
/** How far away a note begins that somebody slid to, in semitones. */
const SLIDE = 3;
/** A note begins to move a little before the chord changes, in seconds. */
const EARLY = 0.05;
/** The shortest note that a tap leaves, in sixteenths. */
const TAP = 2;
const HINT = "Slide a finger over the lines to sing.";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pressed = (el: HTMLElement, on: boolean) => el.setAttribute("aria-pressed", String(on));
const say = (text: string) => { $("say").textContent = text; };
const mod = (n: number, m: number) => ((n % m) + m) % m;
const readStore = (): Record<string, Kept> => {
  try { return JSON.parse(localStorage.getItem(STORE) ?? "{}"); } catch { return {}; }
};

const link = findLink();
document.documentElement.classList.toggle("linked", link !== null);
sing(link ?? alone());

function sing(host: Host) {
  const { ac } = host;
  let song = host.song, bars: Bar[] = [], recording = false, count = 3, free = false;
  let line: Line = { notes: [], choir: CHOIRS[0]!.id, place: PLACES[1]!.id, part: "air", alone: false };
  let heard: Heard[] = [], steps = lengthOf(song), past: Sung[][] = [];
  const choir = () => byId(CHOIRS, line.choir), place = () => byId(PLACES, line.place);
  const sound = new Sound(ac, choir());

  // ---- the clock

  /** Where the song is at a moment, in sixteenths from its start. */
  const stepAt = (t: number): number | null => {
    const beat = host.playing ? songBeat(bars, t) : null;
    return beat === null ? null : beat * 4;
  };
  /** Where the song is for the ears. */
  const now = () => stepAt(ac.currentTime - Math.min(0.3, ac.outputLatency || 0));
  /** The bar that a finger sings to. */
  const barNow = () => (stepAt(ac.currentTime + EARLY) ?? 0) / 16;

  function tick(stretch: Tick) {
    bars = [...bars.filter((b) => !stretch.bars.some((x) => x.start === b.start)), ...stretch.bars].slice(-6);
    const { up } = choir(), notes = stepsIn(stretch).flatMap(({ t, s, cycle, dur }) => {
      const step = cycle * 16 + s, at = mod(step, steps);
      return heard.filter((n) => n.s === at && !justSung(n, step, steps))
        .map((n) => ({ at: t, to: t + n.d * dur, n: n.midi + up, x: n.mouth / (MOUTHS.length - 1), v: n.v, slide: n.slide * SLIDE }));
    });
    if (notes.length) sound.tell({ t: "plan", notes });
  }

  // ---- fingers

  const fingers = new Map<string, Finger>(), takes = new Map<string, Take>();
  let gesture = false;

  /** Lets a finger sing where it is. `step` is where in the song that happens. */
  function follow(id: string, finger: Finger, step = now()) {
    const bar = barNow(), top = grab(reach(song, bar, free), finger.at, finger.notes[0]), had = finger.notes;
    finger.notes = [top, ...under(song, bar, top, count)];
    finger.notes.forEach((midi, i) => {
      sound.tell({ t: "sing", id: `${id}/${i}`, n: midi + choir().up, x: finger.x, v: LOUD[i]! });
      take(`${id}/${i}`, step, { midi, mouth: mouthAt(finger.x), v: LOUD[i]! });
    });
    for (let i = finger.notes.length; i < had.length; i++) quiet(`${id}/${i}`, step);
  }
  function quiet(id: string, step: number | null) {
    sound.tell({ t: "quiet", id });
    take(id, step);
  }

  /** Notes down what a voice sings from here on, and nothing once it is quiet. */
  function take(id: string, step: number | null, next?: Pick<Take, "midi" | "mouth" | "v">) {
    const had = takes.get(id);
    if (had && next && had.midi === next.midi && had.mouth === next.mouth) return;
    takes.delete(id);
    if (step === null || !recording) return;
    if (had) keep(had, step, !next);
    if (next) takes.set(id, { ...next, from: step, first: !had, slide: had ? Math.sign(had.midi - next.midi) : 0 });
  }
  function keep({ midi, mouth, v, slide, from, first }: Take, to: number, ends: boolean) {
    const start = Math.round(from), s = mod(start, steps);
    const long = Math.max(Math.round(to) - start, first && ends ? TAP : 0);
    // What a finger only brushed on its way is not a note.
    if (long < 1) return;
    const note: Sung = { s, d: Math.min(long, steps - s), ...placeOf(song, midi), v, mouth, slide, born: start, ...(free ? { free: true } : {}) };
    // One step back takes a whole touch out again.
    change(write(line.notes, note), !gesture);
    gesture = true;
  }

  /** Writes down what is still held, and ends the recording. */
  function finish(step: number | null) {
    const held = [...takes.values()];
    takes.clear();
    recording = false;
    if (step !== null) for (const t of held) keep(t, step, true);
  }

  const stage = new Stage($<HTMLCanvasElement>("stage"), $<HTMLCanvasElement>("strip"), {
    press(id, spot) {
      host.wake();
      if (!fingers.size) gesture = false;
      const finger = { ...spot, notes: [] };
      fingers.set(id, finger);
      follow(id, finger);
      if ($("say").textContent === HINT) say(recording ? "" : "Press Record and it stays in the song.");
    },
    move(id, spot) {
      const finger = fingers.get(id);
      if (finger) follow(id, Object.assign(finger, spot));
    },
    lift(id) {
      const finger = fingers.get(id);
      fingers.delete(id);
      finger?.notes.forEach((_, i) => quiet(`${id}/${i}`, now()));
    },
    notes: () => reach(song, barNow(), free),
  });

  /** Fingers that rest move along with the chords, and with the switches. */
  const again = (step?: number | null) => { for (const [id, finger] of fingers) follow(id, finger, step); };

  // ---- the phrase

  function change(notes: Sung[], step = true) {
    if (step) past = [...past.slice(-40), line.notes];
    line = { ...line, notes };
    listen();
    giveSoon();
  }
  /** Works out again what is heard. */
  function listen() {
    steps = lengthOf(song);
    heard = hear(song, line.notes);
    cover();
    draw();
  }
  /** Puts another phrase in the place of the one that sounds. */
  function replace(notes: Sung[], step = true) {
    sound.tell({ t: "unplan" });
    change(notes, step);
  }

  // ---- what stays in the song

  let sounds: string[] = [], seen = false, given: Tuned | null = null, kept = "", timer = 0, turn = 0;
  const empty = (part: Tuned): Gift => ({ part, sound: "", steps: 16, oct: 3, notes: [] });
  /** The phrase in steps of the key. It stays the same when only the key changes, because the song moves it along by itself. */
  const written = () => JSON.stringify([steps, heard.map(({ s, midi }) => [s, placeOf(song, midi)])]);
  // While the page is open it sings by itself, so that every switch is heard at once.
  const cover = () => host.cover([...sounds, ...(line.alone && line.notes.length ? [line.part] : [])]);
  const giveSoon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(give, 500);
  };
  async function give() {
    if (!link) return;
    if (takes.size) return giveSoon();
    const mine = ++turn, text = written(), { part } = line, kind = choir(), { room, echo } = place(), old = given;
    // Each mouth is an instrument of its own, and so is each way to slide in.
    const groups = new Map<string, Heard[]>();
    for (const n of heard) groups.set(`${n.mouth}/${n.slide}`, [...(groups.get(`${n.mouth}/${n.slide}`) ?? []), n]);
    try {
      const gifts = await Promise.all([...groups.values()].map(async (notes): Promise<Gift> => ({
        part, steps, oct: 3, alone: line.alone, room, echo, echoTime: ECHO_TIME, slide: notes[0]!.slide * SLIDE,
        sound: await sound.instrument(kind, notes[0]!.mouth),
        notes: notes.map(({ s, d, midi, v }) => ({ s, d, ...placeOf(song, midi + kind.up), v })),
      })));
      if (mine !== turn) return;
      sounds = [...new Set(gifts.map((g) => g.sound))];
      seen = false;
      kept = text;
      given = gifts.length ? part : null;
      cover();
      host.give([...(old && old !== given ? [empty(old)] : []), ...gifts]);
      save();
    } catch (e) {
      console.error(e);
      say("No room left on this device to keep the voices.");
    }
  }
  const save = () => {
    const all = { ...readStore(), [song.id]: { ...line, sounds, at: Date.now() } satisfies Kept };
    const newest = Object.entries(all).sort(([, a], [, b]) => b.at - a.at).slice(0, KEEP);
    try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(newest))); } catch { /* storage is off or full: the phrase can only be changed while the page is open */ }
  };
  /** From here on, nothing in the song belongs to this page. */
  function leave() {
    clearTimeout(timer);
    turn++;
    line = { ...line, notes: [] };
    sounds = [];
    past = [];
    given = null;
    seen = false;
    takes.clear();
    sound.tell({ t: "unplan" });
  }
  /** Takes up what it sang in this song before. */
  function load() {
    const there = readStore()[song.id];
    if (!there?.notes.length || !there.sounds.some((s) => song.sounds.includes(s))) return;
    const { sounds: had, at: _, ...rest } = there;
    line = { ...rest, notes: rest.notes.map(({ born: __, ...n }) => n) };
    sounds = had;
    given = line.part;
    seen = true;
  }

  // ---- buttons

  /** A row of buttons where one is chosen. */
  function choice<T>(id: string, options: readonly (readonly [T, string])[], get: () => T, set: (value: T) => void) {
    const list = options.map(([value, name]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = name;
      b.addEventListener("click", () => { set(value); draw(); });
      $(id).append(b);
      return { value, b };
    });
    return () => { for (const { value, b } of list) pressed(b, value === get()); };
  }
  /** Sets something about the sound of the phrase. */
  const retune = (news: Partial<Line>) => {
    line = { ...line, ...news };
    dress();
    if (line.notes.length) giveSoon();
  };
  const choices = [
    choice("choir", CHOIRS.map((c) => [c.id, c.name]), () => line.choir, (id) => {
      sound.tell({ t: "unplan" });
      retune({ choir: id });
      again();
    }),
    choice("place", PLACES.map((p) => [p.id, p.name]), () => line.place, (id) => retune({ place: id })),
    choice("count", [[1, "1"], [2, "2"], [3, "3"]], () => count, (n) => { count = n; again(); }),
    choice("notes", [[false, "Chord"], [true, "Key"]], () => free, (on) => { free = on; again(); }),
    choice<Tuned>("part", [["air", "air"], ["keys", "keys"], ["lead", "lead"]], () => line.part, (part) => retune({ part })),
  ];
  const tap = (id: string, fn: () => void) => $(id).addEventListener("click", () => { host.wake(); fn(); draw(); });
  tap("play", () => (host.playing ? host.stop() : host.play()));
  tap("make", () => {
    replace(compose(song));
    if (!host.playing) host.play();
    say(link ? "This stays in the song. Tap again for another one." : "The choir sings. Tap again for another one.");
  });
  tap("record", () => {
    if (recording) finish(now());
    else recording = true;
    if (recording && !host.playing) host.play();
    say(recording ? "Recording. It goes round, so sing more on top." : "");
  });
  tap("undo", () => {
    const back = past.pop();
    if (back) replace(back, false);
  });
  tap("clear", () => replace([]));
  tap("alone", () => {
    retune({ alone: !line.alone });
    cover();
  });

  function draw() {
    for (const show of choices) show();
    pressed($("record"), recording);
    pressed($("alone"), line.alone);
    $("alone").textContent = `Only choir in ${line.part}`;
    $("play").textContent = host.playing ? "Stop" : "Play";
    $<HTMLButtonElement>("undo").disabled = !past.length;
    $<HTMLButtonElement>("clear").disabled = !line.notes.length;
  }
  /** Lets the sound and the page follow the settings. */
  function dress() {
    sound.tell({ t: "choir", choir: choir() });
    sound.place(place(), song.bpm);
    sound.into(host.input(line.part));
    cover();
    for (const [name, value] of Object.entries(host.look)) document.documentElement.style.setProperty(name, value);
    stage.dress();
  }

  // ---- the song

  /** The song, its look, or playing has changed. */
  function changed() {
    const was = song;
    song = host.song;
    // It also tells about changes while the song is still on its way, and then recording waits for it.
    const stopped = ran && !host.playing;
    ran = host.playing;
    if (stopped) {
      finish(lastStep);
      bars = [];
      lastStep = null;
      // The next start is another time round, so nothing in it has been heard yet.
      line = { ...line, notes: line.notes.map(({ born: _, ...n }) => n) };
      sound.tell({ t: "unplan" });
    }
    if (was.id !== song.id) {
      leave();
      load();
      listen();
      kept = written();
    } else if (sounds.length && sounds.some((s) => song.sounds.includes(s))) seen = true;
    // One step back in the DAW can take the choir out again.
    else if (seen) leave();
    dress();
    listen();
    // Other chords: what the song keeps has to follow them.
    if (seen && written() !== kept) giveSoon();
  }

  /** Where the song was when it was last looked at. Once it has stopped, nobody else can tell. */
  let lastStep: number | null = null;
  let ran = host.playing, chord = chordAt(song.chords, 0), frames = 0;
  const frame = (time: number) => {
    const step = now(), bar = barNow();
    lastStep = step ?? lastStep;
    const sounding = chordAt(song.chords, bar);
    if (sounding !== chord) {
      chord = sounding;
      // Chords change on half bars, so that is where the new note belongs.
      again(step === null ? null : Math.round((bar * 16) / 8) * 8);
    }
    // The song or the recording can start under a finger that already sings.
    if (recording && step !== null && fingers.size && !takes.size) again(step);
    if (step !== null) for (const [id, t] of takes) {
      const round = Math.floor(step / steps) * steps;
      // A voice that is held over the end of the phrase goes on at its start.
      if (t.from < round && step - t.from < steps + 16) {
        keep(t, round, false);
        takes.set(id, { ...t, from: round, slide: 0, first: false });
      } else if (t.from > step + 2 || step - t.from >= steps + 16) takes.set(id, { ...t, from: step });
    }
    const at = step === null ? null : mod(step, steps), ghosts: Ghost[] = [];
    if (at !== null && step !== null) heard.filter((n) => at >= n.s && at < n.s + n.d && !justSung(n, step, steps)).forEach((n, i) => {
      ghosts.push({ id: `phrase${i}`, midi: n.midi, x: n.mouth / (MOUTHS.length - 1) + (0.5 - n.mouth / 2) * 0.1 + ((i % 3) - 1) * 0.07, v: n.v, live: false });
    });
    for (const [id, { notes, x }] of fingers) notes.forEach((midi, i) => ghosts.push({ id: `${id}/${i}`, midi, x, v: LOUD[i]!, live: i === 0 }));
    stage.draw({ notes: reach(song, bar, free), bass: chord?.bass ?? song.root, ghosts, phrase: heard, steps, chords: borders(), now: at, part: line.part }, time);
    frames = requestAnimationFrame(frame);
  };
  /** Where the chords change in the phrase, in sixteenths. */
  const borders = () => {
    const out: number[] = [], once = loopBars(song.chords) * 16;
    for (let from = 0; from < steps; from += once) song.chords.reduce((s, c) => (out.push(s), s + c.bars * 16), from);
    return out;
  };

  load();
  dress();
  listen();
  kept = written();
  say(HINT);
  frames = requestAnimationFrame(frame);
  const offs = [host.onChange(changed), host.onTick(tick)];
  addEventListener("pagehide", () => {
    cancelAnimationFrame(frames);
    clearTimeout(timer);
    for (const off of offs) off();
    sound.close();
  });
}
