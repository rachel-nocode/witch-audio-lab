import { findLink } from '@repo/suite/link';
import { keepSound } from '@repo/suite/sounds';

(() => {
'use strict';

/* ================= constants ================= */
const NSLOT = 16;
const TRACKS = ['kick', 'snare', 'hat', 'perc'];
const PART_OF = { kick:'kick', snare:'clap', hat:'hats', perc:'perc', arp:'lead', bed:'air' }; // the same part in witch.audio
const ROLE_COLOR = Object.fromEntries(Object.entries(PART_OF).map(([role, part]) => [role, `var(--${part})`]));
const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const SCALES = {
  minor:[0,2,3,5,7,8,10], dorian:[0,2,3,5,7,9,10], phrygian:[0,1,3,5,7,8,10],
  major:[0,2,4,5,7,9,11], lydian:[0,2,4,6,7,9,11], 'pent minor':[0,3,5,7,10], 'pent major':[0,2,4,7,9],
};
const SCALE_NAMES = Object.keys(SCALES);
const ARP_PATTERNS = ['up', 'down', 'updown', 'random', 'converge', 'strum'];
const RATES = { '1/8':4, '1/16':2, '1/32':1 };
const RATE_NAMES = Object.keys(RATES);
const TEXTURES = ['clean', 'glass', 'dust', 'tape', 'air'];
const FX = [
  { id:'roll', name:'roll' }, { id:'tape', name:'tape stop' }, { id:'sweep', name:'sweep' },
  { id:'lift', name:'lift' }, { id:'wash', name:'wash' }, { id:'crush', name:'crush' },
  { id:'reverse', name:'reverse' }, { id:'gate', name:'gate' }, { id:'dub', name:'dub' }, { id:'half', name:'half time' },
];
const FX_IDS = FX.map(f => f.id);
const FX_NAME = Object.fromEntries(FX.map(f => [f.id, f.name]));
const MODES = ['collect', 'kit', 'seq', 'arp', 'live', 'claude'];
const MODE_NAMES = { claude:'build' };
const DEMO = ['bin lid','clap','air brake','can','car door','step','keys','gravel','bottle','rail','hum','bike bell'];
const LS_KEY = 'found-fs1-state-v1';

const VIBE_T = {
  'dnb': { bpm:[168,176], swing:[0,0.06], scale:['minor','dorian','phrygian'], rate:['1/16','1/8'], tex:['glass','air','dust'], pat:['updown','up','converge'],
    kick:['x.........x.....','x.........xo....','x.....x...x.....','x.........x..x..'],
    snare:['....x.......x...','....x.......x..o','....x..o....x...'],
    hat:['..x...x...x...x.','x.x.x.x.x.x.x.x.','..xo..x...x.o.x.','xxoxxxoxxxoxxxox'],
    perc:['......o.....o...','.o......o.....o.','...o.......o....'],
    chords:[[[0,2,4],[5,7,9],[3,5,7],[4,6,8]],[[0,2,4,6],[3,5,7,9],[5,7,9],[4,6,8]]] },
  'hyperpop': { bpm:[150,165], swing:[0,0.04], scale:['major','lydian','pent major'], rate:['1/32','1/16'], tex:['glass','tape','clean'], pat:['up','random','updown'],
    kick:['x...x...x.x.x...','x..x..x...x.x...','x...x...x...x.xx'],
    snare:['....x.......x...','....x.......x.xx','....x...o...x...'],
    hat:['xxxxxxxxxxxxxxxx','x.xxx.xxx.xxx.xx','xoxoxoxoxoxoxxxx'],
    perc:['..o...o...o...o.','.......x.......x'],
    chords:[[[0,2,4],[4,6,8],[5,7,9],[3,5,7]],[[3,5,7],[4,6,8],[0,2,4],[5,7,9]]] },
  'electro pop': { bpm:[116,126], swing:[0,0.08], scale:['minor','major','dorian'], rate:['1/16','1/8'], tex:['clean','tape','air'], pat:['up','updown'],
    kick:['x...x...x...x...','x...x...x...x..o'],
    snare:['....x.......x...','....x.......x..o'],
    hat:['..x...x...x...x.','..x.o.x...x.o.x.'],
    perc:['...o...o...o...o','.o.....o.o.....o'],
    chords:[[[0,2,4],[5,7,9],[3,5,7],[4,6,8]],[[5,7,9],[3,5,7],[0,2,4],[4,6,8]]] },
  'broken beat': { bpm:[124,134], swing:[0.1,0.25], scale:['dorian','minor'], rate:['1/16','1/8'], tex:['air','clean','dust'], pat:['converge','updown'],
    kick:['x.....x...x..o..','x..o....x.x.....'],
    snare:['....x..o....x...','....x......ox...'],
    hat:['x.xox.xox.xox.xo','x.x.xox.x.x.xoxx'],
    perc:['..o.....o..o....','......o..o....o.'],
    chords:[[[0,2,4,6],[3,5,7,9],[1,3,5,7],[4,6,8,10]]] },
  'lofi': { bpm:[78,90], swing:[0.3,0.5], scale:['dorian','pent minor','major'], rate:['1/8','1/16'], tex:['tape','dust','clean'], pat:['up','updown'],
    kick:['x......x..x.....','x.....x..x......'],
    snare:['....x.......x...','....x.......x..o'],
    hat:['x.x.x.x.x.x.x.x.','x.xox.x.x.xox.x.'],
    perc:['......o.......o.','...o.......o....'],
    chords:[[[0,2,4,6],[3,5,7,9],[1,3,5,7],[4,6,8,10]]] },
};
const VIBES = [...Object.keys(VIBE_T), 'surprise me'];

/* ================= helpers ================= */
const $ = (s, root = document) => root.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const ftom = f => 69 + 12 * Math.log2(f / 440);
const noteName = m => { const r = Math.round(m); return NOTE_NAMES[((r % 12) + 12) % 12] + (Math.floor(r / 12) - 1); };
const pct = v => Math.round(v * 100) + '%';
const pick = a => a[Math.floor(Math.random() * a.length)];
const rrange = ([a, b]) => a + Math.random() * (b - a);
const pickN = (a, n) => { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c.slice(0, n); };
const parsePat = s => Array.from({ length: 16 }, (_, i) => { const c = (s || '')[i]; return c === 'x' || c === 'X' ? 1 : c === 'o' || c === 'O' ? 0.55 : 0; });
const patStr = p => p.map(v => v >= 0.8 ? 'x' : v > 0 ? 'o' : '.').join('');
const parsePats = o => Object.fromEntries(TRACKS.map(t => [t, parsePat(o[t])]));
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/* ================= state ================= */
const DEFAULT_A = { kick:'x.....x...x.....', snare:'....x.......x...', hat:'x.x.x.x.x.x.x.xo', perc:'...o......o..o..' };
const DEFAULT_B = { kick:'x.....x...x...x.', snare:'....x.......x.xo', hat:'x.x.x.x.xxx.xoxx', perc:'.o.o......o..ooo' };
function demoMeta(name) {
  const m = { name, src:'demo:' + name, pitch:0, decay:1, tone:1, drive:0 };
  if (name === 'bin lid') m.pitch = -2;
  if (name === 'air brake') { m.decay = 0.14; }
  if (name === 'clap') m.tone = 0.85;
  return m;
}
function defaultState() {
  return {
    v:1, bpm:124, swing:0.08, mode:'kit', sel:0, takes:0,
    kit:{ kick:0, snare:1, hat:2, perc:3 },
    patterns:{ A:parsePats(DEFAULT_A), B:parsePats(DEFAULT_B) },
    editPat:'A', chain:false,
    mutes:{ kick:false, snare:false, hat:false, perc:false, arp:false, bed:false },
    vols:{ drums:0.85, arp:0.6, bed:0.4, master:0.85 },
    density:0.5,
    arp:{ slot:9, blend:0.45, root:9, scale:'minor', pattern:'updown', rate:'1/16', octaves:2, gate:0.45, texture:'glass', tone:0.55, auto:true, latch:false },
    chords:[[0,2,4],[5,7,9],[2,4,6],[6,8,10]],
    bed:{ slot:10, on:true },
    corners:['sweep','roll','wash','tape'],
    space:0.18, echo:0.1, drive:0,
    rec:{ sens:0.55, gap:0.3, len:0.45, start:12 },
    build:{ vibe:'dnb', text:'', energy:0.6, weird:0.3, bpm:0 },
    trackName:'street demo', notes:'',
    meta:Array.from({ length:NSLOT }, (_, i) => i < DEMO.length ? demoMeta(DEMO[i]) : null),
  };
}
function deepMerge(d, o) {
  for (const k in d) {
    if (!o || !(k in o)) continue;
    const dv = d[k], ov = o[k];
    if (Array.isArray(dv)) { if (Array.isArray(ov)) d[k] = ov; }
    else if (dv && typeof dv === 'object') { if (ov && typeof ov === 'object' && !Array.isArray(ov)) deepMerge(dv, ov); }
    // arp.slot and bed.slot can be unassigned (null), so keep a saved null there
    else if (dv === null || typeof ov === typeof dv || (k === 'slot' && ov === null)) d[k] = ov;
  }
  return d;
}
function loadState() {
  let s = defaultState();
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) s = deepMerge(s, JSON.parse(raw));
  } catch (e) { /* storage unavailable: run fresh */ }
  if (!Array.isArray(s.meta) || s.meta.length !== NSLOT) s.meta = defaultState().meta;
  for (const P of ['A', 'B']) for (const t of TRACKS) {
    const p = s.patterns[P] && s.patterns[P][t];
    if (!Array.isArray(p) || p.length !== 16) s.patterns[P][t] = new Array(16).fill(0);
  }
  if (!Array.isArray(s.chords) || !s.chords.length) s.chords = defaultState().chords;
  if (!Array.isArray(s.corners) || s.corners.length !== 4) s.corners = defaultState().corners;
  if (!MODES.includes(s.mode)) s.mode = 'kit';
  return s;
}
let S = loadState();
let saveT = 0;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(withOwnSong())); } catch (e) { /* full or blocked */ } }, 400);
  if (inSong) sendSoon();
}

/* ================= inside witch.audio ================= */
// Opened as a plugin, found has no clock, tempo or key of its own. They come from the open song.
const LINK = findLink();
const OWN = { bpm:S.bpm, swing:S.swing, root:S.arp.root, scale:S.arp.scale };
let SONG = null, joined = false, inSong = false;
const withOwnSong = () => (LINK ? { ...S, bpm:OWN.bpm, swing:OWN.swing, arp:{ ...S.arp, root:OWN.root, scale:OWN.scale } } : S);
const scaleName = () => (LINK ? SONG.scale : S.arp.scale);
function followSong() {
  const was = SONG;
  SONG = LINK.song;
  if (was && was.id !== SONG.id) setInSong(false);
  S.bpm = SONG.bpm;
  S.swing = Math.min(0.6, SONG.swing * 2); // counted in 32nds here, in 16ths there
  SCALES.song = SONG.steps; S.arp.scale = 'song'; S.arp.root = SONG.root;
  if (was && (was.root !== SONG.root || was.scale !== SONG.scale)) { HELD.clear(); if (S.mode === 'arp') renderSurface(); }
}
function songChord(bar) {
  const total = SONG.chords.reduce((n, c) => n + c.bars, 0);
  let at = ((bar % total) + total) % total;
  return SONG.chords.find(c => (at -= c.bars) < 0) || SONG.chords[0];
}
function linkUp() {
  document.documentElement.classList.add('linked');
  const changed = () => {
    for (const [name, value] of Object.entries(LINK.look)) document.documentElement.style.setProperty(name, value);
    readColors(); followSong(); updateTempo(); followTransport(); updateReadout();
  };
  changed();
  const offs = [LINK.onChange(changed), LINK.onTick(fillTick)];
  // phones only open the sound from a tap
  for (const touch of ['pointerdown', 'pointerup']) document.addEventListener(touch, () => LINK.wake(), true);
  window.addEventListener('pagehide', () => { offs.forEach(off => off()); micClose(); A.riserSrc.stop(); A.out.disconnect(); });
}
// A pad as it sounds with its knobs, ready to be played by the song.
const sentSounds = new Map();
async function padSound(i) {
  const m = S.meta[i], key = JSON.stringify([i, m]);
  const known = sentSounds.get(key);
  if (known && known.slot === slots[i]) return known.id;
  const rate = ctx.sampleRate, slot = slots[i], off = new OfflineAudioContext(1, Math.ceil(padLength(i) * rate), rate);
  playPad(off, off.destination, i, 0);
  const data = (await off.startRendering()).getChannelData(0).slice();
  const peak = data.reduce((most, x) => Math.max(most, Math.abs(x)), 0) || 1;
  for (let k = 0; k < data.length; k++) data[k] /= peak;
  const id = await keepSound({ name:m.name, from:'found', rate, data, hz:slot.feat.pitchHz || undefined });
  sentSounds.set(key, { id, slot });
  return id;
}
let sendT = 0, sending = 0, lastSent = '';
function sendSoon() { clearTimeout(sendT); sendT = setTimeout(sendDrums, 350); }
async function sendDrums() {
  const bars = S.chain ? 4 : 1, turn = ++sending;
  try {
    const gifts = await Promise.all(TRACKS.map(async t => {
      const hits = inSong && slots[S.kit[t]] && !S.mutes[t]
        ? Array.from({ length:bars * 16 }, (_, s) => ({ s, v:S.patterns[patForBar(s >> 4)][t][s % 16] })).filter(h => h.v) : [];
      return { part:PART_OF[t], steps:bars * 16, hits, sound:hits.length ? await padSound(S.kit[t]) : '' };
    }));
    const now = JSON.stringify(gifts);
    if (turn !== sending || now === lastSent) return;
    lastSent = now;
    LINK.give(gifts);
  } catch (e) { setInSong(false); status('no room left to keep the sounds', 4000); }
}
function setInSong(on) {
  if (inSong === on) return;
  inSong = on;
  // what is still on its way was meant for the song from before
  clearTimeout(sendT); sending++; lastSent = '';
  songBtn.setAttribute('aria-pressed', String(on));
}

/* ================= IndexedDB for recorded pads ================= */
const DB = {
  db:null,
  open() {
    return new Promise(res => {
      try {
        const r = indexedDB.open('found-fs1', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('slots');
        r.onsuccess = () => { this.db = r.result; res(true); };
        r.onerror = () => res(false);
        r.onblocked = () => res(false);
      } catch (e) { res(false); }
    });
  },
  put(i, v) { if (!this.db) return; try { this.db.transaction('slots', 'readwrite').objectStore('slots').put(v, i); } catch (e) {} },
  del(i) { if (!this.db) return; try { this.db.transaction('slots', 'readwrite').objectStore('slots').delete(i); } catch (e) {} },
  all() {
    return new Promise(res => {
      if (!this.db) return res({});
      try {
        const out = {};
        const rq = this.db.transaction('slots').objectStore('slots').openCursor();
        rq.onsuccess = () => { const c = rq.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); };
        rq.onerror = () => res(out);
      } catch (e) { res({}); }
    });
  },
};

