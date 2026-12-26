// Inside witch.audio: Veritas-8 plays a line of its own in the open song. The line loops on the
// song's clock, in its key, and can follow its chords. "In song" leaves it there for good.
import { chordAt } from '@repo/suite/chords';
import { TUNED, stepsIn } from '@repo/suite/link';
import { keepSound } from '@repo/suite/sounds';
import { midiOf, stepOf } from '@repo/suite/scale';
import { OCTAVE, homeOf, newLine, shiftAt, toMidi, unroll } from './line.js';

const $ = s => document.querySelector(s);
const ROWS = 8, STORE = 'veritas-8/songs', KEEP = 40;
/** What a preset is for, as a part of the song. */
const PART_FOR = { bass: 'bass', pad: 'air', lead: 'lead', pluck: 'keys', keys: 'keys', filter: 'lead' };
const HINT = 'Tap the grid, press New line, or record what you play on the pads.';
const TOUCH = { notes: 'Notes', chords: 'Chords', arp: 'Arp' };

const readStore = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };

export function joinSong(link, synth) {
  document.documentElement.classList.add('linked');
  for (const id of ['#line', '#touch']) $(id).hidden = false;

  let song = link.song, out = null;
  let line = { part: 'bass', bars: 1, notes: [], follow: true, alone: true };
  let page = 0, row = 0, inKey = true, touch = 'notes', latch = false, recording = false;
  const past = [];

  const scaleSize = () => song.steps.length;
  const home = () => homeOf(line.part, song);
  const say = text => { $('#lineSay').textContent = text; };

  // ── the clock ──────────────────────────────────────────
  let bars = [], whole = unroll(line, song);
  const heard = () => link.ac.currentTime - Math.min(0.3, link.ac.outputLatency || link.ac.baseLatency || 0);
  /** Where the song is right now, in sixteenths from its start. */
  function now() {
    const t = heard(), bar = link.playing && bars.find(b => t >= b.start && t < b.start + b.dur);
    return bar ? (bar.cycle + (t - bar.start) / bar.dur) * 16 : null;
  }
  const place = (step, length) => ((step % length) + length) % length;

  let arpAt = 0;
  let pass = 0, last = -1;   // a pass ends when the song starts over or jumps back
  function tick(stretch) {
    bars = [...bars.filter(b => !stretch.bars.some(x => x.start === b.start)), ...stretch.bars].slice(-6);
    const events = [], pool = touch === 'arp' ? arpNotes() : [];
    const add = (src, n, t, d, v) => { if (n >= 0 && n <= 127) events.push({ src, n, at: t, v }, { src, n, at: t + d, v: 0 }); };
    for (const { t, s, cycle, dur } of stepsIn(stretch)) {
      const step = cycle * 16 + s, at = place(step, whole.steps);
      if (step < last) pass++;
      last = step;
      for (const n of whole.notes) {
        // A note that was just recorded has already been heard this time round.
        if (n.s === at && !(n.born?.pass === pass && n.born.step >= step)) add('line', toMidi(line.part, song, n), t, (n.d - 0.06) * dur, n.v);
      }
      if (pool.length) {
        const { n, v } = pool[arpAt++ % pool.length];
        add('arp', n, t, dur * 0.8, v);
        if (recording) write(n, v, step, 1);
      }
    }
    if (events.length) synth.post({ t: 'at', events });
  }

  // ── pads: one note, a chord of the key, or an arpeggio ──
  const hands = new Map();   // what each finger holds
  const chordOn = midi => {
    const { p, a } = stepOf(home(), midi);
    return [0, 2, 4].map(up => midiOf(home(), p + up, a));
  };
  const arpNotes = () => {
    const low = [...new Map([...hands.values()].flatMap(h => h.notes.map(n => [n, { n, v: h.v }]))).values()].sort((a, b) => a.n - b.n);
    return [...low, ...low.map(({ n, v }) => ({ n: n + 12, v }))];
  };
  function on(n, v, src) {
    const key = `${src}/${n}`;
    if (latch && touch !== 'notes') {
      const same = [...hands.values()].some(h => h.n === n);
      for (const k of [...hands.keys()]) letGo(k);
      if (same) return;
    }
    const hand = { n, v, notes: touch === 'notes' ? [n] : chordOn(n), sounds: touch !== 'arp' || !link.playing };
    if (!hands.size) arpAt = 0;
    hands.set(key, hand);
    if (hand.sounds) for (const x of hand.notes) { synth.press(x, v, key); recordOn(x, v); }
  }
  function off(n, src) { if (!latch || touch === 'notes') letGo(`${src}/${n}`); }
  function letGo(key) {
    const hand = hands.get(key);
    if (!hand) return;
    hands.delete(key);
    if (hand.sounds) for (const x of hand.notes) { synth.release(x, key); recordOff(x); }
    if (!hands.size) synth.post({ t: 'unplan', src: 'arp' });
  }
  const letAllGo = () => { for (const k of [...hands.keys()]) letGo(k); };

  // ── recording and editing ──────────────────────────────
  const open = new Map();
  function write(midi, v, step, d) {
    const s = place(step, line.bars * 16), { p, a } = stepOf(home(), midi);
    const note = { s, d, p: p - (line.follow ? shiftAt(song, step / 16) : 0), a, v: Math.round(v * 100) / 100, born: { pass, step } };
    line.notes = [...line.notes.filter(n => n.s !== s || n.p !== note.p || n.a !== a), note];
    edited();
    return note;
  }
  function recordOn(midi, v) {
    const at = recording ? now() : null;
    if (at !== null) open.set(midi, { note: write(midi, v, Math.round(at), 1), at });
  }
  function recordOff(midi) {
    const { note, at } = open.get(midi) || {}, end = now();
    open.delete(midi);
    if (!note || end === null || !line.notes.includes(note)) return;
    note.d = Math.max(1, Math.min(line.bars * 16 - note.s, Math.round(end - at)));
    edited();
  }
  function remember() {
    past.push({ notes: line.notes, bars: line.bars });
    if (past.length > 50) past.shift();
  }
  /** The notes have changed. */
  function edited() {
    if (line.notes.length && $('#lineSay').textContent === HINT) say('');
    whole = unroll(line, song);
    drawRoll();
    drawButtons();
    cover();
    save();
    giveSoon(300);
  }

  // ── the roll ───────────────────────────────────────────
  const roll = $('#roll');
  let marks = [];
  const head = document.createElement('b');
  function drawRoll() {
    const from = page * 16;
    marks = line.notes.filter(n => n.s < from + 16 && n.s + n.d > from).map(n => {
      const el = document.createElement('i'), y = n.p - row, inside = y >= 0 && y < ROWS;
      el.style.left = `${(Math.max(n.s, from) - from) * 6.25}%`;
      el.style.width = `${(Math.min(n.s + n.d, from + 16) - Math.max(n.s, from)) * 6.25}%`;
      el.style.opacity = 0.45 + n.v * 0.55;
      if (inside) el.style.bottom = `${y * 100 / ROWS}%`;
      else { el.className = 'out'; el.style[y < 0 ? 'bottom' : 'top'] = 0; }
      return { n, el };
    });
    const names = Array.from({ length: ROWS }, (_, y) => {
      const el = document.createElement('span');
      el.textContent = synth.noteName(midiOf(home(), row + y));
      el.style.bottom = `calc(${(y + 0.5) * 100 / ROWS}% - 12px)`;
      return el;
    });
    roll.replaceChildren(...names, ...marks.map(m => m.el), head);
  }
  /** The place under a finger. */
  const under = e => {
    const r = roll.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (r.bottom - e.clientY) / r.height;
    return { s: page * 16 + Math.max(0, Math.min(15, Math.floor(x * 16))), p: row + Math.max(0, Math.min(ROWS - 1, Math.floor(y * ROWS))) };
  };
  let drag = null;
  roll.addEventListener('pointerdown', e => {
    if (e.button || drag) return;
    const { s, p } = under(e);
    drag = { id: e.pointerId, s, p, note: line.notes.find(n => n.p === p && s >= n.s && s < n.s + n.d) };
    roll.setPointerCapture(e.pointerId);
  });
  roll.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    const { s } = under(e);
    if (!drag.moved && s === drag.s) return;
    if (!drag.moved) {
      drag.moved = true;
      remember();
      if (!drag.note) line.notes = [...line.notes, drag.note = { s: drag.s, d: 1, p: drag.p, a: 0, v: 0.85 }];
      // The copy in the history stays as it is.
      else line.notes = line.notes.map(n => (n === drag.note ? drag.note = { ...n } : n));
    }
    const d = Math.max(1, s - drag.note.s + 1);
    if (d !== drag.note.d || !drag.shown) { drag.note.d = d; drag.shown = true; edited(); }
  });
  const letRoll = e => {
    if (drag?.id !== e.pointerId) return;
    const { note, moved, s, p } = drag;
    drag = null;
    if (moved || e.type === 'pointercancel') return;   // a scroll ends here too
    remember();
    line.notes = note ? line.notes.filter(n => n !== note) : [...line.notes, { s, d: 1, p, a: 0, v: 0.85 }];
    if (!note && !link.playing) hearOnce(midiOf(home(), p + (line.follow ? shiftAt(song, s / 16) : 0)));
    edited();
  };
  for (const type of ['pointerup', 'pointercancel']) roll.addEventListener(type, letRoll);
  function hearOnce(n) {
    const at = link.ac.currentTime + 0.02;
    synth.post({ t: 'at', events: [{ src: 'try', n, at, v: 0.85 }, { src: 'try', n, at: at + 0.22, v: 0 }] });
  }

  // ── buttons ────────────────────────────────────────────
  /** A row of buttons where one is chosen. */
  function choice(host, options, get, set) {
    const list = options.map(([value, label]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.addEventListener('click', () => { set(value); drawButtons(); });
      host.append(b);
      return () => b.setAttribute('aria-pressed', String(get() === value));
    });
    return () => list.forEach(draw => draw());
  }
  const press = (id, on) => $(id).setAttribute('aria-pressed', String(on));
  const choices = [
    choice($('#partSeg'), TUNED.map(p => [p, p]), () => line.part, setPart),
    choice($('#barsSeg'), [1, 2, 4].map(n => [n, String(n)]), () => line.bars, setBars),
    choice($('#pageSeg'), [0, 1, 2, 3].map(n => [n, String(n + 1)]), () => page, n => { page = n; drawRoll(); }),
    choice($('#touchSeg'), Object.entries(TOUCH), () => touch, t => { letAllGo(); touch = t; }),
  ];
  function drawButtons() {
    for (const draw of choices) draw();
    [...$('#pageSeg').children].forEach((b, i) => { b.hidden = i >= line.bars; });
    $('#pagePick').hidden = line.bars === 1;
    $('#line').style.setProperty('--part', `var(--${line.part})`);
    $('#alone').textContent = `Replace the ${line.part}`;
    $('#undo').disabled = !past.length;
    $('#clear').disabled = $('#inSong').disabled = !line.notes.length;
    $('#latch').disabled = touch === 'notes';
    press('#rec', recording); press('#follow', line.follow); press('#alone', line.alone);
    press('#inSong', kept); press('#latch', latch); press('#inKey', inKey);
  }
  function setPart(part) {
    if (part === line.part) return;
    if (kept) takeBack();
    line = { ...line, part, alone: part === 'bass' };
    letAllGo();
    route();
    synth.setOct(OCTAVE[part]);
    edited();
  }
  function setBars(n) {
    remember();
    // Longer: the line repeats. Shorter: the rest goes.
    const len = line.bars * 16, copies = Array.from({ length: Math.ceil(n / line.bars) }, (_, i) => line.notes.map(x => ({ ...x, s: x.s + i * len })));
    line = { ...line, bars: n, notes: copies.flat().filter(x => x.s < n * 16).map(x => ({ ...x, d: Math.min(x.d, n * 16 - x.s) })) };
    page = Math.min(page, n - 1);
    edited();
  }
  const tap = (id, fn) => $(id).addEventListener('click', () => { fn(); drawButtons(); });
  tap('#rec', () => {
    recording = !recording;
    if (recording) { remember(); if (!link.playing) link.play(); }
    say(recording ? 'Recording. Play the pads, the line repeats and you can add more.' : '');
  });
  tap('#newLine', () => { remember(); line.notes = newLine(line.part, line.bars, scaleSize()); if (!link.playing) link.play(); edited(); });
  tap('#undo', () => { const last = past.pop(); if (last) { Object.assign(line, last); page = Math.min(page, line.bars - 1); edited(); } });
  tap('#clear', () => { remember(); line.notes = []; edited(); });
  tap('#follow', () => { line.follow = !line.follow; edited(); });
  tap('#alone', () => { line.alone = !line.alone; edited(); });
  tap('#inSong', () => { if (kept) takeBack(); else { kept = true; giveSoon(0); say(`This line now stays in “${song.name}”, also when Veritas-8 is closed.`); } save(); });
  tap('#latch', () => { latch = !latch; if (!latch) letAllGo(); });
  tap('#inKey', () => { inKey = !inKey; synth.buildKeys(); });

  // ── what stays in the song ─────────────────────────────
  let kept = false, seen = false, sound = null, inIt = '', given = '', giveT = 0, turn = 0;
  const mine = new Set();   // sounds that this plugin plays itself while it is open
  const cover = () => link.cover([...mine, ...(line.alone && line.notes.length ? [line.part] : [])]);
  const giveSoon = wait => { clearTimeout(giveT); if (kept) giveT = setTimeout(give, wait); };
  const empty = part => ({ part, sound: '', steps: 16, oct: OCTAVE[part], notes: [] });

  /** The synth as an instrument of the song: a few notes of it, each held for as long as the line needs. */
  async function instrument(notes) {
    const midis = [...new Set(notes.map(n => toMidi(line.part, song, n)))].sort((a, b) => a - b);
    const patch = synth.dryValues(), dry = JSON.stringify(patch);
    const release = Math.min(2.5, synth.patch().aR), seconds = Math.min(7, Math.max(...notes.map(n => n.d)) * (15 / song.bpm) * 1.25 + release);
    const fits = sound && sound.dry === dry && sound.seconds >= seconds && midis.every(m => sound.zones.some(z => Math.abs(z - m) <= 3));
    if (fits) return sound.id;
    const zones = [];
    for (const m of midis) if (!zones.length || m > zones[zones.length - 1] + 2) zones.push(m + 2);
    const rate = link.ac.sampleRate, size = Math.ceil(seconds * rate), data = new Float32Array(zones.length * size);
    await Promise.all(zones.map(async (n, i) => {
      const off = new OfflineAudioContext(1, size, rate);
      await off.audioWorklet.addModule(synth.dsp);
      new AudioWorkletNode(off, 'veritas-8', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { params: patch, events: [{ n, at: 0, v: 0.85 }] } }).connect(off.destination);
      data.set((await off.startRendering()).getChannelData(0), i * size);
    }));
    const id = await keepSound({ name: `Veritas ${line.part}`, from: 'veritas-8', rate, data, zones, release });
    sound = { id, dry, seconds, zones };
    return id;
  }
  async function give() {
    const mineNow = ++turn, { steps, notes } = whole, { part, alone } = line, { dMix, dTime, rMix } = synth.patch();
    try {
      const gift = notes.length ? {
        part, steps, oct: OCTAVE[part], alone, sound: await instrument(notes),
        notes: notes.map(({ s, d, p, a, v }) => ({ s, d, p, a, v })),
        room: rMix, echo: dMix, echoTime: Math.max(1, Math.round(dTime / (15 / song.bpm))),
      } : empty(part);
      const text = JSON.stringify(gift);
      if (mineNow !== turn || !kept || text === given) return;
      given = text;
      if (gift.sound) mine.add(gift.sound);
      inIt = gift.sound;
      seen = false;
      cover();
      link.give([gift]);
      save();
    } catch (e) {
      console.error(e);
      kept = false;
      say('No room left on this device to keep the sound.');
      drawButtons();
    }
  }
  function takeBack() {
    leave();
    link.give([empty(line.part)]);
    say('');
  }
  /** From here on, nothing of the song belongs to this line any more. */
  function leave() {
    clearTimeout(giveT);
    turn++;
    kept = seen = false;
    given = inIt = '';
  }

  // ── the open song ──────────────────────────────────────
  const save = () => {
    const all = { ...readStore(), [song.id]: { line, patch: synth.patch(), kept, sound, at: Date.now() } };
    const newest = Object.entries(all).sort(([, a], [, b]) => b.at - a.at).slice(0, KEEP);
    try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(newest))); } catch { /* storage is off or full: the line only lives as long as the page */ }
  };
  let saveT = 0;
  function load({ line: l, patch, sound: s }) {
    line = l;
    line.notes.forEach(n => { delete n.born; });
    past.length = page = 0;
    synth.load(patch);
    sound = s;
    kept = seen = !!s && song.sounds.includes(s.id);
    if (kept) mine.add(inIt = s.id);
  }
  const route = () => { out?.disconnect(); out?.connect(link.input(line.part)); };
  function redraw() {
    whole = unroll(line, song);
    route();
    synth.setOct(OCTAVE[line.part]);
    drawRoll(); drawButtons(); cover();
  }
  function changed() {
    const was = song;
    song = link.song;
    if (!link.playing) {
      for (const src of ['line', 'arp']) synth.post({ t: 'unplan', src });
      bars = [];
      if (recording) { recording = false; say(''); }
    } else if (touch === 'arp') {
      // A chord that was held while the song stood still now goes round.
      for (const [key, h] of hands) if (h.sounds) { h.sounds = false; for (const x of h.notes) synth.release(x, key); }
    }
    if (was.id !== song.id) {
      clearTimeout(saveT);
      leave();
      const there = readStore()[song.id];
      // In a live set the line goes on into the next song, unless that one has a line of its own.
      if (there?.sound && song.sounds.includes(there.sound.id)) { load(there); return redraw(); }
    }
    // One step back in the DAW can take the line out again.
    if (song.sounds.includes(inIt)) seen ||= kept;
    else if (seen) leave();
    if (was.root !== song.root || was.scale !== song.scale) { letAllGo(); synth.buildKeys(); }
    whole = unroll(line, song);
    drawRoll();
    drawButtons();
  }

  // Phones only open the sound from a tap.
  for (const type of ['pointerdown', 'pointerup']) document.addEventListener(type, () => link.wake(), true);
  const offs = [];
  window.addEventListener('pagehide', () => {
    for (const end of offs) end();
    synth.close();
  });

  // Everything above has to be known to the page before it is told about changes.
  queueMicrotask(() => {
    const there = readStore()[song.id];
    if (there) load(there);
    else { synth.choose(4); line.alone = true; }
    redraw();
    if (!line.notes.length) say(HINT);
    offs.push(link.onChange(changed), link.onTick(tick));
  });

  let lit = '';
  return {
    on, off,
    plugIn(node) { out = node; route(); },
    /** The notes for the pads, or nothing for a whole keyboard. */
    pads(octave, count) {
      lit = '';   // the keys are new, so none of them is lit yet
      return inKey ? Array.from({ length: count }, (_, p) => midiOf({ ...home(), oct: octave }, p)).filter(n => n <= 127) : null;
    },
    /** The keyboard shows another octave, and the roll goes along. */
    moved() {
      const low = Number($('#keys .key')?.dataset.note);
      row = inKey && low >= 0 ? stepOf(home(), low).p : 0;
      drawRoll();
    },
    soundChanged() {
      clearTimeout(saveT);
      saveT = setTimeout(save, 500);
      // Every new sound takes room on the device, so it waits until the knobs rest.
      giveSoon(1500);
    },
    presetChosen(type) {
      // An echo in seconds becomes one in sixteenths of this song.
      const sixteenth = 15 / song.bpm;
      synth.set('dTime', Math.max(1, Math.min(6, Math.round(synth.patch().dTime / sixteenth))) * sixteenth);
      if (!kept && !line.notes.length) setPart(PART_FOR[type]);
    },
    frame(keys) {
      const at = now(), loop = line.bars * 16, step = at === null ? -1 : place(at, loop);
      head.hidden = step < page * 16 || step >= page * 16 + 16;
      if (!head.hidden) head.style.left = `${(step - page * 16) * 6.25}%`;
      for (const { n, el } of marks) el.classList.toggle('now', step >= n.s && step < n.s + n.d);
      // The keys that fit the chord of this moment.
      const chord = chordAt(song.chords, at === null ? 0 : at / 16), fits = (chord?.notes || []).map(n => n % 12).join();
      if (lit === `${fits}/${keys.size}`) return;
      lit = `${fits}/${keys.size}`;
      const list = fits.split(',').map(Number);
      for (const [n, el] of keys) {
        el.classList.toggle('fits', list.includes(n % 12));
        el.classList.toggle('key-note', n % 12 === song.root);
      }
    },
  };
}
