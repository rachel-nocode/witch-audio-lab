// The way in for plugins: what the DAW offers to a page that is open inside of it.
import type { Gift, Link, OpenSong, Part, Twisting } from "@repo/suite/link";
import type { TwistFx } from "@repo/suite/twists";
import { getSound } from "@repo/suite/sounds";
import { app } from "./app.ts";
import { withGifts } from "../brain/gifts.ts";
import { learn, ownName, ownSound } from "../brain/own.ts";
import { anySeed } from "../brain/dice.ts";
import { beatsOf, invent, roundOf, twistsOf } from "../brain/twists.ts";
import { SCALES } from "../brain/theory.ts";
import { VOICES } from "../brain/voices.ts";
import { trackIndex } from "../types.ts";
import type { Song } from "../types.ts";
import type { Desk } from "../engine/desk.ts";
import { engine } from "../engine/engine.ts";
import { lookOf } from "../ui/palettes.ts";

const openSong = ({ id, name, bpm, root, scale, swing, chords, tracks }: Song): OpenSong => ({ id, name, bpm, root, scale, swing, steps: SCALES[scale].steps, chords, sounds: soundsIn(tracks) });
const soundsIn = (tracks: Song["tracks"]) => Object.values(tracks).flatMap((t) => t.layers.flatMap((l) => ownSound(VOICES[l.voice].s) ?? []));

/** The song that can be heard. After "New", the old one plays on until the next bar line. */
const heard = () => (engine.playing && engine.loaded?.song) || app.song;

/** Twists of the open song, and one by hand. */
function twisting(): Twisting {
  let held: { parts: Part[]; fx: TwistFx; size: number; from: number; at: number } | null = null;
  engine.listen();
  return {
    get now() { return twistsOf(app.song); },
    set: (twists, tag) => app.edit({ ...app.song, twists }, { tag }),
    round: (cycle) => roundOf(app.song, Math.floor(cycle / twistsOf(app.song).bars)),
    invent: () => invent(app.song, anySeed()),
    beats: (part) => beatsOf(app.song, part),
    level: (part) => engine.levels?.[trackIndex(part)] ?? 0,
    hold(parts, fx, size) {
      const next = engine.nextStep();
      if (!next) return null;
      const same = held?.fx === fx && held.parts.join() === parts.join();
      if (held && !same) engine.twist(held.parts, held.fx, held.size, held.at, next.at);
      held = { parts, fx, size, from: held && same ? held.from : next.step, at: next.at };
      engine.twist(parts, fx, size, next.at);
      return held.from;
    },
    release(least = 1) {
      const next = engine.nextStep(), was = held;
      held = null;
      if (!next || !was) return null;
      const more = Math.max(0, was.from + least - next.step);
      engine.twist(was.parts, was.fx, was.size, was.at, next.at + more * engine.sixteenth);
      return next.step + more;
    },
  };
}

/** Lets one plugin in. Call it once the engine is there. `end` takes everything of the plugin out of the sound again. */
export function letIn(): { link: Link; end: () => void } {
  const ac = engine.ac as AudioContext, desk = engine.desk as Desk;
  const inputs = new Map<Part, GainNode>(), ends = new Set<() => void>();
  const until = (stop: () => void) => {
    const off = () => { if (ends.delete(off)) stop(); };
    ends.add(off);
    return off;
  };
  let twists: ReturnType<typeof twisting> | undefined;
  engine.guest = true;
  return {
    link: {
      ac,
      get song() { return openSong(heard()); },
      get playing() { return engine.playing; },
      get look() { return lookOf(app.palette); },
      input(part) {
        let node = inputs.get(part);
        if (!node) {
          inputs.set(part, (node = new GainNode(ac)));
          desk.getOrbit(trackIndex(part) + 1).connectToOutput(node);
        }
        return node;
      },
      play: () => app.start(),
      stop: () => engine.stop(),
      wake: () => engine.wake(),
      give: (gifts) => void take(gifts),
      cover(what) { engine.covered = new Set(what.flatMap((w) => [w, ownName(w)])); },
      get twists() { return (twists ??= twisting()); },
      onTick: (fn) => until(engine.on("tick", fn)),
      onChange(fn) {
        app.on(["song", "play", "look"], fn);
        const off = engine.on("song", fn);
        return until(() => { off(); for (const topic of ["song", "play", "look"] as const) app.off(topic, fn); });
      },
    },
    end() {
      twists?.release();
      for (const off of [...ends]) off();
      for (const node of inputs.values()) node.disconnect();
      engine.covered.clear();
      engine.guest = false;
      engine.tire();
    },
  };
}

async function take(gifts: Gift[]) {
  const sounds = await Promise.all(gifts.map((g) => getSound(g.sound)));
  learn(sounds.filter((s) => s !== undefined));
  const next = withGifts(app.song, gifts);
  if (next !== app.song) app.edit(next);
}
