// The bridge to Claude: saving files, private storage and asking for ideas. It is only there
// while the page runs inside Claude; on the normal site everything works without it.
type Use = (name: string) => Promise<unknown>;

declare global {
  interface HTMLElementTagNameMap {
    /** Claude makes the button inside it open the share sheet, and shows it only where sharing is possible. */
    "claude-share": HTMLElement;
  }
}

const use = (window as unknown as { claude?: { use?: Use } }).claude?.use;

export const inClaude = typeof use === "function";

const asked = new Map<string, Promise<unknown>>();

/** Resolves to null when this view does not offer it. */
export function claude<T>(name: string): Promise<T | null> {
  if (!asked.has(name)) asked.set(name, use ? use(name).catch(() => null) : Promise.resolve(null));
  return asked.get(name) as Promise<T | null>;
}
