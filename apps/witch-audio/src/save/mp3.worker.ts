// Turns audio into an MP3 while it arrives, away from the screen's thread.
import { Mp3Encoder } from "@breezystack/lamejs";

export type Mp3In =
  | { type: "start"; rate: number; kbps: number; title: string; artist: string }
  | { type: "audio"; left: Float32Array; right: Float32Array }
  | { type: "end" };
export type Mp3Out = { type: "taken"; samples: number } | { type: "done"; bytes: Uint8Array<ArrayBuffer> };

const FRAME = 1152;
let encoder: InstanceType<typeof Mp3Encoder> | null = null;
let parts: Uint8Array[] = [];
let rest: [Int16Array, Int16Array] = [new Int16Array(0), new Int16Array(0)];
let taken = 0;

const big = (n: number) => [24, 16, 8, 0].map((s) => (n >>> s) & 255);

/** Title and maker, in the form that music players read. */
function tag(title: string, artist: string): Uint8Array {
  const frame = (name: string, text: string) => {
    const wide = new Uint8Array(Uint16Array.from([0xfeff, ...text.split("").map((c) => c.charCodeAt(0))]).buffer);
    return [...[...name].map((c) => c.charCodeAt(0)), ...big(wide.length + 1), 0, 0, 1, ...wide];
  };
  const body = [...frame("TIT2", title), ...frame("TPE1", artist)];
  // The size is written seven bits to a byte.
  return Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, ...[21, 14, 7, 0].map((s) => (body.length >>> s) & 127), ...body]);
}

const join = (list: Uint8Array[]) => {
  const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of list) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

function append(old: Int16Array, more: Float32Array): Int16Array {
  const out = new Int16Array(old.length + more.length);
  out.set(old);
  for (let i = 0; i < more.length; i++) out[old.length + i] = Math.max(-1, Math.min(1, more[i])) * 32767;
  return out;
}

function encode(all: boolean) {
  const [l, r] = rest;
  let at = 0;
  while (encoder && (all ? at < l.length : at + FRAME <= l.length)) {
    const part = encoder.encodeBuffer(l.subarray(at, at + FRAME), r.subarray(at, at + FRAME));
    if (part.length) parts.push(new Uint8Array(part));
    at += FRAME;
  }
  rest = [l.slice(at), r.slice(at)];
}

const answer = (m: Mp3Out, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);

self.onmessage = (e: MessageEvent<Mp3In>) => {
  const m = e.data;
  if (m.type === "start") {
    encoder = new Mp3Encoder(2, m.rate, m.kbps);
    parts = [tag(m.title, m.artist)];
    rest = [new Int16Array(0), new Int16Array(0)];
    taken = 0;
  } else if (m.type === "audio") {
    rest = [append(rest[0], m.left), append(rest[1], m.right)];
    encode(false);
    taken += m.left.length;
    answer({ type: "taken", samples: taken });
  } else if (encoder) {
    encode(true);
    parts.push(new Uint8Array(encoder.flush()));
    encoder = null;
    const bytes = join(parts);
    parts = [];
    answer({ type: "done", bytes }, [bytes.buffer]);
  }
};
