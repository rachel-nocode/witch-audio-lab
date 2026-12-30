// The song menu: keep songs, open old ones, and take the music out of the app.
import { app } from "../app/app.ts";
import { inClaude } from "../app/claude.ts";
import { shelf } from "../app/shelf.ts";
import { packSong } from "../brain/carry.ts";
import { songCode } from "../brain/code.ts";
import { layerId } from "../brain/parts.ts";
import { NAME, SITE } from "../name.ts";
import { EXPORTS } from "../save/exports.ts";
import type { Export } from "../save/exports.ts";
import { copyText, fileName, offer, offerLink, sizeText, strudelLink } from "../save/files.ts";
import type { Offered } from "../save/files.ts";
import { songBars } from "../types.ts";
import type { Song } from "../types.ts";
import type { Windshield } from "../pictures/windshield.ts";
import { canFilm } from "../save/clip.ts";
import { openClip } from "./clip-view.ts";
import { button, h, icon, iconButton } from "./dom.ts";
import { overlay } from "./parts.ts";
import { clock, songLine } from "./words.ts";

const when = (t: number) => new Date(t).toLocaleDateString("en", { month: "short", day: "numeric" });
const link = (label: string, href: string) => h("a", { href, target: "_blank", rel: "noopener" }, label);

/** Letters in a link that every chat app should let through. */
const LONG = 8000;

/** Only one file is made at a time. It goes on while the menu is closed. */
let job: { id: string; at: number; stop: AbortController; file?: { data: Blob; name: string } } | null = null;

/** The open menu, which shows how far the file is. */
let shown = { tick: () => {}, redraw: () => {} };