/* ================= analysis ================= */
function fftMag(input) {
  const n = input.length, re = Float32Array.from(input), im = new Float32Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
  const m = new Float32Array(n >> 1);
  for (let i = 0; i < m.length; i++) m[i] = Math.hypot(re[i], im[i]);
  return m;
}
function detectPitch(d, sr, att) {
  const N = 2048;
  if (d.length < N + 64) return { hz:0, conf:0 };
  const start = clamp(att + Math.floor(0.03 * sr), 0, d.length - N);
  const x = d.subarray(start, start + N);
  const minLag = Math.floor(sr / 1500), maxLag = Math.min(Math.floor(sr / 50), N >> 1);
  const corr = new Float32Array(maxLag + 2);
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0, e1 = 0, e2 = 0;
    for (let i = 0; i < N - lag; i++) { const a = x[i], b = x[i + lag]; s += a * b; e1 += a * a; e2 += b * b; }
    const c = e1 && e2 ? s / Math.sqrt(e1 * e2) : 0;
    corr[lag] = c;
    if (c > best) best = c;
  }
  if (best < 0.8) return { hz:0, conf:best };
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (corr[lag] >= 0.92 * best && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
      const a = corr[lag - 1], b = corr[lag], c = corr[lag + 1];
      const den = a - 2 * b + c;
      const shift = den ? 0.5 * (a - c) / den : 0;
      return { hz:sr / (lag + shift), conf:b };
    }
  }
  return { hz:0, conf:best };
}
function refinePitch(d, sr, att, hz) {
  const W = 4096, N = 16384, buf = new Float32Array(N);
  const st = clamp(att + Math.floor(0.03 * sr), 0, Math.max(0, d.length - W));
  for (let i = 0; i < W && st + i < d.length; i++) buf[i] = d[st + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (W - 1)));
  const m = fftMag(buf), bin = sr / N;
  const peakIn = (lo, hi) => {
    let bk = -1, bv = 0;
    for (let k = Math.max(1, Math.floor(lo / bin)); k <= Math.min(m.length - 2, Math.ceil(hi / bin)); k++) {
      if (m[k] > bv && m[k] >= m[k - 1] && m[k] >= m[k + 1]) { bv = m[k]; bk = k; }
    }
    return [bk, bv];
  };
  const [gk, gv] = peakIn(50, 5000);
  const [lk, lv] = peakIn(hz * 0.87, hz * 1.15);
  const k = lk >= 0 && lv >= 0.25 * gv ? lk : gk;
  if (k < 1) return hz;
  const a = m[k - 1], b = m[k], c = m[k + 1], den = a - 2 * b + c;
  return (k + (den ? 0.5 * (a - c) / den : 0)) * bin;
}
function analyze(d, sr) {
  const n = d.length;
  let peak = 0, peakI = 0, sum = 0, zc = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(d[i]);
    if (a > peak) { peak = a; peakI = i; }
    sum += d[i] * d[i];
    if (i && (d[i - 1] < 0) !== (d[i] < 0)) zc++;
  }
  const rms = Math.sqrt(sum / Math.max(1, n));
  let att = 0;
  for (let i = 0; i < n; i++) if (Math.abs(d[i]) >= 0.7 * peak) { att = i; break; }
  const N = 2048, acc = new Float32Array(N >> 1), win = new Float32Array(N);
  let nw = 0;
  for (let st = Math.max(0, peakI - 256); nw < 4 && (st < n || nw === 0); st += N) {
    win.fill(0);
    for (let i = 0; i < N && st + i < n; i++) win[i] = d[st + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
    const mg = fftMag(win);
    for (let i = 0; i < acc.length; i++) acc[i] += mg[i];
    nw++;
  }
  let ws = 0, ms = 0, ls = 0, pl = 0, pt = 0;
  for (let i = 1; i < acc.length; i++) {
    const f = i * sr / N, v = acc[i];
    ws += f * v; ms += v; ls += Math.log(v + 1e-9);
    pt += v * v; if (f < 200) pl += v * v;
  }
  const centroid = ms ? ws / ms : 0;
  const flat = ms ? Math.exp(ls / (acc.length - 1)) / (ms / (acc.length - 1)) : 0;
  const low = pt ? pl / pt : 0;
  const p = detectPitch(d, sr, att);
  if (p.hz) p.hz = refinePitch(d, sr, att, p.hz);
  return {
    dur:n / sr, peakDb:20 * Math.log10(peak + 1e-9), rmsDb:20 * Math.log10(rms + 1e-9),
    centroid, low, flat:clamp(flat, 0, 1), zcr:zc / Math.max(1, n) * sr, attackMs:att / sr * 1000,
    pitchHz:p.hz, pitchConf:p.conf,
  };
}
function peaksOf(d, n) {
  const out = new Float32Array(n), step = d.length / n;
  for (let k = 0; k < n; k++) {
    let m = 0;
    const a = Math.floor(k * step), b = Math.min(d.length, Math.floor((k + 1) * step));
    for (let i = a; i < b; i++) { const v = Math.abs(d[i]); if (v > m) m = v; }
    out[k] = m;
  }
  let mx = 0; for (const v of out) mx = Math.max(mx, v);
  if (mx > 0) for (let k = 0; k < n; k++) out[k] /= mx;
  return out;
}
function finishHit(seg, sr) {
  let pk = 0;
  for (let i = 0; i < seg.length; i++) pk = Math.max(pk, Math.abs(seg[i]));
  const g = pk > 0 ? Math.min(40, 0.95 / pk) : 1;
  const fi = Math.min(seg.length, Math.floor(0.002 * sr));
  const fo = Math.min(Math.floor(0.02 * sr), Math.floor(seg.length * 0.25));
  for (let i = 0; i < seg.length; i++) {
    let e = g;
    if (i < fi) e *= Math.sin(0.5 * Math.PI * i / fi);
    const r = seg.length - 1 - i;
    if (r < fo) e *= r / fo;
    seg[i] *= e;
  }
  return pk;
}
function chop(d, sr, { sens, gapMs, maxLen }) {
  const hop = 256, nF = Math.floor(d.length / hop);
  if (nF < 4) return [];
  const env = new Float32Array(nF);
  for (let f = 0; f < nF; f++) { let s = 0; for (let k = f * hop; k < (f + 1) * hop; k++) s += d[k] * d[k]; env[f] = Math.sqrt(s / hop); }
  const sorted = Float32Array.from(env).sort();
  const floor = sorted[Math.floor(nF * 0.2)], peak = sorted[nF - 1];
  if (peak < 0.004) return [];
  const thr = floor + (peak - floor) * (0.3 - sens * 0.26);
  const gapF = Math.max(2, Math.round(gapMs / 1000 * sr / hop));
  const onsets = [];
  let armed = true, last = -1e9;
  for (let f = 1; f < nF; f++) {
    const e = env[f], p3 = env[Math.max(0, f - 3)];
    if (e < thr * 0.5) armed = true;
    if (e > thr && (armed || e > p3 * 2.2 + floor) && f - last >= gapF) { onsets.push(f); last = f; armed = false; }
  }
  const maxN = Math.round(maxLen * sr), hits = [];
  onsets.forEach((f, k) => {
    const st = Math.max(0, f * hop - Math.round(0.006 * sr));
    let en = Math.min(d.length, st + maxN);
    if (k + 1 < onsets.length) en = Math.min(en, onsets[k + 1] * hop - Math.round(0.004 * sr));
    let lastLoud = f;
    const quiet = Math.max(thr * 0.22, floor * 1.8);
    for (let g = f; g * hop < en && g < nF; g++) if (env[g] > quiet) lastLoud = g;
    en = Math.min(en, (lastLoud + 3) * hop);
    if (en - st < sr * 0.02) return;
    const seg = d.slice(st, en);
    const pk = finishHit(seg, sr);
    hits.push({ start:st, data:seg, peak:pk });
  });
  if (hits.length > NSLOT) {
    const keep = new Set(hits.slice().sort((a, b) => b.peak - a.peak).slice(0, NSLOT));
    return hits.filter(h => keep.has(h));
  }
  return hits;
}

/* ================= demo street kit (synthesized) ================= */
function demoSound(name, sr) {
  const R = mulberry32(hashStr(name));
  const rnd = () => R() * 2 - 1;
  const mk = dur => new Float32Array(Math.floor(dur * sr));
  const TAU = Math.PI * 2;
  const partials = (d, list, at = 0) => {
    const s0 = Math.floor(at * sr);
    for (const [f, a, dec] of list) for (let i = s0; i < d.length; i++) { const t = (i - s0) / sr; d[i] += a * Math.sin(TAU * f * t) * Math.exp(-t * dec); }
  };
  const noise = (d, amp, dec, lp = 1, at = 0) => {
    let y = 0; const s0 = Math.floor(at * sr);
    for (let i = s0; i < d.length; i++) { const t = (i - s0) / sr; y += lp * (rnd() - y); d[i] += amp * y * Math.exp(-t * dec); }
  };
  const hiss = (d, amp, dec) => {
    let prev = 0;
    for (let i = 0; i < d.length; i++) { const t = i / sr, x = rnd(); d[i] += amp * (x - prev) * 0.5 * Math.exp(-t * dec) * Math.min(1, t / 0.01); prev = x; }
  };
  const sweep = (d, f0, f1, rate, amp, dec) => {
    let ph = 0;
    for (let i = 0; i < d.length; i++) { const t = i / sr, f = f1 + (f0 - f1) * Math.exp(-t * rate); ph += TAU * f / sr; d[i] += amp * Math.sin(ph) * Math.exp(-t * dec); }
  };
  let d;
  switch (name) {
    case 'bin lid': d = mk(0.6); sweep(d, 200, 48, 30, 1, 6.5); noise(d, 0.5, 70, 0.5); partials(d, [[410, 0.12, 14], [655, 0.08, 18]]); break;
    case 'clap': d = mk(0.4); for (const o of [0, 0.011, 0.023, 0.034]) noise(d, 0.55, o < 0.03 ? 120 : 16, 0.45, o); break;
    case 'air brake': d = mk(0.9); hiss(d, 0.9, 4.5); break;
    case 'can': d = mk(0.32); sweep(d, 210, 165, 25, 0.8, 16); partials(d, [[560, 0.35, 22], [1250, 0.15, 30]]); noise(d, 0.25, 90, 0.8); break;
    case 'car door': d = mk(0.5); noise(d, 0.9, 11, 0.08); partials(d, [[62, 0.8, 14]]); noise(d, 0.4, 60, 0.6); break;
    case 'step': d = mk(0.2); noise(d, 0.8, 38, 0.25); noise(d, 0.5, 50, 0.25, 0.028); break;
    case 'keys':
      d = mk(0.6);
      for (let k = 0; k < 14; k++) partials(d, [[2800 + R() * 6500, 0.12, 25 + R() * 40]], R() * 0.18);
      break;
    case 'gravel':
      d = mk(0.32);
      for (let i = 0; i < d.length; i++) if (R() < 0.02) { const a = rnd() * Math.exp(-(i / sr) * 10); for (let k = 0; k < 40 && i + k < d.length; k++) d[i + k] += a * Math.exp(-k / 6) * (k & 1 ? -1 : 1); }
      noise(d, 0.25, 12, 0.6);
      break;
    case 'bottle': d = mk(0.7); partials(d, [[1568, 0.6, 9], [1568 * 2.32, 0.25, 16], [1568 * 4.25, 0.12, 26]]); noise(d, 0.2, 200, 0.9); break;
    case 'rail': d = mk(1.8); partials(d, [[220, 0.5, 2.2], [220 * 2.76, 0.25, 3.5], [220 * 5.4, 0.15, 6], [220 * 8.93, 0.08, 9]]); noise(d, 0.3, 80, 0.7); break;
    case 'hum':
      d = mk(1.5);
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, env = Math.min(1, t / 0.06) * Math.min(1, (1.5 - t) / 0.25);
        let s = 0; for (let k = 1; k <= 7; k++) s += Math.sin(TAU * 110 * k * t + 0.02 * k * Math.sin(TAU * 5 * t)) / Math.pow(k, 1.2);
        d[i] = 0.35 * s * env;
      }
      break;
    case 'bike bell':
      d = mk(1.3);
      for (const at of [0, 0.09]) partials(d, [[2350, 0.5, 3], [2350 * 1.47, 0.3, 4.5], [2350 * 2.09, 0.2, 6], [2350 * 2.56, 0.1, 8]], at);
      break;
    default: d = mk(0.2); noise(d, 0.8, 30, 0.5);
  }
  finishHit(d, sr);
  return d;
}

/* ================= audio engine ================= */
let ctx = null;
const A = {};
const slots = new Array(NSLOT).fill(null); // { buf, rev, peaks, feat }
let noiseBuf = null;
const FXS = { tape:1, reverse:false, half:false, roll:0, rollLen:2, gate:0 };
const fxSrc = { xy:{}, hold:{}, fill:{} };
const curveCache = new Map();

// inside witch.audio the sound belongs to the page around this one, so both have to allow the mic
function setSession(type) { for (const w of LINK ? [window, window.parent] : [window]) try { if (w.navigator.audioSession) w.navigator.audioSession.type = type; } catch (e) {} }
function makeBuffer(data, sr) { const b = ctx.createBuffer(1, Math.max(1, data.length), sr); b.getChannelData(0).set(data); return b; }
function setSlot(i, data, sr, meta) {
  const rd = new Float32Array(data.length);
  for (let k = 0; k < data.length; k++) rd[k] = data[data.length - 1 - k];
  slots[i] = { buf:makeBuffer(data, sr), rev:makeBuffer(rd, sr), peaks:peaksOf(data, 40), feat:analyze(data, sr) };
  if (meta) S.meta[i] = meta;
}
function loadDemo(i) {
  const name = DEMO[i];
  setSlot(i, demoSound(name, ctx.sampleRate), ctx.sampleRate, demoMeta(name));
  DB.del(i);
}
const filledCount = () => slots.filter(Boolean).length;

function driveCurve(amount) {
  const q = Math.round(amount * 20) / 20;
  if (curveCache.has('d' + q)) return curveCache.get('d' + q);
  const n = 1024, c = new Float32Array(n), k = 1 + q * 18, norm = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / norm; }
  curveCache.set('d' + q, c);
  return c;
}
function crushCurve(amount) {
  const q = Math.round(amount * 10) / 10;
  if (curveCache.has('c' + q)) return curveCache.get('c' + q);
  const steps = Math.pow(2, 8 - q * 5.2), n = 4096, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.round(x * steps) / steps; }
  curveCache.set('c' + q, c);
  return c;
}
function makeImpulse(sec) {
  const sr = ctx.sampleRate, len = Math.floor(sec * sr), b = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let y = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      y += 0.38 * ((Math.random() * 2 - 1) - y);
      d[i] = i < sr * 0.012 ? 0 : y * Math.pow(1 - t, 3.2);
    }
  }
  return b;
}

function initAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  ctx = LINK ? LINK.ac : new AC({ latencyHint:'interactive' });
  setSession('playback');
  const sr = ctx.sampleRate;
  noiseBuf = ctx.createBuffer(1, sr * 2, sr);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const G = v => { const g = ctx.createGain(); if (v != null) g.gain.value = v; return g; };
  const F = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q != null) b.Q.value = q; return b; };
  A.drums = G(); A.arp = G(); A.bed = G();
  A.bedLp = F('lowpass', 2600, 0.5); A.bed.connect(A.bedLp);
  A.pre = G();
  A.drums.connect(A.pre); A.arp.connect(A.pre); A.bedLp.connect(A.pre);
  A.sat = ctx.createWaveShaper(); A.pre.connect(A.sat);
  A.gate = G(); A.sat.connect(A.gate);
  A.crushDry = G(1); A.crushWet = G(0); A.crush = ctx.createWaveShaper(); A.crush.curve = crushCurve(0);
  A.gate.connect(A.crushDry); A.gate.connect(A.crush); A.crush.connect(A.crushWet);
  A.hp = F('highpass', 20, 0.7); A.lp = F('lowpass', 20000, 0.7);
  A.crushDry.connect(A.hp); A.crushWet.connect(A.hp); A.hp.connect(A.lp);
  A.post = G(); A.lp.connect(A.post);
  A.dry = G(1); A.post.connect(A.dry);
  A.master = G(); A.dry.connect(A.master);
  A.revSend = G(0); A.conv = ctx.createConvolver(); A.conv.buffer = makeImpulse(2.6);
  A.post.connect(A.revSend); A.revSend.connect(A.conv); A.conv.connect(A.master);
  A.dlySend = G(0); A.dly = ctx.createDelay(2); A.fb = G(0.3); A.dlyLp = F('lowpass', 3200, 0.5);
  A.post.connect(A.dlySend); A.dlySend.connect(A.dly); A.dly.connect(A.dlyLp); A.dlyLp.connect(A.fb); A.fb.connect(A.dly); A.dlyLp.connect(A.master);
  A.riserSrc = ctx.createBufferSource(); A.riserSrc.buffer = noiseBuf; A.riserSrc.loop = true;
  A.riserF = F('bandpass', 400, 4); A.riserG = G(0);
  A.riserSrc.connect(A.riserF); A.riserF.connect(A.riserG); A.riserG.connect(A.master); A.riserSrc.start();
  A.comp = ctx.createDynamicsCompressor();
  A.comp.threshold.value = -8; A.comp.knee.value = 6; A.comp.ratio.value = 8; A.comp.attack.value = 0.003; A.comp.release.value = 0.15;
  A.master.connect(A.comp);
  A.out = G(); A.comp.connect(A.out);
  if (LINK) { const seat = G(0.65); A.out.connect(seat); seat.connect(LINK.input('perc')); } // leaves room for the song
  else A.out.connect(ctx.destination);
  A.an = ctx.createAnalyser(); A.an.fftSize = 2048; A.an.smoothingTimeConstant = 0.8; A.an.minDecibels = -92; A.an.maxDecibels = -16; A.out.connect(A.an);
  A.anData = new Uint8Array(A.an.frequencyBinCount);
  try { A.recDest = ctx.createMediaStreamDestination(); A.out.connect(A.recDest); } catch (e) { A.recDest = null; }
  applyMix(); applyFx();
}

function applyMix() {
  if (!ctx) return;
  const t = ctx.currentTime;
  A.drums.gain.setTargetAtTime(S.vols.drums, t, 0.02);
  A.arp.gain.setTargetAtTime(S.mutes.arp ? 0 : S.vols.arp, t, 0.02);
  A.bed.gain.setTargetAtTime(S.bed.on && !S.mutes.bed ? S.vols.bed : 0, t, 0.06);
  A.out.gain.setTargetAtTime(S.vols.master, t, 0.02);
  const sc = S.drive > 0.02 ? driveCurve(S.drive) : null;
  if (A.sat.curve !== sc && A.satCurve !== sc) { A.sat.curve = sc; A.satCurve = sc; }
}

const fxAmount = id => Math.max(fxSrc.xy[id] || 0, fxSrc.hold[id] || 0, fxSrc.fill[id] || 0);
function applyFx() {
  if (!ctx) return;
  const t = ctx.currentTime, k = 0.03, a = fxAmount;
  const sw = a('sweep');
  A.lp.frequency.setTargetAtTime(20000 * Math.pow(160 / 20000, sw), t, k);
  A.lp.Q.setTargetAtTime(0.7 + sw * 7, t, k);
  const li = a('lift');
  A.hp.frequency.setTargetAtTime(20 * Math.pow(3000 / 20, li), t, k);
  A.hp.Q.setTargetAtTime(0.7 + li * 4, t, k);
  A.riserG.gain.setTargetAtTime(li * 0.16, t, 0.08);
  A.riserF.frequency.setTargetAtTime(350 * Math.pow(24, li), t, 0.12);
  const wa = a('wash');
  A.revSend.gain.setTargetAtTime(S.space * 0.7 + wa * 1.5, t, 0.06);
  A.dry.gain.setTargetAtTime(1 - wa * 0.75, t, 0.06);
  const du = a('dub');
  A.dlySend.gain.setTargetAtTime(S.echo * 0.55 + du * 0.9, t, 0.04);
  A.fb.gain.setTargetAtTime(Math.min(0.86, 0.28 + S.echo * 0.25 + du * 0.5), t, 0.05);
  A.dly.delayTime.setTargetAtTime(60 / S.bpm * 0.75, t, 0.05);
  const cr = a('crush');
  const cc = crushCurve(cr);
  if (A.crushCurve !== cc) { A.crush.curve = cc; A.crushCurve = cc; }
  A.crushWet.gain.setTargetAtTime(cr, t, k);
  A.crushDry.gain.setTargetAtTime(1 - cr * 0.9, t, k);
  FXS.gate = a('gate');
  if (FXS.gate < 0.01) { A.gate.gain.cancelScheduledValues(t); A.gate.gain.setTargetAtTime(1, t, 0.01); }
  FXS.tape = 1 - a('tape') * 0.82;
  FXS.reverse = a('reverse') > 0.5;
  FXS.half = a('half') > 0.5;
  const ro = a('roll');
  FXS.roll = ro;
  FXS.rollLen = ro < 0.35 ? 8 : ro < 0.6 ? 4 : ro < 0.85 ? 2 : 1;
}

/* ---- voices ---- */
const toneHz = t => 280 * Math.pow(20000 / 280, t);
const padRate = (i, tape = 1) => clamp(Math.pow(2, S.meta[i].pitch / 12) * tape, 0.08, 4);
function padLength(i, { tape = 1, reverse = false } = {}) {
  const full = slots[i].buf.duration / padRate(i, tape);
  return Math.max(0.015, reverse ? full : full * S.meta[i].decay);
}
function playPad(ac, dest, i, t, vel = 1, how = {}) {
  const s = slots[i], m = S.meta[i], len = padLength(i, how);
  const src = ac.createBufferSource();
  src.buffer = how.reverse ? s.rev : s.buf;
  src.playbackRate.value = padRate(i, how.tape);
  let node = src;
  if (m.drive > 0.02) { const ws = ac.createWaveShaper(); ws.curve = driveCurve(m.drive); node.connect(ws); node = ws; }
  if (m.tone < 0.98) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = toneHz(m.tone); f.Q.value = 0.8; node.connect(f); node = f; }
  const g = ac.createGain();
  node.connect(g); g.connect(dest);
  const v = vel * (m.drive > 0.02 ? 0.8 : 1), rel = Math.min(0.03, len * 0.35);
  g.gain.setValueAtTime(v, t);
  g.gain.setValueAtTime(v, t + len - rel);
  g.gain.linearRampToValueAtTime(0, t + len);
  src.start(t);
  src.stop(t + len + 0.02);
  src.onended = () => { try { g.disconnect(); } catch (e) {} };
}
function playSlot(i, t, vel = 1) {
  if (slots[i] && S.meta[i]) playPad(ctx, A.drums, i, t, vel, FXS);
}
function synthVoice(t, end, f, amt, dest) {
  const g = ctx.createGain(); g.gain.value = amt * 0.5; g.connect(dest);
  const osc = (type, freq, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = det; o.start(t); o.stop(end); return o; };
  const gn = v => { const x = ctx.createGain(); x.gain.value = v; return x; };
  switch (S.arp.texture) {
    case 'glass': {
      const c = osc('sine', f), m = osc('sine', f * 3.5), mg = gn(0);
      mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.05), t + 0.3);
      m.connect(mg); mg.connect(c.frequency); c.connect(g);
      const o2 = osc('sine', f * 2), g2 = gn(0.22); o2.connect(g2); g2.connect(g);
      break;
    }
    case 'dust': {
      g.gain.value = amt * 0.32;
      osc('sawtooth', f, -7).connect(g); osc('sawtooth', f, 7).connect(g);
      const n = ctx.createBufferSource(); n.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(9000, f * 3); bp.Q.value = 2;
      const ng = gn(0); ng.gain.setValueAtTime(0.9, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      n.connect(bp); bp.connect(ng); ng.connect(g); n.start(t, Math.random()); n.stop(t + 0.08);
      break;
    }
    case 'tape': {
      const o = osc('square', f), lfo = osc('sine', 5.2), lg = gn(14), og = gn(0.45);
      lfo.connect(lg); lg.connect(o.detune); o.connect(og); og.connect(g);
      osc('triangle', f / 2).connect(g);
      break;
    }
    case 'air': {
      g.gain.value = amt * 0.6;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(4200, f * 3); bp.Q.value = 0.9;
      osc('sawtooth', f, -9).connect(bp); osc('sawtooth', f, 9).connect(bp); bp.connect(g);
      break;
    }
    default: osc('triangle', f).connect(g);
  }
}
function playNote(t, midi, dur, vel = 0.6) {
  const a = S.arp, f = mtof(midi) * FXS.tape;
  const out = ctx.createGain(), lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  const cut = Math.min(16000, 180 * Math.pow(90, a.tone));
  lp.frequency.setValueAtTime(Math.min(18000, cut * 3), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(90, cut), t + Math.max(0.04, dur));
  lp.Q.value = a.texture === 'dust' ? 5 : 1.2;
  lp.connect(out); out.connect(A.arp);
  const rel = a.texture === 'glass' ? 0.35 : a.texture === 'air' ? 0.25 : 0.08;
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(vel, t + 0.005);
  out.gain.setValueAtTime(vel, t + dur);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
  const end = t + dur + rel + 0.03;
  if (a.blend < 0.98) synthVoice(t, end, f, 1 - a.blend, lp);
  const s = a.slot != null ? slots[a.slot] : null;
  if (a.blend > 0.02 && s) {
    const base = s.feat.pitchHz || 261.63;
    const src = ctx.createBufferSource();
    src.buffer = s.buf;
    src.playbackRate.value = clamp(f / base, 0.06, 8);
    const sg = ctx.createGain(); sg.gain.value = a.blend * 1.1;
    src.connect(sg); sg.connect(lp);
    src.start(t); src.stop(end);
  }
  setTimeout(() => { try { out.disconnect(); } catch (e) {} }, (end - ctx.currentTime + 0.2) * 1000);
}
function playGrain(t, midi) {
  const s = S.bed.slot != null ? slots[S.bed.slot] : null;
  if (!s) return;
  const base = s.feat.pitchHz ? ftom(s.feat.pitchHz) : 60;
  const rate = clamp(Math.pow(2, (midi - base) / 12) * FXS.tape, 0.25, 4);
  const dur = 0.2 + Math.random() * 0.08;
  const span = s.buf.duration;
  const need = dur * rate;
  const off = span > need ? Math.random() * (span - need) : 0;
  const src = ctx.createBufferSource(); src.buffer = s.buf; src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.45, t + dur / 2); g.gain.linearRampToValueAtTime(0, t + dur);
  let node = src;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.4 - 0.7; src.connect(p); node = p; }
  node.connect(g); g.connect(A.bed);
  src.start(t, off); src.stop(t + dur + 0.01);
  src.onended = () => { try { g.disconnect(); } catch (e) {} };
}

/* ================= sequencer clock ================= */
const SCH = { tick:0, next:0, timer:0, grainNext:0, arpI:0, rollAnchor:null, rollTick0:0, halfAnchor:null, bar:0, step:0 };
const VQ = []; // visual events { t, type, ... }
const HEAR = { step:0, bar:0 }; // the step you can hear now (SCH runs ahead)
const HELD = new Set(); // arp notes held on the keyboard
const FILL = { armed:false, active:false };
const LOOKAHEAD = 0.12;
const tickDur = () => 60 / S.bpm / 8 / (LINK ? 1 : FXS.tape); // one 32nd. a song around it doesn't slow down with the tape
const patForBar = bar => (S.chain ? (bar % 4 === 3 ? 'B' : 'A') : S.editPat);
function degToMidi(d) {
  const sc = SCALES[S.arp.scale] || SCALES.minor, n = sc.length;
  return 48 + S.arp.root + sc[((d % n) + n) % n] + 12 * Math.floor(d / n);
}
function chordAt(bar) { return S.chords[((bar % S.chords.length) + S.chords.length) % S.chords.length] || [0, 2, 4]; }
function chordNotes(bar) {
  if (!LINK) return chordAt(bar).map(degToMidi);
  const { notes } = songChord(bar), low = Math.min(...notes);
  return notes.map(n => n - 12 * Math.floor((low - 48) / 12));
}
function currentArpNotes(bar) {
  if (HELD.size) return [...HELD].sort((x, y) => x - y);
  if (S.arp.auto) return chordNotes(bar);
  return [];
}

