// Renders a song to audio faster than real time, through the same conductor and the same desk.
import * as dough from "superdough";
import { withoutMoves } from "../brain/moves.ts";
import type { Place } from "../brain/performer.ts";
import { loadAll, setBankRate } from "../sound/bank.ts";
import { TRACKS, songBars, trackIndex } from "../types.ts";
import type { Song, TrackId } from "../types.ts";
import { actsOf, cuesOf, follow, heardIn, load, needsIn, needsOf, placeAt, planBar } from "./conductor.ts";
import type { Loaded, Playing } from "./conductor.ts";
import { METER, STEMS } from "./console-types.ts";
import { Desk } from "./desk.ts";
import { POLYPHONY, applyMix, engine, fire, letGo } from "./engine.ts";
import { AIM, fullest } from "./loudness.ts";
import { registerVoices } from "./voices.ts";
import { teach } from "./strudel.ts";

export interface BounceOptions {
  /** First section and number of bars. Leave both out for the whole song. */
  section?: number;
  bars?: number;
  /** Seconds of ringing out at the end. */
  tail?: number;
  sampleRate?: number;
  /** Fixed gain. Left out, a short test render finds the right one. */
  trim?: number;
  progress?: (x: number) => void;
  /** Repeat the first section instead of moving on. */
  hold?: boolean;
  /** One stereo pair per part instead of the mix. */
  stems?: boolean;
  /** Stops the work halfway. */
  signal?: AbortSignal;
}

/** Silence before the first beat, in seconds, so nothing starts at zero. */
const LEAD = 0.02;

/** Lends Strudel's engine an offline context, and gives the live one back unharmed afterwards. */
async function onLoan<T>(off: OfflineAudioContext, work: () => Promise<T>): Promise<T> {
  const live = engine.ac;
  // Strudel closes the old context when it gets a new one. Both are still needed here.
  const switchTo = (to: BaseAudioContext) => {
    const from = dough.getAudioContext() as { close?: () => Promise<void> };
    const { close } = from;
    from.close = async () => {};
    dough.setAudioContext(to as AudioContext);
    if (close) from.close = close;
  };
  // The live sound would only take time away from the export.
  await engine.rest();
  switchTo(off);
  try {
    return await work();
  } finally {
    if (live && engine.desk) {
      switchTo(live);
      dough.setSuperdoughAudioController(engine.desk);
      dough.setMaxPolyphony(POLYPHONY);
    }
  }
}

async function render(loaded: Loaded, o: Required<Pick<BounceOptions, "tail" | "sampleRate" | "trim">> & BounceOptions): Promise<{ audio: AudioBuffer; loudness: number }> {
  const { song } = loaded;
  const barSeconds = 240 / song.bpm;
  const bars = o.bars ?? songBars(song);
  const off = new OfflineAudioContext(o.stems ? STEMS * 2 : 2, Math.ceil((bars * barSeconds + o.tail + LEAD) * o.sampleRate), o.sampleRate);
  return onLoan(off, async () => {
    const [desk] = await Promise.all([Desk.create(off, { auto: false, trim: o.trim, stems: o.stems }), dough.initAudio({ maxPolyphony: 1e4 })]);
    dough.setSuperdoughAudioController(desk);
    if (o.stems) desk.splitTo(off.destination);
    applyMix(desk, song);
    desk.send({ type: "master", volume: 1 });
    let place: Place | null = placeAt(song, o.section ?? 0);
    let was: Playing | undefined;
    const now: Partial<Record<TrackId, number>> = {};
    const schedule = async (bar: number) => {
      if (!place) return;
      const start = LEAD + bar * barSeconds;
      const plan = planBar(loaded, place, was);
      for (const id of TRACKS) {
        if (Math.abs((now[id] ?? 0.5) - plan.filters[id]) < 0.004) continue;
        now[id] = plan.filters[id];
        desk.later(start, { type: "filter", i: trackIndex(id), value: plan.filters[id], glide: bar ? barSeconds * 0.3 : 0.01 });
      }
      desk.later(start, { type: "cues", list: cuesOf(plan, start, barSeconds) });
      desk.later(start, { type: "acts", list: actsOf(plan, start, barSeconds) });
      desk.later(start, { type: "grid", from: start, frames: (o.sampleRate * barSeconds) / 16 });
      await loadAll(needsIn(plan.list.map((x) => x.ev)));
      for (const [id, part] of plan.over) letGo(id, start, { part });
      const { cycle } = place;
      await Promise.all(heardIn(plan, cycle, song.swing).map(({ track, ev }) => fire(track, ev, start + ev.at * barSeconds, barSeconds, 1 / barSeconds, cycle)));
      // Nothing holds on after the last bar. What follows is only the ringing out.
      if (bar === bars - 1) {
        for (const id of TRACKS) letGo(id, start + barSeconds);
        desk.later(start + barSeconds, { type: "acts", list: [] });
      }
      was = plan.playing;
      place = follow(song, place, o.hold ?? false);
      await desk.synced();
    };
    // Bars are written just ahead of the render, so memory stays flat for long songs.
    const stops = typeof off.suspend === "function";
    const steps: Promise<void>[] = [];
    if (!stops) for (let b = 0; b < bars; b++) await schedule(b);
    else {
      await schedule(0);
      if (bars > 1) await schedule(1);
      for (let b = 2; b <= bars; b++) {
        const at = Math.max(0.01, LEAD + (b - 1) * barSeconds - barSeconds * 0.5);
        steps.push(off.suspend(at).then(async () => {
          o.signal?.throwIfAborted();
          if (b < bars) await schedule(b);
          o.progress?.(b / bars);
          await off.resume();
        }));
      }
    }
    // A render that is stopped halfway never finishes, so the first failed step ends the wait.
    const audio = await Promise.race([off.startRendering(), Promise.all(steps).then(() => new Promise<never>(() => {}))]);
    const loudness = desk.levels[METER.loudness] || -99;
    desk.close();
    return { audio, loudness };
  });
}

