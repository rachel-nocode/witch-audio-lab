// Films the best seconds of a song as a tall video: the live picture, the name of the song and the sound.
// It is filmed while it plays, so it takes as long as it lasts.
import { app } from "../app/app.ts";
import { bestCut } from "../brain/form.ts";
import { engine } from "../engine/engine.ts";
import type { Windshield } from "../pictures/windshield.ts";
import { onFrame } from "../ui/frame.ts";
import type { Making } from "./exports.ts";
import { fileName } from "./files.ts";

const SECONDS = 15;
/** The picture is laid out like a phone screen and drawn three times as fine. */
const LAYOUT = { w: 360, h: 640, dpr: 3 };
export const SIZE = { width: LAYOUT.w * LAYOUT.dpr, height: LAYOUT.h * LAYOUT.dpr };
const FPS = 30;
const RATE = { videoBitsPerSecond: 12e6, audioBitsPerSecond: 256e3 };
/** Seconds that the sound takes to fade at the end. */
const FADE = 0.7;
/** How loud a song plays when nobody has touched the volume. */
const LOUD = 0.9;
/** Best first: Reels and TikTok want MP4 with H.264 in it. Some browsers can only write other kinds. */
const KINDS = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];

const kind = () => KINDS.find((k) => MediaRecorder.isTypeSupported(k));

export const canFilm = () => "MediaRecorder" in window && "captureStream" in HTMLCanvasElement.prototype && kind() !== undefined;

export interface Clip {
  data: Blob;
  name: string;
  /** Reels and TikTok take this kind of file. */
  fits: boolean;
}

/** One at a time: a film that was stopped still has to put everything back. */
let busy = false;

/** Films on to a canvas that the viewer can watch. Call it from a tap, because it starts the sound. */
export async function film(glass: Windshield, canvas: HTMLCanvasElement, { progress, signal }: Making): Promise<Clip> {
  if (busy) throw new Error("The last clip is still being put away. Try again in a moment.");
  busy = true;
  const { song } = app, { section, bar, bars } = bestCut(song, SECONDS), seconds = 240 / song.bpm;
  const { hold, dj, volume } = engine, { endless } = app;
  // Nothing may lead away from the song, and the file is as loud as always.
  engine.stop();
  Object.assign(engine, { hold: false, dj: null });
  app.endless = false;
  engine.setVolume(LOUD);
  const ended: (() => void)[] = [];
  try {
    await engine.play(song, section, bar);
    signal.throwIfAborted();
    const { ac, desk } = engine;
    if (!engine.playing || !ac || !desk) throw new Error("The sound did not start.");
    // What is seen follows the ears, and they hear the sound a little after it was made.
    const late = new DelayNode(ac, { delayTime: ac.currentTime - engine.heardAt, maxDelayTime: 1 }), fade = new GainNode(ac), out = new MediaStreamAudioDestinationNode(ac);
    desk.output.destinationGain.connect(late).connect(fade).connect(out);
    // The picture passes through a flat canvas: some versions of Safari film nothing but black from the graphics chip.
    const g = canvas.getContext("2d", { alpha: false }) as CanvasRenderingContext2D;
    const stream = new MediaStream([...canvas.captureStream(FPS).getTracks(), ...out.stream.getTracks()]);
    ended.push(() => { desk.output.destinationGain.disconnect(late); for (const t of stream.getTracks()) t.stop(); });
    const recorder = new MediaRecorder(stream, { mimeType: kind(), ...RATE }), pieces: Blob[] = [];
    glass.shoot(LAYOUT);
    ended.push(() => glass.shoot(null));
    await new Promise<void>((done, fail) => {
      let fading = false;
      recorder.ondataavailable = ({ data }) => { if (data.size) pieces.push(data); };
      recorder.onstop = () => done();
      recorder.onerror = () => fail(new Error("This browser could not write the video."));
      const stop = () => fail(signal.reason), leave = () => { if (document.hidden) fail(new Error("Filming stops when you leave the app. Stay here until it is done.")); };
      signal.addEventListener("abort", stop);
      document.addEventListener("visibilitychange", leave);
      const off = onFrame(() => {
        if (recorder.state === "inactive" && pieces.length) return;
        const now = engine.where();
        if (!now) return fail(new Error("The music stopped."));
        g.drawImage(glass.canvas, 0, 0, canvas.width, canvas.height);
        if (recorder.state === "inactive") recorder.start();
        const left = (bars - now.count) * seconds;
        progress(Math.min(1, now.count / bars));
        if (left < FADE && !fading) {
          fading = true;
          fade.gain.setValueAtTime(1, ac.currentTime);
          fade.gain.linearRampToValueAtTime(0, ac.currentTime + Math.max(0.05, left));
        }
        if (left > 0) return;
        off();
        recorder.stop();
      });
      ended.push(off, () => { signal.removeEventListener("abort", stop); document.removeEventListener("visibilitychange", leave); recorder.onstop = null; if (recorder.state !== "inactive") recorder.stop(); });
    });
    const type = recorder.mimeType.split(";")[0] || "video/mp4";
    return { data: new Blob(pieces, { type }), name: fileName(`${song.name} clip`, type.endsWith("webm") ? "webm" : "mp4"), fits: recorder.mimeType.includes("avc1") };
  } finally {
    for (const end of ended) end();
    engine.stop();
    Object.assign(engine, { hold, dj });
    app.endless = endless;
    engine.setVolume(volume);
    busy = false;
  }
}
