// A song that comes in with a link.
import { hasCode, unpackSong, withoutCode } from "../brain/carry.ts";
import type { Song } from "../types.ts";
import { button, h } from "../ui/dom.ts";
import { overlay } from "../ui/parts.ts";
import { app } from "./app.ts";

const open = (song: Song, more = "") => {
  app.load(song);
  app.say(`Opened ${song.name} from a link.${more}`, { stay: true });
};

/** Opens the song that a link brought. Code that somebody typed only runs when the person here says so. */
export async function openPacked(text: string) {
  // The link has done its work: a reload goes on with the song as it is by then.
  history.replaceState(null, "", location.pathname);
  let song: Song;
  try {
    song = await unpackSong(text);
  } catch {
    return app.say("This link is not complete, so its song cannot be opened. Ask for it again.", { bad: true });
  }
  if (!hasCode(song)) return open(song);
  const plain = withoutCode(song);
  open(plain);
  overlay("Typed code", (close) => [
    h("section", null,
      h("p", null, `Someone typed their own code into ${song.name}. It is switched off for now, and the app's own notes play instead.`),
      h("p", { class: "note" }, "Code can do anything on this page, also change or delete your songs. Only use it if you know who sent it."),
      h("div", { class: "row even" },
        button("Leave it off", close, { class: "hot" }),
        button("Use the code", () => { close(); open(song, " Its code is on."); }))),
  ]);
}
