// Steps of a scale and MIDI notes. A melody in steps can move to any key.

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** What a note is counted from: the notes of the scale in semitones, the pitch class of the key note, and its octave. 3 is the one from C3 (48). */
export interface Home {
  steps: number[];
  root: number;
  oct: number;
}

/** MIDI note of a scale step, with semitones outside the scale. */
export const midiOf = ({ steps, root, oct }: Home, p: number, a = 0): number =>
  12 * (oct + 1) + root + steps[mod(p, steps.length)] + 12 * Math.floor(p / steps.length) + a;

/** The scale step closest to a MIDI note, and the semitones that are missing. */
export function stepOf({ steps, root, oct }: Home, midi: number): { p: number; a: number } {
  const above = midi - 12 * (oct + 1) - root, pc = mod(above, 12);
  let best = 0;
  for (let i = 1; i < steps.length; i++) if (Math.abs(steps[i] - pc) < Math.abs(steps[best] - pc)) best = i;
  return { p: best + Math.floor(above / 12) * steps.length, a: pc - steps[best] };
}
