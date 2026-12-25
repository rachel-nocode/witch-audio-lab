/* Practice Room player. Runs inside an AudioWorklet, or on the page as a fallback.
   One clock (the position in the song) drives everything: the drum stem, the rest of the
   music and the click, so they stay locked at any speed.
   Slow-down keeps the pitch by replaying short overlapping slices. Drums and music are
   stretched separately: short slices keep drum hits tight, long ones keep notes smooth. */
(function (root) {
'use strict';
var S = 1 / 32768;

function Stretcher(sr, sliceMs, overlapMs, searchMs) {
  this.ovl = Math.round(sr * overlapMs / 1000) & ~1;
  this.flat = Math.round(sr * (sliceMs - overlapMs) / 1000);
  this.half = Math.round(sr * searchMs / 2000) & ~1;
  var n = this.flat + this.ovl + 2 * this.half;
  this.sL = new Float32Array(n); this.sR = new Float32Array(n);
  this.bL = new Float32Array(this.flat); this.bR = new Float32Array(this.flat);
  this.tL = new Float32Array(this.ovl); this.tR = new Float32Array(this.ovl); this.tM = new Float32Array(this.ovl);
  this.has = false; this.i = this.flat;
}
Stretcher.prototype.reset = function () { this.has = false; this.i = this.flat; };
// Cut the next slice. `nominal` is where the song clock says we are; the slice is centred
// on it, then slid a few ms to wherever it joins most smoothly onto the previous slice.
Stretcher.prototype.fill = function (eng, kind, nominal, speed) {
  this.fillAt(eng, kind, Math.round(nominal - (1 - speed) * this.flat * 0.5), true);
};
// Cut a slice starting at `start`. With search off it starts exactly there.
Stretcher.prototype.fillAt = function (eng, kind, start, search) {
  var ovl = this.ovl, flat = this.flat, half = this.half, sL = this.sL, sR = this.sR, j;
  eng.fetch(kind, start - half, sL.length, sL, sR);
  var off = half;
  if (this.has) {
    if (search) {
      var tM = this.tM, best = -Infinity;
      for (var c = 0; c <= 2 * half; c += 2) {
        var corr = 0, en = 1e-6;
        for (j = 0; j < ovl; j += 2) { var m = sL[c + j] + sR[c + j]; corr += m * tM[j]; en += m * m; }
        var sc = corr / Math.sqrt(en) - 1e-7 * Math.abs(c - half);
        if (sc > best) { best = sc; off = c; }
      }
    }
    for (j = 0; j < ovl; j++) {
      var w = j / ovl;
      this.bL[j] = this.tL[j] * (1 - w) + sL[off + j] * w;
      this.bR[j] = this.tR[j] * (1 - w) + sR[off + j] * w;
    }
  } else {
    for (j = 0; j < ovl; j++) { this.bL[j] = sL[off + j]; this.bR[j] = sR[off + j]; }
  }
  for (j = ovl; j < flat; j++) { this.bL[j] = sL[off + j]; this.bR[j] = sR[off + j]; }
  for (j = 0; j < ovl; j++) { this.tL[j] = sL[off + flat + j]; this.tR[j] = sR[off + flat + j]; this.tM[j] = this.tL[j] + this.tR[j]; }
  this.has = true; this.i = 0;
};
// Stop the current slice where it is, keeping what would have come next so the following
// slice can fade in over it.
Stretcher.prototype.cut = function () {
  if (!this.has) return;
  var ovl = this.ovl, flat = this.flat, xL = this.xL || (this.xL = new Float32Array(ovl)), xR = this.xR || (this.xR = new Float32Array(ovl)), j;
  for (j = 0; j < ovl; j++) {
    var q = this.i + j;
    if (q < flat) { xL[j] = this.bL[q]; xR[j] = this.bR[q]; }
    else if (q - flat < ovl) { xL[j] = this.tL[q - flat]; xR[j] = this.tR[q - flat]; }
    else { xL[j] = 0; xR[j] = 0; }
  }
  for (j = 0; j < ovl; j++) { this.tL[j] = xL[j]; this.tR[j] = xR[j]; this.tM[j] = xL[j] + xR[j]; }
  this.i = flat;
};

function makeClick(sr, hz) {
  var n = Math.round(sr * 0.045), a = new Float32Array(n);
  for (var i = 0; i < n; i++) { var t = i / sr; a[i] = Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * 110) * Math.min(1, i / 8); }
  return a;
}

function Engine(sr) {
  this.sr = sr;
  this.oL = this.oR = this.dL = this.dR = null; this.len = 0;
  this.playing = false; this.ended = false; this.pos = 0;
  this.speed = 1; this.dg = 1; this.mg = 1; this.cg = 0.7; this.clickOn = true;
  this.bpm = 120; this.offset = 0; this.bpb = 4; this.countIn = 0;
  this.loopA = -1; this.loopB = -1;
  this.gate = -Infinity; this.countEnd = -Infinity;
  this.D = new Stretcher(sr, 28, 6, 8);
  this.M = new Stretcher(sr, 76, 12, 20);
  this.fadeLen = Math.round(sr * 0.004); this.fadeIn = 0; this.fadeOut = -1;
  this.ckHi = makeClick(sr, 1760); this.ckLo = makeClick(sr, 1175); this.ck = null; this.cki = 0;
  this.k = 0; this.nextBeat = Infinity; this.tb = 0; this.offS = 0; this.beatDirty = true;
  // Drum hits (sample positions). When slowed, each hit plays once at true speed and only
  // the ring-out between hits is stretched, so hits never stutter.
  this.ons = null; this.oi = 0; this.trig = Infinity; this.dHi = Infinity; this.dMode = 0;
  this.cont = 0; this.lockEnd = 0; this.p0 = 0; this.c0 = 0; this.rate = 1;
  this.pre = this.D.ovl + Math.round(sr * 0.0015); this.attack = Math.round(sr * 0.03);
}

// Read a run of one stem as floats. kind 0 = drums, 1 = everything else (mix minus drums).
Engine.prototype.fetch = function (kind, start, n, L, R) {
  var lo = this.gate > 0 ? this.gate : 0, hi = kind === 0 && this.dHi < this.len ? this.dHi : this.len, oL = this.oL, oR = this.oR, dL = this.dL, dR = this.dR;
  // Inside an A/B loop, never read past B: the slice fades out there and the next one starts at A.
  if (this.loopA >= 0 && this.loopB > this.loopA && start < this.loopB && this.loopB < hi) hi = this.loopB;
  for (var i = 0; i < n; i++) {
    var x = start + i;
    if (x < lo || x >= hi) { L[i] = 0; R[i] = 0; }
    else if (kind === 0) { L[i] = dL[x] * S; R[i] = dR[x] * S; }
    else { L[i] = (oL[x] - dL[x]) * S; R[i] = (oR[x] - dR[x]) * S; }
  }
};

Engine.prototype._syncBeat = function () {
  this.beatDirty = false;
  if (!(this.bpm > 0)) { this.tb = 0; this.nextBeat = Infinity; return; }
  this.tb = this.sr * 60 / this.bpm; this.offS = this.offset * this.sr;
  this.k = Math.ceil((this.pos - this.offS) / this.tb - 1e-9);
  this.nextBeat = this.offS + this.k * this.tb;
};

// Find the next drum hit after the current position and hold the drum stem back from it.
Engine.prototype._syncHits = function () {
  var ons = this.ons; this.dMode = 0;
  if (!ons || !ons.length || this.speed === 1) { this.trig = Infinity; this.dHi = Infinity; return; }
  var lo = 0, hi = ons.length, target = this.pos + this.pre * this.speed;
  while (lo < hi) { var mid = (lo + hi) >> 1; if (ons[mid] < target) lo = mid + 1; else hi = mid; }
  this.oi = lo;
  this.trig = lo < ons.length ? ons[lo] - this.pre * this.speed : Infinity;
  this.dHi = lo < ons.length ? ons[lo] - this.pre : Infinity;
};
// A drum hit is due: start it cleanly, just ahead of its attack.
Engine.prototype._hit = function () {
  var ons = this.ons, t = ons[this.oi++], more = this.oi < ons.length, next = more ? ons[this.oi] : this.len;
  this.dHi = more ? next - this.pre : Infinity;
  this.D.cut(); this.D.fillAt(this, 0, t - this.pre, false);
  this.cont = t - this.pre + this.D.flat;
  this.lockEnd = t + Math.min(this.attack, Math.max(0, (next - t - this.pre) * 0.5));
  this.dMode = 1;
  this.trig = more ? next - this.pre * this.speed : Infinity;
};
// The drum slice ran out: carry straight on while the attack plays, then stretch the ring-out
// so it ends just as the next hit is due.
Engine.prototype._drumSlice = function (pos, speed) {
  var D = this.D;
  if (this.dMode === 1 && this.cont >= this.lockEnd) {
    var outLeft = ((this.trig < Infinity ? this.trig : this.len) - pos) / speed, inLeft = (this.dHi < Infinity ? this.dHi : this.len) - this.cont;
    this.rate = outLeft > 1 ? Math.max(0.05, Math.min(1.2, inLeft / outLeft)) : 1;
    this.p0 = pos; this.c0 = this.cont; this.dMode = 2;
  }
  if (this.dMode === 1) { D.fillAt(this, 0, this.cont, false); this.cont += D.flat; }
  else if (this.dMode === 2) D.fillAt(this, 0, Math.round(this.c0 + (pos - this.p0) / speed * this.rate), pos > this.p0);
  else D.fill(this, 0, pos, speed);
};

Engine.prototype._jump = function () { this.D.reset(); this.M.reset(); this.fadeIn = 0; this.beatDirty = true; this.ck = null; this._syncHits(); };

Engine.prototype.handle = function (m) {
  var key;
  switch (m.t) {
    case 'song':
      this.oL = m.oL; this.oR = m.oR; this.dL = m.dL; this.dR = m.dR; this.len = m.len; this.ons = m.ons || null;
      this.playing = false; this.ended = false; this.pos = 0; this.gate = this.countEnd = -Infinity; this.fadeOut = -1; this._jump();
      break;
    case 'set':
      var wasStretch = this.speed !== 1;
      for (key in m.v) if (Object.prototype.hasOwnProperty.call(m.v, key)) this[key] = m.v[key];
      if ((this.speed !== 1) !== wasStretch) { this.D.reset(); this.M.reset(); this.fadeIn = 0; }
      this.beatDirty = true; this._syncHits();
      break;
    case 'play':
      if (!this.oL) break;
      var from = typeof m.from === 'number' ? m.from : this.pos;
      if (from >= this.len || from < 0) from = 0;
      this.gate = this.countEnd = -Infinity;
      if (this.countIn > 0 && this.bpm > 0) {
        this.gate = this.countEnd = from;
        from -= this.countIn * this.bpb * this.sr * 60 / this.bpm;
      }
      this.pos = from; this.playing = true; this.ended = false; this.fadeOut = -1; this._jump();
      break;
    case 'pause':
      if (this.playing && this.fadeOut < 0) this.fadeOut = this.fadeLen;
      break;
    // A small step to stay on the beat. The next slices join on smoothly by themselves.
    case 'nudge':
      this.pos = Math.max(0, this.pos + m.by); this.beatDirty = true; this._syncHits(); if (this.speed === 1) this.fadeIn = 0;
      break;
    case 'seek':
      this.pos = Math.max(0, Math.min(this.len, m.pos)); this.gate = this.countEnd = -Infinity; this.ended = false; this._jump();
      break;
  }
};

Engine.prototype.render = function (outL, outR, n) {
  var i = 0;
  if (this.playing && this.oL) {
    var oL = this.oL, oR = this.oR, dL = this.dL, dR = this.dR, len = this.len, D = this.D, M = this.M;
    var speed = this.speed, dg = this.dg, mg = this.mg, fadeLen = this.fadeLen;
    var looping = this.loopA >= 0 && this.loopB > this.loopA;
    for (; i < n; i++) {
      var pos = this.pos, l = 0, r = 0;
      if (this.beatDirty) this._syncBeat();
      if (pos >= this.nextBeat) {
        if (this.clickOn || pos < this.countEnd) {
          var kk = this.k % this.bpb; if (kk < 0) kk += this.bpb;
          this.ck = kk === 0 ? this.ckHi : this.ckLo; this.cki = 0;
        }
        this.k++; this.nextBeat = this.offS + this.k * this.tb;
      }
      if (speed === 1) {
        var x = Math.floor(pos);
        if (x >= 0 && x >= this.gate && x < len) {
          var d = dL[x]; l = (mg * (oL[x] - d) + dg * d) * S;
          d = dR[x]; r = (mg * (oR[x] - d) + dg * d) * S;
        }
      } else {
        if (pos >= this.trig) this._hit();
        if (D.i >= D.flat) this._drumSlice(pos, speed);
        if (M.i >= M.flat) M.fill(this, 1, pos, speed);
        l = dg * D.bL[D.i] + mg * M.bL[M.i]; r = dg * D.bR[D.i] + mg * M.bR[M.i];
        D.i++; M.i++;
      }
      if (this.fadeIn < fadeLen) { var g = this.fadeIn++ / fadeLen; l *= g; r *= g; }
      if (this.ck) {
        var c = this.ck[this.cki++] * (this.clickOn ? this.cg : Math.max(this.cg, 0.5));
        l += c; r += c;
        if (this.cki >= this.ck.length) this.ck = null;
      }
      if (this.fadeOut >= 0) {
        var go = this.fadeOut / fadeLen; l *= go; r *= go;
        if (--this.fadeOut < 0) { this.playing = false; outL[i] = l; outR[i] = r; i++; break; }
      }
      outL[i] = l; outR[i] = r;
      pos += speed;
      if (pos >= this.gate) this.gate = -Infinity;
      if (looping && pos >= this.loopB) { pos -= this.loopB - this.loopA; this.pos = pos; this.beatDirty = true; this._syncHits(); if (speed === 1) this.fadeIn = 0; else { D.cut(); M.cut(); } }
      else if (pos >= len) { this.pos = len; this.playing = false; this.ended = true; i++; break; }
      this.pos = pos;
    }
  }
  for (; i < n; i++) { outL[i] = 0; outR[i] = 0; }
};

// A copy of a piece of the song, silent where the song has already ended. It can go into another engine.
Engine.prototype.piece = function (from, n) {
  var self = this, lo = Math.max(0, from), hi = Math.min(this.len, from + n), out = { len: n, ons: null };
  ['oL', 'oR', 'dL', 'dR'].forEach(function (k) { out[k] = new Int16Array(n); if (hi > lo) out[k].set(self[k].subarray(lo, hi), lo - from); });
  if (this.ons) out.ons = this.ons.filter(function (x) { return x >= from && x < from + n; }).map(function (x) { return x - from; });
  return out;
};

if (typeof module !== 'undefined' && module.exports) module.exports = { Engine: Engine };
else root.PREngine = Engine;

if (typeof AudioWorkletProcessor !== 'undefined' && typeof registerProcessor === 'function') {
  class PracticeRoomProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.engine = new Engine(sampleRate);
      this.tick = 0; this.wasPlaying = false;
      this.due = null; this.open = true;
      this.port.onmessage = (ev) => {
        var m = ev.data;
        if (m.t === 'end') { this.open = false; return; }
        if (m.t === 'cut') { this.port.postMessage({ t: 'piece', piece: this.engine.piece(m.from, m.n) }); return; }
        if (m.t === 'play' || m.t === 'pause' || m.t === 'song') this.due = null;
        // With a time it starts right then, on the clock of the open song.
        if (m.t === 'play' && m.at) { this.due = m; return; }
        this.engine.handle(m); this.report(0);
      };
    }
    // `ahead`: samples that are already rendered but not yet on the clock.
    report(ahead) {
      var e = this.engine;
      this.port.postMessage({ t: 'pos', pos: e.pos, at: currentTime + ahead / sampleRate, playing: e.playing, ended: e.ended });
    }
    process(inputs, outputs) {
      if (!this.open) return false;
      var out = outputs[0], e = this.engine, d = this.due;
      if (d && currentTime >= d.at) { this.due = null; e.handle({ t: 'play', from: d.from + (currentTime - d.at) * sampleRate * e.speed }); }
      e.render(out[0], out[1] || out[0], out[0].length);
      if (e.playing !== this.wasPlaying || (e.playing && ++this.tick >= 8)) { this.tick = 0; this.wasPlaying = e.playing; this.report(out[0].length); }
      return true;
    }
  }
  registerProcessor('practice-room-engine', PracticeRoomProcessor);
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
