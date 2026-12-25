// What a phone needs: a screen that stays on while music plays, buttons on the lock screen,
// and a typing screen that is not hidden behind the keyboard.
import { STYLES } from "../brain/styles.ts";
import { engine } from "../engine/engine.ts";
import { NAME } from "../name.ts";
import { app } from "./app.ts";
import { live } from "./live.ts";
import { shelf } from "./shelf.ts";
import filmData from "./silent.mp4?inline";

interface Lock { release: () => Promise<void> }
const { wakeLock } = navigator as unknown as { wakeLock?: { request: (kind: "screen") => Promise<Lock> } };
const { featurePolicy } = document as unknown as { featurePolicy?: { allowsFeature: (name: string) => boolean } };

const allowed = !!wakeLock && featurePolicy?.allowsFeature("screen-wake-lock") !== false;
/** Pages inside other pages, such as inside Claude, may not lock the screen on. Browsers do not always say so up front. */
const unsure = !allowed || window.parent !== window;

let lock: Lock | null = null;
let asking = false;
let film: HTMLVideoElement | null = null;

/** Phones also stay awake for a film. This one is black, silent and never shown. */
function rollFilm() {
  if (!film) {
    film = Object.assign(document.createElement("video"), { src: filmData, playsInline: true, disableRemotePlayback: true });
    // A film that loops does not count, so it jumps back by itself.
    const mine = film;
    mine.addEventListener("timeupdate", () => { if (mine.currentTime > 4) mine.currentTime = Math.random(); });
  }
  film.play().catch(() => {}); // Refused outside a tap. The next tap tries again.
}

function stayOn() {
  if (!engine.active || document.hidden || lock) return;
  // The film has to begin inside the tap, before it is known whether the lock works.
  if (unsure && (!film || film.paused)) rollFilm();
  if (!allowed || asking) return;
  asking = true;
  wakeLock?.request("screen").then((l) => {
    if (!engine.active) return void l.release();
    lock = l;
    film?.pause();
  }, () => {}).finally(() => { asking = false; });
}

function letSleep() {
  film?.pause();
  void lock?.release();
  lock = null;
}

/** Name of the song and working buttons on the lock screen and on headphones. */
function lockScreen() {
  const { mediaSession } = navigator;
  if (!mediaSession) return;
  const show = () => {
    mediaSession.metadata = new MediaMetadata({ title: app.song.name, artist: NAME, album: STYLES[app.song.style].name });
    mediaSession.playbackState = engine.playing ? "playing" : "paused";
  };
  app.on(["song", "play"], show);
  for (const [name, act] of [["play", () => app.start()], ["pause", () => engine.stop()], ["stop", () => engine.stop()], ["nexttrack", () => (live.auto ? live.mix() : void app.create())]] as const) {
    try {
      mediaSession.setActionHandler(name, act);
    } catch {
      // Not every browser knows every button.
    }
  }
}

/** On iPhones the keyboard covers the page instead of shrinking it, and pushes it up. The typing screen follows this. */
function watchKeyboard() {
  const view = window.visualViewport, { style } = document.documentElement;
  if (!view) return;
  const measure = () => {
    style.setProperty("--seen", `${view.height * view.scale}px`);
    style.setProperty("--pushed", `${view.offsetTop}px`);
  };
  view.addEventListener("resize", measure);
  view.addEventListener("scroll", measure);
}

export function connectPhone() {
  lockScreen();
  watchKeyboard();
  // After the tap has done its work, so the engine already knows that it should play.
  document.addEventListener("click", stayOn);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) shelf.settle();
    // Locks end by themselves when the page is hidden.
    lock = null;
    stayOn();
  });
  engine.on("state", () => { if (!engine.active) letSleep(); });
}
