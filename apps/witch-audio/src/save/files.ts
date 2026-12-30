// Hands a finished file to the phone: through Claude inside Claude, through the share sheet
// on a phone, and as a normal download everywhere else.
import { claude, inClaude } from "../app/claude.ts";

interface Downloads { save: (o: { filename: string; data: Blob }) => Promise<{ status: string }> }

// Asked for early, so a tap on Save does not have to wait for it.
if (inClaude) void claude("downloads");

export const fileName = (title: string, ending: string) => `${title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "song"}.${ending}`;

/** What to tell the viewer, and whether the file has left the app. */
export interface Offered { text: string; bad?: boolean; done?: boolean }

/** Call from a tap. */
export async function offer(data: Blob, name: string): Promise<Offered> {
  if (inClaude) {
    const d = await claude<Downloads>("downloads");
    if (!d) return { text: "Saving files is not possible in this view.", bad: true };
    try {
      await d.save({ filename: name, data });
      return { text: `Saved ${name}`, done: true };
    } catch (e) {
      const { code } = e as { code?: string };
      return code === "declined" ? { text: "Not saved." } : { text: "The app could not save this file. Try the page in a browser.", bad: true };
    }
  }
  const file = new File([data], name, { type: data.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return { text: `Shared ${name}`, done: true };
    } catch (e) {
      if ((e as Error).name === "AbortError") return { text: "Not saved." };
    }
  }
  const url = URL.createObjectURL(data);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return { text: `Saved ${name}`, done: true };
}

/** Hands on a link: through the share sheet on a phone, and to the clipboard everywhere else. Call from a tap. */
export async function offerLink(url: string, title: string): Promise<Offered> {
  if (!inClaude && matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ url })) {
    try {
      await navigator.share({ url, title });
      return { text: "Link shared.", done: true };
    } catch (e) {
      if ((e as Error).name === "AbortError") return { text: "Not shared." };
    }
  }
  return (await copyText(url)) ? { text: "Link copied. It opens this very song.", done: true } : { text: "Copying is blocked here.", bad: true };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = Object.assign(document.createElement("textarea"), { value: text });
    box.style.cssText = "position:fixed;opacity:0";
    document.body.append(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

/** The same song in Strudel's own editor. */
export const strudelLink = (code: string) => `https://strudel.cc/#${encodeURIComponent(btoa(String.fromCharCode(...new TextEncoder().encode(code))))}`;

export const sizeText = (bytes: number) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);
