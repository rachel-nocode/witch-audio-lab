// Reads data that came from outside. Everything is built anew from what is known, so nothing
// else gets in: a song from a stranger's link turns into code, and that code runs on this page.

/** Gives back the value as it should be, or throws. */
export type Check<T> = (x: unknown) => T;

export class Wrong extends Error {}
const wrong = (): never => { throw new Wrong("This is not a song that can be read."); };

export const number = (lo: number, hi: number): Check<number> => (x) => (typeof x === "number" && x >= lo && x <= hi ? x : wrong());
export const whole = (lo: number, hi: number): Check<number> => (x) => (Number.isInteger(x) ? number(lo, hi)(x) : wrong());
export const flag: Check<boolean> = (x) => (typeof x === "boolean" ? x : wrong());
export const yes: Check<true> = (x) => (x === true ? x : wrong());

/** One line of words. What could break a line or hide in it becomes a space. */
export const words = (most: number): Check<string> => (x) => (typeof x === "string" ? x.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").slice(0, most) : wrong());
export const program: Check<string> = (x) => (typeof x === "string" && x.length <= 50000 ? x : wrong());
/** A name made by the app itself. */
export const id: Check<string> = (x) => (typeof x === "string" && /^[\w-]{1,60}$/.test(x) ? x : wrong());
export const oneOf = <T extends string | number>(all: readonly T[]): Check<T> => (x) => (all.includes(x as T) ? (x as T) : wrong());

export const listOf = <T>(check: Check<T>, most: number, least = 0): Check<T[]> => (x) => (Array.isArray(x) && x.length >= least && x.length <= most ? x.map((v) => check(v)) : wrong());

type Checks<T> = { [K in keyof Required<T>]: Check<Exclude<T[K], undefined>> | Maybe<Exclude<T[K], undefined>> };
interface Maybe<T> { maybe: Check<T> }
/** For what may be left out. */
export const maybe = <T>(check: Check<T>): Maybe<T> => ({ maybe: check });

/** An object with exactly these fields. All others are dropped. */
export const shape = <T extends object>(checks: Checks<T>): Check<T> => (x) => {
  if (typeof x !== "object" || x === null) return wrong();
  const from = x as Record<string, unknown>, out: Record<string, unknown> = {};
  for (const [key, check] of Object.entries(checks) as [string, Check<unknown> | Maybe<unknown>][]) {
    const has = Object.hasOwn(from, key) && from[key] !== undefined;
    if (typeof check === "function") out[key] = check(has ? from[key] : undefined);
    else if (has) out[key] = check.maybe(from[key]);
  }
  return out as T;
};