function startTransport() {
  if (!ctx) return;
  if (LINK) { joined = true; LINK.play(); followTransport(); return; }
  if (S.playing) return;
  ctx.resume();
  beginPlaying();
  SCH.timer = setInterval(schedule, 25);
  schedule();
}
function stopTransport() {
  if (LINK) { joined = false; followTransport(); return; }
  if (!S.playing) return;
  clearInterval(SCH.timer);
  endPlaying();
}
// in a song: play along for as long as the song runs
function followTransport() {
  if (ctx && joined && LINK.playing && !S.playing) beginPlaying();
  else if (S.playing && !(joined && LINK.playing)) endPlaying();
  updateTransportUI();
}
function beginPlaying() {
  SCH.tick = 0; SCH.arpI = 0; HEAR.step = 0; HEAR.bar = 0; SCH.rollAnchor = null; SCH.halfAnchor = null;
  SCH.next = ctx.currentTime + 0.06; SCH.grainNext = SCH.next;
  S.playing = true;
  updateTransportUI();
}
function endPlaying() {
  S.playing = false;
  VQ.length = 0;
  FILL.armed = false; FILL.active = false; fxSrc.fill = {}; applyFx();
  if (A.gate) { A.gate.gain.cancelScheduledValues(ctx.currentTime); A.gate.gain.setValueAtTime(1, ctx.currentTime); }
  updateTransportUI();
}
function schedule() {
  if (!S.playing) return;
  // after the tab was in the background, skip the missed steps instead of playing them all at once
  while (SCH.next < ctx.currentTime) { SCH.next += tickDur(); SCH.tick++; }
  while (SCH.next < ctx.currentTime + LOOKAHEAD) {
    scheduleTick(SCH.tick, SCH.next);
    SCH.next += tickDur();
    SCH.tick++;
  }
  scheduleBed(ctx.currentTime + LOOKAHEAD);
}
// the song says which stretch of time to fill
function fillTick({ from, to, bars }) {
  // the first stretch comes before the DAW says that it plays
  if (!S.playing) followTransport();
  if (!S.playing) return;
  for (const { start, dur, cycle } of bars) for (let k = 0; k < 32; k++) {
    const t = start + k * dur / 32;
    if (t >= from && t < to && t > ctx.currentTime) scheduleTick(cycle * 32 + k, t);
  }
  scheduleBed(to);
  processVQ(); // put aside, the plugin has no picture that would do this
}
function scheduleBed(to) {
  if (!S.bed.on || S.mutes.bed) return;
  if (SCH.grainNext < ctx.currentTime) SCH.grainNext = ctx.currentTime + 0.01;
  while (SCH.grainNext < to) {
    playGrain(SCH.grainNext, bedNote());
    SCH.grainNext += 0.055 + Math.random() * 0.035;
  }
}
function bedNote() {
  if (HELD.size) return Math.min(...HELD) - 12;
  const ch = chordNotes(SCH.bar);
  return (Math.random() < 0.7 ? ch[0] : ch[Math.min(2, ch.length - 1)]) - 12;
}
function findRollAnchor(step) {
  for (let back = 0; back < 16; back++) {
    const s = step - back;
    if (s < 0) break;
    const P = S.patterns[patForBar(Math.floor(s / 16))];
    if (TRACKS.some(t => P[t][s % 16] > 0 && !S.mutes[t])) return s;
  }
  return step;
}
function playDrumStep(gStep, ts, velScale = 1) {
  const bar = Math.floor(gStep / 16), sib = gStep % 16, P = S.patterns[patForBar(bar)];
  for (const tr of TRACKS) {
    if (S.mutes[tr]) continue;
    const v = P[tr][sib];
    if (!v) continue;
    const i = S.kit[tr];
    if (!slots[i]) continue;
    if (!inSong) playSlot(i, ts, v * velScale); // otherwise the song plays it
    VQ.push({ t:ts, type:'hit', slot:i, track:tr });
  }
}
function scheduleTick(tick, t) {
  const td = tickDur();
  const step = tick >> 1, bar = Math.floor(step / 16), sib = step % 16;
  const even = (tick & 1) === 0;
  const swingOff = even && (sib & 1) ? S.swing * td : 0;
  const ts = t + swingOff;
  if (even) {
    SCH.bar = bar; SCH.step = sib;
    VQ.push({ t:ts, type:'step', step:sib, bar });
    if (FXS.gate > 0.01) { A.gate.gain.setValueAtTime(1, ts); A.gate.gain.setValueAtTime(1 - FXS.gate * 0.92, ts + td); }
    if (sib === 12 && FILL.armed) {
      FILL.armed = false; FILL.active = true;
      const ids = pickN(FX_IDS.filter(x => x !== 'half'), 2);
      for (let k = 0; k < 4; k++) VQ.push({ t:ts + k * td * 2, type:'fx', fn:() => { for (const id of ids) fxSrc.fill[id] = (k + 1) / 4; applyFx(); refreshLiveFx(); } });
      VQ.push({ t:ts, type:'fx', fn:() => status('fill: ' + ids.map(i => FX_NAME[i]).join(' + '), 1800) });
    } else if (sib === 0 && FILL.active) {
      FILL.active = false;
      VQ.push({ t:ts, type:'fx', fn:() => { fxSrc.fill = {}; applyFx(); refreshLiveFx(); updateLiveKeys(); } });
    }
  }
  // drums
  if (FXS.roll > 0.08) {
    if (SCH.rollAnchor == null) { SCH.rollAnchor = findRollAnchor(step); SCH.rollTick0 = tick; }
    const L = FXS.rollLen, rel = tick - SCH.rollTick0;
    if (rel % L === 0) playDrumStep(SCH.rollAnchor, t, 0.7 + 0.3 * ((Math.floor(rel / L) % 4) / 3));
  } else {
    SCH.rollAnchor = null;
    if (even) {
      if (FXS.half) {
        if (SCH.halfAnchor == null) SCH.halfAnchor = step;
        const rel = step - SCH.halfAnchor;
        if ((rel & 1) === 0) playDrumStep(SCH.halfAnchor + (rel >> 1), ts);
      } else {
        SCH.halfAnchor = null;
        playDrumStep(step, ts);
      }
    }
  }
  // arp
  const rt = RATES[S.arp.rate] || 2;
  if (tick % rt === 0) arpTick(t + (rt === 2 ? swingOff : 0), rt, bar);
}
function arpTick(t, rt, bar) {
  if (S.mutes.arp) return;
  const notes = currentArpNotes(bar);
  if (!notes.length) return;
  const a = S.arp, dur = Math.max(0.03, rt * tickDur() * (0.25 + a.gate * 1.5));
  const seq = [];
  for (let o = 0; o < a.octaves; o++) for (const n of notes) seq.push(n + 12 * o);
  seq.sort((x, y) => x - y);
  const i = SCH.arpI++, L = seq.length;
  let midi;
  switch (a.pattern) {
    case 'down': midi = seq[L - 1 - (i % L)]; break;
    case 'updown': { const P = L > 1 ? L * 2 - 2 : 1, k = i % P; midi = seq[k < L ? k : P - k]; break; }
    case 'random': midi = seq[Math.floor(Math.random() * L)]; break;
    case 'converge': { const k = i % L, h = k >> 1; midi = k & 1 ? seq[L - 1 - h] : seq[h]; break; }
    case 'strum':
      if (i % 4 === 0) seq.forEach((n, j) => { playNote(t + j * 0.018, n, dur * 3, 0.42); VQ.push({ t:t + j * 0.018, type:'note', midi:n }); });
      return;
    default: midi = seq[i % L];
  }
  playNote(t, midi, dur, 0.52 + (i % 4 === 0 ? 0.12 : 0));
  VQ.push({ t, type:'note', midi });
}

/* ================= UI ================= */
const surface = $('#surface'), knobsEl = $('#knobs'), modesEl = $('#modes');
const roL = $('#roL'), roR = $('#roR'), roB = $('#roB');
let R = {}; // live refs for the current surface
let statusMsg = '', statusUntil = 0;
function status(msg, ms = 2600) { statusMsg = msg; statusUntil = performance.now() + ms; roB.textContent = msg; }

/* ---- knobs ---- */
const knobEls = [];
let knobDefs = [];
for (let i = 0; i < 4; i++) {
  const k = el('div', 'knob');
  k.setAttribute('role', 'slider');
  k.tabIndex = 0;
  const cap = el('div', 'knob-cap');
  const lab = el('div', 'knob-label');
  k.append(cap, lab);
  knobsEl.append(k);
  knobEls.push(k);
  let y0 = 0, x0 = 0, v0 = 0, active = false;
  k.addEventListener('pointerdown', e => {
    const d = knobDefs[i]; if (!d || d.off) return;
    e.preventDefault(); k.setPointerCapture(e.pointerId);
    active = true; y0 = e.clientY; x0 = e.clientX; v0 = d.get();
    status(d.l + ' ' + d.txt(), 1500);
  });
  k.addEventListener('pointermove', e => {
    if (!active) return;
    const d = knobDefs[i];
    const n = clamp(v0 + (y0 - e.clientY) / 170 + (e.clientX - x0) / 340, 0, 1);
    d.set(n); onKnob(i);
  });
  const end = () => { if (!active) return; active = false; const d = knobDefs[i]; if (d && d.end) d.end(); save(); };
  k.addEventListener('pointerup', end); k.addEventListener('pointercancel', end);
  k.addEventListener('keydown', e => {
    const d = knobDefs[i]; if (!d || d.off) return;
    const dir = { ArrowUp:1, ArrowRight:1, ArrowDown:-1, ArrowLeft:-1 }[e.key];
    if (!dir) return;
    e.preventDefault(); d.set(clamp(d.get() + dir * 0.02, 0, 1)); onKnob(i); save();
  });
}
function onKnob(i) {
  const d = knobDefs[i];
  renderKnob(i);
  status(d.l + ' ' + d.txt(), 1500);
  applyMix(); applyFx();
  if (d.after) d.after();
}
function renderKnob(i) {
  const d = knobDefs[i], k = knobEls[i];
  if (!d) { k.hidden = true; return; }
  k.hidden = false;
  k.classList.toggle('off', !!d.off);
  k.style.setProperty('--at', clamp(d.get(), 0, 1).toFixed(3));
  k.lastChild.textContent = d.l;
  k.setAttribute('aria-label', d.l);
  k.setAttribute('aria-valuetext', d.txt());
}
const gapMs = () => 30 + S.rec.gap * 370;
const maxLen = () => 0.15 + S.rec.len * 1.85;
const KNOBS = {
  collect: () => [
    { l:'sens', get:() => S.rec.sens, set:n => S.rec.sens = n, txt:() => pct(S.rec.sens) },
    { l:'gap', get:() => S.rec.gap, set:n => S.rec.gap = n, txt:() => Math.round(gapMs()) + ' ms' },
    { l:'length', get:() => S.rec.len, set:n => S.rec.len = n, txt:() => maxLen().toFixed(2) + ' s' },
    { l:'start pad', get:() => S.rec.start / 15, set:n => S.rec.start = Math.round(n * 15), txt:() => 'pad ' + (S.rec.start + 1), after:() => renderSlotMap() },
  ],
  kit: () => {
    const i = S.sel, m = S.meta[i], off = !m || !slots[i];
    const mm = m || { pitch:0, decay:1, tone:1, drive:0 };
    const end = () => { if (!off && ctx) playSlot(i, ctx.currentTime + 0.005); };
    return [
      { l:'pitch', off, end, get:() => (mm.pitch + 12) / 24, set:n => { mm.pitch = Math.round(n * 24 - 12); }, txt:() => (mm.pitch > 0 ? '+' : '') + mm.pitch + ' st' },
      { l:'decay', off, end, get:() => (mm.decay - 0.05) / 0.95, set:n => mm.decay = 0.05 + n * 0.95, txt:() => pct(mm.decay) },
      { l:'tone', off, end, get:() => mm.tone, set:n => mm.tone = n, txt:() => mm.tone > 0.97 ? 'open' : Math.round(toneHz(mm.tone)) + ' hz' },
      { l:'drive', off, end, get:() => mm.drive, set:n => mm.drive = n, txt:() => pct(mm.drive) },
    ];
  },
  seq: () => [
    { l:'tempo', off:!!LINK, get:() => (S.bpm - 60) / 130, set:n => S.bpm = Math.round(60 + n * 130), txt:() => S.bpm + ' bpm', after:updateTempo },
    { l:'swing', off:!!LINK, get:() => S.swing / 0.6, set:n => S.swing = n * 0.6, txt:() => pct(S.swing / 0.6) },
    { l:'drums', get:() => S.vols.drums, set:n => S.vols.drums = n, txt:() => pct(S.vols.drums) },
    { l:'density', get:() => S.density, set:n => S.density = n, txt:() => pct(S.density) },
  ],
  arp: () => [
    { l:'gate', get:() => (S.arp.gate - 0.1) / 0.9, set:n => S.arp.gate = 0.1 + n * 0.9, txt:() => pct(S.arp.gate) },
    { l:'synth / pad', get:() => S.arp.blend, set:n => S.arp.blend = n, txt:() => S.arp.blend < 0.05 ? 'synth only' : S.arp.blend > 0.95 ? 'pad only' : pct(S.arp.blend) + ' pad' },
    { l:'tone', get:() => S.arp.tone, set:n => S.arp.tone = n, txt:() => pct(S.arp.tone) },
    { l:'bed', get:() => S.vols.bed, set:n => S.vols.bed = n, txt:() => pct(S.vols.bed) },
  ],
  live: () => [
    { l:'space', get:() => S.space, set:n => S.space = n, txt:() => pct(S.space) },
    { l:'echo', get:() => S.echo, set:n => S.echo = n, txt:() => pct(S.echo) },
    { l:'drive', get:() => S.drive, set:n => S.drive = n, txt:() => pct(S.drive) },
    { l:'volume', get:() => S.vols.master, set:n => S.vols.master = n, txt:() => pct(S.vols.master) },
  ],
  claude: () => [
    { l:'energy', get:() => S.build.energy, set:n => S.build.energy = n, txt:() => pct(S.build.energy) },
    { l:'weird', get:() => S.build.weird, set:n => S.build.weird = n, txt:() => pct(S.build.weird) },
    { l:'tempo', off:!!LINK, get:() => S.build.bpm ? (S.build.bpm - 60) / 130 : 0, set:n => S.build.bpm = n < 0.03 ? 0 : Math.round(60 + n * 130), txt:() => S.build.bpm ? S.build.bpm + ' bpm' : 'claude picks' },
    { l:'arp', get:() => S.vols.arp, set:n => S.vols.arp = n, txt:() => pct(S.vols.arp) },
  ],
};
function bindKnobs() { knobDefs = KNOBS[S.mode](); knobDefs.forEach((_, i) => renderKnob(i)); }

/* ---- mode keys ---- */
const modeBtns = MODES.map(m => {
  const b = el('button', 'mode');
  b.dataset.m = m;
  b.append(el('span', 'led'), el('span', null, MODE_NAMES[m] || m));
  b.addEventListener('click', () => setMode(m));
  modesEl.append(b);
  return b;
});
function setMode(m) {
  if (S.mode === 'collect' && m !== 'collect') micClose();
  S.mode = m;
  modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
  renderSurface(); bindKnobs(); statusUntil = 0; updateReadout(); save();
}

/* ---- top bar ---- */
const songBtn = $('#songBtn');
songBtn.addEventListener('click', () => {
  if (!ctx) return;
  if (!inSong && !filledCount()) { status('record or load some pads first'); return; }
  setInSong(!inSong);
  sendDrums();
  status(inSong ? 'the drums are in your song. edits go along.' : 'the drums are out of the song', 3500);
});
const playBtn = $('#playBtn');
const toggleTransport = () => { if (ctx) (LINK ? joined : S.playing) ? stopTransport() : startTransport(); };
playBtn.addEventListener('click', toggleTransport);
$('#tempoBtn').addEventListener('click', () => setMode('seq'));
function updateTransportUI() {
  const on = LINK ? joined : !!S.playing;
  playBtn.classList.toggle('on', on);
  playBtn.setAttribute('aria-label', on ? 'Stop' : 'Play');
  $('#playIcon').innerHTML = on ? '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/>' : '<path d="M3 1.5v13l11-6.5z"/>';
}
function updateTempo() { $('#tempoVal').textContent = Math.round(S.bpm); applyFx(); }
document.addEventListener('keydown', e => {
  if (e.code === 'Space' && e.target === document.body && ctx) { e.preventDefault(); toggleTransport(); }
});

