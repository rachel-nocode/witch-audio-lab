import { allSounds } from "@repo/suite/sounds";
import { app } from "./app/app.ts";
import { openPacked } from "./app/arrive.ts";
import { connectPhone } from "./app/phone.ts";
import { shelf } from "./app/shelf.ts";
import { packedIn } from "./brain/carry.ts";
import { compose } from "./brain/compose.ts";
import { anySeed } from "./brain/dice.ts";
import { learn } from "./brain/own.ts";
import { STYLES } from "./brain/styles.ts";
import { engine } from "./engine/engine.ts";
import { GENRES } from "./types.ts";
import { openPlugin } from "./ui/plugins.ts";
import { shell } from "./ui/shell.ts";

/** A link like ?style=dub&seed=42 opens that very song, whatever was open here before. */
function fromLink() {
  const q = new URLSearchParams(location.search), plugin = q.get("plugin");
  if (plugin && !__ARTIFACT__) void openPlugin(plugin);
  const packed = packedIn(location.hash);
  if (packed) return void openPacked(packed);
  const seed = Number(q.get("seed")), style = Object.keys(STYLES).find((id) => id === q.get("style")), genre = GENRES.find((g) => g === q.get("genre")), drift = q.get("drift");
  const song = seed || style || genre;
  if (song) app.load(compose(seed || anySeed(), {
    style,
    genre,
    drift: drift === null ? undefined : Math.max(0, Math.min(1, Number(drift) || 0)),
  }));
  // The link has done its work: a reload goes on with the song as it is by then.
  else if (app.canUndo) app.say(`A new song for this visit. Undo brings back ${shelf.now?.name}.`, { stay: true });
  if (song || plugin) history.replaceState(null, "", location.pathname);
}

const glass = shell(document.getElementById("app") as HTMLElement);
fromLink();
// A song link that is opened in the tab where the app is already open.
addEventListener("hashchange", () => { const packed = packedIn(location.hash); if (packed) void openPacked(packed); });
connectPhone();
// Loading the sounds early means the first tap on Play is answered at once.
void engine.warm(app.song);
void shelf.connect();
// What the recorded sounds are called. Storage can be switched off, and then there are none.
if (!__ARTIFACT__) allSounds().then((all) => learn(all.sort((a, b) => a.made - b.made)), () => {});

// For trying things out in the browser's console. Left out of the finished build.
if (import.meta.env.DEV) void import("./pictures/feed.ts").then(({ feed }) => Object.assign(window, { witch: { app, engine, shelf, feed, glass } }));
