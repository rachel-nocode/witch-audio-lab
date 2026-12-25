/* Practice Room audio math. Runs as a Web Worker, or on the page itself as a fallback.
   - pulls the drums out of a stereo mix (median-filter harmonic/percussive split)
   - finds tempo and beat position from the drum stem
   - builds 16-bit copies and waveform peaks for the player */
(function (root) {
'use strict';

function makeFFT(n) {
  var levels = Math.round(Math.log(n) / Math.LN2);
  var cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), i, b;
  for (i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  for (i = 0; i < n; i++) { var r = 0; for (b = 0; b < levels; b++) r |= ((i >> b) & 1) << (levels - 1 - b); rev[i] = r; }
  return function (re, im, inverse) {
    var i, j, k, t, size, half, step, wr, wi, xr, xi;
    for (i = 0; i < n; i++) { j = rev[i]; if (j > i) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (size = 2; size <= n; size <<= 1) {
      half = size >> 1; step = n / size;
      for (i = 0; i < n; i += size) {
        for (j = i, k = 0; j < i + half; j++, k += step) {
          wr = cos[k]; wi = inverse ? sin[k] : -sin[k];
          xr = re[j + half] * wr - im[j + half] * wi;
          xi = re[j + half] * wi + im[j + half] * wr;
          re[j + half] = re[j] - xr; im[j + half] = im[j] - xi;
          re[j] += xr; im[j] += xi;
        }
      }
    }
    if (inverse) { var s = 1 / n; for (i = 0; i < n; i++) { re[i] *= s; im[i] *= s; } }
  };
}

// Swap one value for another in a small sorted run, keeping it sorted.
function replaceSorted(a, base, K, oldV, newV) {
  var i = base, end = base + K;
  while (a[i] !== oldV) i++;
  if (newV > oldV) { while (i + 1 < end && a[i + 1] < newV) { a[i] = a[i + 1]; i++; } }
  else { while (i > base && a[i - 1] > newV) { a[i] = a[i - 1]; i--; } }
  a[i] = newV;
}

function clamp16(v) { v = Math.round(v * 32767); return v > 32767 ? 32767 : v < -32768 ? -32768 : v; }

function toI16(f, len) {
  var out = new Int16Array(len), n = Math.min(len, f.length);
  for (var i = 0; i < n; i++) out[i] = clamp16(f[i]);
  return out;
}

/* Drum extraction. Steady notes draw horizontal lines in a spectrogram and drum hits draw
   vertical ones, so a median along time keeps the notes and a median along frequency keeps
   the hits. Each bin is shared out between the two by how strongly it belongs to each.
   Works frame by frame so memory stays small on a phone. */
async function extractDrums(L, R, onProgress, pause, opts) {
  opts = opts || {};
  var N = opts.N || 4096, H = N >> 2, NB = (N >> 1) + 1, KT = opts.KT || 17, KF = opts.KF || 17, HT = KT >> 1, HF = KF >> 1;
  var sr = opts.sr || 44100, KL = opts.KL || 9, HL = KL >> 1;
  var LOW_FULL = Math.round((opts.lowHz || 160) * N / sr), LOW_TOP = Math.round((opts.lowHz || 160) * 2 * N / sr);
  var sortedLo = new Float32Array(KL), lowP = new Float32Array(LOW_TOP + 1);
  var beta = opts.beta || 1, beta2 = beta * beta;
  var len = L.length, fft = makeFFT(N), win = new Float64Array(N), i, k, u;
  for (i = 0; i < N; i++) win[i] = Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  var ringRe = [], ringIm = [], ringMag = [];
  for (k = 0; k < KT; k++) { ringRe.push(new Float64Array(N)); ringIm.push(new Float64Array(N)); ringMag.push(new Float32Array(NB)); }
  var sortedT = new Float32Array(NB * KT), sortedF = new Float32Array(KF);
  var accL = new Float64Array(N), accR = new Float64Array(N);
  var dL = new Int16Array(len), dR = new Int16Array(len);
  var nIn = Math.floor((len - 1 + N - H) / H) + 1, total = nIn + HT, PAD = N - H;

  for (u = 0; u < total; u++) {
    var slot = u % KT, re = ringRe[slot], im = ringIm[slot], mag = ringMag[slot];
    if (u < nIn) {
      var s = u * H - PAD;
      for (i = 0; i < N; i++) {
        var j = s + i;
        if (j >= 0 && j < len) { re[i] = L[j] * win[i]; im[i] = R[j] * win[i]; } else { re[i] = 0; im[i] = 0; }
      }
      fft(re, im, false);
      for (k = 0; k < NB; k++) {
        var k2 = (N - k) & (N - 1), old = mag[k];
        mag[k] = Math.sqrt(0.5 * (re[k] * re[k] + im[k] * im[k] + re[k2] * re[k2] + im[k2] * im[k2]));
        replaceSorted(sortedT, k * KT, KT, old, mag[k]);
      }
    } else {
      for (k = 0; k < NB; k++) { replaceSorted(sortedT, k * KT, KT, mag[k], 0); mag[k] = 0; }
    }

    var c = u - HT;
    if (c >= 0 && c < nIn) {
      var cs = c % KT, cre = ringRe[cs], cim = ringIm[cs], cmag = ringMag[cs];
      // Two widths of frequency median: narrow down low, where the kick's thump sits, and
      // wide higher up, where a narrow one would start pulling vocals into the drums.
      sortedF.fill(0); sortedLo.fill(0);
      for (var bl = -HL; bl < LOW_TOP; bl++) {
        var oLo = bl - HL - 1;
        replaceSorted(sortedLo, 0, KL, oLo >= 0 ? cmag[oLo] : 0, cmag[bl + HL]);
        if (bl >= 0) lowP[bl] = sortedLo[HL];
      }
      for (var b = -HF; b < NB; b++) {
        var outI = b - HF - 1, inI = b + HF;
        replaceSorted(sortedF, 0, KF, outI >= 0 && outI < NB ? cmag[outI] : 0, inI < NB ? cmag[inI] : 0);
        if (b < 0) continue;
        var P = sortedF[HF], Hm = sortedT[b * KT + HT];
        if (b < LOW_TOP) { var mixLo = b < LOW_FULL ? 1 : (LOW_TOP - b) / (LOW_TOP - LOW_FULL); P = mixLo * lowP[b] + (1 - mixLo) * P; }
        var m = (P * P) / (P * P + beta2 * Hm * Hm + 1e-12);
        cre[b] *= m; cim[b] *= m;
        var b2 = (N - b) & (N - 1);
        if (b2 !== b) { cre[b2] *= m; cim[b2] *= m; }
      }
      fft(cre, cim, true);
      for (i = 0; i < N; i++) { var w = win[i] * 0.5; accL[i] += cre[i] * w; accR[i] += cim[i] * w; }
      var o = c * H - PAD;
      for (i = 0; i < H; i++) {
        var x = o + i;
        if (x >= 0 && x < len) { dL[x] = clamp16(accL[i]); dR[x] = clamp16(accR[i]); }
      }
      accL.copyWithin(0, H); accR.copyWithin(0, H);
      accL.fill(0, N - H); accR.fill(0, N - H);
    }
    if ((u & 63) === 0) { if (onProgress) onProgress(u / total); if (pause) await pause(); }
  }
  return { dL: dL, dR: dR };
}

function peaks(a, b, count) {
  var out = new Float32Array(count), len = a.length, step = len / count;
  for (var p = 0; p < count; p++) {
    var from = Math.floor(p * step), to = Math.min(len, Math.floor((p + 1) * step) + 1), mx = 0;
    for (var i = from; i < to; i += 2) {
      var v = a[i] < 0 ? -a[i] : a[i], v2 = b[i] < 0 ? -b[i] : b[i];
      if (v2 > v) v = v2; if (v > mx) mx = v;
    }
    out[p] = mx / 32768;
  }
  return out;
}

/* Tempo: how loud the drum stem gets, measured every 5 ms. Find the repeat length that
   lines the hits up best, sharpen it to about 0.002 BPM so the click stays locked for the
   whole song, then read off where the beats land. */
function detectTempo(dL, dR, sr) {
  var hop = Math.round(sr * 0.005), win = hop * 2, fps = sr / hop;
  var n = Math.floor((dL.length - win) / hop), i, t, lag;
  var fallback = { bpm: 120, offset: 0, tempoFound: false };
  if (n < fps * 4) return fallback;
  var e = new Float64Array(n), mean = 0;
  for (t = 0; t < n; t++) {
    var s = 0, base = t * hop;
    for (i = 0; i < win; i += 2) { var a = dL[base + i], b = dR[base + i]; s += a * a + b * b; }
    e[t] = s; mean += s;
  }
  mean /= n;
  if (mean < 1) return fallback;
  var floor = mean * 0.01, env = new Float32Array(n), prev = Math.log(floor + e[0]), top = 0;
  for (t = 1; t < n; t++) { var cur = Math.log(floor + e[t]), d = cur - prev; prev = cur; env[t] = d > 0 ? d : 0; if (env[t] > top) top = env[t]; }
  if (top <= 0) return fallback;

  var em = 0; for (t = 0; t < n; t++) em += env[t]; em /= n;
  var minLag = Math.floor(fps * 60 / 190), maxLag = Math.ceil(fps * 60 / 75), acN = Math.min(n - 1, maxLag * 4 + 2);
  var ac = new Float64Array(acN + 1);
  for (lag = minLag; lag <= acN; lag++) {
    var sum = 0;
    for (t = 0; t + lag < n; t++) sum += (env[t] - em) * (env[t + lag] - em);
    ac[lag] = sum / (n - lag);
  }
  var bestLag = 0, bestScore = -Infinity;
  for (lag = minLag; lag <= maxLag; lag++) {
    var sc = ac[lag] + (2 * lag <= acN ? 0.5 * ac[2 * lag] : 0) + (3 * lag <= acN ? 0.33 * ac[3 * lag] : 0) + (4 * lag <= acN ? 0.25 * ac[4 * lag] : 0);
    var oct = Math.log(60 * fps / lag / 120) / Math.LN2;
    sc *= Math.exp(-0.5 * oct * oct / 0.8);
    if (sc > bestScore) { bestScore = sc; bestLag = lag; }
  }
  if (!bestLag) return fallback;

  var ot = [], ov = [];
  for (t = 0; t < n; t++) if (env[t] > top * 0.05) { ot.push(t); ov.push(env[t]); }
  var hist = new Float64Array(1024);
  function fold(bpm) {
    var Tp = fps * 60 / bpm, B = Math.max(8, Math.min(1024, Math.round(Tp))), q;
    for (q = 0; q < B; q++) hist[q] = 0;
    for (q = 0; q < ot.length; q++) {
      var ph = ot[q] / Tp; ph = (ph - Math.floor(ph)) * B - 0.5; if (ph < 0) ph += B;
      var b0 = Math.floor(ph), fr = ph - b0; if (b0 >= B) b0 = B - 1;
      hist[b0] += ov[q] * (1 - fr); hist[(b0 + 1) % B] += ov[q] * fr;
    }
    // Score: how strongly the folded picture repeats at the beat rate and its first few
    // multiples. This does not care where the hits fall between bins.
    var score = 0, m;
    for (m = 1; m <= 6; m++) {
      var cr = 0, ci = 0, w = 2 * Math.PI * m / B;
      for (q = 0; q < B; q++) { cr += hist[q] * Math.cos(w * q); ci += hist[q] * Math.sin(w * q); }
      score += Math.sqrt(cr * cr + ci * ci);
    }
    function sm(x) { x = (x + B) % B; return hist[(x + B - 2) % B] + 4 * hist[(x + B - 1) % B] + 6 * hist[x] + 4 * hist[(x + 1) % B] + hist[(x + 2) % B]; }
    var best = -1, at = 0;
    for (q = 0; q < B; q++) { var v = sm(q); if (v > best) { best = v; at = q; } }
    var l = sm(at - 1), r = sm(at + 1), den = l - 2 * best + r;
    return { score: score, phase: ((at + 0.5 + (den < 0 ? 0.5 * (l - r) / den : 0)) / B) * Tp };
  }
  function search(lo, hi, step) {
    var best = { score: -1 }, at = lo;
    for (var b = lo; b <= hi + 1e-9; b += step) { var f = fold(b); if (f.score > best.score) { best = f; at = b; } }
    best.bpm = at; return best;
  }
  var bpm0 = 60 * fps / bestLag;
  var res = search(bpm0 * 0.97, bpm0 * 1.03, 0.01);
  res = search(res.bpm - 0.02, res.bpm + 0.02, 0.002);
  var near = Math.round(res.bpm * 2) / 2;
  if (Math.abs(res.bpm - near) < 0.08) { var snapped = fold(near); if (snapped.score >= res.score * 0.96) { res = snapped; res.bpm = near; } }
  var bpm = Math.round(res.bpm * 1000) / 1000;

  // Beat position, then a guess at beat 1: the beat in each bar of four that hits hardest.
  var Tp = fps * 60 / bpm, beat = 60 / bpm, cls = [0, 0, 0, 0];
  for (var kk = 0; res.phase + kk * Tp < n; kk++) {
    var ctr = Math.round(res.phase + kk * Tp), mx = 0;
    for (i = -2; i <= 2; i++) if (ctr + i >= 0 && ctr + i < n && e[ctr + i] > mx) mx = e[ctr + i];
    cls[kk & 3] += Math.sqrt(mx);
  }
  var down = 0; for (i = 1; i < 4; i++) if (cls[i] > cls[down] * 1.05) down = i;
  var offset = (res.phase + 1.5) * hop / sr + down * beat, bar = beat * 4;
  offset -= Math.floor(offset / bar) * bar;
  return { bpm: bpm, offset: offset, tempoFound: true };
}

/* Where each drum hit starts, to about 1.5 ms. A hit is a frame at least five times louder
   than the 25 ms before it. The player uses these so slowed-down hits play once, cleanly. */
function findOnsets(dL, dR, sr) {
  var hop = 64, win = 128, n = Math.floor((dL.length - win) / hop), t, i;
  if (n < 40) return new Int32Array(0);
  var E = new Float32Array(n), top = 0;
  for (t = 0; t < n; t++) {
    var s = 0, base = t * hop;
    for (i = 0; i < win; i++) { var a = dL[base + i], b = dR[base + i]; s += a * a + b * b; }
    E[t] = s; if (s > top) top = s;
  }
  var out = [], span = Math.round(sr * 0.025 / hop), gap = 2, refr = Math.round(sr * 0.03 / hop), floor = top * 2e-4, last = -refr, run = 0;
  for (t = 0; t < n; t++) {
    var add = t - gap - 1, drop = add - span;
    if (add >= 0) run += E[add];
    if (drop >= 0) run -= E[drop];
    if (t - last < refr || E[t] < floor) continue;
    if (E[t] > 5 * (run / span) + floor * 0.5) {
      // The level can creep up a few ms early; the hit itself is the first big step after that.
      var at = t, jump = E[t] - (t > 0 ? E[t - 1] : 0), look = Math.min(n - 1, t + Math.round(sr * 0.012 / hop));
      for (i = t + 1; i <= look; i++) if (E[i] - E[i - 1] > jump) jump = E[i] - E[i - 1];
      for (i = t; i <= look; i++) if (E[i] - (i > 0 ? E[i - 1] : 0) >= 0.5 * jump) { at = i; break; }
      out.push(at * hop); last = at;
    }
  }
  return Int32Array.from(out);
}

// A short built-in groove so the room is never empty: drums, bass and a pad at 96 BPM.
function demoGroove(sr) {
  var bpm = 96, beat = 60 / bpm, bars = 8, len = Math.round(sr * beat * 4 * bars);
  var L = new Float32Array(len), R = new Float32Array(len), seed = 7, i;
  function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; }
  function add(at, dur, fn, panL, panR) {
    var s0 = Math.round(at * sr), n = Math.round(dur * sr);
    for (var j = 0; j < n && s0 + j < len; j++) { var v = fn(j / sr, j); L[s0 + j] += v * panL; R[s0 + j] += v * panR; }
  }
  var roots = [55, 43.65, 65.41, 49], chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
  for (var bar = 0; bar < bars; bar++) {
    var t0 = bar * 4 * beat, ci = bar % 4;
    chords[ci].forEach(function (f, n) {
      add(t0, 4 * beat, function (t) { var a = Math.min(1, t / 0.25) * Math.min(1, (4 * beat - t) / 0.3); return 0.055 * a * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t)); }, n === 0 ? 1 : 0.6, n === 2 ? 1 : 0.6);
    });
    for (var e8 = 0; e8 < 8; e8++) {
      var tb = t0 + e8 * beat / 2, f0 = roots[ci] * (e8 === 6 ? 1.5 : 1);
      if (e8 !== 3) add(tb, beat * 0.45, function (t) { var a = Math.min(1, t / 0.01) * Math.exp(-t * 3); return 0.22 * a * (Math.sin(2 * Math.PI * f0 * t) + 0.4 * Math.sin(4 * Math.PI * f0 * t) + 0.15 * Math.sin(6 * Math.PI * f0 * t)); }, 1, 1);
      var hp = 0;
      add(tb, 0.05, function (t) { var x = rnd(), y = x - hp; hp = x; return 0.16 * y * Math.exp(-t * 90); }, 0.7, 1);
    }
    [0, 2, 2.5].forEach(function (b) {
      add(t0 + b * beat, 0.22, function (t) { var ph = 2 * Math.PI * (48 * t + (110 / 28) * (1 - Math.exp(-28 * t))); return 0.75 * Math.sin(ph) * Math.exp(-t * 14); }, 1, 1);
    });
    [1, 3].forEach(function (b) {
      add(t0 + b * beat, 0.16, function (t) { return (0.34 * rnd() + 0.22 * Math.sin(2 * Math.PI * 190 * t)) * Math.exp(-t * 26); }, 1, 0.9);
    });
  }
  for (i = 0; i < len; i++) { L[i] = Math.tanh(L[i] * 1.1) * 0.8; R[i] = Math.tanh(R[i] * 1.1) * 0.8; }
  return { L: L, R: R };
}