/* ---- readout ---- */
function modeHint() {
  switch (S.mode) {
    case 'collect': return MIC.on ? (MIC.latched ? 'recording. tap to stop.' : 'recording. let go to stop.') : 'hold the big key to record';
    case 'kit': return slots[S.sel] ? 'tap to play. knobs shape it.' : 'empty. record in collect.';
    case 'seq': return 'tap steps. twice = soft hit.';
    case 'arp': return S.arp.auto ? 'auto chords. hold notes to steer.' : 'hold notes to arpeggiate them';
    case 'live': return 'drag the pad to blend transitions';
    case 'claude': return BUILD.busy ? 'claude is writing your track' : 'pick a vibe, then build';
  }
  return '';
}
function chordLabel() {
  return NOTE_NAMES[LINK ? songChord(HEAR.bar).bass : ((chordNotes(HEAR.bar)[0] % 12) + 12) % 12];
}
function updateReadout() {
  let l = '';
  switch (S.mode) {
    case 'collect': l = `collect  ${filledCount()} of 16 pads`; break;
    case 'kit': { const m = S.meta[S.sel]; l = `pad ${S.sel + 1}  ${m && slots[S.sel] ? m.name : 'empty'}`; break; }
    case 'seq': l = `pattern ${S.editPat.toLowerCase()}${S.chain ? '  chain' : ''}`; break;
    case 'arp': R.lastChord = chordLabel(); l = `${NOTE_NAMES[S.arp.root]} ${scaleName()}  chord ${R.lastChord}`; break;
    case 'live': {
      const act = FX_IDS.filter(id => fxAmount(id) > 0.05);
      l = act.length ? act.map(id => FX_NAME[id]).join(' + ') : 'live';
      break;
    }
    case 'claude': l = S.trackName || 'claude'; break;
  }
  roL.textContent = l;
  if (performance.now() > statusUntil) roB.textContent = modeHint();
}
function updatePosition() {
  const txt = S.playing ? `${patForBar(HEAR.bar).toLowerCase()} ${(HEAR.bar % 4) + 1}.${Math.floor(HEAR.step / 4) + 1}` : 'stopped';
  if (roR.textContent !== txt) roR.textContent = txt;
}

/* ---- surfaces ---- */
function renderSurface() {
  surface.replaceChildren();
  R = {};
  ({ collect:renderCollect, kit:renderKit, seq:renderSeq, arp:renderArp, live:renderLive, claude:renderClaude })[S.mode]();
}
function keyBtn(label, cls = 'key', onClick) {
  const b = el('button', cls, label);
  if (onClick) b.addEventListener('click', onClick);
  return b;
}
function togBtn(label, pressed, onClick) {
  const b = keyBtn(label, 'key tog', onClick);
  b.setAttribute('aria-pressed', String(!!pressed));
  return b;
}
function wavePath(peaks) {
  const n = peaks.length, w = 100 / n;
  let d = '';
  for (let k = 0; k < n; k++) {
    const h = Math.max(1, peaks[k] * 18);
    d += `M${(k * w + w * 0.2).toFixed(2)} ${(9 - h / 2).toFixed(2)}h${(w * 0.6).toFixed(2)}v${h.toFixed(2)}h${(-w * 0.6).toFixed(2)}z`;
  }
  return d;
}

/* collect */
function renderCollect() {
  const big = el('button', 'bigrec');
  big.setAttribute('aria-label', 'Record');
  big.append(el('span', 'rec-led'), el('b', null, 'hold to record'), el('small', null, 'or tap once to keep recording'));
  let pressT = 0;
  // when the mic is blocked, the key opens the camera instead (iOS only allows that from a click)
  big.addEventListener('click', () => { if (MIC.blocked && ctx) $('#camIn').click(); });
  big.addEventListener('pointerdown', e => {
    if (!ctx || MIC.blocked) return;
    e.preventDefault();
    try { big.setPointerCapture(e.pointerId); } catch (_) {}
    if (MIC.on && MIC.latched) { MIC.latched = false; recEnd(); pressT = 0; return; }
    if (MIC.starting && MIC.latched) { MIC.latched = false; MIC.stopReq = true; pressT = 0; return; }
    pressT = performance.now();
    MIC.latched = false; MIC.stopReq = false;
    recBegin();
  });
  const release = () => {
    if (!pressT) return;
    const held = performance.now() - pressT;
    pressT = 0;
    if (held < 280) { MIC.latched = true; updateRecUI(); }
    else { MIC.stopReq = true; if (MIC.on) recEnd(); }
  };
  big.addEventListener('pointerup', release);
  big.addEventListener('pointercancel', release);
  big.addEventListener('contextmenu', e => e.preventDefault());
  R.big = big;
  const row = el('div', 'row c4');
  row.append(
    keyBtn('import', 'key', () => $('#fileIn').click()),
    keyBtn('demo kit', 'key', () => { for (let i = 0; i < DEMO.length; i++) loadDemo(i); S.rec.start = DEMO.length % NSLOT; save(); renderSlotMap(); updateReadout(); status('demo kit on pads 1 to 12'); }),
  );
  const clr = keyBtn('clear pads', 'key');
  let armT = 0;
  clr.addEventListener('click', () => {
    if (performance.now() - armT > 2500) { armT = performance.now(); clr.textContent = 'tap again'; setTimeout(() => { clr.textContent = 'clear pads'; }, 2500); return; }
    for (let i = 0; i < NSLOT; i++) { slots[i] = null; S.meta[i] = null; DB.del(i); }
    S.rec.start = 0; armT = 0; clr.textContent = 'clear pads';
    save(); renderSlotMap(); updateReadout(); status('pads cleared. record something.');
  });
  row.append(clr, keyBtn('camera', 'key', () => $('#camIn').click()));
  const map = el('div', 'slotmap'); R.map = map;
  const hint = el('p', 'hint', 'record keys, doors, bottles, footsteps. every hit becomes its own pad, starting at the ringed slot.');
  surface.append(big, row, map, hint);
  renderSlotMap(); updateRecUI();
}
function renderSlotMap() {
  if (!R.map) return;
  R.map.replaceChildren(...slots.map((s, i) => {
    const c = el('i', s ? (S.meta[i] && S.meta[i].src !== 'user' ? 'demo' : 'user') : '');
    if (i === S.rec.start) c.classList.add('next');
    return c;
  }));
}
function updateRecUI() {
  if (R.big) {
    const wait = MIC.starting && !MIC.on, cam = MIC.blocked && !MIC.on;
    R.big.classList.toggle('live', MIC.on);
    R.big.classList.toggle('wait', wait);
    R.big.classList.toggle('cam', cam);
    R.big.querySelector('b').textContent = MIC.on ? (MIC.latched ? 'tap to stop' : 'recording')
      : wait ? 'asking for the mic\u2026' : cam ? 'record with camera' : 'hold to record';
    R.big.querySelector('small').textContent = MIC.on ? 'every hit becomes a pad'
      : wait ? 'tap allow if your phone asks' : cam ? 'this app blocks the mic. your camera records the sound instead.' : 'or tap once to keep recording';
  }
  updateReadout();
}

/* kit */
function renderKit() {
  const grid = el('div', 'pads');
  R.pads = [];
  for (let i = 0; i < NSLOT; i++) {
    const p = el('button', 'pad');
    p.dataset.i = i;
    grid.append(p);
    R.pads.push(p);
    p.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!ctx) return;
      if (slots[i]) { playSlot(i, ctx.currentTime + 0.003); flash(p); }
      if (S.sel !== i) { S.sel = i; refreshPads(); bindKnobs(); updateRoles(); updateReadout(); save(); }
    });
  }
  const roles = el('div', 'row c6 roles');
  R.roles = {};
  for (const r of [...TRACKS, 'arp', 'bed']) {
    const b = el('button', 'key');
    const dot = el('i'); dot.style.background = ROLE_COLOR[r];
    b.append(dot, el('span', null, r));
    b.addEventListener('click', () => assignRole(r));
    roles.append(b);
    R.roles[r] = b;
  }
  surface.append(grid, roles);
  refreshPads(); updateRoles();
}
function rolesOf(i) {
  const out = TRACKS.filter(t => S.kit[t] === i);
  if (S.arp.slot === i) out.push('arp');
  if (S.bed.slot === i) out.push('bed');
  return out;
}
function refreshPads() {
  if (!R.pads) return;
  R.pads.forEach((p, i) => {
    const s = slots[i], m = S.meta[i];
    p.classList.toggle('sel', i === S.sel);
    p.classList.toggle('empty', !s);
    p.replaceChildren();
    p.append(el('span', 'pad-n', String(i + 1).padStart(2, '0')));
    if (s) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 18'); svg.setAttribute('preserveAspectRatio', 'none');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', wavePath(s.peaks));
      svg.append(path); p.append(svg);
    }
    p.append(el('span', 'pad-name', s && m ? m.name : 'empty'));
    const dots = el('span', 'dots');
    for (const r of rolesOf(i)) { const d = el('i'); d.style.background = ROLE_COLOR[r]; dots.append(d); }
    p.append(dots);
    p.setAttribute('aria-label', `pad ${i + 1} ${s && m ? m.name : 'empty'}`);
  });
}
function updateRoles() {
  if (!R.roles) return;
  const mine = rolesOf(S.sel), has = !!slots[S.sel];
  for (const [r, b] of Object.entries(R.roles)) {
    b.disabled = !has;
    b.classList.toggle('down', mine.includes(r));
  }
}
function assignRole(r) {
  const i = S.sel;
  if (!slots[i]) return;
  if (TRACKS.includes(r)) S.kit[r] = i;
  else if (r === 'arp') S.arp.slot = S.arp.slot === i ? null : i;
  else if (r === 'bed') S.bed.slot = S.bed.slot === i ? null : i;
  status(`pad ${i + 1} ${r === 'arp' || r === 'bed' ? (rolesOf(i).includes(r) ? 'now feeds the ' + r : 'removed from the ' + r) : 'is now the ' + r}`);
  refreshPads(); updateRoles(); save();
}
function flash(node, ms = 110) { node.classList.add('hit'); clearTimeout(node._ft); node._ft = setTimeout(() => node.classList.remove('hit'), ms); }

/* seq */
function renderSeq() {
  const top = el('div', 'row c5');
  R.pA = togBtn('a', S.editPat === 'A', () => { S.editPat = 'A'; refreshSeq(); });
  R.pB = togBtn('b', S.editPat === 'B', () => { S.editPat = 'B'; refreshSeq(); });
  R.chain = togBtn('chain', S.chain, () => { S.chain = !S.chain; refreshSeq(); });
  top.append(R.pA, R.pB, R.chain,
    keyBtn('dice', 'key', () => { diceEditPattern(); refreshSeq(); status('new pattern ' + S.editPat.toLowerCase()); }),
    keyBtn('clear', 'key', () => { for (const t of TRACKS) S.patterns[S.editPat][t].fill(0); refreshSeq(); status('pattern ' + S.editPat.toLowerCase() + ' cleared'); }));
  const grid = el('div', 'seq-grid');
  R.cells = {}; R.trk = {};
  for (const t of TRACKS) {
    const lab = el('button', 'trk');
    lab.style.setProperty('--tc', ROLE_COLOR[t]);
    const dot = el('i'); dot.style.background = ROLE_COLOR[t];
    lab.append(dot, el('span', null, t));
    lab.addEventListener('pointerdown', e => { e.preventDefault(); if (ctx && slots[S.kit[t]]) playSlot(S.kit[t], ctx.currentTime + 0.003); });
    grid.append(lab);
    R.trk[t] = lab;
    R.cells[t] = [];
    for (let s = 0; s < 16; s++) {
      const c = el('button', 'cell' + (s % 4 === 0 ? ' b' : '') + (s && s % 4 === 0 ? ' g' : ''));
      c.style.setProperty('--tc', ROLE_COLOR[t]);
      c.setAttribute('aria-label', `${t} step ${s + 1}`);
      c.addEventListener('click', () => {
        const p = S.patterns[S.editPat][t];
        p[s] = p[s] === 0 ? 1 : p[s] >= 0.8 ? 0.55 : 0;
        if (p[s] && ctx && slots[S.kit[t]] && !S.playing) playSlot(S.kit[t], ctx.currentTime + 0.003, p[s]);
        refreshSeq(); save();
      });
      grid.append(c);
      R.cells[t].push(c);
    }
  }
  surface.append(top, grid);
  refreshSeq();
}
function refreshSeq() {
  if (!R.cells) return;
  R.pA.setAttribute('aria-pressed', String(S.editPat === 'A'));
  R.pB.setAttribute('aria-pressed', String(S.editPat === 'B'));
  R.chain.setAttribute('aria-pressed', String(S.chain));
  const P = S.patterns[S.editPat];
  for (const t of TRACKS) R.cells[t].forEach((c, s) => {
    const v = P[t][s];
    c.classList.toggle('on', v >= 0.8);
    c.classList.toggle('soft', v > 0 && v < 0.8);
  });
  updateReadout(); save();
}
function diceEditPattern() {
  const vk = VIBE_T[S.build.vibe] ? S.build.vibe : pick(Object.keys(VIBE_T));
  const V = VIBE_T[vk];
  const P = S.patterns[S.editPat];
  for (const t of TRACKS) {
    let p = parsePat(pick(V[t]));
    p = p.map(v => (v === 0 && Math.random() < (S.density - 0.5) * (t === 'hat' ? 0.5 : 0.2)) ? 0.55 : (v > 0 && Math.random() < (0.5 - S.density) * 0.5 && t !== 'kick' ? 0 : v));
    P[t] = p;
  }
}

