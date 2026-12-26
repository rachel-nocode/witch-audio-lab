// Opens the plugins of the site on top of the song. One that is put aside goes on playing.
import { app } from "../app/app.ts";
import { letIn } from "../app/link.ts";
import { engine } from "../engine/engine.ts";
import { fill, h, icon, iconButton } from "./dom.ts";
import { overlay } from "./parts.ts";

interface Plugin {
  name: string;
  about: string;
}

/** The plugins that know how to play along, by their address on the site. */
const PLUGINS: Record<string, Plugin> = {
  found: { name: "found fs-1", about: "Record the street and play it as drums" },
  "veritas-8": { name: "Veritas-8", about: "Play and write lines on an eight-voice synth" },
  "ghost-choir": { name: "Ghost Choir", about: "Slide your fingers to sing with the chords of your song" },
  "hex-pad": { name: "Hex Pad", about: "Stutters, reverses and echoes for the parts of your song" },
  "practice-room": { name: "Practice Room", about: "Drums or music of any track, at the song's tempo" },
};

interface Running {
  id: string;
  show: (on: boolean) => void;
  close: () => void;
}

let now: Running | null = null;
const lamps = new Set<() => void>();
const tell = () => { for (const lamp of lamps) lamp(); };

export async function openPlugin(id: string) {
  const plugin = PLUGINS[id];
  if (!plugin) return;
  if (now?.id === id) return now.show(true);
  now?.close();
  // Straight from the tap, because phones do not allow sound later on.
  const booting = engine.boot();
  engine.wake();
  try {
    await booting;
  } catch (e) {
    return app.say((e as Error).message, { bad: true });
  }
  now?.close();
  now = run(id, plugin);
  tell();
}

/** Puts a plugin into a frame inside this page. */
function run(id: string, { name }: Plugin): Running {
  const { link, end } = letIn();
  window.witchLink = link;
  const before = document.activeElement as HTMLElement | null;
  const show = (on: boolean) => {
    panel.classList.toggle("aside", !on);
    panel.inert = !on;
    (on ? aside : before)?.focus({ preventScroll: true });
    tell();
  };
  const close = () => {
    now = null;
    off();
    panel.remove();
    delete window.witchLink;
    end();
    before?.focus({ preventScroll: true });
    tell();
  };
  const play = iconButton("play", "Play the song", () => app.toggle(), { class: "song-play" });
  const aside = iconButton("down", "Back to the song, keep it playing", () => show(false));
  const draw = () => {
    fill(play, icon(engine.playing ? "stop" : "play"));
    play.setAttribute("aria-label", engine.playing ? "Stop the song" : "Play the song");
  };
  const off = link.onChange(draw);
  draw();
  const panel = h("section", { class: "plugin", "aria-label": name },
    h("header", null, h("h2", null, name), play, aside, iconButton("close", `Close ${name}`, close)),
    h("iframe", { src: `/${id}`, title: name, allow: "microphone; camera; autoplay; clipboard-write" }));
  document.body.append(panel);
  aside.focus({ preventScroll: true });
  return { id, show, close };
}

/** Lets the link to the page of plugins open them right here instead. It is not there inside Claude. */
export function pluginButton(link: HTMLAnchorElement | null) {
  if (!link) return;
  link.append(icon("plugins"));
  link.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (now) now.show(true);
    else choose();
  });
  lamps.add(() => link.classList.toggle("running", now !== null));
}

function choose() {
  overlay("Plugins", (close) => [
    h("section", null, ...Object.entries(PLUGINS).map(([id, { name, about }]) => {
      const b = h("button", { type: "button", class: "file-row", onclick: () => { close(); void openPlugin(id); } });
      b.append(icon("plugins"), h("b", null, name), h("small", null, about));
      return b;
    })),
    h("p", { class: "note" }, "A plugin plays in time with your song, in its key, through the same mixer."),
    h("a", { class: "button", href: "/plugins" }, "All plugins"),
  ]);
}
