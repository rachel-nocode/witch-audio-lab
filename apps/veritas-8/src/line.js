// The line that Veritas-8 plays in a song: where its notes lie, and how it follows the chords.
import { midiOf, stepOf } from '@repo/suite/scale';

/** The octave each part of a song is at home in. */
export const OCTAVE = { bass: 2, keys: 3, lead: 4, air: 4 };
const pick = list => list[Math.floor(Math.random() * list.length)];
const chordBars = song => song.chords.reduce((n, c) => n + c.bars, 0) || 1;

/** The chord at a place in the song, counted in bars. */
export function chordAt(song, bar) {
  const total = chordBars(song);
  let at = ((bar % total) + total) % total;
  return song.chords.find(c => (at -= c.bars) < 0) || song.chords[0];
}
/** How many scale steps a chord lies above or below the key note, whichever is closer. */
export function shiftAt(song, bar) {
  const chord = chordAt(song, bar);
  return chord ? stepOf({ steps: song.steps, root: 0, oct: -1 }, ((chord.bass - song.root + 18) % 12) - 6).p : 0;
}
/** The whole pattern as it is heard. A line that follows the chords is written out until both begin again together. */
export function unroll(line, song) {
  if (!line.follow) return { steps: line.bars * 16, notes: line.notes };
  const total = chordBars(song);
  let bars = line.bars;
  while (bars % total && bars < 16) bars += line.bars;
  const notes = [];
  for (let from = 0; from < bars; from += line.bars) for (const n of line.notes) {
    notes.push({ ...n, s: from * 16 + n.s, p: n.p + shiftAt(song, from + n.s / 16) });
  }
  return { steps: bars * 16, notes };
}
export const homeOf = (part, song) => ({ steps: song.steps, root: song.root, oct: OCTAVE[part] });
export const toMidi = (part, song, { p, a }) => midiOf(homeOf(part, song), p, a);

const RHYTHMS = {
  bass: [[0, 3, 6, 10, 12], [0, 2, 3, 6, 8, 11, 14], [2, 6, 10, 14], [0, 3, 8, 11, 14], [0, 1, 4, 7, 8, 10, 13]],
  keys: [[0, 6, 10], [3, 6, 11, 14], [2, 6, 10, 14], [0, 3, 6, 12]],
  lead: [[0, 3, 6, 8, 11, 14], [2, 4, 7, 10, 12, 15], [0, 2, 6, 9, 12]],
  air: [[0], [0, 8]],
};
/** Writes a new line that suits the part. Every second bar answers the one before with small changes. */
export function newLine(part, bars, octave) {
  const rhythm = pick(RHYTHMS[part]), notes = [];
  const steps = part === 'bass' ? [0, 0, 0, octave, 4, 2, -1] : [0, 2, 4, 4, octave, octave + 2, 1];
  const motif = rhythm.map((s, i) => ({ s, p: part === 'bass' && !i ? 0 : pick(steps), v: s % 4 ? 0.65 : 0.9 }));
  for (let bar = 0; bar < bars; bar++) motif.forEach(({ s, p, v }, i) => {
    const gap = (rhythm[i + 1] ?? 16) - s, own = bar % 2 && i >= rhythm.length - 2 ? pick(steps) : p;
    const d = part === 'air' ? gap : Math.max(1, Math.min(gap, pick([1, 2, 2, 3])));
    const stack = part === 'keys' ? [0, 2, 4] : part === 'air' ? [0, 4, octave + 2] : [own];
    for (const q of stack) notes.push({ s: bar * 16 + s, d, p: q, a: 0, v });
  });
  return notes;
}
