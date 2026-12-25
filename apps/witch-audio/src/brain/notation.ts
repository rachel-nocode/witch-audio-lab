// Prints step patterns as short, readable mini-notation.

export interface Token {
  s: number;
  d: number;
  text: string;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Numbers the way Strudel people write them: `.8`, not `0.80`. */
export function num(x: number, digits = 3): string {
  const r = Number(x.toPrecision(digits));
  const text = Math.abs(r) >= 1000 ? String(Math.round(r)) : String(r);
  return text.replace(/^(-?)0\./, "$1.");
}

const times = (body: string, k: number, single: boolean) => (k === 1 ? body : single ? `${body}*${k}` : `[${body}]*${k}`);

/** The longest step that every token starts on. A quick run like hh*3 has to fit inside one sixteenth. */
const gridOf = (tokens: Token[], most: number, hold: boolean) =>
  tokens.reduce((grid, t) => gcd(gcd(grid, t.s), hold ? t.d : grid), tokens.some((t) => t.text.includes("*")) ? 1 : most);

/** One run of steps. `hold` keeps note lengths; without it every token is one step long. */
function line(tokens: Token[], steps: number, hold: boolean): string {
  if (!tokens.length) return "~";
  const grid = gridOf(tokens, steps, hold);
  const cells: (string | null)[] = Array(steps / grid).fill("~");
  for (const t of tokens) {
    const at = t.s / grid;
    const len = hold ? t.d / grid : 1;
    cells[at] = t.text;
    // Cells covered by a longer note are left out and counted as its weight.
    for (let i = 1; i < len && at + i < cells.length; i++) cells[at + i] = null;
  }
  // Find the shortest part that repeats.
  let period = cells.length;
  for (let p = 1; p < cells.length; p++) {
    if (cells.length % p) continue;
    if (cells.every((c, i) => c === cells[i % p])) {
      period = p;
      break;
    }
  }
  const out: string[] = [];
  for (let i = 0; i < period; ) {
    let len = 1;
    if (cells[i] === "~") while (i + len < period && cells[i + len] === "~") len++;
    else while (i + len < period && cells[i + len] === null) len++;
    out.push(cells[i] === "~" ? Array(len > 2 ? 1 : len).fill(len > 2 ? `~@${len}` : "~").join(" ") : `${cells[i]}${len > 1 ? `@${len}` : ""}`);
    i += len;
  }
  return times(out.join(" "), cells.length / period, out.length === 1 && !out[0].includes("@") && !out[0].includes(" "));
}

/** A loop that takes no notice of bars: for odd lengths, and for notes that last over a bar line. */
function running(tokens: Token[], steps: number, hold: boolean): string {
  const grid = gridOf(tokens, gcd(16, steps), hold);
  const cells: string[] = [];
  const add = (text: string, len: number) => {
    if (len > 0) cells.push(len > grid ? `${text}@${len / grid}` : text);
  };
  let at = 0;
  for (const t of [...tokens].sort((a, b) => a.s - b.s)) {
    const len = hold ? Math.min(t.d, steps - t.s) : grid;
    add("~", t.s - at);
    add(t.text, len);
    at = t.s + len;
  }
  add("~", steps - at);
  const body = cells.join(" ");
  return grid === 16 ? `<${body}>` : `{${body}}%${16 / grid}`;
}

/** A whole loop: one bar, several bars as `<[a] [b]>`, or one long line as `{...}%16`. */
export function loop(tokens: Token[], steps: number, hold = false): string {
  if (steps < 16 && 16 % steps === 0) {
    const body = line(tokens, steps, hold);
    return times(body, 16 / steps, !/[ @*]/.test(body));
  }
  if (steps % 16 || (hold && tokens.some((t) => (t.s % 16) + t.d > 16))) return running(tokens, steps, hold);
  const bars = steps / 16;
  const lines: string[] = [];
  for (let b = 0; b < bars; b++) {
    lines.push(line(tokens.filter((t) => t.s >= b * 16 && t.s < b * 16 + 16).map((t) => ({ ...t, s: t.s - b * 16 })), 16, hold));
  }
  if (lines.every((l) => l === lines[0])) return lines[0];
  const packed: string[] = [];
  for (let b = 0; b < bars; ) {
    let k = 1;
    while (b + k < bars && lines[b + k] === lines[b]) k++;
    const body = /[ ]/.test(lines[b]) ? `[${lines[b]}]` : lines[b];
    packed.push(k > 1 ? `${body}!${k}` : body);
    b += k;
  }
  return `<${packed.join(" ")}>`;
}

/** A value per step: a plain number when all are equal, otherwise a pattern on the same grid. */
export function values(tokens: Token[], steps: number): string {
  const one = [...new Map(tokens.map((t) => [t.s, t])).values()];
  const texts = new Set(one.map((t) => t.text));
  if (texts.size <= 1) return [...texts][0] ?? "1";
  return `"${loop(one, steps)}"`;
}
