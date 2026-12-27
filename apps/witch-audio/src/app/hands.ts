// The performance mode: while it is on, everything that is played on the pads is kept in the
// sections of the song that it was played over.
import { laneOf, trace, withMove } from "../brain/moves.ts";
import type { Lane } from "../engine/console-types.ts";
import { engine } from "../engine/engine.ts";
import { PADS } from "../pictures/pads.ts";
import type { Pad } from "../pictures/pads.ts";
import type { Move, Tool } from "../types.ts";
import { app } from "./app.ts";

/** Where a hand is right now. */
interface Held { tool: Tool; x: number; y: number }
/** A move that is still being played. Every section gets its own piece of it. */
interface Take { tool: Tool; pieces: { section: string; move: Move }[] }

/** Even the shortest tap lasts this long, in sixteenths. */
const LEAST = 0.25;

const same = (a: Tool, b: Tool) => JSON.stringify(a) === JSON.stringify(b);
/** Whether a picture changes the notes. Those are on their way a little earlier than the sound. */
const isAboutNotes = (tool: Tool) => "picture" in tool && !!(PADS[tool.picture] as Pad).play(0, 1, { song: app.song }).vary;

class Hands {
  on = false;
  private readonly held = new Map<Lane, Held>();
  private readonly takes = new Map<Lane, Take>();

  constructor() {
    app.on("play", () => { if (!engine.playing) this.finish(); });
    // Another song takes over, and what is still held belongs to neither of the two.
    app.on("leave", () => this.takes.clear());
  }

  set(on: boolean) {
    this.on = on;
    if (on) app.start();
    else this.finish();
    app.tell("view");
  }

  /** A hand comes down on something, or moves there. */
  play(tool: Tool, x = 0, y = 0) {
    const lane = laneOf(tool), was = this.held.get(lane);
    if (was && !same(was.tool, tool)) this.finish(lane);
    this.held.set(lane, { tool, x, y });
    this.follow(lane);
  }

  /** The hand lets go. Another one may be on the same lane by now, and that one stays. */
  letGo(tool: Tool) {
    const lane = laneOf(tool), held = this.held.get(lane);
    if (!held || !same(held.tool, tool)) return;
    this.follow(lane);
    this.held.delete(lane);
    this.finish(lane);
  }

  /** Runs with every picture on the screen, because a hand that rests goes on through the song. */
  tick() {
    for (const lane of this.held.keys()) this.follow(lane);
  }

  private follow(lane: Lane) {
    const { tool, x, y } = this.held.get(lane) as Held, now = this.on ? engine.moment(isAboutNotes(tool)) : null;
    if (!now || now.song !== app.song.id) return;
    let take = this.takes.get(lane);
    if (!take) this.takes.set(lane, (take = { tool, pieces: [] }));
    let last = take.pieces.at(-1);
    // Another section, or the same one from its start: the piece before went on up to the bar line.
    if (!last || last.section !== now.section || now.at < last.move.to) {
      if (last) last.move.to = Math.ceil(last.move.to / 16) * 16;
      const from = last ? Math.floor(now.at / 16) * 16 : now.at, id = last?.move.id ?? `m${Date.now().toString(36)}${lane}`;
      take.pieces.push((last = { section: now.section, move: { id, tool, from, to: from, path: [] } }));
    }
    last.move.to = now.at;
    if (lane !== "fx") trace(last.move.path, last.move.path.length ? now.at : last.move.from, x, y);
  }

  /** Keeps what was played. Each move is one step for the undo button. */
  private finish(only?: Lane) {
    for (const [lane, { pieces }] of this.takes) {
      if (only && lane !== only) continue;
      this.takes.delete(lane);
      const last = pieces.at(-1);
      if (last) last.move.to = Math.max(last.move.to, last.move.from + LEAST);
      // While a section repeats, a later round replaces the ones that it covers.
      const heard = pieces.filter(({ section, move }, i) => !pieces.slice(i + 1).some((p) => p.section === section && p.move.from <= move.from && p.move.to >= move.to));
      app.edit(withMove(app.song, heard));
    }
  }
}

export const hands = new Hands();