/* One job = one song made ready for the player.
   job: { id, sr, L, R }            pull the drums out and find the tempo
        { ..., stemL, stemR }       use a drum stem the player supplied instead
        { ..., dL, dR }             drums already saved, just rebuild the rest
        { id, sr, demo: true }      the built-in groove */
async function runJob(job, post, pause) {
  var L = job.L, R = job.R, sr = job.sr, id = job.id;
  if (job.demo) { var g = demoGroove(sr); L = g.L; R = g.R; }
  var len = L.length, dL = job.dL, dR = job.dR, fresh = !dL;
  if (job.stemL) { dL = toI16(job.stemL, len); dR = toI16(job.stemR, len); }
  else if (fresh) {
    var d = await extractDrums(L, R, function (p) { post({ type: 'progress', id: id, p: p }); }, pause, { sr: sr });
    dL = d.dL; dR = d.dR;
  }
  var oL = toI16(L, len), oR = toI16(R, len), P = 1600;
  var out = { type: 'done', id: id, sr: sr, len: len, oL: oL, oR: oR, dL: dL, dR: dR, peaksO: peaks(oL, oR, P), peaksD: peaks(dL, dR, P), ons: findOnsets(dL, dR, sr) };
  if (fresh || job.stemL) { var tm = detectTempo(dL, dR, sr); out.bpm = tm.bpm; out.offset = tm.offset; out.tempoFound = tm.tempoFound; }
  post(out, [oL.buffer, oR.buffer, dL.buffer, dR.buffer, out.peaksO.buffer, out.peaksD.buffer, out.ons.buffer]);
}

var api = { findOnsets: findOnsets, makeFFT: makeFFT, extractDrums: extractDrums, detectTempo: detectTempo, demoGroove: demoGroove, peaks: peaks, toI16: toI16, runJob: runJob };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
  root.onmessage = function (ev) {
    if (ev.data && ev.data.ping) { root.postMessage({ type: 'pong' }); return; }
    runJob(ev.data, function (m, t) { root.postMessage(m, t || []); }, null).catch(function (err) {
      root.postMessage({ type: 'error', id: ev.data && ev.data.id, message: String(err && err.message || err) });
    });
  };
} else root.PRDSP = api;
})(typeof self !== 'undefined' ? self : this);