/* arp */
function renderArp() {
  const sels = el('div', 'row c3');
  const mk = (label, get, cycle, fixed = false) => {
    const b = el('button', 'key sel-key');
    b.disabled = fixed;
    const sm = el('small', null, label), bv = el('b', null, get());
    b.append(sm, bv);
    b.addEventListener('click', () => { cycle(); bv.textContent = get(); updateReadout(); refreshKbd(); save(); });
    return b;
  };
  const cyc = (arr, cur) => arr[(arr.indexOf(cur) + 1) % arr.length];
  sels.append(
    mk('key', () => NOTE_NAMES[S.arp.root], () => { S.arp.root = (S.arp.root + 1) % 12; HELD.clear(); }, !!LINK),
    mk('scale', scaleName, () => { S.arp.scale = cyc(SCALE_NAMES, S.arp.scale); HELD.clear(); }, !!LINK),
    mk('pattern', () => S.arp.pattern, () => { S.arp.pattern = cyc(ARP_PATTERNS, S.arp.pattern); }),
    mk('rate', () => S.arp.rate, () => { S.arp.rate = cyc(RATE_NAMES, S.arp.rate); }),
    mk('octaves', () => String(S.arp.octaves), () => { S.arp.octaves = S.arp.octaves % 3 + 1; }),
    mk('texture', () => S.arp.texture, () => { S.arp.texture = cyc(TEXTURES, S.arp.texture); }),
  );
  const togs = el('div', 'row c3');
  R.auto = togBtn('auto chords', S.arp.auto, () => { S.arp.auto = !S.arp.auto; R.auto.setAttribute('aria-pressed', String(S.arp.auto)); updateReadout(); save(); });
  R.latch = togBtn('latch', S.arp.latch, () => { S.arp.latch = !S.arp.latch; if (!S.arp.latch) HELD.clear(); R.latch.setAttribute('aria-pressed', String(S.arp.latch)); refreshKbd(); save(); });
  R.bedT = togBtn('bed', S.bed.on, () => { S.bed.on = !S.bed.on; R.bedT.setAttribute('aria-pressed', String(S.bed.on)); applyMix(); save(); });
  togs.append(R.auto, R.latch, R.bedT);
  const kbd = el('div', 'kbd');
  R.notes = [];
  const order = [8, 9, 10, 11, 12, 13, 14, 15, 0, 1, 2, 3, 4, 5, 6, 7];
  for (const deg of order) {
    const b = el('button', 'note');
    b.dataset.deg = deg;
    kbd.append(b);
    R.notes[deg] = b;
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!ctx) return;
      const midi = degToMidi(deg);
      if (S.arp.latch) { HELD.has(midi) ? HELD.delete(midi) : HELD.add(midi); }
      else { HELD.add(midi); try { b.setPointerCapture(e.pointerId); } catch (_) {} b.classList.add('down'); }
      if (!S.playing) { playNote(ctx.currentTime + 0.005, midi, 0.35, 0.6); }
      refreshKbd();
    });
    const up = () => { if (S.arp.latch) return; HELD.delete(degToMidi(deg)); b.classList.remove('down'); refreshKbd(); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  }
  surface.append(sels, togs, kbd);
  refreshKbd();
}
function refreshKbd() {
  if (!R.notes) return;
  R.notes.forEach((b, deg) => {
    const midi = degToMidi(deg);
    b.textContent = noteName(midi).toLowerCase();
    const sc = SCALES[S.arp.scale];
    b.classList.toggle('root', deg % sc.length === 0);
    b.classList.toggle('held', S.arp.latch && HELD.has(midi));
  });
}

/* live */
function renderLive() {
  const xy = el('div', 'xy ticks');
  xy.setAttribute('aria-label', 'Transition blend pad');
  R.corners = ['tl', 'tr', 'bl', 'br'].map((c, k) => { const s = el('span', 'corner ' + c, FX_NAME[S.corners[k]]); xy.append(s); return s; });
  const puck = el('div', 'puck'); xy.append(puck); R.puck = puck; R.xy = xy;
  const pos = e => { const r = xy.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
  xy.addEventListener('pointerdown', e => {
    e.preventDefault(); if (!ctx) return;
    xy.setPointerCapture(e.pointerId); XY.touch = true; setXY(...pos(e));
  });
  xy.addEventListener('pointermove', e => { if (XY.touch) setXY(...pos(e)); });
  const up = () => { if (!XY.touch) return; XY.touch = false; if (!DRIFT.on) releaseXY(); };
  xy.addEventListener('pointerup', up); xy.addEventListener('pointercancel', up);

  const ctl = el('div', 'row ' + (downloadsApi ? 'c5' : 'c4'));
  R.dice = keyBtn('dice', 'key', () => {
    S.corners = pickN(FX_IDS, 4);
    R.corners.forEach((c, k) => { c.textContent = FX_NAME[S.corners[k]]; });
    if (XY.touch || DRIFT.on) setXY(XY.x, XY.y, DRIFT.on && !XY.touch ? 0.8 : 1);
    status('corners: ' + S.corners.map(i => FX_NAME[i]).join(', ')); save();
  });
  R.drift = togBtn('drift', DRIFT.on, () => { DRIFT.on = !DRIFT.on; if (!DRIFT.on && !XY.touch) releaseXY(); updateLiveKeys(); });
  R.fill = togBtn('fill', FILL.armed, () => { if (!S.playing) { status('press play first'); return; } FILL.armed = !FILL.armed; updateLiveKeys(); if (FILL.armed) status('fill lands on the last beat of this bar'); });
  R.pat = keyBtn('', 'key', () => {
    if (S.chain) { S.chain = false; S.editPat = 'A'; } else if (S.editPat === 'A') S.editPat = 'B'; else S.chain = true;
    updateLiveKeys(); save();
  });
  ctl.append(R.dice, R.drift, R.fill, R.pat);
  if (downloadsApi) { R.take = togBtn('rec take', !!TAKE.rec, toggleTake); ctl.append(R.take); }

  const mutes = el('div', 'row c6 mutes');
  R.mutes = {};
  for (const m of [...TRACKS, 'arp', 'bed']) {
    const b = el('button', 'key');
    const dot = el('i'); dot.style.background = ROLE_COLOR[m];
    b.append(dot, el('span', null, m));
    b.setAttribute('aria-pressed', String(S.mutes[m]));
    b.setAttribute('aria-label', 'mute ' + m);
    b.addEventListener('click', () => { S.mutes[m] = !S.mutes[m]; b.setAttribute('aria-pressed', String(S.mutes[m])); applyMix(); save(); });
    mutes.append(b); R.mutes[m] = b;
  }
  const holds = el('div', 'row c5 holds');
  R.holds = {};
  for (const f of FX) {
    const b = el('button', 'key', f.name);
    b.style.touchAction = 'none';
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (!ctx) return; try { b.setPointerCapture(e.pointerId); } catch (_) {} fxSrc.hold[f.id] = 1; b.classList.add('down'); applyFx(); refreshLiveFx(); });
    const up = () => { delete fxSrc.hold[f.id]; b.classList.remove('down'); applyFx(); refreshLiveFx(); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    holds.append(b); R.holds[f.id] = b;
  }
  surface.append(xy, ctl, mutes, holds);
  updateLiveKeys(); placePuck();
}
const XY = { touch:false, x:0.5, y:0.5 };
const DRIFT = { on:false, ph:[Math.random() * 6, Math.random() * 6, Math.random() * 6, Math.random() * 6] };
function setXY(x, y, scale = 1) {
  XY.x = x; XY.y = y;
  const w = [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y];
  fxSrc.xy = {};
  w.forEach((wi, k) => { const id = S.corners[k]; fxSrc.xy[id] = Math.max(fxSrc.xy[id] || 0, clamp((wi - 0.1) / 0.9 * 1.4, 0, 1) * scale); });
  applyFx(); placePuck(); refreshLiveFx();
}
function releaseXY() { fxSrc.xy = {}; XY.x = 0.5; XY.y = 0.5; applyFx(); placePuck(); refreshLiveFx(); }
function placePuck() {
  if (!R.puck) return;
  const engaged = XY.touch || DRIFT.on;
  R.puck.style.left = (XY.x * 100) + '%';
  R.puck.style.top = (XY.y * 100) + '%';
  R.puck.classList.toggle('on', XY.touch);
  R.puck.classList.toggle('drift', DRIFT.on && !XY.touch);
  if (!engaged) { R.puck.style.left = '50%'; R.puck.style.top = '50%'; }
}
function refreshLiveFx() {
  if (R.corners) R.corners.forEach((c, k) => c.classList.toggle('act', fxAmount(S.corners[k]) > 0.3));
  if (S.mode === 'live') updateReadout();
}
function updateLiveKeys() {
  if (!R.drift) return;
  R.drift.setAttribute('aria-pressed', String(DRIFT.on));
  R.fill.setAttribute('aria-pressed', String(FILL.armed));
  R.pat.textContent = S.chain ? 'chain' : 'pattern ' + S.editPat.toLowerCase();
  if (R.take) { R.take.setAttribute('aria-pressed', String(!!TAKE.rec)); R.take.textContent = TAKE.rec ? 'stop take' : 'rec take'; }
  placePuck();
}

/* claude */
const BUILD = { busy:false, ctl:null };
function renderClaude() {
  const chips = el('div', 'chips');
  R.chips = VIBES.map(v => {
    const c = el('button', 'chip', v);
    c.setAttribute('aria-pressed', String(S.build.vibe === v));
    c.addEventListener('click', () => { S.build.vibe = v; R.chips.forEach(x => x.setAttribute('aria-pressed', String(x.textContent === v))); save(); });
    chips.append(c);
    return c;
  });
  const field = el('input', 'field');
  field.type = 'text'; field.maxLength = 160; field.value = S.build.text;
  field.placeholder = 'describe it: rainy bus stop, sad but bouncy';
  field.setAttribute('aria-label', 'Describe the vibe');
  field.addEventListener('input', () => { S.build.text = field.value; save(); });
  field.addEventListener('keydown', e => { if (e.key === 'Enter') { field.blur(); if (sampleApi) claudeBuild(); } });
  const go = el('button', 'primary'); R.go = go;
  go.addEventListener('click', () => (BUILD.busy ? BUILD.ctl && BUILD.ctl.abort() : claudeBuild()));
  const quick = keyBtn('quick build without claude', 'key', () => { const p = localPlan(); if (!p) { status('record or load some pads first'); return; } applyPlan(p); status('built: ' + S.trackName); });
  const res = el('div', 'result'); R.res = res;
  const off = el('p', 'hint', 'the claude build only works inside claude. quick build still turns your pads into a track.'); R.off = off;
  surface.append(chips, field, go, quick, off, res);
  updateBuildUI();
}
function updateBuildUI() {
  if (!R.go) return;
  R.go.hidden = !sampleApi;
  R.go.classList.toggle('busy', BUILD.busy);
  R.go.textContent = BUILD.busy ? 'stop' : 'build my track with claude';
  R.res.replaceChildren();
  if (S.notes || S.trackName) {
    R.res.append(el('h2', null, S.trackName || 'untitled'), el('p', null, S.notes || 'press play to hear it.'));
  }
  R.off.hidden = !!sampleApi;
  R.res.hidden = !R.res.childNodes.length;
  updateReadout();
}

/* ================= OLED screen ================= */
const scr = $('#scr'), g2 = scr.getContext('2d');
let DPR = Math.min(2, window.devicePixelRatio || 1);
let lastTake = null, bootT0 = 0;
const recentNotes = [];
const micHist = [];
function sizeScreen() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  const r = scr.getBoundingClientRect();
  scr.width = Math.max(1, Math.round(r.width * DPR));
  scr.height = Math.max(1, Math.round(r.height * DPR));
}
if (window.ResizeObserver) new ResizeObserver(sizeScreen).observe(scr); else window.addEventListener('resize', sizeScreen);
sizeScreen();

// the canvas can't read style sheet variables, so it keeps the colors here
const C = {};
let GREY, DIM, WHITE;
function readColors() {
  const root = getComputedStyle(document.documentElement);
  for (const name of ['ground', 'light', 'dim', 'grey', 'hot', ...Object.values(PART_OF)]) C[name] = root.getPropertyValue(`--${name}`).trim();
  const half = k => (parseInt(C.dim.slice(k, k + 2), 16) + parseInt(C.ground.slice(k, k + 2), 16)) >> 1;
  GREY = C.grey; WHITE = C.light; DIM = `rgb(${half(1)}, ${half(3)}, ${half(5)})`;
}
readColors();
function dot(x, y, r, c) { g2.fillStyle = c; g2.beginPath(); g2.arc(x, y, r, 0, Math.PI * 2); g2.fill(); }
function dotColumns(vals, x0, y0, w, h, color, opts = {}) {
  const sp = (opts.sp || 5.5) * DPR, r = (opts.r || 1.6) * DPR;
  const cols = Math.floor(w / sp), rows = Math.floor(h / sp);
  const cy = y0 + h / 2;
  for (let c = 0; c < cols; c++) {
    const v = vals.length ? vals[Math.min(vals.length - 1, Math.floor(c / cols * vals.length))] : 0;
    const col = opts.colorAt ? opts.colorAt(c / cols, 1 / cols) : color;
    if (opts.bottom) {
      const n = Math.round(clamp(v, 0, 1) * rows);
      for (let k = 0; k < rows; k++) dot(x0 + c * sp + sp / 2, y0 + h - k * sp - sp / 2, r, k < n ? col : DIM);
    } else {
      const half = Math.floor(rows / 2), n = Math.round(clamp(v, 0, 1) * half);
      for (let k = -half; k <= half; k++) dot(x0 + c * sp + sp / 2, cy + k * sp, r, Math.abs(k) <= n && (n > 0 || k === 0) ? col : DIM);
    }
  }
}
function drawScreen(now) {
  const W = scr.width, H = scr.height;
  g2.clearRect(0, 0, W, H);
  const x0 = 12 * DPR, x1 = W - 12 * DPR, y0 = 30 * DPR, y1 = H - 42 * DPR, w = x1 - x0, h = Math.max(10, y1 - y0);
  if (bootT0 && now - bootT0 < 1100) {
    const t = (now - bootT0) / 1100;
    const vals = Array.from({ length:64 }, (_, i) => Math.max(0, Math.sin(i * 0.35 - t * 9) * (1 - t) + (i / 64 < t ? 0.08 : 0)));
    dotColumns(vals, x0, y0, w, h, C.hot);
  } else switch (S.mode) {
    case 'collect': {
      if (MIC.on) {
        dotColumns(micHist.slice(-80), x0, y0, w, h, C.hot, { sp:4.5, r:1.4 });
      } else if (lastTake) {
        const marks = lastTake.marks;
        dotColumns(lastTake.peaks, x0, y0, w, h, WHITE, { sp:4.5, r:1.4, colorAt:(p, step) => marks.some(m => m >= p - step && m < p + step) ? C.hot : WHITE });
      } else {
        const vals = Array.from({ length:64 }, (_, i) => 0.06 + 0.05 * Math.sin(i * 0.4 + now / 500));
        dotColumns(vals, x0, y0, w, h, GREY);
      }
      break;
    }
    case 'kit': {
      const s = slots[S.sel], m = S.meta[S.sel];
      if (s && m) {
        dotColumns(s.peaks, x0, y0, w, h, WHITE, { colorAt:p => (p > m.decay ? GREY : WHITE) });
      } else dotColumns([], x0, y0, w, h, GREY);
      break;
    }
    case 'seq':
    case 'claude': {
      if (S.mode === 'claude' && BUILD.busy) {
        const t = now / 1000;
        const vals = Array.from({ length:64 }, (_, i) => 0.5 + 0.45 * Math.sin(i * 0.3 + t * 4) * Math.sin(i * 0.07 - t * 1.3));
        dotColumns(vals, x0, y0, w, h, C.hot);
        break;
      }
      const P = S.patterns[S.playing ? patForBar(HEAR.bar) : S.editPat];
      const sp = Math.min(w / 16, h / 4), r = Math.min(3.2 * DPR, sp * 0.3);
      const gx = x0 + (w - sp * 16) / 2, gy = y0 + (h - sp * 4) / 2;
      TRACKS.forEach((t, row) => {
        for (let s = 0; s < 16; s++) {
          const v = P[t][s], cx = gx + s * sp + sp / 2, cy = gy + row * sp + sp / 2;
          const now16 = S.playing && s === HEAR.step;
          g2.globalAlpha = v && v < 0.8 ? 0.53 : 1;
          dot(cx, cy, r * (now16 && v ? 1.35 : 1), v ? C[PART_OF[t]] : now16 ? GREY : DIM);
        }
      });
      g2.globalAlpha = 1;
      break;
    }
    case 'arp': {
      const span = 2.6, tnow = ctx ? ctx.currentTime : 0;
      while (recentNotes.length && tnow - recentNotes[0].t > span) recentNotes.shift();
      const lo = 36, hi = 96, sp = 5 * DPR;
      for (let yy = y0; yy <= y1; yy += sp) for (let xx = x0; xx <= x1; xx += sp * 2) dot(xx, yy, 0.8 * DPR, DIM);
      for (const n of recentNotes) {
        const age = (tnow - n.t) / span;
        const x = x1 - age * w, y = y1 - (clamp(n.midi, lo, hi) - lo) / (hi - lo) * h;
        dot(x, y, (2.6 - age * 1.4) * DPR, age < 0.08 ? WHITE : C.lead);
      }
      break;
    }
    case 'live': {
      let vals = [];
      if (A.an) {
        A.an.getByteFrequencyData(A.anData);
        // log-spaced bands from 40 Hz to 16 kHz, with a curve so loud mixes don't pin every column
        const N = A.anData.length, cols = 40, hz = ctx.sampleRate / 2 / N;
        const bin = c => Math.floor(40 * Math.pow(400, c / cols) / hz);
        vals = Array.from({ length:cols }, (_, c) => {
          const a = bin(c), b = Math.max(a + 1, bin(c + 1));
          let m = 0; for (let i = a; i < b && i < N; i++) m = Math.max(m, A.anData[i]);
          return Math.pow(m / 255, 1.5) * 0.95;
        });
      }
      const hot = FX_IDS.some(id => fxAmount(id) > 0.05);
      dotColumns(vals, x0, y0, w, h, hot ? C.hot : WHITE, { bottom:true, sp:5.5 });
      break;
    }
  }
  // step leds
  const ly = H - 11 * DPR, lsp = Math.min(14 * DPR, (W - 28 * DPR) / 16), lx = (W - lsp * 15) / 2;
  for (let s = 0; s < 16; s++) {
    const cur = S.playing && s === HEAR.step;
    dot(lx + s * lsp, ly, (cur ? 2.6 : 1.8) * DPR, cur ? C.hot : s % 4 === 0 ? C.grey : C.dim);
  }
}

