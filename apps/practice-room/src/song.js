// Inside witch.audio: the open song leads. A track follows its tempo without changing pitch, starts on
// its bars and stays on its beat. Parts of the song can step aside, and a loop can stay in the song.
import { onBeat } from '@repo/suite/beat';
import { BesideSong } from '@repo/suite/beside';

const $ = id => document.getElementById(id);
/** Below this nobody hears that the track is beside the beat, in seconds. */
const CLOSE = 0.008;
const MOST_BARS = 4;

/** `room` is the page: its state S, the sample rate, and what it can do. */
export function joinSong(link, room) {
  document.documentElement.classList.add('linked');
  const { S, sr } = room;
  let match = true, click = false, sent = 0, looked = 0, joinBar = false, busy = false;

  const beside = new BesideSong(link, { from: 'practice-room', waits: () => S.playing || S.waiting, tell: paint });
  beside.addButtons($('songParts'));

  const grid = () => (match && S.meta?.bpm > 0 ? beside.grid(S.meta.bpm, S.meta.offset) : null);
  const speedOf = g => beside.bpm / g.bpm;
  const placeNow = () => (S.pos + (S.playing ? (beside.now - S.posAt) * sr * speed() : 0)) / sr;
  function speed() {
    const g = grid();
    return g ? speedOf(g) : S.meta.speed / 100;
  }
  /** How far the track has to move to lie on the beat, in samples. */
  function off(pos) {
    const g = grid();
    return g ? beside.behind(g, pos / sr) * 60 / g.bpm * sr : 0;
  }

  function tick(stretch) {
    beside.tick(stretch);
    if (click && !(S.playing && S.meta?.cOn)) clicks(stretch);
    if (!match || !S.meta) return;
    if (Math.abs(speed() - sent) > 1e-6) { sent = speed(); room.push(); }
    if (!S.playing) return;
    if (joinBar) { joinBar = false; room.startPlay(); return; }
    // The last correction has to come back from the player before the next one.
    if (beside.now - looked < 0.4) return;
    const by = off(placeNow() * sr);
    if (Math.abs(by) < CLOSE * sr) return;
    looked = beside.now;
    room.send({ t: 'nudge', by });
  }

  // ── the click of the song, also without a track ──
  const sound = [1760, 1175].map(hz => {
    const n = Math.round(sr * 0.045), buffer = new AudioBuffer({ length: n, sampleRate: sr }), data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.sin(2 * Math.PI * hz * i / sr) * Math.exp(-i / sr * 110) * Math.min(1, i / 8);
    return buffer;
  });
  function clicks({ from, to, bars }) {
    for (const { start, dur } of bars) for (let k = 0; k < 4; k++) {
      const t = start + k * dur / 4;
      if (t < from || t >= to) continue;
      const src = new AudioBufferSourceNode(link.ac, { buffer: sound[k ? 1 : 0] });
      src.connect(new GainNode(link.ac, { gain: (S.meta?.cVol ?? 70) / 100 })).connect(room.out);
      src.start(t);
    }
  }

  // ── a loop that stays ──
  /** The A/B loop, or else the bar that plays now, in whole bars of the song. */
  function range() {
    const { meta: m } = S, g = beside.grid(m.bpm, m.offset), bar = 240 / g.bpm;
    if (m.loopA >= 0 && m.loopB > m.loopA) return { g, from: m.loopA / sr, bars: Math.max(1, Math.min(MOST_BARS, Math.round((m.loopB - m.loopA) / sr / bar))) };
    const into = S.playing && beside.beat !== null && match ? beside.beat % 4 * 60 / g.bpm : 0;
    return { g, from: onBeat(g, placeNow() - into), bars: 1 };
  }
  async function keep() {
    if (beside.kept) { beside.takeOut(); return paint(); }
    const { meta: m } = S;
    if (busy || !m) return;
    if (!m.dOn && !m.mOn) return room.say('Switch on the drums or the music first.', true);
    busy = true;
    try {
      const { g, from, bars } = range(), { id: song, bpm } = link.song, length = Math.round(bars * 240 / g.bpm * sr), pad = Math.round(sr / 2);
      const piece = await room.cut(Math.round(from * sr) - pad, length + 2 * pad);
      // The same player as on the page goes round twice. The second time its end runs smoothly into its start.
      const player = new window.PREngine(sr), size = Math.round(bars * 240 / bpm * sr);
      player.handle({ t: 'song', ...piece });
      player.handle({ t: 'set', v: { ...room.params(), speed: bpm / g.bpm, clickOn: false, countIn: 0, loopA: pad, loopB: pad + length } });
      player.handle({ t: 'play', from: pad });
      const L = new Float32Array(size), R = new Float32Array(size);
      for (let round = 0; round < 2; round++) player.render(L, R, size);
      await beside.keep({ id: m.id, song, name: m.name, data: L.map((x, i) => (x + R[i]) / 2), bars });
    } catch (e) {
      console.error(e);
      room.say('No room left on this device to keep the loop.', true);
    } finally {
      busy = false;
      paint();
    }
  }

  function paint() {
    const press = (id, on) => $(id).setAttribute('aria-pressed', String(on));
    beside.drawButtons();
    press('songClick', click); press('matchBtn', match); press('keepBtn', !!beside.kept);
    $('keepBtn').disabled = !beside.kept && !(S.meta?.bpm > 0);
    $('songSay').textContent = !beside.kept ? `${Math.round(link.song.bpm)} BPM` : S.playing || S.waiting ? 'The loop starts when the track stops' : 'Your loop plays in the song';
  }
  let wasPlaying = link.playing;
  function changed() {
    for (const [name, value] of Object.entries(link.look)) document.documentElement.style.setProperty(name, value);
    // A track that already runs goes over to the first bar of the song.
    if (link.playing && !wasPlaying) joinBar = match && S.playing;
    // Nobody brings the next bar any more, so a waiting track starts now.
    if (!link.playing && S.waiting) room.startPlay();
    wasPlaying = link.playing;
    beside.changed();
    room.recolor();
    if (S.meta) { sent = speed(); room.push(); }
    paint();
  }

  $('songClick').addEventListener('click', () => { click = !click; paint(); });
  $('matchBtn').addEventListener('click', () => setMatch(!match));
  $('keepBtn').addEventListener('click', keep);
  function setMatch(on) { match = on; room.push(); paint(); }

  for (const type of ['pointerdown', 'pointerup']) document.addEventListener(type, () => link.wake(), true);
  const offs = [link.onChange(changed), link.onTick(tick)];
  window.addEventListener('pagehide', () => {
    for (const end of offs) end();
    room.close();
  });
  changed();

  return {
    speed,
    get matches() { return !!grid(); },
    get leads() { return !!grid() && link.playing; },
    /** Sets the speed by hand. */
    letGo() { if (match) setMatch(false); },
    /** Where and when a track starts, so that its bars lie on those of the song. */
    start(pos, snapBar) {
      joinBar = false;
      return grid() && beside.nextBar !== null ? { from: snapBar(pos), at: beside.nextBar } : { from: pos };
    },
    snap: pos => pos + (S.playing ? off(pos) : 0),
    /** The track or its settings have changed. */
    follow() { beside.cover(); paint(); },
  };
}
