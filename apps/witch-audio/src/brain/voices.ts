// The sound library. Every voice is plain data that turns into Strudel code, so the
// knobs on screen, the generator and the code view all work on the same thing.
import type { TrackId } from "../types.ts";
import { LEVELS } from "./levels.ts";
import { ownLevel, ownVoicesFor, readOwn } from "./own.ts";

/** A setting that moves by itself over a number of bars. */
export interface Sweep {
  lo: number;
  hi: number;
  bars: number;
  wave: "sine" | "cosine" | "saw" | "perlin" | "rand";
}
export type Val = number | string | Sweep;
/** Strudel controls by name, in the order they are printed. */
export type Fx = Record<string, Val>;

/** hit = one-shots, note = single notes, chord = whole chords, bed = long textures. */
export type Play = "hit" | "note" | "chord" | "bed";

export interface Voice {
  label: string;
  track: TrackId;
  play: Play;
  s: string;
  bank?: string;
  n?: number;
  fx: Fx;
  /** Octave the part is written in (note voices) or the centre of the chord (chord voices). */
  oct?: number;
  center?: number;
  /** Notes glide into each other when the part asks for it. */
  glide?: boolean;
}

export const sweep = (lo: number, hi: number, bars: number, wave: Sweep["wave"] = "sine"): Sweep => ({ lo, hi, bars, wave });

/** Where chords are at home. In another octave they sit that much higher or lower. */
export const CHORD_OCT = 3;

type Drum = [label: string, bank: string, s: string, n?: number, fx?: Fx];

const drums = (track: TrackId, list: Record<string, Drum>): Record<string, Voice> =>
  Object.fromEntries(Object.entries(list).map(([id, [label, bank, s, n, fx]]) => [id, { label, track, play: "hit" as const, s, ...(bank ? { bank } : {}), ...(n ? { n } : {}), fx: fx ?? {} }]));

const notes = (track: TrackId, oct: number, list: Record<string, [label: string, s: string, fx: Fx, glide?: boolean, oct?: number]>): Record<string, Voice> =>
  Object.fromEntries(Object.entries(list).map(([id, [label, s, fx, glide, o]]) => [id, { label, track, play: "note" as const, s, fx, oct: o ?? oct, ...(glide ? { glide } : {}) }]));

const chords = (list: Record<string, [label: string, s: string, center: number, fx: Fx]>): Record<string, Voice> =>
  Object.fromEntries(Object.entries(list).map(([id, [label, s, center, fx]]) => [id, { label, track: "keys" as const, play: "chord" as const, s, center, fx }]));

/** Long, slow filter work for pads. */
const pad = (attack: number, release: number, fx: Fx): Fx => ({ attack, release, sustain: 1, ...fx });