/* ================= frame loop ================= */
function processVQ() {
  if (!ctx || !VQ.length) return;
  const t = ctx.currentTime;
  for (let i = 0; i < VQ.length; i++) {
    const ev = VQ[i];
    if (ev.t > t) continue;
    VQ.splice(i--, 1);
    if (ev.type === 'step') {
      HEAR.step = ev.step; HEAR.bar = ev.bar;
      if (R.cells) for (const tr of TRACKS) R.cells[tr].forEach((c, s) => c.classList.toggle('now', s === ev.step));
    } else if (ev.type === 'hit') {
      if (R.pads && R.pads[ev.slot]) flash(R.pads[ev.slot], 90);
      if (R.trk && R.trk[ev.track]) flash(R.trk[ev.track], 90);
    } else if (ev.type === 'note') {
      recentNotes.push({ t:ev.t, midi:ev.midi });
      if (recentNotes.length > 120) recentNotes.shift();
      if (R.notes) R.notes.forEach((b, deg) => { if (degToMidi(deg) % 12 === ev.midi % 12) { b.classList.add('lit'); clearTimeout(b._lt); b._lt = setTimeout(() => b.classList.remove('lit'), 80); } });
    } else if (ev.type === 'fx') ev.fn();
  }
}
let lastRO = 0;
function frame(now) {
  processVQ();
  if (DRIFT.on && !XY.touch) {
    const t = now / 1000, p = DRIFT.ph;
    setXY(0.5 + 0.48 * Math.sin(t * 0.53 + p[0]) * Math.sin(t * 0.17 + p[1]), 0.5 + 0.48 * Math.sin(t * 0.41 + p[2]) * Math.cos(t * 0.13 + p[3]), 0.8);
  }
  if (MIC.on && MIC.an) {
    const buf = MIC.buf || (MIC.buf = new Float32Array(MIC.an.fftSize));
    MIC.an.getFloatTimeDomainData(buf);
    let m = 0; for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
    micHist.push(Math.min(1, Math.pow(m, 0.6)));
    if (micHist.length > 200) micHist.shift();
    if (now - lastRO > 100) { lastRO = now; roB.textContent = `recording ${((now - MIC.t0) / 1000).toFixed(1)} s${MIC.latched ? '. tap to stop.' : ''}`; statusUntil = now + 200; }
  }
  updatePosition();
  if (performance.now() > statusUntil && roB.textContent !== modeHint()) updateReadout();
  if (S.mode === 'arp' && R.lastChord !== chordLabel()) updateReadout();
  drawScreen(now);
  requestAnimationFrame(frame);
}

/* ================= collecting foley ================= */
const MIC = { blocked:false, stream:null, src:null, an:null, proc:null, zero:null, chunks:[], on:false, starting:false, stopReq:false, latched:false, t0:0, timer:0, buf:null };
function micAttach(stream) {
  MIC.stream = stream; MIC.blocked = false;
  MIC.src = ctx.createMediaStreamSource(stream);
  MIC.an = ctx.createAnalyser(); MIC.an.fftSize = 1024; MIC.buf = null;
  MIC.src.connect(MIC.an);
}
function micBlocked(msg) {
  setSession('playback');
  MIC.blocked = true;
  status(msg, 6000);
  updateRecUI();
  return false;
}
async function micOpen() {
  if (MIC.stream) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return micBlocked('no mic here. tap to use the camera.');
  setSession('auto');
  const ask = navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:false, noiseSuppression:false, autoGainControl:false } });
  // some in-app viewers never answer the request; don't let that freeze the key
  const wait = new Promise(res => setTimeout(() => res('timeout'), 8000));
  let r;
  try { r = await Promise.race([ask, wait]); }
  catch (e) { return micBlocked(e && e.name === 'NotAllowedError' ? 'mic blocked. tap to use the camera.' : 'mic unavailable. tap to use the camera.'); }
  if (r === 'timeout') {
    // if permission arrives late, keep it for next time
    ask.then(s => { if (MIC.stream || S.mode !== 'collect') { s.getTracks().forEach(t => t.stop()); return; } micAttach(s); updateRecUI(); status('mic ready. hold to record.'); }, () => {});
    return micBlocked('the mic didn\u2019t answer. tap to use the camera.');
  }
  micAttach(r);
  return true;
}
function micClose() {
  if (MIC.on) recEnd();
  if (!MIC.stream) return;
  MIC.stream.getTracks().forEach(t => t.stop());
  try { MIC.src.disconnect(); } catch (e) {}
  MIC.stream = null; MIC.src = null; MIC.an = null;
  setSession('playback');
}
async function recBegin() {
  if (MIC.on || MIC.starting) return;
  ctx.resume();
  MIC.starting = true;
  updateRecUI();
  const ok = await micOpen();
  MIC.starting = false;
  updateRecUI();
  if (!ok) return;
  // the player left collect while the mic was being asked for: don't record where there's no stop key
  if (S.mode !== 'collect') { MIC.latched = false; micClose(); return; }
  if (MIC.stopReq && !MIC.latched) { status('mic ready. hold to record.'); return; }
  MIC.proc = ctx.createScriptProcessor(4096, 1, 1);
  MIC.zero = ctx.createGain(); MIC.zero.gain.value = 0;
  MIC.chunks = [];
  MIC.proc.onaudioprocess = e => { if (MIC.on) MIC.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  MIC.src.connect(MIC.proc); MIC.proc.connect(MIC.zero); MIC.zero.connect(ctx.destination);
  MIC.on = true; MIC.t0 = performance.now(); micHist.length = 0; lastTake = null;
  clearTimeout(MIC.timer);
  MIC.timer = setTimeout(() => { if (MIC.on) { MIC.latched = false; recEnd(); status('30 second limit reached'); } }, 30000);
  updateRecUI();
}
function recEnd() {
  if (!MIC.on) return;
  MIC.on = false;
  clearTimeout(MIC.timer);
  try { MIC.src.disconnect(MIC.proc); MIC.proc.disconnect(); MIC.zero.disconnect(); } catch (e) {}
  MIC.proc.onaudioprocess = null;
  const n = MIC.chunks.reduce((s, c) => s + c.length, 0);
  updateRecUI();
  if (n < ctx.sampleRate * 0.05) { status('too short. hold a little longer.'); return; }
  const data = new Float32Array(n);
  let o = 0; for (const c of MIC.chunks) { data.set(c, o); o += c.length; }
  MIC.chunks = [];
  processTake(data, ctx.sampleRate, 'take');
}
function processTake(data, sr, label) {
  const hits = chop(data, sr, { sens:S.rec.sens, gapMs:gapMs(), maxLen:maxLen() });
  lastTake = { peaks:peaksOf(data, 160), marks:hits.map(h => h.start / data.length) };
  if (!hits.length) { status('no hits found. get closer or turn up sens.', 4500); return; }
  const no = ++S.takes, placed = [];
  let at = S.rec.start;
  hits.forEach((h, k) => {
    const i = at % NSLOT;
    setSlot(i, h.data, sr, { name:`${label} ${no}.${k + 1}`, src:'user', pitch:0, decay:1, tone:1, drive:0 });
    DB.put(i, { sr, data:h.data });
    placed.push(i); at++;
  });
  S.rec.start = at % NSLOT; S.sel = placed[0];
  status(placed.length > 1 ? `${placed.length} hits saved to pads ${placed[0] + 1} to ${placed[placed.length - 1] + 1}` : `1 hit saved to pad ${placed[0] + 1}`, 4000);
  save(); renderSlotMap(); refreshPads(); bindKnobs(); updateReadout();
}
async function decodeFile(f) {
  const ab = await f.arrayBuffer();
  const buf = await new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
  const len = Math.min(buf.length, buf.sampleRate * 60), mono = new Float32Array(len);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) mono[i] += d[i] / buf.numberOfChannels; }
  return mono;
}
// backup for videos the decoder refuses: play the clip silently and capture its sound
function captureByPlaying(f) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(f), v = document.createElement('video');
    v.src = url; v.playsInline = true; v.setAttribute('playsinline', '');
    const src = ctx.createMediaElementSource(v), proc = ctx.createScriptProcessor(4096, 1, 1), z = ctx.createGain();
    z.gain.value = 0;
    const chunks = [];
    let n = 0, over = false;
    proc.onaudioprocess = e => { if (!v.paused && !over) { const c = new Float32Array(e.inputBuffer.getChannelData(0)); chunks.push(c); n += c.length; } };
    src.connect(proc); proc.connect(z); z.connect(ctx.destination);
    const finish = ok => {
      if (over) return;
      over = true; clearTimeout(cap);
      try { src.disconnect(); proc.disconnect(); z.disconnect(); } catch (e) {}
      v.pause(); URL.revokeObjectURL(url);
      if (!ok || !n) { rej(new Error('capture failed')); return; }
      const out = new Float32Array(n);
      let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
      res(out);
    };
    const cap = setTimeout(() => finish(true), 61000);
    v.onended = () => finish(true);
    v.onerror = () => finish(false);
    v.play().catch(() => finish(false));
  });
}
async function importFile(f) {
  if (!f || !ctx) return;
  ctx.resume();
  status('reading your sound\u2026', 8000);
  let mono;
  try { mono = await decodeFile(f); }
  catch (err) {
    if (!/^video\//.test(f.type) && !/\.(mov|mp4|m4v)$/i.test(f.name)) { status('couldn\u2019t read that file. try m4a, mp3 or wav.', 5000); return; }
    status('listening to your video\u2026', 62000);
    try { mono = await captureByPlaying(f); } catch (e) { status('can\u2019t read video. try voice memos.', 6000); return; }
  }
  processTake(mono, ctx.sampleRate, f.type.startsWith('video') ? 'cam' : 'file');
}
for (const id of ['#fileIn', '#camIn']) $(id).addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  importFile(f);
});

/* ================= recording a performance ================= */
const TAKE = { rec:null, parts:[] };
function toggleTake() {
  if (!downloadsApi || !A.recDest || typeof MediaRecorder === 'undefined') { status('recording takes isn\u2019t available here'); return; }
  if (TAKE.rec) { TAKE.rec.stop(); return; }
  const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m));
  let rec;
  try { rec = new MediaRecorder(A.recDest.stream, mime ? { mimeType:mime } : undefined); } catch (e) { status('recording takes isn\u2019t available here'); return; }
  TAKE.parts = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) TAKE.parts.push(e.data); };
  rec.onstop = async () => {
    TAKE.rec = null; updateLiveKeys();
    const type = rec.mimeType || mime || 'audio/webm';
    const blob = new Blob(TAKE.parts, { type });
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    const name = `found-${(S.trackName || 'take').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.${ext}`;
    try { await downloadsApi.save({ filename:name, data:blob }); status('take saved'); }
    catch (e) { status(e && e.code === 'declined' ? 'take not saved' : 'couldn\u2019t save the take', 3500); }
  };
  rec.start(250);
  TAKE.rec = rec;
  if (!S.playing) startTransport();
  status('recording your take', 2000);
  updateLiveKeys();
}

