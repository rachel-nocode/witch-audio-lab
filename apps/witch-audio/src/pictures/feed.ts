// What the pictures are drawn from: the music as it is heard right now. When nothing plays,
// it runs the song silently at half light, so the picture is never dead.
import { app } from "../app/app.ts";
import { chordAt } from "../brain/harmony.ts";
import { VOICES } from "../brain/voices.ts";
import { stepToMidi } from "../brain/theory.ts";
import { liveLayers } from "../brain/code.ts";
import { layersOn } from "../brain/form.ts";
import { engine } from "../engine/engine.ts";
import { STEMS } from "../engine/console-types.ts";
import { sectionStart } from "../engine/conductor.ts";
import { HEAT } from "./pads.ts";
import { pitchOf } from "../sound/names.ts";
import { TRACKS, isOpen, trackIndex } from "../types.ts";
import type { Chord, Section, Song } from "../types.ts";

export const BANDS = 64;
export const WAVE = 256;
/** The picture of the last beats: pitches from low to high, by thirty-seconds. */
export const PAST = { rows: BANDS / 2, cols: HEAT + 2 };
/** Quieter than this counts as silence, in dB. */
export const FLOOR = -30;

/** A note in the pictures. Times are in seconds on the feed's own clock. */
export interface Mark {
  t: number;
  dur: number;
  /** Index of the track. */
  i: number;
  /** MIDI note, or 0 for drums and textures. */
  midi: number;
  gain: number;
}

class Feed {
  /** Seconds on a clock that never jumps. */
  now = 0;
  dt = 0;
  playing = false;
  song: Song = app.song;
  /** Bars since the start, smooth. Its fraction is the place in the bar. */
  bar = 0;
  /** Bar number inside the song, from 0. */
  cycle = 0;
  section: Section = app.song.sections[0];
  sectionIndex = 0;
  /** 0..1 through the section. */
  sectionAt = 0;
  bpm = 120;
  line = "";
  chord: Chord | undefined;
  /** Loudness of each track, 0..1 on a dB scale, falling gently. */
  readonly level = new Float32Array(STEMS);
  readonly peak = new Float32Array(STEMS);
  /** Jumps to the note's strength when it starts, then fades. */
  readonly pulse = new Float32Array(STEMS);
  /** The mix by pitch, low to high, 0..1. */
  readonly bands = new Float32Array(BANDS);
  readonly wave = new Float32Array(WAVE);
  /** The bands of the last beats, column by column. The newest one is `at`, and `old` is its age from 0 to 1. */
  readonly past = { cells: new Float32Array(PAST.rows * PAST.cols), at: 0, old: 0 };
  /** How full the music is right now, 0..1. */
  energy = 0;
  /** How loud the mix is, in dB below the most that a file can hold. */
  loud = FLOOR;
  readonly marks: Mark[] = [];
  private seenUpTo = 0;
  private lastStep = -1;
  private last = 0;
  private scope: AnalyserNode | null = null;
  private readonly bins = new Uint8Array(1024);
  private readonly samples = new Float32Array(2048);
  /** Average power of the last moments. */
  private power = 0;
  /** Where the feed's clock stands against the audio clock. */
  private shift = 0;

  /** Position in sixteenths since the start. */
  get step() {
    return this.bar * 16;
  }

  /** 0 right on the beat, 1 just before the next. */
  get beat() {
    return (this.bar * 4) % 1;
  }

  tick(ms: number) {
    const s = ms / 1000;
    this.dt = Math.min(0.1, Math.max(0.001, s - this.last));
    this.last = s;
    this.now += this.dt;
    const where = engine.where();
    this.playing = where !== null;
    this.song = where?.song ?? app.song;
    this.bpm = where?.bpm ?? this.song.bpm;
    const fall = Math.exp(-this.dt * 7);
    for (let i = 0; i < STEMS; i++) this.pulse[i] *= Math.exp(-this.dt * (i < 4 ? 9 : 5));
    if (where) {
      this.bar = where.count;
      this.cycle = where.place.cycle;
      this.sectionIndex = where.place.section;
      this.section = this.song.sections[this.sectionIndex] ?? this.song.sections[0];
      this.sectionAt = (where.place.bar + where.at) / this.section.bars;
      this.line = where.line;
      this.hear();
    } else {
      this.dream();
    }
    this.chord = this.song.chords.length ? chordAt(this.song.chords, Math.floor((this.cycle + (this.bar % 1)) * 16)) : undefined;
    this.listen(fall);
    this.keep();
    while (this.marks.length && this.marks[0].t + this.marks[0].dur < this.now - 12) this.marks.shift();
    if (this.marks.length > 500) this.marks.splice(0, 100);
  }

  /** Takes in the notes that have reached the ears since the last picture, and those about to. */
  private hear() {
    const heard = engine.heardAt, from = this.seenUpTo;
    this.shift = this.now - heard;
    for (const n of engine.seen) {
      if (n.t <= from || n.t > heard) continue;
      const i = trackIndex(n.track), gain = Math.min(1, Number(n.ev.value.gain ?? 0.8));
      this.pulse[i] = Math.max(this.pulse[i], 0.35 + 0.65 * gain);
      // A note can still be cut short, so its length is read when it is needed.
      this.marks.push({ t: n.t + this.shift, get dur() { return n.dur; }, i, midi: pitchOf(n.ev.value) ?? 0, gain });
    }
    this.seenUpTo = heard;
  }