/** A section as one loop per part. Rooms and echoes ring over the seam, as they do when it plays on. */
export async function bounceLoops(song: Song, section: number, options: Pick<BounceOptions, "progress" | "signal"> = {}) {
  const bars = Math.min(8, song.sections[section].bars), sampleRate = 44100, frames = Math.round((bars * 240 * sampleRate) / song.bpm);
  // Fills, drops and what hands have played belong to the song, not to a loop.
  const plain: Song = { ...withoutMoves(song), drift: 0, twists: song.twists && { ...song.twists, change: 0 }, sections: song.sections.map((s, i) => (i === section ? { ...s, bars, end: "none" as const } : s)) };
  // Parts leave before the master chain, so there is no level to find first.
  const audio = await bounce(plain, { section, bars: bars * 2, tail: 0.1, sampleRate, hold: true, stems: true, trim: 1, ...options });
  const from = Math.round(LEAD * sampleRate) + frames, seam = Math.round(sampleRate * 0.02);
  const cut = (channel: number) => {
    const all = audio.getChannelData(channel), loop = all.slice(from, from + frames);
    // The end fades into what led up to the first beat, so a held note closes the circle without a click.
    for (let n = 0; n < seam; n++) {
      const at = frames - seam + n;
      loop[at] += (all[from - seam + n] - loop[at]) * ((n + 1) / seam);
    }
    return loop;
  };
  const peak = (c: Float32Array) => c.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
  const parts = TRACKS.map((id, i) => ({ id, left: cut(i * 2), right: cut(i * 2 + 1) })).filter((p) => Math.max(peak(p.left), peak(p.right)) > 1e-4);
  // No limiter has seen these. One gain for all of them keeps the balance and saves the loudest peak.
  const sides = parts.flatMap((p) => [p.left, p.right]), gain = 0.9 / Math.max(0.9, ...sides.map(peak));
  if (gain < 1) for (const c of sides) c.forEach((x, n) => { c[n] = x * gain; });
  return { bars, sampleRate, parts };
}

/** Renders a song, or a part of it, at an even loudness. */
export async function bounce(song: Song, options: BounceOptions = {}): Promise<AudioBuffer> {
  engine.lend(true);
  try {
    // Halfway through its start the live engine would take Strudel back. A device without sound can still make files.
    await engine.boot().catch(() => {});
    const sampleRate = options.sampleRate ?? 44100, { signal } = options;
    registerVoices();
    teach(dough);
    if (!engine.ac) setBankRate(sampleRate);
    const loaded = await load(song);
    await loadAll(needsOf(loaded, 0));
    signal?.throwIfAborted();
    let { trim } = options;
    if (trim === undefined) {
      // A quick listen where the most is heard sets the level for the whole song. Hands never move it.
      const full = fullest(song);
      const { loudness } = await render({ ...loaded, song: withoutMoves(song) }, { section: full, bars: Math.min(4, song.sections[full].bars), tail: 0.1, sampleRate, trim: 1, signal });
      trim = loudness > -60 ? Math.max(0.3, Math.min(4, 10 ** ((AIM[song.genre] - loudness) / 20))) : 1;
    }
    const { audio } = await render(loaded, { tail: 4, sampleRate, ...options, trim });
    return audio;
  } finally {
    engine.lend(false);
  }
}
