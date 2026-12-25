// Small file formats: WAV, ZIP and MIDI.
import { eventsOf } from "./score.ts";
import type { Song } from "../types.ts";
import { TRACKS } from "../types.ts";

type Bytes = Uint8Array<ArrayBuffer>;

/** 24 bit stereo WAV, the form every studio program takes. */
export function wavOf(left: Float32Array, right: Float32Array, rate: number): Bytes {
  const n = left.length, size = n * 6, out = new Uint8Array(44 + size), v = new DataView(out.buffer);
  const word = (at: number, s: string) => { for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i); };
  word(0, "RIFF"); v.setUint32(4, 36 + size, true); word(8, "WAVE"); word(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 6, true); v.setUint16(32, 6, true); v.setUint16(34, 24, true); word(36, "data"); v.setUint32(40, size, true);
  let at = 44;
  for (let i = 0; i < n; i++) for (const c of [left, right]) {
    const x = Math.round(Math.max(-1, Math.min(1, c[i])) * 8388607);
    out[at++] = x & 255; out[at++] = (x >> 8) & 255; out[at++] = (x >> 16) & 255;
  }
  return out;
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b: Uint8Array) => { let c = ~0; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

/** A ZIP without compression: audio does not get smaller anyway. */
export function zipOf(files: { name: string; data: Uint8Array | string }[]): Blob {
  const text = new TextEncoder(), parts: Bytes[] = [], index: Bytes[] = [];
  let at = 0;
  for (const f of files) {
    const data = (typeof f.data === "string" ? text.encode(f.data) : f.data) as Bytes, name = text.encode(f.name), sum = crc(data);
    const head = (central: boolean) => {
      const h = new DataView(new ArrayBuffer(central ? 46 : 30));
      let p = 0;
      const u16 = (x: number) => { h.setUint16(p, x, true); p += 2; }, u32 = (x: number) => { h.setUint32(p, x, true); p += 4; };
      u32(central ? 0x02014b50 : 0x04034b50);
      if (central) u16(20);
      u16(20); u16(0x0800); u16(0); u16(0); u16(0x21); u32(sum); u32(data.length); u32(data.length); u16(name.length); u16(0);
      if (central) { u16(0); u16(0); u16(0); u32(0); u32(at); }
      return new Uint8Array(h.buffer);
    };
    index.push(head(true), name as Bytes);
    const local = head(false);
    parts.push(local, name as Bytes, data);
    at += local.length + name.length + data.length;
  }
  const size = index.reduce((n, p) => n + p.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...index, new Uint8Array(end.buffer)], { type: "application/zip" });
}

/**
 * The whole song as a MIDI file with one track per part, fills and drops included.
 * Drums have a channel of their own, so a part whose typed code mixes drums and notes fills two tracks.
 */
export async function midiOf(song: Song): Promise<Bytes> {
  const TICKS = 480, bar = TICKS * 4;
  const u32 = (n: number) => [24, 16, 8, 0].map((s) => (n >>> s) & 255), u16 = (n: number) => [(n >>> 8) & 255, n & 255];
  const wait = (n: number) => { const out = [n & 127]; for (let x = n >> 7; x; x >>= 7) out.unshift((x & 127) | 128); return out; };
  // Letters lose their accents here, and what has no place in ASCII is left out.
  const ascii = (s: string) => [...s.normalize("NFD")].map((c) => c.charCodeAt(0)).filter((c) => c < 128);
  const chunk = (body: number[]) => [...ascii("MTrk"), ...u32(body.length + 4), ...body, 0, 0xff, 0x2f, 0];
  const micro = Math.round(6e7 / song.bpm), name = ascii(song.name);
  const chunks = [chunk([0, 0xff, 3, name.length, ...name, 0, 0xff, 0x51, 3, (micro >> 16) & 255, (micro >> 8) & 255, micro & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8])];
  const score = await eventsOf(song);
  TRACKS.forEach((id, i) => [true, false].forEach((drum) => {
    const label = drum === i < 4 ? id : `${id} ${drum ? "drums" : "notes"}`, channel = drum ? 9 : (i + 4) % 8;
    const list: [tick: number, on: boolean, note: number, force: number][] = [];
    for (const e of score[id]) {
      if (e.drum !== drum) continue;
      const from = Math.round(e.at * bar), to = Math.max(from + 20, Math.round((e.at + (drum ? 1 / 32 : e.len)) * bar) - 1);
      list.push([from, true, e.note, Math.max(1, Math.min(127, Math.round(e.gain * 118)))], [to, false, e.note, 0]);
    }
    if (!list.length) return;
    list.sort((a, b) => a[0] - b[0] || Number(a[1]) - Number(b[1]));
    let last = 0;
    const body = [0, 0xff, 3, label.length, ...ascii(label)];
    for (const [tick, on, note, force] of list) {
      body.push(...wait(tick - last), (on ? 0x90 : 0x80) | channel, note, force);
      last = tick;
    }
    chunks.push(chunk(body));
  }));
  return Uint8Array.from([...ascii("MThd"), ...u32(6), ...u16(1), ...u16(chunks.length), ...u16(TICKS), ...chunks.flat()]);
}
