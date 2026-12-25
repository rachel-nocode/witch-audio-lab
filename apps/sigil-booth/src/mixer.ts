// The audio engine and master bus: decks -> master level -> soft limiter -> speakers.
// Each deck runs through its own effects (fx.ts) first. Phase 3 adds per-deck EQ, filter, faders and the crossfader here.
import { BESIDE_SONG } from "@repo/suite/beside";
import { findLink } from "@repo/suite/link";
import fxUrl from "./fx.worklet.ts?worker&url";
import playerUrl from "./player.worklet.ts?worker&url";

/** The DAW around this page, when the booth plays along with a song. */
export const LINK = findLink();

export interface Engine {
  ctx: AudioContext;
  /** decks connect here */
  input: GainNode;
  master: GainNode;
  close(): void;
}

let enginePromise: Promise<Engine> | null = null;

export function getEngine(): Promise<Engine> {
  enginePromise ??= createEngine();
  return enginePromise;
}

async function createEngine(): Promise<Engine> {
  // iPhone: play through the silent switch, like a music app.
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) nav.audioSession.type = "playback";

  const ctx = LINK?.ac ?? new AudioContext({ latencyHint: "interactive" });
  // full addresses, because the sound may belong to the page around this one
  await Promise.all(
    [playerUrl, fxUrl].map((url) =>
      ctx.audioWorklet.addModule(new URL(url, location.href).href),
    ),
  );

  const input = ctx.createGain();
  const master = ctx.createGain();
  master.gain.value = LINK ? BESIDE_SONG : 0.9;
  // Soft limiter: a fast, high-ratio compressor with a soft knee keeps two
  // loud tracks played together from clipping.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 4;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  input.connect(master).connect(limiter);
  limiter.connect(LINK?.input("perc") ?? ctx.destination);
  return { ctx, input, master, close: () => limiter.disconnect() };
}

/** Browsers only start audio after a tap or key press. Call from any gesture. */
export function wakeAudio(): void {
  if (LINK) return LINK.wake();
  void getEngine().then(({ ctx }) => {
    if (ctx.state !== "running") void ctx.resume();
  });
}
