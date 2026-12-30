// The timing check: a click, and somebody who taps along. What they hear reaches them late, and phones tell of a touch late.
import { lateness } from "../brain/taps.ts";
import { engine } from "../engine/engine.ts";

const BEAT = 0.5, CLICKS = 12;
/** Nobody taps well on the first clicks. */
const LEAD = 3;

export interface Check { tap: () => void; stop: () => void }

/** Starts to click. Call it from a tap. `done` gets the seconds that taps come late, or null when it could not be told. */
export function checkTiming(done: (late: number | null) => void): Check {
  engine.stop();
  const taps: number[] = [], out: OscillatorNode[] = [];
  let start = Infinity, over = false, timer = 0;
  const stop = () => { over = true; clearTimeout(timer); for (const o of out) o.stop(); };
  void engine.boot().then(() => {
    const { ac } = engine;
    if (over || !ac) return;
    engine.wake();
    start = ac.currentTime + 0.5;
    for (let i = 0; i < CLICKS; i++) {
      const at = start + i * BEAT, tone = new OscillatorNode(ac, { frequency: i % 4 ? 1100 : 1650 }), loud = new GainNode(ac, { gain: 0 });
      loud.gain.setValueAtTime(0.5, at);
      loud.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
      tone.connect(loud).connect(ac.destination);
      tone.start(at);
      tone.stop(at + 0.08);
      out.push(tone);
    }
    timer = window.setTimeout(() => { stop(); done(lateness(taps, BEAT)); }, (CLICKS * BEAT + 1) * 1000);
  }, () => done(null));
  return { stop, tap: () => { const at = engine.heardAt - start; if (at > (LEAD - 0.5) * BEAT) taps.push(at); } };
}