/* ================= building a track ================= */
// Outside Claude there is no downloads capability, so takes save as a normal browser download.
const browserDownloads = {
  async save({ filename, data }) {
    const url = URL.createObjectURL(data), a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  },
};
let sampleApi = null, downloadsApi = browserDownloads;
function brightness(c) { return c < 700 ? 'dark' : c < 2500 ? 'mid' : c < 5000 ? 'bright' : 'very bright'; }
function padLines() {
  return slots.map((s, i) => {
    if (!s) return null;
    const f = s.feat, m = S.meta[i];
    const pitch = f.pitchHz ? `${noteName(ftom(f.pitchHz))} (${Math.round(f.pitchHz)} Hz)` : 'none';
    return `pad ${i + 1} "${m.name}": ${Math.round(f.dur * 1000)} ms, loudness ${f.rmsDb.toFixed(0)} dB rms, brightness ${Math.round(f.centroid)} Hz (${brightness(f.centroid)}), low end ${Math.round(f.low * 100)}%, noisiness ${f.flat.toFixed(2)}, attack ${f.attackMs.toFixed(0)} ms, pitch ${pitch}`;
  }).filter(Boolean).join('\n');
}
function buildPrompt() {
  const vibe = [S.build.vibe === 'surprise me' ? 'surprise me with something unexpected' : S.build.vibe, S.build.text].filter(Boolean).join('. ');
  return `You are the sound brain inside "found fs-1", a pocket sampler. The player recorded street foley and it was chopped into one-shot pads. Turn these pads into one complete loop: drums, an arpeggiated synth and a texture bed. You can't hear the audio. Use the measurements to guess what each sound is and where it fits.

Vibe: ${vibe}
Energy: ${S.build.energy.toFixed(2)} (0 calm, 1 intense). Weirdness: ${S.build.weird.toFixed(2)} (0 conventional, 1 experimental).
Tempo: ${S.build.bpm ? S.build.bpm + ' bpm' : 'choose one that fits the vibe'}.

Pads:
${padLines()}

Guidance:
- kick: a punchy pad with a lot of low end. snare: a noisy mid pad or a sharp crack. hat: the brightest short pad. perc: something with character. Use a different pad for each drum when there are 4 or more pads.
- Shape sounds with pitch (semitones) and decay (fraction of the pad's length kept). Short hats, deep kicks.
- Patterns are 16 sixteenth-note steps. "x" is a hit, "o" is a soft ghost hit, "." is rest. Pattern B is a variation or fill of A.
- The arp plays pitched copies of one pad blended with a synth. Prefer a pad with a detected pitch and set root to that pitch's note name so it stays in tune. blend 0 is pure synth, 1 is pure pad.
- chords: 4 chords, one per bar, as scale degrees counted from 0 (for example [0,2,4] is the root triad).
- bed is a slow granular pad made from one pad, usually a long or tonal one.

Reply with only this JSON:
{
 "name": "2 to 4 lowercase words",
 "bpm": 60-190,
 "swing": 0-0.6,
 "kit": {"kick": pad, "snare": pad, "hat": pad, "perc": pad},
 "sound": {"<pad>": {"pitch": -12 to 12, "decay": 0.05-1, "tone": 0-1, "drive": 0-1}},
 "patterns": {"A": {"kick": "16 chars", "snare": "16 chars", "hat": "16 chars", "perc": "16 chars"}, "B": {"kick": "...", "snare": "...", "hat": "...", "perc": "..."}},
 "arp": {"pad": pad or null, "blend": 0-1, "root": "C" to "B", "scale": one of ${JSON.stringify(SCALE_NAMES)}, "pattern": one of ${JSON.stringify(ARP_PATTERNS)}, "rate": one of ${JSON.stringify(RATE_NAMES)}, "octaves": 1-3, "gate": 0.1-1, "texture": one of ${JSON.stringify(TEXTURES)}, "tone": 0-1},
 "chords": [[0,2,4],[5,7,9],[3,5,7],[4,6,8]],
 "bed": {"pad": pad or null, "level": 0-1},
 "transitions": four of ${JSON.stringify(FX_IDS)},
 "names": {"<pad>": "1 or 2 word guess of what the sound is"},
 "notes": "two short, plain sentences about what you built"
}
Pad numbers are 1 to 16, as listed.`;
}
function buildErr(code) {
  switch (code) {
    case 'not_granted': case 'sampling_disabled': case 'capability_disabled': case 'capability_removed': case 'not_declared':
      return 'claude isn\u2019t allowed here. quick build still works.';
    case 'rate_limited': return 'too many requests. wait a minute, then build again.';
    case 'session_expired': return 'sign in to claude again, then build.';
    case 'invalid_json': case 'empty_completion': return 'claude\u2019s answer didn\u2019t fit. build again.';
    default: return 'claude couldn\u2019t finish. build again or use quick build.';
  }
}
async function claudeBuild() {
  if (!sampleApi || BUILD.busy) return;
  if (!filledCount()) { status('record or load some pads first'); return; }
  const ctl = new AbortController();
  BUILD.ctl = ctl; BUILD.busy = true;
  updateBuildUI(); status('claude is listening to the numbers', 60000);
  try {
    const plan = await sampleApi.json(buildPrompt(), {
      signal:ctl.signal, modelTier:'default', cache:false, // every press should give a fresh take
      onText:({ text }) => { status(`writing the track  ${text.length} chars`, 60000); },
    });
    if (!plan || typeof plan !== 'object') throw { code:'invalid_json' };
    applyPlan(plan);
    status('built: ' + S.trackName, 4000);
  } catch (e) {
    const code = e && e.code;
    if (code === 'cancelled') status('stopped');
    else {
      status(buildErr(code), 6000);
      if (['not_granted', 'sampling_disabled', 'capability_disabled', 'capability_removed', 'not_declared'].includes(code)) sampleApi = null;
    }
  } finally {
    BUILD.busy = false; BUILD.ctl = null; updateBuildUI();
  }
}
function localPlan() {
  const filled = slots.map((s, i) => (s ? i : -1)).filter(i => i >= 0);
  if (!filled.length) return null;
  const vk = VIBE_T[S.build.vibe] ? S.build.vibe : pick(Object.keys(VIBE_T));
  const V = VIBE_T[vk], E = S.build.energy, W = S.build.weird;
  const f = i => slots[i].feat;
  const logC = i => Math.log2(Math.max(60, f(i).centroid));
  const cs = filled.map(logC), cMin = Math.min(...cs), cMax = Math.max(...cs), cn = i => (logC(i) - cMin) / Math.max(0.01, cMax - cMin);
  // pick the melodic pads first so the drums can avoid them
  const tonal = filled.filter(i => f(i).pitchHz).sort((a, b) => f(b).pitchConf - f(a).pitchConf);
  const arpPad = tonal.length ? tonal[0] : filled.slice().sort((a, b) => f(b).dur - f(a).dur)[0];
  const bedPad = filled.slice().sort((a, b) => (f(b).dur + (f(b).pitchHz ? 0.5 : 0)) - (f(a).dur + (f(a).pitchHz ? 0.5 : 0)))[0];
  const used = new Set();
  const spare = filled.length >= 6;
  // drums want short, punchy hits: long or clearly pitched sounds lose points
  const punch = i => -Math.max(0, f(i).dur - 0.4) * 2.5 - (f(i).pitchHz ? f(i).pitchConf : 0) - (spare && (i === arpPad || i === bedPad) ? 1.5 : 0);
  const best = score => {
    let bi = filled[0], bs = -1e9;
    for (const i of filled) { if (used.has(i) && filled.length >= 4) continue; const s = score(i) + punch(i) + Math.random() * W * 0.6; if (s > bs) { bs = s; bi = i; } }
    used.add(bi); return bi;
  };
  const kick = best(i => f(i).low * 3 + (1 - cn(i)) + (f(i).attackMs < 15 ? 0.6 : -0.6) - Math.max(0, f(i).dur - 0.7) * 1.5 + f(i).rmsDb / 40);
  const hat = best(i => cn(i) * 2 - f(i).dur);
  const snare = best(i => f(i).flat * 2 + (1 - Math.abs(cn(i) - 0.55)));
  const perc = best(i => f(i).rmsDb / 30 + Math.random() - Math.max(0, f(i).dur - 0.8));
  const root = f(arpPad).pitchHz ? NOTE_NAMES[((Math.round(ftom(f(arpPad).pitchHz)) % 12) + 12) % 12] : pick(['A', 'D', 'F', 'C', 'G']);
  const mutate = (s, t) => {
    const p = s.split('');
    for (let k = 0; k < 16; k++) {
      if (p[k] === '.' && Math.random() < (t === 'hat' ? E * 0.25 : t === 'perc' ? W * 0.2 : 0)) p[k] = 'o';
      if (p[k] !== '.' && t !== 'kick' && k % 4 && Math.random() < W * 0.15) { p[k] = '.'; p[(k + 1) % 16] = 'o'; }
    }
    return p.join('');
  };
  const A1 = {}, B1 = {};
  for (const t of TRACKS) { A1[t] = mutate(pick(V[t]), t); B1[t] = A1[t]; }
  B1.snare = B1.snare.slice(0, 12) + (E > 0.5 ? 'x.xo' : '..xo');
  B1.hat = B1.hat.slice(0, 12) + (E > 0.4 ? 'xxxx' : 'x.xo');
  if (E < 0.3) A1.perc = '................';
  const pad = i => i + 1;
  const nm = i => S.meta[i].name;
  return {
    name:`${vk === 'surprise me' ? 'odd' : vk} ${pick(['walk', 'corner', 'night bus', 'crossing', 'alley', 'rain', 'drift', 'platform'])}`,
    bpm:S.build.bpm || Math.round(rrange(V.bpm)), swing:rrange(V.swing),
    kit:{ kick:pad(kick), snare:pad(snare), hat:pad(hat), perc:pad(perc) },
    sound:{ [pad(hat)]:{ decay:0.12 + Math.random() * 0.2, tone:1 }, [pad(kick)]:{ pitch:cn(kick) > 0.4 ? -5 : -1, decay:0.9 } },
    patterns:{ A:A1, B:B1 },
    arp:{ pad:pad(arpPad), blend:f(arpPad).pitchHz ? 0.55 : 0.25, root, scale:pick(V.scale), pattern:pick(V.pat), rate:pick(V.rate), octaves:E > 0.6 ? 2 : 1 + Math.round(Math.random()), gate:0.3 + Math.random() * 0.4, texture:pick(V.tex), tone:0.35 + E * 0.4 },
    chords:pick(V.chords),
    bed:{ pad:pad(bedPad), level:0.25 + (1 - E) * 0.35 },
    transitions:pickN(FX_IDS, 4),
    notes:`${nm(kick)} is the kick, ${nm(snare)} the snare, ${nm(hat)} the hat. the arp pitches ${nm(arpPad)} around ${root}.`,
  };
}
function applyPlan(p) {
  const num = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, a, b) : d; };
  const padIdx = v => { const n = Math.round(Number(v)) - 1; return Number.isFinite(n) && n >= 0 && n < NSLOT && slots[n] ? n : null; };
  const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');
  S.bpm = Math.round(num(p.bpm, 60, 190, S.bpm));
  S.swing = num(p.swing, 0, 0.6, S.swing);
  if (p.kit && typeof p.kit === 'object') for (const t of TRACKS) { const i = padIdx(p.kit[t]); if (i != null) S.kit[t] = i; }
  if (p.sound && typeof p.sound === 'object') for (const k of Object.keys(p.sound)) {
    const i = padIdx(k), v = p.sound[k];
    if (i == null || !v || typeof v !== 'object' || !S.meta[i]) continue;
    const m = S.meta[i];
    m.pitch = Math.round(num(v.pitch, -12, 12, m.pitch));
    m.decay = num(v.decay, 0.05, 1, m.decay);
    m.tone = num(v.tone, 0, 1, m.tone);
    m.drive = num(v.drive, 0, 1, m.drive);
  }
  if (p.patterns && typeof p.patterns === 'object') for (const P of ['A', 'B']) {
    const src = p.patterns[P] || p.patterns[P.toLowerCase()];
    if (!src || typeof src !== 'object') continue;
    for (const t of TRACKS) if (typeof src[t] === 'string') S.patterns[P][t] = parsePat(src[t].replace(/\s/g, ''));
  }
  const a = p.arp;
  if (a && typeof a === 'object') {
    if ('pad' in a) S.arp.slot = a.pad == null ? null : padIdx(a.pad);
    S.arp.blend = num(a.blend, 0, 1, S.arp.blend);
    const ri = NOTE_NAMES.indexOf(String(a.root || '').toUpperCase().replace('♯', '#'));
    if (ri >= 0) S.arp.root = ri;
    if (SCALE_NAMES.includes(a.scale)) S.arp.scale = a.scale;
    if (ARP_PATTERNS.includes(a.pattern)) S.arp.pattern = a.pattern;
    if (RATE_NAMES.includes(a.rate)) S.arp.rate = a.rate;
    S.arp.octaves = Math.round(num(a.octaves, 1, 3, S.arp.octaves));
    S.arp.gate = num(a.gate, 0.1, 1, S.arp.gate);
    if (TEXTURES.includes(a.texture)) S.arp.texture = a.texture;
    S.arp.tone = num(a.tone, 0, 1, S.arp.tone);
    S.arp.auto = true;
  }
  if (Array.isArray(p.chords)) {
    const ch = p.chords.slice(0, 8).filter(Array.isArray).map(c => c.slice(0, 5).map(Number).filter(Number.isFinite).map(d => clamp(Math.round(d), 0, 14))).filter(c => c.length);
    if (ch.length) S.chords = ch;
  }
  if (p.bed && typeof p.bed === 'object') {
    if ('pad' in p.bed) S.bed.slot = p.bed.pad == null ? null : padIdx(p.bed.pad);
    S.vols.bed = num(p.bed.level, 0, 1, S.vols.bed);
    S.bed.on = S.bed.slot != null;
  }
  if (Array.isArray(p.transitions)) {
    const tr = [...new Set(p.transitions.filter(x => FX_IDS.includes(x)))];
    while (tr.length < 4) { const x = pick(FX_IDS); if (!tr.includes(x)) tr.push(x); }
    S.corners = tr.slice(0, 4);
  }
  if (p.names && typeof p.names === 'object') for (const k of Object.keys(p.names)) {
    const i = padIdx(k), nm = str(p.names[k], 14).toLowerCase();
    if (i != null && nm && S.meta[i]) S.meta[i].name = nm;
  }
  S.trackName = str(p.name, 40).toLowerCase() || 'untitled';
  S.notes = str(p.notes, 400);
  S.editPat = 'A'; S.chain = true;
  HELD.clear();
  if (LINK) followSong();
  save(); applyMix(); applyFx(); updateTempo();
  renderSurface(); bindKnobs(); updateReadout();
  if (!S.playing) startTransport();
}

/* ================= boot ================= */
modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === S.mode)));
$('#tempoVal').textContent = Math.round(S.bpm);
if (LINK) linkUp(); // before anything asks for the key of the song
renderSurface(); bindKnobs(); updateReadout(); updatePosition();
const dbReady = DB.open();
let powered = false;
async function powerOn() {
  if (powered) return;
  powered = true;
  initAudio();
  ctx.resume();
  $('#power').classList.add('off');
  bootT0 = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : performance.now();
  await dbReady;
  const stored = await DB.all();
  for (let i = 0; i < NSLOT; i++) {
    const m = S.meta[i];
    if (!m) continue;
    try {
      if (m.src && m.src.startsWith('demo:')) {
        const name = m.src.slice(5);
        setSlot(i, demoSound(name, ctx.sampleRate), ctx.sampleRate);
      } else if (stored[i] && stored[i].data) {
        setSlot(i, stored[i].data instanceof Float32Array ? stored[i].data : new Float32Array(stored[i].data), stored[i].sr || ctx.sampleRate);
      } else S.meta[i] = null;
    } catch (e) { S.meta[i] = null; }
  }
  renderSurface(); bindKnobs(); updateReadout(); save();
  status(filledCount() ? `ready. press ${LINK ? 'join' : 'play'}, or record something new.` : 'ready. record something in collect.', 3500);
}
$('#powerBtn').addEventListener('click', powerOn);
if (LINK) { powerOn(); followTransport(); } // the DAW's sound is already on
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume(); });
requestAnimationFrame(frame);

(async () => {
  if (!window.claude || typeof window.claude.use !== 'function') { updateBuildUI(); return; }
  try { sampleApi = await window.claude.use('sample'); } catch (e) { sampleApi = null; }
  try { downloadsApi = (await window.claude.use('downloads')) || browserDownloads; } catch (e) { downloadsApi = browserDownloads; }
  if (S.mode === 'claude' || S.mode === 'live') renderSurface();
})();
})();
