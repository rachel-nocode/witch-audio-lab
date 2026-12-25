import { BESIDE_SONG } from '@repo/suite/beside';
import { findLink } from '@repo/suite/link';
import { joinSong } from './song.js';

const LINK = findLink();
let song = null;   // the open song beside the track, only inside witch.audio
// Worker and worklet files live in public/, served under the app's base path.
const BASE = import.meta.env.BASE_URL;
var $ = function (id) { return document.getElementById(id); };
var COL = {};
function readColors() {
  var css = getComputedStyle(document.documentElement);
  ['hot', 'main', 'ink', 'grey'].forEach(function (name) { COL[name] = css.getPropertyValue('--' + name).trim(); });
}
readColors();
var SPEEDS = [50, 60, 70, 80, 90, 100];
var S = { meta: null, peaksO: null, peaksD: null, fileBuf: null, stemBuf: null, localErr: '', pos: 0, posAt: 0, playing: false, waiting: false, busy: true, library: [], unsaved: {}, db: null, tapTimes: [], saveTimer: 0, seekRaf: 0 };
var ctx = null, SR = 44100, player = null, silent = null, wake = null;

/* ---------- small helpers ---------- */
function fmt(sec) { var neg = sec < 0; sec = Math.abs(sec); var m = Math.floor(sec / 60), s = Math.floor(sec % 60); return (neg ? '-' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
function say(text, bad) { var el = $('status'); el.textContent = text || ''; el.className = 'status' + (bad ? ' bad' : ''); }
function setBusy(text, p) {
  S.busy = !!text; $('busy').hidden = !text;
  if (text) { $('busyText').textContent = text; $('busyBar').style.width = Math.round((p || 0) * 100) + '%'; }
  ['playBtn', 'startBtn', 'aBtn', 'bBtn'].forEach(function (id) { $(id).disabled = S.busy || !S.meta; });
}
function mb(bytes) { return bytes > 0 ? Math.max(1, Math.round(bytes / 1048576)) + ' MB' : ''; }
function beatLen() { return S.meta && S.meta.bpm > 0 ? SR * 60 / S.meta.bpm : 0; }

/* ---------- saving ----------
   Songs are kept on this device, in the browser's own storage. Each copy holds the song
   file, its settings and the drum stem already pulled out, so reopening is quick. */
function openDb() {
  return new Promise(function (resolve, reject) {
    var req;
    try { req = indexedDB.open('practice-room', 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = function () { var d = req.result; d.createObjectStore('songs', { keyPath: 'id' }); d.createObjectStore('audio', { keyPath: 'id' }); };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
    req.onblocked = function () { reject(new Error('blocked')); };
  });
}
function dbRun(stores, mode, work) {
  return new Promise(function (resolve, reject) {
    if (!S.db) { reject(new Error('no storage')); return; }
    var out, tx;
    try { tx = S.db.transaction(stores, mode); out = work(tx); } catch (e) { reject(e); return; }
    tx.oncomplete = function () { resolve(out && 'result' in out ? out.result : undefined); };
    tx.onerror = tx.onabort = function () { reject(tx.error || new Error('storage failed')); };
  });
}
async function cacheLocal(meta, fileBuf, res, stemBuf) {
  if (!S.db) { meta.local = false; return false; }
  try {
    meta.local = true; meta.bytes = fileBuf.byteLength;
    await dbRun(['songs', 'audio'], 'readwrite', function (tx) {
      tx.objectStore('audio').put({ id: meta.id, file: fileBuf, stem: stemBuf || null, dL: res.dL.buffer, dR: res.dR.buffer });
      tx.objectStore('songs').put(meta);
    });
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) {}
    return true;
  } catch (e) { meta.local = false; S.localErr = (e && e.name) || 'error'; return false; }
}

// Newest first. The open song keeps its object.
async function refreshLibrary() {
  var list = [];
  if (S.db) { try { list = await dbRun(['songs'], 'readonly', function (tx) { return tx.objectStore('songs').getAll(); }) || []; } catch (e) {} }
  list = list.map(function (m) { return S.meta && S.meta.id === m.id ? S.meta : m; });
  list.sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
  S.library = list; paintLibrary();
}
function remember(meta) { if (S.library.indexOf(meta) < 0) { S.library = S.library.filter(function (x) { return x.id !== meta.id; }); S.library.unshift(meta); } }
function saveMeta() {
  var m = S.meta;
  if (!m || m.demo || !m.local || !S.db) return;
  dbRun(['songs'], 'readwrite', function (tx) { tx.objectStore('songs').put(m); }).catch(function () {});
}
function touch() { clearTimeout(S.saveTimer); S.saveTimer = setTimeout(saveMeta, 900); }
// After a song is open: list it and say where it ended up.
function finishSave(meta, note) {
  remember(meta); paintInfo(); paintLibrary();
  // A song the browser would not save stays playable from memory until the page closes.
  if (!meta.local) S.unsaved[meta.id] = { file: S.fileBuf, stem: S.stemBuf };
  if (meta.local) say('Saved on this device.' + (note ? ' ' + note : ''));
  else say('This browser would not save the song, so it stays only until you close the page.' + (note ? ' ' + note : ''), true);
}
async function removeSong(m) {
  if (S.db) await dbRun(['songs', 'audio'], 'readwrite', function (tx) { tx.objectStore('songs').delete(m.id); tx.objectStore('audio').delete(m.id); });
  m.local = false;
  delete S.unsaved[m.id];
  S.library = S.library.filter(function (x) { return x.id !== m.id; });
}

/* ---------- audio math: a worker when the page may start one, else right here ---------- */
var dsp = { worker: null, ready: null, jobs: {}, seq: 0 };
function initDsp() {
  dsp.ready = new Promise(function (resolve) {
    var settled = false;
    function fallback() { if (!settled) { settled = true; dsp.worker = null; resolve(); } }
    try {
      var w = new Worker(BASE + 'dsp.js');
      w.onmessage = function (ev) {
        var m = ev.data, j;
        if (m.type === 'pong') { if (!settled) { settled = true; dsp.worker = w; resolve(); } return; }
        j = dsp.jobs[m.id]; if (!j) return;
        if (m.type === 'progress') { if (j.onProgress) j.onProgress(m.p); }
        else { delete dsp.jobs[m.id]; if (m.type === 'done') j.resolve(m); else j.reject(new Error(m.message || 'audio work failed')); }
      };
      w.onerror = function () {
        fallback();
        Object.keys(dsp.jobs).forEach(function (k) { dsp.jobs[k].reject(new Error('audio work stopped')); delete dsp.jobs[k]; });
      };
      w.postMessage({ ping: 1 });
      setTimeout(fallback, 4000);
    } catch (e) { fallback(); }
  });
}
async function runDsp(job, transfer, onProgress) {
  await dsp.ready;
  job.id = ++dsp.seq;
  if (dsp.worker) return new Promise(function (resolve, reject) { dsp.jobs[job.id] = { resolve: resolve, reject: reject, onProgress: onProgress }; dsp.worker.postMessage(job, transfer || []); });
  var result = null;
  await window.PRDSP.runJob(job, function (m) { if (m.type === 'progress') { if (onProgress) onProgress(m.p); } else result = m; }, function () { return new Promise(function (r) { setTimeout(r, 0); }); });
  return result;
}

/* ---------- the player: an audio worklet when allowed, else a script node ---------- */
async function setupAudio() {
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) throw new Error('This browser has no audio support.');
  if (LINK) ctx = LINK.ac;
  else try { ctx = new AC({ sampleRate: 44100, latencyHint: 'interactive' }); } catch (e) { ctx = new AC(); }
  SR = ctx.sampleRate;
  if (!LINK) try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  player = { send: null, out: ctx.createGain() };
  player.out.gain.value = LINK ? BESIDE_SONG : 1;
  player.out.connect(LINK ? LINK.input('perc') : ctx.destination);
  try {
    await ctx.audioWorklet.addModule(new URL(BASE + 'engine.js', location.href).href);
    var node = new AudioWorkletNode(ctx, 'practice-room-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    node.port.onmessage = function (ev) { onPlayer(ev.data); };
    node.connect(player.out);
    player.transfer = true;
    player.send = function (m, t) { node.port.postMessage(m, t || []); };
  } catch (e) {
    var eng = new window.PREngine(SR), sp = ctx.createScriptProcessor(2048, 1, 2);
    var report = function () { onPlayer({ pos: eng.pos, at: ctx.currentTime, playing: eng.playing, ended: eng.ended }); };
    sp.onaudioprocess = function (ev) { var o = ev.outputBuffer; eng.render(o.getChannelData(0), o.getChannelData(1), o.length); if (eng.playing || S.playing) report(); };
    sp.connect(player.out);
    player.transfer = false;
    player.send = function (m) { if (m.t === 'cut') onPlayer({ t: 'piece', piece: eng.piece(m.from, m.n) }); else { eng.handle(m); report(); } };
  }
}
function decode(buf) {
  var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, oc = new OAC(2, 1, SR);
  return new Promise(function (resolve, reject) { var p = oc.decodeAudioData(buf, resolve, reject); if (p && p.catch) p.catch(reject); });
}
function channels(ab) {
  var L = ab.getChannelData(0).slice(), R = ab.numberOfChannels > 1 ? ab.getChannelData(1).slice() : L.slice();
  return { L: L, R: R };
}
function params() {
  var m = S.meta;
  return { speed: song ? song.speed() : m.speed / 100, dg: m.dOn ? m.dVol / 100 : 0, mg: m.mOn ? m.mVol / 100 : 0, cg: m.cVol / 100, clickOn: m.cOn, bpm: m.bpm, offset: m.offset, bpb: m.bpb, countIn: song && song.leads ? 0 : m.countIn, loopA: m.loopA, loopB: m.loopB };
}
function push() { if (player && S.meta) { player.send({ t: 'set', v: params() }); if (song) paintSpeed(); } touch(); }
var cutting = null;
function cut(from, n) { return new Promise(function (resolve) { cutting = resolve; player.send({ t: 'cut', from: from, n: n }); }); }
function onPlayer(m) {
  if (m.t === 'piece') { if (cutting) cutting(m.piece); cutting = null; return; }
  var was = S.playing;
  S.pos = m.pos; S.posAt = m.at; S.playing = m.playing;
  if (m.playing) S.waiting = false;
  if (was !== m.playing) { paintTransport(); if (!m.playing) keepAwake(false); if (song) song.follow(); }
  if (m.playing) loop(); else draw();
}

/* ---------- loading songs ---------- */
function newMeta(name, res, extra) {
  var m = { id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name, sr: res.sr, len: res.len,
    bpm: res.tempoFound ? res.bpm : 120, offset: res.tempoFound ? res.offset : 0, tempoFound: !!res.tempoFound, tempoEdited: false,
    bpb: 4, speed: 100, dVol: 100, mVol: 100, cVol: 70, dOn: true, mOn: true, cOn: true, countIn: 0, loopA: -1, loopB: -1,
    stemName: '', bytes: 0, local: false, demo: false, added: Date.now() };
  for (var k in extra || {}) m[k] = extra[k];
  return m;
}
function openSong(meta, res, fileBuf, stemBuf) {
  if (S.meta && S.meta !== meta) { clearTimeout(S.saveTimer); saveMeta(); }
  S.meta = meta; S.peaksO = res.peaksO; S.peaksD = res.peaksD; S.fileBuf = fileBuf || null; S.stemBuf = stemBuf || null; S.pos = 0; S.playing = S.waiting = false;
  var msg = { t: 'song', oL: res.oL, oR: res.oR, dL: res.dL, dR: res.dR, len: res.len, ons: res.ons };
  player.send(msg, player.transfer ? [res.oL.buffer, res.oR.buffer, res.dL.buffer, res.dR.buffer, res.ons.buffer] : []);
  player.send({ t: 'set', v: params() });
  try { if (!meta.demo) localStorage.setItem('pr-last', meta.id); } catch (e) {}
  setBusy(''); paintAll();
}
// Settings travel between devices, but lengths are counted in samples, so fit them to this one.
function fitTo(meta, res) {
  if (meta.len && meta.len !== res.len) {
    var scale = res.len / meta.len;
    if (meta.loopA >= 0) meta.loopA = Math.round(meta.loopA * scale);
    if (meta.loopB >= 0) meta.loopB = Math.round(meta.loopB * scale);
  }
  meta.sr = SR; meta.len = res.len;
}
async function importFile(file) {
  if (!file || S.busy) return;
  pausePlay(); say('');
  try {
    setBusy('Reading the song', 0);
    var fileBuf = await file.arrayBuffer(), ab;
    try { ab = await decode(fileBuf.slice(0)); } catch (e) { throw new Error('That file would not open. Try an MP3, WAV or M4A.'); }
    var ch = channels(ab); ab = null;
    setBusy('Pulling out the drums', 0);
    var res = await runDsp({ sr: SR, L: ch.L, R: ch.R }, [ch.L.buffer, ch.R.buffer], function (p) { setBusy('Pulling out the drums', p); });
    var meta = newMeta(file.name.replace(/\.[a-z0-9]+$/i, ''), res);
    await cacheLocal(meta, fileBuf, res, null);
    openSong(meta, res, fileBuf, null);
    finishSave(meta, meta.tempoFound ? 'Tempo found: ' + meta.bpm + ' BPM.' : 'No steady tempo found, so set the BPM yourself.');
  } catch (e) { setBusy(''); say(e.message || 'Something went wrong with that file.', true); paintAll(); }
}
async function loadSong(id) {
  var meta = S.library.find(function (x) { return x.id === id; });
  if (!meta || S.busy) return;
  pausePlay(); say('');
  try {
    setBusy('Opening ' + meta.name, 0.05);
    var rec = null;
    if (S.db && meta.local) { try { rec = await dbRun(['audio'], 'readonly', function (tx) { return tx.objectStore('audio').get(id); }); } catch (e) {} }
    if (!rec) rec = S.unsaved[id] || null;
    var fileBuf = rec && rec.file ? rec.file : null, stemBuf = rec && rec.stem ? rec.stem : null;
    if (!fileBuf) throw new Error('missing');
    var ab = await decode(fileBuf.slice(0)), ch = channels(ab), res; ab = null;
    if (rec && rec.dL && rec.dL.byteLength === ch.L.length * 2) {
      setBusy('Opening ' + meta.name, 0.7);
      res = await runDsp({ sr: SR, L: ch.L, R: ch.R, dL: new Int16Array(rec.dL), dR: new Int16Array(rec.dR) }, [ch.L.buffer, ch.R.buffer, rec.dL, rec.dR]);
      fitTo(meta, res);
    } else {
      // No ready-made drum stem on this device: make it again, then try to keep it here.
      var job = { sr: SR, L: ch.L, R: ch.R }, tr = [ch.L.buffer, ch.R.buffer], label = 'Pulling out the drums';
      if (stemBuf) {
        try { var st = channels(await decode(stemBuf.slice(0))); job.stemL = st.L; job.stemR = st.R; tr.push(st.L.buffer, st.R.buffer); label = 'Lining up your drum stem'; } catch (e) { stemBuf = null; }
      }
      setBusy(label, 0);
      res = await runDsp(job, tr, function (p) { setBusy(label, p); });
      fitTo(meta, res);
      await cacheLocal(meta, fileBuf, res, stemBuf);
    }
    openSong(meta, res, fileBuf, stemBuf);
  } catch (e) { setBusy(''); say('That song would not open. Add the file again.', true); if (!S.meta) loadDemo(); else paintAll(); }
}
async function loadDemo() {
  try {
    setBusy('Setting up the demo groove', 0);
    var res = await runDsp({ sr: SR, demo: true }, [], function (p) { setBusy('Setting up the demo groove', p); });
    openSong(newMeta('Demo groove', res, { id: 'demo', demo: true, bpm: 96, offset: 0, tempoFound: true }), res, null, null);
  } catch (e) { setBusy(''); say('The audio part of this page could not start here.', true); }
}
async function useStem(file) {
  var meta = S.meta;
  if (!file || S.busy || !meta || meta.demo || !S.fileBuf) return;
  pausePlay(); say('');
  try {
    setBusy('Lining up your drum stem', 0.3);
    var stemBuf = await file.arrayBuffer(), stemAb, songAb, fileBuf = S.fileBuf;
    try { stemAb = await decode(stemBuf.slice(0)); } catch (e) { throw new Error('That stem would not open. Try a WAV or MP3.'); }
    songAb = await decode(fileBuf.slice(0));
    var st = channels(stemAb), ch = channels(songAb); stemAb = songAb = null;
    var res = await runDsp({ sr: SR, L: ch.L, R: ch.R, stemL: st.L, stemR: st.R }, [ch.L.buffer, ch.R.buffer, st.L.buffer, st.R.buffer]);
    meta.stemName = file.name;
    if (!meta.tempoEdited && res.tempoFound) { meta.bpm = res.bpm; meta.offset = res.offset; meta.tempoFound = true; }
    await cacheLocal(meta, fileBuf, res, stemBuf);
    openSong(meta, res, fileBuf, stemBuf);
    finishSave(meta, 'Using your drum stem.');
  } catch (e) { setBusy(''); say(e.message || 'That stem did not work.', true); }
}

/* ---------- transport ---------- */
function keepAwake(on) {
  try {
    if (on && navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(function (w) { wake = w; }).catch(function () {});
    if (!on && wake) { wake.release().catch(function () {}); wake = null; }
  } catch (e) {}
  if (silent) { try { if (on) { var p = silent.play(); if (p && p.catch) p.catch(function () {}); } else silent.pause(); } catch (e) {} }
}
function makeSilent() {
  // Older iPhones mute web audio when the ring switch is off unless a media element is playing.
  if (navigator.audioSession || !/iP(hone|ad|od)/.test(navigator.userAgent)) return;
  var n = 4410, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = function (o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  silent = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); silent.loop = true; silent.setAttribute('playsinline', '');
}
function startPlay() {
  var m = S.meta;
  if (!m || S.busy || !player) return;
  if (LINK) LINK.wake();
  else if (ctx.state !== 'running') { var r = ctx.resume(); if (r && r.catch) r.catch(function () {}); }
  var from = S.pos;
  if (from >= m.len - 1 || from < 0) from = 0;
  if (m.loopA >= 0 && m.loopB > m.loopA && (from < m.loopA || from >= m.loopB)) from = m.loopA;
  keepAwake(true);
  var start = song ? song.start(from, snapBar) : { from: from };
  S.waiting = !!start.at;
  player.send({ t: 'play', from: start.from, at: start.at });
  paintTransport();
}
function pausePlay() { if (player && (S.playing || S.waiting)) { player.send({ t: 'pause' }); S.waiting = false; paintTransport(); } }
function seek(pos) { if (!S.meta || !player) return; if (song) pos = song.snap(pos); pos = Math.max(0, Math.min(S.meta.len - 1, pos)); S.pos = pos; S.posAt = ctx.currentTime; player.send({ t: 'seek', pos: pos }); if (S.waiting) startPlay(); draw(); }
function snapBar(pos) {
  var m = S.meta, bar = beatLen() * m.bpb;
  if (!bar) return Math.round(pos);
  var off = m.offset * SR, snapped = off + Math.round((pos - off) / bar) * bar;
  return Math.round(Math.max(0, Math.min(m.len, snapped)));
}
function setA() { var m = S.meta; if (!m) return; m.loopA = snapBar(S.pos); if (m.loopB <= m.loopA) m.loopB = -1; push(); paintLoop(); draw(); }
function setB() {
  var m = S.meta; if (!m) return;
  if (m.loopA < 0) m.loopA = 0;
  var b = snapBar(S.pos), bar = Math.round(beatLen() * m.bpb) || SR;
  if (b <= m.loopA) b = Math.min(m.len, m.loopA + bar);
  m.loopB = b; push(); paintLoop(); draw();
}
function clearLoop() { var m = S.meta; if (!m) return; m.loopA = m.loopB = -1; push(); paintLoop(); draw(); }
function setSpeed(v) { var m = S.meta; if (!m) return; m.speed = Math.max(40, Math.min(125, Math.round(v))); if (song) song.letGo(); push(); paintSpeed(); }
function setBpm(v, edited) {
  var m = S.meta; if (!m || !(v > 0)) return;
  m.bpm = Math.max(30, Math.min(300, Math.round(v * 1000) / 1000)); if (edited) m.tempoEdited = true;
  push(); paintClick(); paintSpeed(); paintInfo(); drawBase(); draw();
}
function nudge(sec) { var m = S.meta; if (!m) return; m.offset += sec; m.tempoEdited = true; push(); drawBase(); draw(); }

/* ---------- painting ---------- */
function paintInfo() {
  var m = S.meta; if (!m) return;
  $('songName').textContent = m.name;
  var bits = [fmt(m.len / SR), (Math.round(m.bpm * 100) / 100) + ' BPM', m.demo ? 'built in, for trying things out' : m.local ? 'saved on this device' : 'not saved'];
  $('songInfo').textContent = bits.join(' · ');
  $('dur').textContent = '/ ' + fmt(m.len / SR);
  $('stemInfo').textContent = m.stemName ? 'Using your stem: ' + m.stemName : 'Practice Room pulls the drums out on this device. That turns them way down, but a soft kick can stay behind.';
  $('stemLabel').hidden = !!m.demo || !S.fileBuf;
}
function paintPad(k, name) {
  var m = S.meta, on = m[k + 'On'];
  $(k + 'Pad').setAttribute('aria-pressed', on ? 'true' : 'false');
  $(k + 'St').textContent = on ? 'On · ' + m[k + 'Vol'] + '%' : 'Muted';
  $(k + 'Vol').value = m[k + 'Vol'];
}
function paintMix() { if (!S.meta) return; paintPad('d'); paintPad('m'); paintPad('c'); }
function paintSpeed() {
  var m = S.meta; if (!m) return;
  var follows = song && song.matches, speed = follows ? Math.round(song.speed() * 1000) / 10 : m.speed;
  $('speedVal').textContent = speed + '%';
  $('speedBpm').textContent = follows ? 'follows the song, same pitch' : speed === 100 ? 'full speed' : (Math.round(m.bpm * speed) / 100).toFixed(1) + ' BPM at this speed, same pitch';
  Array.prototype.forEach.call($('chips').children, function (c) { c.setAttribute('aria-pressed', !follows && +c.dataset.v === m.speed ? 'true' : 'false'); });
}
function paintClick() {
  var m = S.meta; if (!m) return;
  if (document.activeElement !== $('bpm')) $('bpm').value = Math.round(m.bpm * 100) / 100;
  $('bpb').value = String(m.bpb);
  $('bpmHint').textContent = m.tempoFound || m.tempoEdited ? 'Song tempo. The click slows down with the song and expects a steady beat.' : 'No steady tempo found. Type the BPM or tap it in.';
  var leds = $('leds');
  if (leds.children.length !== m.bpb) { leds.textContent = ''; for (var i = 0; i < m.bpb; i++) leds.appendChild(document.createElement('i')); }
}
function paintLoop() {
  var m = S.meta; if (!m) return;
  var on = m.loopA >= 0 && m.loopB > m.loopA;
  $('aBtn').classList.toggle('set', m.loopA >= 0); $('bBtn').classList.toggle('set', on);
  $('clearLoop').disabled = m.loopA < 0;
  $('loopInfo').textContent = on ? 'Loop ' + fmt(m.loopA / SR) + ' to ' + fmt(m.loopB / SR) : m.loopA >= 0 ? 'Loop starts ' + fmt(m.loopA / SR) + ', now set B' : '';
  var c = $('countBtn'); c.setAttribute('aria-pressed', m.countIn ? 'true' : 'false'); c.textContent = 'Count-in: ' + (m.countIn === 0 ? 'off' : m.countIn === 1 ? '1 bar' : '2 bars');
}
function paintTransport() { var b = $('playBtn'); b.textContent = S.playing ? 'Pause' : S.waiting ? 'Next bar' : 'Play'; b.setAttribute('aria-pressed', String(S.playing || S.waiting)); }
function paintLibrary() {
  var ul = $('songs'); ul.textContent = '';
  S.library.forEach(function (m) {
    var li = document.createElement('li'), open = document.createElement('button'), del = document.createElement('button'), a = document.createElement('strong'), b = document.createElement('span');
    open.type = 'button'; open.className = 'song' + (S.meta && S.meta.id === m.id ? ' cur' : '');
    a.textContent = m.name; b.textContent = [fmt(m.len / m.sr), (Math.round(m.bpm * 100) / 100) + ' BPM', mb(m.bytes)].filter(Boolean).join(' · ');
    open.appendChild(a); open.appendChild(b); open.onclick = function () { if (!S.meta || S.meta.id !== m.id) loadSong(m.id); };
    del.type = 'button'; del.className = 'btn small del'; del.textContent = 'Delete';
    del.onclick = function () {
      if (!del.classList.contains('arm')) { del.classList.add('arm'); del.textContent = 'Delete for good?'; setTimeout(function () { del.classList.remove('arm'); del.textContent = 'Delete'; }, 3500); return; }
      del.disabled = true;
      removeSong(m).then(function () { if (S.meta === m) paintInfo(); paintLibrary(); })
        .catch(function () { del.disabled = false; say('That song could not be deleted from here.', true); });
    };
    li.appendChild(open); li.appendChild(del); ul.appendChild(li);
  });
  var info = $('storeInfo'), text;
  if (S.db) text = S.library.length ? 'Songs are saved in this browser on this device.' : 'No songs yet. Add an MP3 or WAV. It is saved in this browser on this device.';
  else text = 'This browser cannot save songs here (' + (S.localErr || 'off') + '). They play until you close the page.';
  info.textContent = text;
}
function paintAll() { paintInfo(); paintMix(); paintSpeed(); paintClick(); paintLoop(); paintTransport(); paintLibrary(); setBusy(S.busy ? $('busyText').textContent : ''); sizeCanvas(); if (song) song.follow(); }

/* ---------- waveform: music in the main color, drum hits in the hot one ---------- */
var cv = $('cv'), g = cv.getContext('2d'), base = document.createElement('canvas'), bg = base.getContext('2d');
function sizeCanvas() {
  var r = $('wave').getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(50, Math.round(r.width * dpr)), h = Math.max(50, Math.round(r.height * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = base.width = w; cv.height = base.height = h; }
  drawBase(); draw();
}
function drawBase() {
  var w = base.width, h = base.height, m = S.meta, po = S.peaksO, pd = S.peaksD;
  bg.clearRect(0, 0, w, h);
  if (!m || !po) return;
  var dpr = Math.min(3, window.devicePixelRatio || 1), step = Math.max(2, Math.round(3 * dpr)), barW = Math.max(1, step - Math.round(dpr)), mid = h / 2, top = 0, i, x;
  for (i = 0; i < po.length; i++) if (po[i] > top) top = po[i];
  var amp = top > 0 ? (h * 0.44) / top : 0, n = po.length;
  for (x = 0; x < w; x += step) {
    var i0 = Math.floor(x / w * n), i1 = Math.min(n, Math.max(i0 + 1, Math.floor((x + step) / w * n))), mo = 0, md = 0;
    for (i = i0; i < i1; i++) { if (po[i] > mo) mo = po[i]; if (pd[i] > md) md = pd[i]; }
    bg.globalAlpha = m.mOn ? 1 : 0.35; bg.fillStyle = COL.main;
    bg.fillRect(x, mid - mo * amp, barW, Math.max(1, mo * amp * 2));
    bg.globalAlpha = m.dOn ? 1 : 0.3; bg.fillStyle = COL.hot;
    bg.fillRect(x, mid - md * amp, barW, Math.max(1, md * amp * 2));
  }
  bg.globalAlpha = 1;
  // bar lines along the bottom edge, when there is room for them
  var bar = beatLen() * m.bpb, px = bar / m.len * w;
  if (bar > 0 && px >= 5 * dpr) {
    bg.fillStyle = COL.grey; bg.globalAlpha = 0.55;
    for (var p = m.offset * SR - Math.floor(m.offset * SR / bar) * bar; p < m.len; p += bar) bg.fillRect(Math.round(p / m.len * w), h - 7 * dpr, Math.max(1, Math.round(dpr)), 7 * dpr);
    bg.globalAlpha = 1;
  }
}
function draw() {
  var w = cv.width, h = cv.height, m = S.meta;
  g.clearRect(0, 0, w, h); g.drawImage(base, 0, 0);
  if (!m) return;
  var dpr = Math.min(3, window.devicePixelRatio || 1);
  if (m.loopA >= 0) {
    var xa = m.loopA / m.len * w, xb = m.loopB > m.loopA ? m.loopB / m.len * w : xa;
    g.fillStyle = COL.hot; g.globalAlpha = 0.18; g.fillRect(xa, 0, xb - xa, h); g.globalAlpha = 1;
    g.fillRect(xa, 0, 2 * dpr, h); if (xb > xa) g.fillRect(xb - 2 * dpr, 0, 2 * dpr, h);
  }
  var x = Math.max(0, Math.min(w - 2 * dpr, S.pos / m.len * w));
  g.fillStyle = COL.ink; g.fillRect(x, 0, 2 * dpr, h);
  $('time').textContent = fmt(Math.max(-99, S.pos / SR));
  $('wave').setAttribute('aria-valuenow', String(Math.round(Math.max(0, S.pos) / m.len * 100)));
  var leds = $('leds').children, tb = beatLen(), cur = -1;
  if (S.playing && tb > 0) { cur = Math.floor((S.pos - m.offset * SR) / tb) % m.bpb; if (cur < 0) cur += m.bpb; }
  for (var i = 0; i < leds.length; i++) leds[i].className = i === cur ? (i === 0 ? 'on one' : 'on') : '';
}
var looping = false;
function loop() { if (looping) return; looping = true; requestAnimationFrame(function tick() { draw(); if (S.playing) requestAnimationFrame(tick); else looping = false; }); }

/* ---------- wiring ---------- */
function wire() {
  SPEEDS.forEach(function (v) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.v = v; b.textContent = v; b.setAttribute('aria-label', v + ' percent speed'); b.onclick = function () { setSpeed(v); }; $('chips').appendChild(b); });
  $('playBtn').onclick = function () { if (S.playing || S.waiting) pausePlay(); else startPlay(); };
  $('startBtn').onclick = function () { var m = S.meta; if (m) seek(m.loopA >= 0 && m.loopB > m.loopA ? m.loopA : 0); };
  $('aBtn').onclick = setA; $('bBtn').onclick = setB; $('clearLoop').onclick = clearLoop;
  $('countBtn').onclick = function () { var m = S.meta; if (!m) return; m.countIn = (m.countIn + 1) % 3; push(); paintLoop(); };
  ['d', 'm', 'c'].forEach(function (k) {
    $(k + 'Pad').onclick = function () { var m = S.meta; if (!m) return; m[k + 'On'] = !m[k + 'On']; push(); paintMix(); if (k !== 'c') { drawBase(); draw(); } };
    $(k + 'Vol').oninput = function () { var m = S.meta; if (!m) return; m[k + 'Vol'] = +this.value; if (+this.value > 0 && !m[k + 'On']) m[k + 'On'] = true; push(); paintMix(); };
  });
  $('slower').onclick = function () { if (S.meta) setSpeed(S.meta.speed - 5); };
  $('faster').onclick = function () { if (S.meta) setSpeed(S.meta.speed + 5); };
  $('bpm').onchange = function () { setBpm(parseFloat(this.value), true); };
  $('half').onclick = function () { if (S.meta) setBpm(S.meta.bpm / 2, true); };
  $('dbl').onclick = function () { if (S.meta) setBpm(S.meta.bpm * 2, true); };
  $('tap').onclick = function () {
    var now = performance.now(), t = S.tapTimes;
    if (t.length && now - t[t.length - 1] > 2000) t.length = 0;
    t.push(now); if (t.length > 8) t.shift();
    if (t.length >= 3) setBpm(Math.round(60000 / ((t[t.length - 1] - t[0]) / (t.length - 1)) * 10) / 10, true);
  };
  $('earlier').onclick = function () { nudge(-0.005); };
  $('later').onclick = function () { nudge(0.005); };
  $('beat1').onclick = function () { if (S.meta) nudge(60 / S.meta.bpm); };
  $('halfBeat').onclick = function () { if (S.meta) nudge(30 / S.meta.bpm); };
  $('bpb').onchange = function () { var m = S.meta; if (!m) return; m.bpb = +this.value; push(); paintClick(); drawBase(); draw(); };
  $('fileIn').onchange = function () { var f = this.files && this.files[0]; this.value = ''; importFile(f); };
  $('stemIn').onchange = function () { var f = this.files && this.files[0]; this.value = ''; useStem(f); };

  var wave = $('wave'), dragging = false;
  function at(ev) { var r = wave.getBoundingClientRect(); return (ev.clientX - r.left) / r.width * S.meta.len; }
  wave.addEventListener('pointerdown', function (ev) { if (!S.meta || S.busy) return; dragging = true; try { wave.setPointerCapture(ev.pointerId); } catch (e) {} seek(at(ev)); });
  wave.addEventListener('pointermove', function (ev) { if (!dragging) return; var p = at(ev); cancelAnimationFrame(S.seekRaf); S.seekRaf = requestAnimationFrame(function () { seek(p); }); });
  ['pointerup', 'pointercancel'].forEach(function (n) { wave.addEventListener(n, function () { dragging = false; }); });
  ['dragenter', 'dragover'].forEach(function (n) { document.addEventListener(n, function (ev) { ev.preventDefault(); wave.classList.add('drop'); }); });
  ['dragleave', 'drop'].forEach(function (n) { document.addEventListener(n, function (ev) { ev.preventDefault(); wave.classList.remove('drop'); }); });
  document.addEventListener('drop', function (ev) { var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]; if (f) importFile(f); });

  document.addEventListener('keydown', function (ev) {
    var tag = (ev.target.tagName || '').toLowerCase(), m = S.meta;
    if (!m || ev.metaKey || ev.ctrlKey || ev.altKey || tag === 'select' || (tag === 'input' && ev.target.type !== 'range')) return;
    var bar = Math.round(beatLen() * m.bpb) || SR * 5, k = ev.key;
    if (k === ' ') { ev.preventDefault(); $('playBtn').click(); }
    else if (k === 'ArrowLeft' && tag !== 'input') { ev.preventDefault(); seek(S.pos - bar); }
    else if (k === 'ArrowRight' && tag !== 'input') { ev.preventDefault(); seek(S.pos + bar); }
    else if (k === 'm' || k === 'M') $('dPad').click();
    else if (k === 'c' || k === 'C') $('cPad').click();
    else if (k === '[') $('slower').click();
    else if (k === ']') $('faster').click();
    else if (k === 'a' || k === 'A') setA();
    else if (k === 'b' || k === 'B') setB();
    else if (k === '0') seek(0);
  });
  if (window.ResizeObserver) new ResizeObserver(sizeCanvas).observe(wave); else window.addEventListener('resize', sizeCanvas);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.playing) keepAwake(true); });
}

async function boot() {
  wire(); sizeCanvas(); initDsp(); makeSilent();
  try { await setupAudio(); } catch (e) { setBusy(''); say(e.message || 'Audio could not start in this view.', true); return; }
  if (LINK) song = joinSong(LINK, {
    S: S, sr: SR, out: player.out, params: params, push: push, startPlay: startPlay, cut: cut, say: say,
    send: function (m) { player.send(m); },
    recolor: function () { readColors(); drawBase(); draw(); },
    close: function () { player.send({ t: 'end' }); player.out.disconnect(); if (dsp.worker) dsp.worker.terminate(); saveMeta(); },
  });
  try { S.db = await openDb(); } catch (e) { S.db = null; S.localErr = (e && e.name) || 'off'; }
  await refreshLibrary();
  var last = null; try { last = localStorage.getItem('pr-last'); } catch (e) {}
  var pick = S.library.find(function (x) { return x.id === last; }) || S.library[0];
  S.busy = false;
  if (pick) await loadSong(pick.id); else await loadDemo();
}
boot();