  /** Steps through the song without sound. */
  private dream() {
    this.seenUpTo = 0;
    const { song } = this;
    this.sectionIndex = Math.min(app.section, song.sections.length - 1);
    this.section = song.sections[this.sectionIndex];
    this.bar += (this.dt * song.bpm) / 240;
    const inSection = this.bar % this.section.bars;
    this.cycle = sectionStart(song, this.sectionIndex) + Math.floor(inSection);
    this.sectionAt = inSection / this.section.bars;
    this.line = "";
    const step = Math.floor(this.step);
    if (step === this.lastStep) return;
    this.lastStep = step;
    const sixteenth = 15 / song.bpm;
    for (const id of TRACKS) {
      const track = song.tracks[id], i = trackIndex(id);
      if (!isOpen(song, id) || track.code !== undefined) continue;
      const live = liveLayers(track);
      for (const l of live.slice(0, layersOn(live.length, this.section.on[id]))) {
        const at = step % l.steps, voice = VOICES[l.voice];
        const add = (gain: number, dur: number, midi: number) => {
          this.pulse[i] = Math.max(this.pulse[i], gain * 0.6);
          this.marks.push({ t: this.now, dur: dur * sixteenth, i, midi, gain: gain * 0.6 });
        };
        for (const h of l.hits) if (h.s === at) add(h.v, 1, 0);
        for (const n of l.notes) if (n.s === at) {
          if (voice.play === "chord") for (const m of this.chord?.notes ?? []) add(n.v, n.d, m);
          else add(n.v, n.d, stepToMidi(song.root, song.scale, l.oct, n.p, n.a));
        }
        if (voice.play === "chord" && !l.notes.length && at === 0) for (const m of this.chord?.notes ?? []) add(0.6, 16, m);
      }
    }
  }

  private keep() {
    const { past, bands } = this;
    for (past.old += (this.dt * this.bpm) / 7.5; past.old > 1; past.old--) {
      past.at = (past.at + 1) % PAST.cols;
      for (let r = 0; r < PAST.rows; r++) past.cells[past.at * PAST.rows + r] = Math.max(bands[r * 2], bands[r * 2 + 1]);
    }
  }

  /** Takes the loudness from the sound itself, averaged over about a third of a second. */
  private weigh(samples: ArrayLike<number>) {
    let sum = 0;
    for (let k = 0; k < samples.length; k++) sum += samples[k] ** 2;
    this.power += (sum / (samples.length || 1) - this.power) * (1 - Math.exp(-this.dt * 5));
    this.loud = Math.max(FLOOR, 10 * Math.log10(this.power + 1e-9));
  }

  private listen(fall: number) {
    const desk = engine.desk;
    if (desk && !this.scope) {
      this.scope = new AnalyserNode(desk.ac, { fftSize: 2048, smoothingTimeConstant: 0.6, minDecibels: -84, maxDecibels: -18 });
      desk.output.destinationGain.connect(this.scope);
    }
    let sum = 0;
    const levels = engine.levels;
    for (let i = 0; i < STEMS; i++) {
      const x = this.playing && levels ? Math.max(0, Math.min(1, (20 * Math.log10(levels[i] + 1e-5) + 44) / 40)) : this.pulse[i] * 0.55;
      this.level[i] = Math.max(x, this.level[i] * fall);
      this.peak[i] = Math.max(this.level[i], this.peak[i] - this.dt * 0.35);
      sum += this.level[i];
    }
    this.energy += (Math.min(1, sum / 4.5) - this.energy) * Math.min(1, this.dt * 4);
    if (this.playing && this.scope) {
      const { scope, bins, samples } = this;
      scope.getByteFrequencyData(bins);
      scope.getFloatTimeDomainData(samples);
      this.weigh(samples);
      const hz = scope.context.sampleRate / scope.fftSize;
      for (let b = 0; b < BANDS; b++) {
        const lo = (32 * 430 ** (b / BANDS)) / hz, hi = (32 * 430 ** ((b + 1) / BANDS)) / hz;
        let top = 0;
        for (let k = Math.floor(lo); k <= Math.max(Math.floor(lo), Math.ceil(hi) - 1) && k < 1024; k++) top = Math.max(top, bins[k]);
        // Highs are quieter by nature, so they get a little lift to be seen.
        this.bands[b] = Math.max((top / 255) * (0.82 + (0.4 * b) / BANDS), this.bands[b] * fall);
      }
      // Starting where the wave rises through zero keeps the drawing steady.
      let from = 0;
      for (let k = 1; k < 700; k++) if (samples[k - 1] <= 0 && samples[k] > 0) { from = k; break; }
      for (let k = 0; k < WAVE; k++) this.wave[k] = samples[from + k * 5] ?? 0;
      return;
    }
    this.weigh([]);
    // Without sound, draw the wave and spectrum the notes would make.
    for (let b = 0; b < BANDS; b++) this.bands[b] *= fall;
    for (const m of this.marks) {
      const age = this.now - m.t;
      if (age > m.dur + 0.25 || age < 0) continue;
      const lit = m.gain * Math.exp(-age * 2.5) * 0.8;
      const at = m.midi ? ((m.midi - 24) / 84) * BANDS * 0.8 : [4, 34, 54, 42][m.i] ?? 20;
      for (let k = -2; k <= 2; k++) {
        const b = Math.round(at + k);
        if (b >= 0 && b < BANDS) this.bands[b] = Math.max(this.bands[b], lit * (1 - Math.abs(k) * 0.28));
      }
    }
    const p = this.pulse;
    for (let k = 0; k < WAVE; k++) {
      const x = k / WAVE;
      this.wave[k] = 0.22 * (p[0] * Math.sin(x * 12) + p[4] * Math.sin(x * 25 + this.now) * 0.8 + p[5] * Math.sin(x * 57 + this.now * 2) * 0.4 + p[6] * Math.sin(x * 88) * 0.35 + p[2] * Math.sin(k * 2.7) * 0.2);
    }
  }
}

export const feed = new Feed();
