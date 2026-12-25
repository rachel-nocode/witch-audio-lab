// Answers a typed wish. The built-in reader goes first: it is instant and works offline.
// Inside Claude, words it does not know are worth asking about.
import { applyReading, readWish } from "../brain/wish.ts";
import type { Reading } from "../brain/wish.ts";
import { briefFor, readAnswer } from "../brain/brief.ts";
import { SECTION_NAMES, placesOf } from "../brain/form.ts";
import { listOf, plainly, sectionOf } from "../brain/vocabulary.ts";
import { engine } from "../engine/engine.ts";
import { app } from "./app.ts";
import { claude, inClaude } from "./claude.ts";

interface Sample { json: (input: string, o: { modelTier: string; signal: AbortSignal }) => Promise<unknown> }

const PATIENCE = 40000;
/** Until when Claude is left alone, after it said no. */
let resting = 0;

async function consult(text: string): Promise<ReturnType<typeof readAnswer>> {
  if (!inClaude || Date.now() < resting) return null;
  const sample = await Promise.race([claude<Sample>("sample"), new Promise<null>((r) => setTimeout(r, 4000, null))]);
  if (!sample) return null;
  app.say("Asking Claude to write this…", { hold: true });
  const { song } = app;
  try {
    return readAnswer(await sample.json(briefFor(text, song), { modelTier: "default", signal: AbortSignal.timeout(PATIENCE) }), song, text);
  } catch (e) {
    const { code } = e as { code?: string };
    if (code === "not_granted" || code === "unavailable") resting = Infinity;
    else if (code === "rate_limited") resting = Date.now() + 120000;
    return null;
  }
}

const button = (words: string, objects = "it|that|this") => new RegExp(`^(?:please )?(?:${words})(?: (?:${objects}))?(?: please)?$`);
const MUSIC = "it|(?:the )?(?:song|music|track|playing)";

const noSuch = (name: string) => `There is no ${name} in this song.`;

/** "Go to the second drop" */
function visit(place: string): string | undefined {
  const words = listOf(plainly(` the ${place} `)).filter((w) => w !== "the"), at = words.length === 1 && sectionOf(words[0]);
  if (!at) return undefined;
  const [section = app.nextOf(at.kind)] = at.nth ? placesOf(app.song.sections, at.kind, at.nth) : [], name = SECTION_NAMES[at.kind].toLowerCase();
  if (section === undefined) return noSuch(name);
  app.goTo(section);
  app.start();
  return `On to the ${name}.`;
}

/** Buttons that can be typed as well. Each says what it did. */
const BUTTONS: [RegExp, (rest: string) => string | undefined][] = [
  [button("undo|go back|take (?:it|that) back"), () => { const can = app.canUndo; app.undo(); return can ? "Undone." : "There is nothing to undo."; }],
  [button("redo"), () => { const can = app.canRedo; app.redo(); return can ? "Done again." : "There is nothing to redo."; }],
  [button("play|start", MUSIC), () => { app.start(); return "Playing."; }],
  [button("stop|pause", MUSIC), () => { engine.stop(); return "Stopped."; }],
  [/^(?:please )?(?:go|jump|skip|take me)(?: straight| back| ahead| forward)? to (?:the )?(?:next )?(?<rest>.+?)(?: please)?$/, visit],
];

/** Does what was asked, and says so. */
function follow(r: Reading, said: string, skipped = "") {
  let note = "";
  if (r.isNew) note = app.create(r.wish, { seed: r.seed, tasks: r.tasks });
  else {
    const next = applyReading(app.song, r, app.here, app.taste.length);
    if (next === app.song) note = r.lacks ? noSuch(r.lacks) : "The song is like that already.";
    else app.edit(next);
  }
  app.say([said, note, skipped].filter(Boolean).join(" "), { stay: true });
}

/** Returns false when nothing in the text made sense. */
export async function ask(text: string): Promise<boolean> {
  for (const [words, press] of BUTTONS) {
    const m = words.exec(text.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim()), done = m && press(m.groups?.rest ?? "");
    if (!done) continue;
    app.say(done);
    return true;
  }
  const reading = readWish(text, app.song);
  const { id } = app.song;
  const answer = reading.missed.length || !reading.heard.length ? await consult(text) : null;
  if (app.song.id !== id) {
    app.say("Another song is open now, so I left it alone.");
    return false;
  }
  if (answer) {
    follow(answer, answer.say || "Done.");
    return true;
  }
  const unknown = reading.missed.slice(0, 3).join(", ");
  if (!reading.heard.length) {
    app.say(`I don't know ${unknown || "that"} yet. Try a style, a mood, a part or a speed.`, { bad: true });
    return false;
  }
  follow(reading, `Heard: ${reading.heard.join(", ")}.`, unknown && `Skipped: ${unknown}.`);
  return true;
}
