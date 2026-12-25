import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OCTAVE, newLine, shiftAt, toMidi, unroll } from '../src/line.js';

// A minor: Am for two bars, F for one, G for one.
const song = { root: 9, steps: [0, 2, 3, 5, 7, 8, 10], chords: [{ bars: 2, bass: 9, notes: [57] }, { bars: 1, bass: 5, notes: [53] }, { bars: 1, bass: 7, notes: [55] }] };
const line = { part: 'bass', bars: 1, follow: true, notes: [{ s: 0, d: 2, p: 0, a: 0, v: 0.9 }] };

test('a line follows the chords, by the shortest way', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(bar => shiftAt(song, bar)), [0, 0, -2, -1, 0]);
  const { steps, notes } = unroll(line, song);
  assert.equal(steps, 64);
  assert.deepEqual(notes.map(n => [n.s, toMidi('bass', song, n)]), [[0, 45], [16, 45], [32, 41], [48, 43]]);
  assert.deepEqual(unroll({ ...line, follow: false }, song), { steps: 16, notes: line.notes });
});

test('chords of an odd length do not make the pattern endless', () => {
  assert.ok(unroll(line, { ...song, chords: [{ bars: 2.5, bass: 9, notes: [57] }] }).steps <= 256);
  assert.equal(unroll(line, { ...song, chords: [] }).steps, 16);
});

test('a new line fits its bars and has no note twice', () => {
  for (const part of Object.keys(OCTAVE)) for (const bars of [1, 2, 4]) for (let i = 0; i < 50; i++) {
    const notes = newLine(part, bars, 7);
    assert.ok(notes.length && notes.every(n => n.d >= 1 && n.s + n.d <= bars * 16));
    assert.equal(new Set(notes.map(n => `${n.s}/${n.p}`)).size, notes.length);
  }
});
