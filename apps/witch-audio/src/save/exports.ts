// Everything that can leave the app as a file.
import { songCode } from "../brain/code.ts";
import { bounce, bounceLoops } from "../engine/bounce.ts";
import { NAME } from "../name.ts";
import type { Song } from "../types.ts";
import { midiOf, wavOf, zipOf } from "./bytes.ts";
import { inClaude } from "../app/claude.ts";
import { fileName } from "./files.ts";
import { mp3Of } from "./mp3.ts";

export interface Export {
  id: string;
  label: string;
  /** What is inside, in plain words. */
  about: string;
  make: (song: Song, section: number, o: Making) => Promise<{ data: Blob; name: string }>;
}

export interface Making {
  /** Told how far it is, 0 to 1. */
  progress: (x: number) => void;
  /** Stops the work halfway. */
  signal: AbortSignal;
}

const readme = (song: Song) => `${song.name}\n${song.bpm} BPM\nMade with ${NAME}.\n`;

export const EXPORTS: Export[] = [
  {
    id: "mp3", label: "Song as MP3", about: "The whole song, ready to share",
    make: async (song, _, { progress, signal }) => {
      const audio = await bounce(song, { progress: (x) => progress(x * 0.8), signal });
      return { data: await mp3Of(audio, song.name, (x) => progress(0.8 + x * 0.2), signal), name: fileName(song.name, "mp3") };
    },
  },
  ...(inClaude ? [] : [{
    id: "wav", label: "Song as WAV", about: "Full quality, large file",
    make: async (song: Song, _: number, o: Making) => {
      const audio = await bounce(song, o);
      return { data: new Blob([wavOf(audio.getChannelData(0), audio.getChannelData(1), audio.sampleRate)], { type: "audio/wav" }), name: fileName(song.name, "wav") };
    },
  }]),
  {
    id: "loops", label: "Loops of this section", about: "One WAV per part, in a ZIP",
    make: async (song, section, o) => {
      const { parts, bars, sampleRate } = await bounceLoops(song, section, o);
      const files = parts.map((p) => ({ name: `${song.bpm}bpm-${bars}bars-${p.id}.wav`, data: wavOf(p.left, p.right, sampleRate) }));
      return { data: zipOf([...files, { name: "readme.txt", data: readme(song) }]), name: fileName(`${song.name} loops`, "zip") };
    },
  },
  {
    id: "midi", label: "Notes as MIDI", about: inClaude ? "MIDI and Strudel code, in a ZIP" : "Every note of the song, one track per part",
    make: async (song) => {
      const midi = await midiOf(song);
      return inClaude
        ? { data: zipOf([{ name: fileName(song.name, "mid"), data: midi }, { name: fileName(song.name, "strudel.js"), data: songCode(song) }, { name: "readme.txt", data: readme(song) }]), name: fileName(`${song.name} notes`, "zip") }
        : { data: new Blob([midi], { type: "audio/midi" }), name: fileName(song.name, "mid") };
    },
  },
];
