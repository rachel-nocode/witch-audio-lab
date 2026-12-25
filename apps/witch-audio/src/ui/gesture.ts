// Tells what a finger on the picture wants: a tap, a quick flick to the side, or to play it.
// It knows nothing of the screen, so it can be tested.

/** A finger that rests for this long, in ms, wants to play. */
const REST = 180;
/** Pixels that a tap may tremble, and that a flick has to cover. */
const TAP = 6, FLICK = 44;
/** Pixels per ms. A flick is faster, a finger that plays is slower. */
const FAST = 0.3;
/** After so many ms no movement is a flick any more. */
const LATE = 260;
/** Nobody taps for longer. */
const SLOW_TAP = 320;

export type Wish = "tap" | "flick" | "play" | "none";

export class Gesture {
  /** The finger plays the picture. Once it does, it goes on until it leaves. */
  plays = false;
  private since = 0;
  private far = 0;
  /** The last places, to know how fast it leaves. */
  private readonly trail = [{ x: 0, y: 0, ms: 0 }];

  /** Time goes by, `ms` since the finger came down. Says whether it plays by now. */
  wait(ms: number): boolean {
    if (this.plays) return true;
    const { x, y } = this.trail[this.trail.length - 1], side = Math.abs(x), tall = Math.abs(y);
    // Moving to the side can still become a flick, as long as it is quick.
    this.plays = this.far <= TAP ? ms >= REST : tall > Math.max(10, side) || ms >= LATE || (ms > 100 && side / ms < FAST);
    this.since = ms;
    return this.plays;
  }

  /** The finger has moved, by so many pixels from where it came down. */
  move(x: number, y: number, ms: number): boolean {
    const { trail } = this;
    this.far = Math.max(this.far, Math.hypot(x, y));
    trail.push({ x, y, ms });
    while (trail.length > 2 && trail[0].ms < ms - 70) trail.shift();
    return this.wait(ms);
  }

  /** What it was, once the finger has left. */
  end(x: number, y: number, ms: number): Wish {
    this.move(x, y, ms);
    if (this.far <= TAP && ms < SLOW_TAP) return "tap";
    const [first] = this.trail, speed = Math.abs(x - first.x) / Math.max(1, ms - first.ms);
    // Some rest for a moment before they flick.
    if (Math.abs(x) > FLICK && Math.abs(x) > Math.abs(y) && (!this.plays || (ms - this.since < LATE && speed > FAST * 2))) return "flick";
    return this.plays ? "play" : "none";
  }
}
