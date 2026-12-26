// A small song for the choir when it is opened on its own: four chords and a clock, nothing else.
import type { Link, Tick } from "@repo/suite/link";

const BPM = 72, AHEAD = 0.25, EVERY = 60;
const SONG: Link["song"] = {
  id: "alone",
  name: "Ghost Choir",
  bpm: BPM,
  root: 9,
  scale: "minor",
  steps: [0, 2, 3, 5, 7, 8, 10],
  swing: 0,
  chords: [
    { bars: 2, notes: [57, 60, 64, 71], bass: 9 },
    { bars: 2, notes: [57, 60, 64, 65], bass: 5 },
    { bars: 2, notes: [55, 60, 64], bass: 0 },
    { bars: 2, notes: [55, 59, 62], bass: 7 },
  ],
  sounds: [],
};

/** Stands in for the DAW. What only a DAW can do is not part of it. */
export type Host = Pick<Link, "ac" | "song" | "playing" | "look" | "input" | "play" | "stop" | "wake" | "give" | "cover" | "onTick" | "onChange">;

export function alone(): Host {
  const ac = new AudioContext(), dur = 240 / BPM, ticks = new Set<(t: Tick) => void>(), changes = new Set<() => void>();
  const out = new DynamicsCompressorNode(ac, { threshold: -10, ratio: 6 });
  const loud = new GainNode(ac, { gain: 1.8 });
  loud.connect(out).connect(ac.destination);
  let start = 0, done = 0, timer = 0;
  const wake = () => { if (ac.state !== "running") void ac.resume(); };
  const tell = () => { for (const fn of changes) fn(); };
  const run = () => {
    const from = done, to = Math.max(from, ac.currentTime + AHEAD), first = Math.floor((from - start) / dur), last = Math.floor((to - start) / dur);
    done = to;
    const bars = Array.from({ length: last - first + 1 }, (_, i) => ({ start: start + (first + i) * dur, dur, cycle: first + i }));
    for (const fn of ticks) fn({ from, to, bars, swing: 0 });
  };
  const on = <T>(set: Set<T>, fn: T) => { set.add(fn); return () => void set.delete(fn); };
  return {
    ac,
    song: SONG,
    get playing() { return timer !== 0; },
    look: {},
    input: () => loud,
    play() {
      wake();
      if (timer) return;
      start = done = ac.currentTime + 0.08;
      timer = window.setInterval(run, EVERY);
      tell();
    },
    stop() {
      clearInterval(timer);
      timer = 0;
      tell();
    },
    wake,
    give() {},
    cover() {},
    onTick: (fn) => on(ticks, fn),
    onChange: (fn) => on(changes, fn),
  };
}
