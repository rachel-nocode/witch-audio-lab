// The Hold button: what a finger plays goes on after it has left, until the button is switched off.
const free = new Set<() => void>();

export const latch = {
  on: false,
  /** Runs when everything has to let go. */
  onFree(fn: () => void) { free.add(fn); },
  set(on: boolean) {
    this.on = on;
    if (!on) for (const fn of free) fn();
  },
};
