// Films a clip while you watch, and hands it over.
import { app } from "../app/app.ts";
import type { Windshield } from "../pictures/windshield.ts";
import { SIZE, film } from "../save/clip.ts";
import type { Clip } from "../save/clip.ts";
import { offer, sizeText } from "../save/files.ts";
import { button, h } from "./dom.ts";
import { overlay } from "./parts.ts";

/** Call it from a tap: filming starts at once, and so does the sound. */
export function openClip(glass: Windshield) {
  const canvas = h("canvas", SIZE), bar = h("i", { class: "progress" }), screen = h("div", { class: "clip" });
  let clip: Clip | null = null, wrong = "", work = new AbortController(), url = "";
  const forget = () => { URL.revokeObjectURL(url); url = ""; clip = null; };

  const shoot = async () => {
    const mine = (work = new AbortController());
    forget();
    wrong = "";
    screen.replaceChildren(canvas, bar);
    bar.style.setProperty("--at", "0");
    try {
      const made = await film(glass, canvas, { signal: mine.signal, progress: (at) => bar.style.setProperty("--at", at.toFixed(3)) });
      if (mine.signal.aborted) return;
      clip = made;
      url = URL.createObjectURL(clip.data);
      const video = h("video", { src: url, controls: true, playsinline: true, loop: true });
      // Where the page may not play it, the last picture stays up.
      video.addEventListener("loadeddata", () => { if (clip === made) screen.replaceChildren(video); });
      video.load();
    } catch (e) {
      if (mine.signal.aborted) return;
      wrong = (e as Error).message;
    }
    o.redraw();
  };
  const save = async () => {
    if (!clip) return;
    const { text, bad } = await offer(clip.data, clip.name);
    app.say(text, { bad });
  };

  const about = () => {
    if (wrong) return wrong;
    if (!clip) return "Filming the best part. Keep the app open until the bar is full.";
    return clip.fits ? "Ready for Reels, TikTok, Shorts and X." : "Ready. Reels and TikTok may refuse the kind of video that this browser makes. Safari and Chrome make the right one.";
  };
  const o = overlay("Clip", (close) => [screen, h("p", { class: "note", role: "status" }, about()),
    h("div", { class: "row even" },
      clip && button(`Save ${sizeText(clip.data.size)}`, () => void save(), { class: "hot" }),
      clip || wrong ? button("Film again", () => { void shoot(); o.redraw(); }) : button("Stop", close))], "", () => { work.abort(); forget(); });
  void shoot();
}