export const VOICES: Record<string, Voice> = {
  // ---------------------------------------------------------------- kick
  ...drums("kick", {
    k909: ["909", "tr909", "bd"],
    k909tight: ["909 tight", "tr909", "bd", 1],
    k909long: ["909 long", "tr909", "bd", 2],
    k909driven: ["909 driven", "tr909", "bd", 3],
    k909hard: ["909 hard", "tr909", "bd", 4],
    kdeep: ["Deep soft", "tr909", "bd", 5],
    krumble: ["Rumble", "tr909", "bd", 6],
    krumble2: ["Rumble wide", "tr909", "bd", 7],
    k808: ["808", "tr808", "bd"],
    k808long: ["808 boom", "tr808", "bd", 2],
    k808tight: ["808 tight", "tr808", "bd", 1],
    k606: ["606", "tr606", "bd"],
    k707: ["707", "tr707", "bd"],
    klinn: ["Linn", "linndrum", "bd"],
    k78: ["CR-78", "compurhythm78", "bd"],
    kheart: ["Heartbeat", "tr808", "bd", 0, { lpf: 240, attack: 0.012, room: 0.25, roomsize: 4 }],
    kboom: ["Boom bap", "tr808", "bd", 1, { lpf: 1500, distort: 1.1 }],
    ktape: ["Tape kick", "tr909", "bd", 5, { lpf: 900, distort: 0.6 }],
    kdust: ["Dusty", "linndrum", "bd", 0, { lpf: 2200, distort: 0.7 }],
    kbreak: ["Break kick", "linndrum", "bd", 0, { lpf: 5200, distort: 1.2, room: 0.06 }],
  }),

  // ---------------------------------------------------------------- clap and snare
  ...drums("clap", {
    cp909: ["909 clap", "tr909", "cp", 0, { room: 0.12 }],
    cp909dry: ["909 clap dry", "tr909", "cp", 1, { room: 0.05 }],
    cp909big: ["909 clap big", "tr909", "cp", 2, { room: 0.32, roomsize: 3 }],
    cp808: ["808 clap", "tr808", "cp", 0, { room: 0.12 }],
    cp808long: ["808 clap long", "tr808", "cp", 1, { room: 0.2 }],
    cp707: ["707 clap", "tr707", "cp", 0, { room: 0.14 }],
    cplinn: ["Linn clap", "linndrum", "cp", 0, { room: 0.16 }],
    sd909: ["909 snare", "tr909", "sd", 0, { room: 0.12 }],
    sd909snap: ["909 snare snap", "tr909", "sd", 1, { room: 0.1 }],
    sd909big: ["909 snare big", "tr909", "sd", 2, { room: 0.3, roomsize: 3 }],
    sd808: ["808 snare", "tr808", "sd", 0, { room: 0.14 }],
    sd808snap: ["808 snare snap", "tr808", "sd", 1, { room: 0.1 }],
    sd606: ["606 snare", "tr606", "sd", 0, { room: 0.1 }],
    sd707: ["707 snare", "tr707", "sd", 0, { room: 0.14 }],
    sdlinn: ["Linn snare", "linndrum", "sd", 0, { room: 0.16 }],
    sd78: ["CR-78 snare", "compurhythm78", "sd", 0, { room: 0.14 }],
    sddust: ["Dusty snare", "linndrum", "sd", 0, { lpf: 4200, distort: 0.6, room: 0.12 }],
    sdtape: ["Tape snare", "tr909", "sd", 0, { lpf: 3200, distort: 0.7, room: 0.1 }],
    brush: ["Brush", "", "white", 0, { attack: 0.012, decay: 0.15, hpf: 1500, lpf: 5200, room: 0.14 }],
    sdbreak: ["Break snare", "linndrum", "sd", 0, { hpf: 180, distort: 1.3, room: 0.1 }],
    rimdust: ["Dusty rim", "linndrum", "rim", 0, { lpf: 3200, room: 0.14 }],
    rim909: ["909 rim", "tr909", "rim", 0, { room: 0.18 }],
    rim808: ["808 rim", "tr808", "rim", 0, { room: 0.16 }],
    rim707: ["707 rim", "tr707", "rim", 0, { room: 0.16 }],
    rimlinn: ["Linn rim", "linndrum", "rim", 0, { room: 0.18 }],
    rimdub: ["Dub rim", "tr808", "rim", 0, { room: 0.35, roomsize: 4, delay: 0.5, delaysync: "3/16", delayfeedback: 0.6 }],
    cpdub: ["Dub clap", "tr808", "cp", 0, { room: 0.4, roomsize: 4, delay: 0.35, delaysync: "3/16", delayfeedback: 0.55 }],
  }),

  // ---------------------------------------------------------------- hats and cymbals
  ...drums("hats", {
    hh909: ["909 hat", "tr909", "hh", 1],
    hh909tick: ["909 hat short", "tr909", "hh", 3],
    hh909long: ["909 hat long", "tr909", "hh", 2],
    oh909: ["909 open", "tr909", "oh", 1],
    oh909long: ["909 open long", "tr909", "oh", 0],
    rd909: ["909 ride", "tr909", "rd", 1],
    rd909long: ["909 ride long", "tr909", "rd", 0],
    hh808: ["808 hat", "tr808", "hh"],
    hh808tick: ["808 hat short", "tr808", "hh", 1],
    oh808: ["808 open", "tr808", "oh", 1],
    oh808long: ["808 open long", "tr808", "oh", 0],
    hh606: ["606 hat", "tr606", "hh"],
    oh606: ["606 open", "tr606", "oh", 0, { decay: 0.16 }],
    hh707: ["707 hat", "tr707", "hh", 0, { decay: 0.07 }],
    oh707: ["707 open", "tr707", "oh"],
    hhlinn: ["Linn hat", "linndrum", "hh", 1],
    ohlinn: ["Linn open", "linndrum", "oh", 0, { decay: 0.24 }],
    hh78: ["CR-78 hat", "compurhythm78", "hh"],
    oh78: ["CR-78 open", "compurhythm78", "oh", 0, { decay: 0.2 }],
    hhdust: ["Dusty hat", "linndrum", "hh", 1, { lpf: 7200 }],
    shaker: ["Shaker", "", "shaker_large", 1],
    shakerlong: ["Shaker long", "", "shaker_large"],
    shakersmall: ["Egg shaker", "", "shaker_small"],
    hiss: ["Noise tick", "", "white", 0, { decay: 0.028, hpf: 8200 }],
    hisslong: ["Noise open", "", "white", 0, { decay: 0.13, hpf: 6400 }],
    crash: ["Crash", "tr909", "cr"],
  }),

  // ---------------------------------------------------------------- percussion
  ...drums("perc", {
    congahi: ["Conga high", "", "conga", 1, { room: 0.12 }],
    congalo: ["Conga low", "", "conga", 0, { room: 0.12 }],
    congaslap: ["Conga slap", "", "conga", 2, { room: 0.14 }],
    bongohi: ["Bongo high", "", "bongo", 1, { room: 0.12 }],
    bongolo: ["Bongo low", "", "bongo", 0, { room: 0.12 }],
    clave: ["Clave", "", "clave", 0, { room: 0.2 }],
    clave808: ["808 clave", "tr808", "perc", 0, { room: 0.18 }],
    wood: ["Woodblock", "", "woodblock", 0, { room: 0.16 }],
    woodhi: ["Woodblock high", "", "woodblock", 1, { room: 0.16 }],
    agogolo: ["Agogo low", "", "gm_agogo", 0, { room: 0.16 }],
    agogohi: ["Agogo high", "", "gm_agogo", 1, { room: 0.16 }],
    cowbell: ["Cowbell", "tr808", "cb", 0, { room: 0.12 }],
    cowbell707: ["707 cowbell", "tr707", "cb", 0, { room: 0.12 }],
    tomlo: ["909 tom low", "tr909", "lt", 0, { room: 0.12 }],
    tommid: ["909 tom mid", "tr909", "mt", 0, { room: 0.12 }],
    tomhi: ["909 tom high", "tr909", "ht", 0, { room: 0.12 }],
    tom808lo: ["808 tom low", "tr808", "lt", 0, { room: 0.12 }],
    tom808hi: ["808 tom high", "tr808", "ht", 0, { room: 0.12 }],
    conga808hi: ["808 conga high", "tr808", "perc", 1, { room: 0.14 }],
    conga808lo: ["808 conga low", "tr808", "perc", 3, { room: 0.14 }],
    tamb: ["Tambourine", "tr707", "tb", 0, { room: 0.1 }],
    tamb78: ["CR-78 tambourine", "compurhythm78", "tb", 0, { room: 0.1 }],
    metal: ["Metal", "", "metal", 0, { room: 0.3, roomsize: 3 }],
    metallow: ["Metal low", "", "metal", 1, { room: 0.35, roomsize: 4 }],
    metalhi: ["Metal tick", "", "metal", 2, { room: 0.2 }],
    glitch1: ["Glitch A", "", "glitch", 1, { room: 0.14, pan: { lo: 0.25, hi: 0.75, bars: 1, wave: "rand" } }],
    glitch2: ["Glitch B", "", "glitch", 3, { room: 0.14, pan: { lo: 0.2, hi: 0.8, bars: 1, wave: "rand" } }],
    glitch3: ["Glitch C", "", "glitch", 5, { room: 0.2, pan: { lo: 0.2, hi: 0.8, bars: 1, wave: "rand" } }],
    glitch4: ["Glitch D", "", "glitch", 6, { room: 0.1, pan: { lo: 0.3, hi: 0.7, bars: 1, wave: "rand" } }],
    rimperc: ["Rim tick", "tr909", "rim", 1, { room: 0.22 }],
    zap: ["Zap", "", "sine", 0, { note: 60, penv: 30, pdecay: 0.05, decay: 0.09, room: 0.18 }],
    drip: ["Water drop", "", "sine", 0, { note: { lo: 72, hi: 90, bars: 1, wave: "rand" }, penv: -14, pdecay: 0.05, decay: 0.07, room: 0.4, roomsize: 4, delay: 0.3 }],
    blip: ["Blip", "", "square", 0, { note: 84, decay: 0.02, hpf: 900, room: 0.12 }],
  }),

  // ---------------------------------------------------------------- bass
  ...notes("bass", 1, {
    sub: ["Deep sub", "sine", { attack: 0.006, decay: 0.3, sustain: 0.8, release: 0.06, distort: 0.7, lpf: 420 }],
    rumbler: ["Rumble sub", "sine", { attack: 0.008, decay: 0.13, sustain: 0, release: 0.03, distort: 1.5, lpf: 190, room: 0.14 }],
    roller: ["Rolling saw", "sawtooth", { decay: 0.17, sustain: 0.1, release: 0.03, lpf: sweep(230, 420, 16), lpq: 3, lpenv: 2.3, lpdecay: 0.09, ftype: "24db", distort: 0.6 }],
    acid: ["Acid saw", "sawtooth", { sustain: 0.9, release: 0.03, lpf: sweep(190, 760, 16), lpq: 13, lpenv: 3.2, lpdecay: 0.15, ftype: "24db", distort: 1.1 }, true],
    acidsq: ["Acid square", "square", { sustain: 0.9, release: 0.03, lpf: sweep(200, 700, 12), lpq: 12, lpenv: 3, lpdecay: 0.13, ftype: "24db", distort: 1 }, true],
    reese: ["Reese", "supersaw", { unison: 3, detune: 0.38, spread: 0.25, attack: 0.015, sustain: 1, release: 0.09, lpf: sweep(260, 620, 8), lpq: 2, distort: 0.7 }],
    fmbass: ["FM bass", "sine", { fm: 2.4, fmh: 1, fmdecay: 0.12, fmsustain: 0.12, attack: 0.002, decay: 0.26, sustain: 0.25, release: 0.04, distort: 0.5 }],
    fmdonk: ["FM knock", "sine", { fm: 5, fmh: 2, fmdecay: 0.045, fmsustain: 0, decay: 0.17, sustain: 0.1, release: 0.03, distort: 0.4 }],
    round: ["Round pluck", "triangle", { decay: 0.3, sustain: 0.3, release: 0.05, lpf: 420, lpenv: 2.2, lpdecay: 0.12, distort: 0.6 }],
    organ: ["Organ bass", "sine", { fm: 1.5, fmh: 2, fmdecay: 0.2, fmsustain: 0.55, attack: 0.002, decay: 0.26, sustain: 0.65, release: 0.03, distort: 0.45 }],
    analog: ["Fat analog", "sawtooth", { attack: 0.003, decay: 0.3, sustain: 0.7, release: 0.05, lpf: 260, lpq: 3, lpenv: 2, lpdecay: 0.2, ftype: "24db", distort: 0.6 }],
    detroit: ["Hollow square", "pulse", { pw: 0.42, decay: 0.28, sustain: 0.45, release: 0.05, lpf: 380, lpq: 2, lpenv: 1.8, lpdecay: 0.14, distort: 0.4 }],
    warp: ["Warp bass", "supersaw", { unison: 3, detune: 0.45, spread: 0.2, penv: -5, pdecay: 0.09, attack: 0.006, sustain: 1, release: 0.06, lpf: sweep(320, 900, 8), lpq: 4, distort: 0.9 }],
    wobble: ["Wobble", "sawtooth", { attack: 0.01, sustain: 1, release: 0.08, lpf: 420, lpq: 4, lpsync: 6, lpdepth: 1.5, distort: 0.8 }],
    neuro: ["Growl", "supersaw", { unison: 3, detune: 0.5, spread: 0.2, attack: 0.006, sustain: 1, release: 0.05, lpf: 520, lpq: 7, lpsync: 3, lpdepth: 1.8, distort: 1.4 }],
    logdrum: ["Log drum", "sine", { fm: 1.8, fmh: 1, fmdecay: 0.07, fmsustain: 0.08, penv: 9, pdecay: 0.05, attack: 0.002, decay: 0.42, sustain: 0.12, release: 0.09, distort: 1.1, lpf: 1500 }],
    logdark: ["Dark log drum", "sine", { fm: 2.6, fmh: 0.5, fmdecay: 0.12, fmsustain: 0.15, penv: 12, pdecay: 0.07, attack: 0.002, decay: 0.55, sustain: 0.18, release: 0.1, distort: 1.9, lpf: 1100 }],
    upright: ["Upright bass", "triangle", { attack: 0.004, decay: 0.6, sustain: 0.14, release: 0.08, lpf: 480, lpenv: 1.6, lpdecay: 0.07, distort: 0.35 }],
    dubsub: ["Dub sub", "sine", { attack: 0.014, sustain: 1, release: 0.14, distort: 0.8, lpf: 320 }],
    boom: ["808 boom", "sine", { penv: 14, pdecay: 0.045, decay: 0.9, sustain: 0, release: 0.12, distort: 0.9, lpf: 700 }],
    picked: ["Dry pick", "sawtooth", { decay: 0.12, sustain: 0, release: 0.02, lpf: 300, lpq: 5, lpenv: 3, lpdecay: 0.06, distort: 0.5 }],
    slowbass: ["Slow swell", "sawtooth", { attack: 0.35, sustain: 1, release: 0.9, lpf: sweep(140, 380, 8), lpq: 1.5, distort: 0.4, room: 0.12 }],
    drone: ["Low drone", "supersaw", { unison: 4, detune: 0.16, spread: 0.4, attack: 1.4, sustain: 1, release: 2.2, lpf: sweep(110, 330, 12), lpq: 2, distort: 0.6 }],
    bowed: ["Bowed bass", "gm_pad_bowed", { attack: 0.7, sustain: 1, release: 1.6, lpf: 900, room: 0.2, roomsize: 5 }],
  }),

  // ---------------------------------------------------------------- keys (chords)
  ...chords({
    rhodes: ["Electric piano", "gm_epiano1", 62, { release: 0.35, lpf: 3400, room: 0.24, delay: 0.1 }],
    rhodesdark: ["Dark electric", "gm_epiano1", 60, { release: 0.4, lpf: sweep(700, 1900, 8), room: 0.32, roomsize: 3, delay: 0.16 }],
    lofikeys: ["Worn tape keys", "gm_epiano1", 60, { release: 0.3, lpf: 1500, vib: 0.8, vibmod: 0.13, distort: 0.3, room: 0.2 }],
    pianohouse: ["House piano", "piano", 65, { release: 0.1, hpf: 190, distort: 0.25, room: 0.16 }],
    felt: ["Felt piano", "gm_piano", 63, { release: 0.9, lpf: 2800, room: 0.42, roomsize: 5 }],
    organ90: ["Club organ", "sine", 63, { fm: 1.1, fmh: 2, fmdecay: 0.1, fmsustain: 0.5, attack: 0.002, decay: 0.14, sustain: 0.6, release: 0.04, room: 0.14 }],
    organstab: ["Organ stab", "sine", 63, { fm: 1.5, fmh: 2, fmdecay: 0.07, fmsustain: 0.3, attack: 0.002, decay: 0.15, sustain: 0, release: 0.04, hpf: 150, distort: 0.25, room: 0.18 }],
    tapepiano: ["Tape piano", "gm_piano", 62, { release: 0.5, lpf: 1700, vib: 0.7, vibmod: 0.12, distort: 0.25, room: 0.26, roomsize: 3 }],
    tapeguitar: ["Tape guitar", "gm_acoustic_guitar_nylon", 60, { release: 0.4, lpf: 2300, vib: 0.6, vibmod: 0.08, room: 0.22 }],
    dubchord: ["Dub chord", "sawtooth", 62, { decay: 0.19, sustain: 0, release: 0.08, lpf: sweep(380, 1100, 12), lpq: 4, lpenv: 1.7, lpdecay: 0.13, hpf: 210, delay: 0.5, delaysync: "3/16", delayfeedback: 0.62, room: 0.35, roomsize: 5 }],
    dubchordlong: ["Dub chord long", "sawtooth", 61, { attack: 0.004, decay: 0.55, sustain: 0, release: 0.2, lpf: sweep(300, 850, 16), lpq: 3, lpenv: 1.5, lpdecay: 0.35, hpf: 180, delay: 0.45, delaysync: "3/16", delayfeedback: 0.65, room: 0.45, roomsize: 6 }],
    stab: ["Tight stab", "supersaw", 62, { unison: 3, detune: 0.2, decay: 0.17, sustain: 0, release: 0.05, lpf: sweep(600, 1500, 8), lpq: 3, lpenv: 2, lpdecay: 0.1, hpf: 170, room: 0.2 }],
    rave: ["Rave stab", "supersaw", 63, { unison: 3, detune: 0.3, decay: 0.24, sustain: 0.1, release: 0.06, lpf: 1900, lpenv: 1.5, lpdecay: 0.12, hpf: 200, distort: 0.6, room: 0.24 }],
    hollowstab: ["Hollow stab", "pulse", 63, { pw: 0.3, decay: 0.13, sustain: 0, release: 0.04, lpf: sweep(700, 2100, 8), lpq: 4, lpenv: 1.6, lpdecay: 0.08, hpf: 220, delay: 0.25, delaysync: "3/16", room: 0.2 }],
    supersaw: ["Supersaw chords", "supersaw", 64, { unison: 5, detune: 0.28, spread: 0.9, attack: 0.012, sustain: 0.85, release: 0.22, lpf: sweep(1300, 5200, 16), lpq: 1.2, hpf: 190, room: 0.3, roomsize: 4 }],
    filterdisco: ["Filter chords", "sawtooth", 64, { decay: 0.3, sustain: 0.55, release: 0.05, lpf: sweep(420, 3400, 8, "sine"), lpq: 5, hpf: 180, distort: 0.35, room: 0.12 }],
    strings: ["Synth strings", "gm_string_ensemble_1", 65, pad(0.06, 0.4, { lpf: 4200, room: 0.3, roomsize: 3 })],
    stringslow: ["Slow strings", "gm_string_ensemble_1", 64, pad(1.1, 1.8, { lpf: sweep(900, 3400, 16), room: 0.42, roomsize: 6 })],
    warm: ["Warm pad", "gm_pad_warm", 61, pad(0.5, 1.3, { lpf: sweep(700, 2200, 16), room: 0.36, roomsize: 5 })],
    haze: ["Analog haze", "supersaw", 60, pad(0.7, 1.4, { unison: 5, detune: 0.22, spread: 0.85, lpf: sweep(320, 1300, 16), lpq: 1.5, room: 0.36, roomsize: 5 })],
    halo: ["Halo", "gm_pad_halo", 66, pad(0.9, 1.8, { room: 0.42, roomsize: 6 })],
    choir: ["Choir", "gm_choir_aahs", 62, pad(0.7, 1.4, { lpf: 3000, room: 0.45, roomsize: 6 })],
    bowedpad: ["Bowed metal", "gm_pad_bowed", 58, pad(1.3, 2.2, { lpf: 2600, room: 0.45, roomsize: 7 })],
    airpad: ["Air pad", "gm_pad_new_age", 62, pad(0.8, 1.7, { lpf: sweep(900, 3600, 16), room: 0.4, roomsize: 6 })],
    glass: ["Glass", "wineglass_slow", 68, pad(0.6, 1.8, { room: 0.45, roomsize: 6, delay: 0.15 })],
    vibes: ["Vibraphone", "gm_vibraphone", 66, { release: 0.8, room: 0.32, roomsize: 4, delay: 0.14 }],
  }),

  // ---------------------------------------------------------------- lead
  ...notes("lead", 4, {
    softpluck: ["Soft pluck", "triangle", { decay: 0.2, sustain: 0, release: 0.06, lpf: 1500, lpenv: 1.6, lpdecay: 0.1, delay: 0.32, delaysync: "3/16", delayfeedback: 0.45, room: 0.24, roomsize: 3 }],
    sawpluck: ["Saw pluck", "sawtooth", { decay: 0.2, sustain: 0, release: 0.05, lpf: sweep(480, 1700, 16), lpq: 4, lpenv: 2.4, lpdecay: 0.1, delay: 0.3, delaysync: "3/16", delayfeedback: 0.5, room: 0.24, roomsize: 3 }],
    bleep: ["Bleep", "sine", { decay: 0.1, sustain: 0, release: 0.03, distort: 0.3, delay: 0.28, delaysync: "3/16", delayfeedback: 0.5, room: 0.2 }],
    hollow: ["Hollow pulse", "pulse", { pw: 0.28, decay: 0.15, sustain: 0, release: 0.04, lpf: sweep(700, 2600, 12), lpq: 3, delay: 0.26, delaysync: "3/16", delayfeedback: 0.45, room: 0.2 }],
    fmbell: ["FM bell", "sine", { fm: 2.4, fmh: 3.5, fmdecay: 0.35, fmsustain: 0.1, decay: 0.8, sustain: 0, release: 0.3, delay: 0.3, delaysync: "3/16", delayfeedback: 0.5, room: 0.4, roomsize: 5 }],
    fmwood: ["FM wood", "sine", { fm: 4, fmh: 1.5, fmdecay: 0.05, fmsustain: 0, decay: 0.16, sustain: 0, release: 0.05, delay: 0.25, delaysync: "3/16", delayfeedback: 0.45, room: 0.22 }],
    trance: ["Wide saw pluck", "supersaw", { unison: 5, detune: 0.2, spread: 0.8, decay: 0.26, sustain: 0, release: 0.08, lpf: sweep(700, 2600, 16), lpenv: 2, lpdecay: 0.13, hpf: 180, delay: 0.36, delaysync: "3/16", delayfeedback: 0.5, room: 0.34, roomsize: 4 }],
    anthem: ["Anthem saw", "supersaw", { unison: 5, detune: 0.24, spread: 0.7, attack: 0.006, decay: 0.3, sustain: 0.6, release: 0.16, lpf: sweep(1800, 5200, 16), hpf: 220, delay: 0.34, delaysync: "3/16", delayfeedback: 0.45, room: 0.36, roomsize: 5 }],
    acidlead: ["Acid line", "sawtooth", { sustain: 0.9, release: 0.03, lpf: sweep(320, 1500, 16), lpq: 13, lpenv: 2.8, lpdecay: 0.14, ftype: "24db", distort: 1.1, hpf: 140, delay: 0.2, delaysync: "3/16", room: 0.14 }, true, 2],
    hoover: ["Hoover", "supersaw", { unison: 5, detune: 0.55, spread: 0.7, penv: -7, pdecay: 0.12, attack: 0.01, sustain: 0.9, release: 0.1, lpf: 2600, hpf: 220, distort: 0.9, room: 0.26, roomsize: 3 }, false, 3],
    whistle: ["Sine lead", "sine", { attack: 0.03, sustain: 0.9, release: 0.18, vib: 5, vibmod: 0.12, distort: 0.25, delay: 0.32, delaysync: "3/16", delayfeedback: 0.5, room: 0.34, roomsize: 4 }, true],
    kalimba: ["Kalimba", "gm_kalimba", { release: 0.5, delay: 0.24, delaysync: "3/16", delayfeedback: 0.4, room: 0.3, roomsize: 3 }],
    marimba: ["Marimba", "gm_marimba", { release: 0.3, delay: 0.16, delaysync: "3/16", room: 0.26, roomsize: 3 }],
    musicbox: ["Music box", "gm_music_box", { release: 0.9, delay: 0.26, delaysync: "3/8", delayfeedback: 0.45, room: 0.42, roomsize: 5 }, false, 5],
    celesta: ["Celesta", "gm_celesta", { release: 0.8, delay: 0.26, delaysync: "3/8", delayfeedback: 0.45, room: 0.42, roomsize: 5 }],
    glock: ["Glockenspiel", "gm_glockenspiel", { release: 0.9, delay: 0.26, delaysync: "3/8", delayfeedback: 0.45, room: 0.42, roomsize: 5 }, false, 5],
    tubular: ["Tubular bell", "gm_tubular_bells", { release: 1.6, delay: 0.2, delaysync: "3/8", room: 0.5, roomsize: 7 }, false, 3],
    vibeslead: ["Vibraphone", "gm_vibraphone", { release: 0.8, delay: 0.24, delaysync: "3/16", room: 0.36, roomsize: 4 }],
    glasslead: ["Wine glass", "wineglass", { attack: 0.04, release: 1.6, delay: 0.3, delaysync: "3/8", delayfeedback: 0.5, room: 0.5, roomsize: 7 }],
    koto: ["Koto", "gm_koto", { release: 0.6, delay: 0.24, delaysync: "3/16", room: 0.34, roomsize: 4 }],
    nylon: ["Nylon guitar", "gm_acoustic_guitar_nylon", { release: 0.4, delay: 0.16, delaysync: "3/16", room: 0.3, roomsize: 3 }],
    feltlead: ["Felt piano", "gm_piano", { release: 1.1, lpf: 3200, delay: 0.24, delaysync: "3/8", delayfeedback: 0.45, room: 0.48, roomsize: 6 }],
    rhodeslead: ["Electric piano", "gm_epiano1", { release: 0.5, delay: 0.24, delaysync: "3/16", room: 0.3, roomsize: 3 }],
    vox: ["Vocal chop", "gm_lead_6_voice", { release: 0.08, hpf: 260, delay: 0.3, delaysync: "3/16", delayfeedback: 0.5, room: 0.32, roomsize: 4 }],
    voxhigh: ["High vocal chop", "gm_lead_6_voice", { release: 0.05, hpf: 420, delay: 0.22, delaysync: "3/16", delayfeedback: 0.4, room: 0.26, roomsize: 3 }, false, 5],
    tapevibes: ["Tape vibraphone", "gm_vibraphone", { release: 0.6, lpf: 2400, vib: 0.7, vibmod: 0.12, delay: 0.14, delaysync: "3/16", room: 0.28, roomsize: 3 }],
    tapenylon: ["Tape guitar", "gm_acoustic_guitar_nylon", { release: 0.4, lpf: 2600, vib: 0.6, vibmod: 0.08, delay: 0.12, delaysync: "3/16", room: 0.26, roomsize: 3 }],
    oohs: ["Oohs", "gm_voice_oohs", { attack: 0.03, release: 0.3, hpf: 220, delay: 0.26, delaysync: "3/16", delayfeedback: 0.45, room: 0.42, roomsize: 5 }],
    organlead: ["Organ riff", "sine", { fm: 1.1, fmh: 2, fmdecay: 0.12, fmsustain: 0.5, attack: 0.002, decay: 0.16, sustain: 0.55, release: 0.04, delay: 0.16, delaysync: "3/16", room: 0.2 }],
    siren: ["Dub siren", "square", { sustain: 0.8, release: 0.05, vib: 7, vibmod: 5, lpf: 1300, delay: 0.5, delaysync: "3/16", delayfeedback: 0.68, room: 0.34, roomsize: 5 }],
  }),

  // ---------------------------------------------------------------- air
  ...Object.fromEntries(
    (
      [
        ["vinyl", "Vinyl crackle", "vinyl", {}],
        ["rain", "Rain", "gm_fx_rain", { hpf: 500, room: 0.1 }],
        ["sea", "Sea", "gm_seashore", { room: 0.1 }],
        ["wind", "Wind", "wind", { room: 0.25, roomsize: 6 }],
        ["space", "Machine room", "space", { room: 0.25, roomsize: 6 }],
        ["birds", "Birds", "gm_bird_tweet", { room: 0.3, roomsize: 5 }],
        ["radio", "Radio static", "static", { hpf: 400, room: 0.2, roomsize: 4 }],
        ["hum", "Tape hiss", "pink", { hpf: 1400, lpf: 9000 }],
      ] as [string, string, string, Fx][]
    ).map(([id, label, s, fx]) => [id, { label, track: "air" as const, play: "bed" as const, s, fx: { attack: 1.2, release: 1.6, sustain: 1, ...fx } }]),
  ),
  ...Object.fromEntries(
    (
      [
        ["airhalo", "Halo haze", "gm_pad_halo", 74, { attack: 1.6, release: 2.4, sustain: 1, hpf: 400, room: 0.6, roomsize: 8 }],
        ["airchoir", "Far choir", "gm_choir_aahs", 69, { attack: 1.4, release: 2.2, sustain: 1, hpf: 350, lpf: sweep(900, 3200, 16), room: 0.65, roomsize: 8 }],
        ["airstrings", "High strings", "gm_string_ensemble_1", 76, { attack: 1.4, release: 2, sustain: 1, hpf: 500, lpf: sweep(1600, 5200, 16), room: 0.55, roomsize: 7 }],
        ["airbowed", "Bowed drone", "gm_pad_bowed", 52, { attack: 1.8, release: 2.6, sustain: 1, lpf: sweep(500, 2200, 12), room: 0.5, roomsize: 8 }],
        ["airglass", "Glass cloud", "wineglass_slow", 78, { attack: 0.6, release: 2.4, sustain: 1, hpf: 400, room: 0.65, roomsize: 8, delay: 0.25, delaysync: "3/8" }],
      ] as [string, string, string, number, Fx][]
    ).map(([id, label, s, center, fx]) => [id, { label, track: "air" as const, play: "chord" as const, s, center, fx }]),
  ),
};

