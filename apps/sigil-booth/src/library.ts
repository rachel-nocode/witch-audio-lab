// The crate: files you dropped this session, ready to load onto a deck.
// Files never leave the device; the list is cleared on reload.
import type { DeckId } from "./deck";

const AUDIO_EXT = /\.(wav|wave|mp3|m4a|aac|mp4|ogg|oga|flac|aif|aiff|webm)$/i;

export function isAudio(f: File): boolean {
  return f.type.startsWith("audio/") || AUDIO_EXT.test(f.name);
}

export class Crate {
  private files: File[] = [];
  private loaded: Record<DeckId, File | null> = { A: null, B: null };

  constructor(
    private list: HTMLUListElement,
    private empty: HTMLElement,
    private count: HTMLElement,
    private onLoad: (deck: DeckId, file: File) => void,
  ) {}

  add(files: Iterable<File>): void {
    for (const f of files) {
      if (!isAudio(f)) continue;
      if (this.files.some((x) => x.name === f.name && x.size === f.size))
        continue;
      this.files.push(f);
    }
    this.render();
  }

  markLoaded(deck: DeckId, file: File): void {
    this.loaded[deck] = file;
    this.add([file]);
  }

  private render(): void {
    this.empty.hidden = this.files.length > 0;
    this.count.textContent = `${this.files.length} track${this.files.length === 1 ? "" : "s"}`;
    this.list.replaceChildren(
      ...this.files.map((f) => {
        const li = document.createElement("li");
        const onA = this.loaded.A === f;
        const onB = this.loaded.B === f;
        if (onA) li.classList.add("on-a");
        if (onB) li.classList.add("on-b");
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = f.name.replace(/\.[a-z0-9]{2,5}$/i, "");
        name.title = f.name;
        const size = document.createElement("span");
        size.className = "size";
        size.textContent = `${(f.size / 1048576).toFixed(1)} MB`;
        li.append(name, size, this.button("A", f), this.button("B", f));
        return li;
      }),
    );
  }

  private button(deck: DeckId, f: File): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `load-to deck-${deck.toLowerCase()}`;
    b.textContent = deck;
    b.setAttribute("aria-label", `Load ${f.name} on deck ${deck}`);
    b.addEventListener("click", () => this.onLoad(deck, f));
    return b;
  }
}