export function openMenu(glass: Windshield) {
  const tell = async (work: Promise<Offered>) => { const r = await work; app.say(r.text, { bad: r.bad }); return r.done; };

  const keep = (song: Song) => {
    if (!shelf.save(song)) app.say("This device has no room left. Delete an old song first.", { bad: true });
    else app.say(`Saved ${song.name}.`);
    o.redraw();
  };

  const send = async () => {
    const packed = await packSong(app.song).catch(() => null);
    if (!packed) return app.say("This song has something in it that a link cannot carry.", { bad: true });
    const { hash, left } = packed, url = (inClaude || import.meta.env.DEV ? SITE : `${location.origin}/`) + hash;
    const { text, bad, done } = await offerLink(url, `${app.song.name} · ${NAME}`);
    const but = left ? "Recorded sounds stay on this device, so they are not in it." : url.length > LONG ? "It is long, because of what was played on the pads. Some chat apps cut such links." : "";
    app.say(done && but ? `${text} ${but}` : text, { bad, stay: !!but });
  };

  const mine = () => {
    const name = h("input", {
      type: "text", value: app.song.name, maxlength: 40, "aria-label": "Name of this song", enterkeyhint: "done", autocomplete: "off",
      onkeydown: (e) => { if (e.key === "Enter") name.blur(); },
      onchange: () => { const n = name.value.trim(); if (n) app.edit({ ...app.song, name: n }, { mixer: true }); else name.value = app.song.name; },
    });
    const known = shelf.has(app.song.id);
    return h("section", null, h("h3", null, "This song"),
      h("div", { class: "wish" }, name, button("Save", () => keep(app.song), { class: "hot" })),
      h("div", { class: "row even" }, button("Send a link", () => void send(), { title: "The whole song with all your changes, in one link" }), known && button("Save as a copy", () => {
        const copy = { ...app.song, id: `s${layerId()}${Date.now().toString(36)}`, name: `${app.song.name} 2` };
        app.edit(copy, { mixer: true });
        keep(copy);
      })));
  };

  const row = (song: Song, line: string) => {
    const open = button("", () => { app.load(song); o.close(); }, { class: "song-row", on: song.id === app.song.id });
    open.append(h("b", null, song.name), h("small", null, line));
    return open;
  };

  let sure = "";
  const songs = () => {
    const { list } = shelf;
    return h("section", null, h("h3", null, "Saved songs"),
      ...(list.length ? list.map(({ song, updated }) => {
        const asks = sure === song.id;
        return h("div", { class: "list-row" }, row(song, `${songLine(song)} · ${when(updated)}`), asks
          ? button("Delete?", () => { shelf.remove(song.id); sure = ""; o.redraw(); }, { class: "hot" })
          : iconButton("bin", `Delete ${song.name}`, () => { sure = song.id; o.redraw(); }));
      }) : [h("p", { class: "note" }, "Nothing saved yet.")]),
      h("p", { class: "note" }, shelf.inAccount ? "Saved on this device and in your own private space in Claude." : "Saved on this device, in this browser."));
  };

  const earlier = () => {
    const list = shelf.earlier.filter((song) => song.id !== app.song.id);
    return list.length > 0 && h("section", null, h("h3", null, "Earlier songs"),
      ...list.map((song) => h("div", { class: "list-row" }, row(song, songLine(song)))),
      h("p", { class: "note" }, "The last songs you heard but did not save. Open one and save it to keep it for good."));
  };

  const run = async (x: Export) => {
    const mine = (job = { id: x.id, at: 0, stop: new AbortController() } as NonNullable<typeof job>);
    const { signal } = mine.stop;
    shown.redraw();
    try {
      mine.file = await x.make(app.song, app.section, { signal, progress: (at) => { mine.at = at; shown.tick(); } });
      app.say(`${mine.file.name} is ready. Open the menu to save it.`);
    } catch (e) {
      job = null;
      if (signal.aborted) app.say("Stopped.");
      else app.say(`That did not work: ${(e as Error).message}`, { bad: true });
    }
    shown.redraw();
  };

  const exportRow = (x: Export) => {
    const now = job?.id === x.id ? job : null, { file } = now ?? {};
    const title = h("b"), small = h("small"), bar = h("i", { class: "progress" });
    const b = button("", async () => {
      if (!now) void run(x);
      else if (!file) { now.stop.abort(); shown.tick(); }
      // Saving has to start right from a tap, so it is a step of its own.
      else if (await tell(offer(file.data, file.name))) { job = null; o.redraw(); }
    }, { class: `file-row${file ? " hot" : ""}`, disabled: job !== null && !job.file && !now });
    b.append(icon(now && !file ? "stop" : "save"), title, small);
    if (now && !file) {
      b.append(bar);
      shown.tick = () => {
        title.textContent = now.stop.signal.aborted ? "Stopping…" : `Making it… ${Math.round(now.at * 100)}%`;
        bar.style.setProperty("--at", now.at.toFixed(3));
      };
      shown.tick();
      small.textContent = "Tap to stop";
    } else {
      title.textContent = file ? `Save ${sizeText(file.data.size)}` : x.label;
      small.textContent = file ? file.name : x.id === "loops" ? `${x.about}, from section ${app.section + 1}` : x.id === "mp3" ? `${x.about}, ${clock((songBars(app.song) * 240) / app.song.bpm)}` : x.about;
    }
    return b;
  };
  const clipRow = () => {
    const b = button("", () => openClip(glass), { class: "file-row", disabled: job !== null && !job.file });
    b.append(icon("play"), h("b", null, "Clip for Reels and TikTok"), h("small", null, "The best 15 seconds as a tall video"));
    return b;
  };
  const files = () => h("section", null, h("h3", null, "Take it with you"),
    canFilm() && glass.works && clipRow(),
    ...EXPORTS.map(exportRow),
    h("div", { class: "row even" },
      button("Copy the code", async () => app.say((await copyText(songCode(app.song))) ? "Strudel code copied." : "Copying is blocked here.")),
      h("a", { class: "button", target: "_blank", rel: "noopener", href: strudelLink(songCode(app.song)) }, "To Strudel ↗"),
      button("Save picture", async () => { const p = await glass.picture(); if (p) await tell(offer(p, fileName(app.song.name, "png"))); }, { disabled: !glass.works })));

  const about = () => h("section", { class: "about" }, h("h3", null, "About"),
    h("p", { class: "note" }, "The music is written on this device, by rules for each style. It is played by ", link("Strudel", "https://strudel.cc"), ", the open live coding language (AGPL). The drums and instruments are made here from scratch."),
    h("p", { class: "note" }, link("Licenses", `${import.meta.env.BASE_URL}licenses.txt`)),
    // Claude's own row of buttons is switched off to leave the phone's screen to the app.
    inClaude && h("claude-share", { hidden: true }, h("button", { type: "button" }, "Share this app")));

  const o = overlay("Songs", () => [mine(), files(), songs(), earlier(), about()], "tall", () => app.off("shelf", redraw));
  shown.redraw = o.redraw;
  // Songs from other devices can arrive while the list is open.
  const redraw = app.on("shelf", () => { if (!(document.activeElement instanceof HTMLInputElement)) o.redraw(); });
}