// Recorded sounds are voices as well. They are looked up, never listed, so the generator only picks from the library.
Object.setPrototypeOf(VOICES, new Proxy({}, { get: (_, id) => (typeof id === "string" ? readOwn(id) : undefined) }));

/** Loudness that puts a voice at its place in the mix, in dB. */
export const levelOf = (id: string) => LEVELS[id] ?? ownLevel(id) ?? 0;

/** What a sound is used for. Drum sounds only trade places with their own kind: a closed hat with a closed hat. */
export function kindOf(id: string): string {
  const { play, track } = VOICES[id];
  if (play !== "hit") return play;
  if (track === "hats") return /^rd|crash/.test(id) ? "ride" : id.startsWith("shaker") ? "shaker" : /^oh|^hisslong/.test(id) ? "open" : "closed";
  if (track === "clap") return id.startsWith("rim") ? "rim" : "clap";
  return track;
}

/** Sounds that swell in. They need long notes: a short one is over before it can be heard. */
export const isSlow = (id: string) => Number(VOICES[id].fx.attack ?? 0) >= 0.3;
/** Sounds that are over at once. They need a rhythm: a long note is no more than a short one. */
export const isShort = (id: string) => VOICES[id].play !== "hit" && Number(VOICES[id].fx.sustain ?? 1) <= 0.1;

export const voicesFor = (track: TrackId) => Object.keys(VOICES).filter((id) => VOICES[id].track === track);
/** Everything that can be picked by hand for a part: its voices, and the recorded sounds. */
export const choicesFor = (track: TrackId) => [...ownVoicesFor(track), ...voicesFor(track)];
