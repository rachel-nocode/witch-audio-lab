// Veritas-8 page: knobs, keyboard, test bench. The DSP runs in public/dsp.js (AudioWorklet).
import { findLink } from '@repo/suite/link';
import { OWN_LEVEL } from '@repo/suite/sounds';
import { joinSong } from './song.js';

const LINK = findLink();
let song = null;   // what plays along with the open song, only inside witch.audio
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const noteName = n => NOTE_NAMES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
const midiHz = n => 440 * Math.pow(2, (n - 69) / 12);

// ══════════════════════════════════════════════════════════════
//  Parameter table (index = worklet parameter slot)
// ══════════════════════════════════════════════════════════════
const fmt = {
  pct: v => Math.round(v * 100) + '%',
  cent: v => (v > 0 ? '+' : '') + v.toFixed(0) + '¢',
  st: v => (v > 0 ? '+' : '') + Math.round(v) + ' st',
  st2: v => (Math.abs(v) < 0.005 ? '0' : (v > 0 ? '+' : '') + (Math.abs(v) < 1 ? v.toFixed(2) : v.toFixed(1))) + ' st',
  hz: v => v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + 'k' : v.toFixed(v < 100 ? 1 : 0),
  lfo: v => v < 1 ? v.toFixed(2) + ' Hz' : v.toFixed(1) + ' Hz',
  oct: v => (Math.abs(v) < 0.005 ? '0' : (v > 0 ? '+' : '') + v.toFixed(1)) + ' oct',
  time: v => v < 1 ? (v * 1000).toFixed(v < 0.01 ? 1 : 0) + ' ms' : v.toFixed(2) + ' s',
  db: v => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB',
  pwm: v => (Math.abs(v) < 0.0025 ? '0' : (v > 0 ? '+' : '') + Math.round(v * 100)) + '%',
};
const PARAMS = [
  { k: 'sawLvl', i: 0, l: 'Level', min: 0, max: 1, d: 0.8, f: 'pct' },
  { k: 'sawFine', i: 1, l: 'Fine', min: -50, max: 50, d: 0, c: 'bip', f: 'cent' },
  { k: 'pulLvl', i: 2, l: 'Level', min: 0, max: 1, d: 0, f: 'pct' },
  { k: 'pulSemi', i: 3, l: 'Semi', min: -24, max: 24, d: 0, c: 'int', f: 'st' },
  { k: 'pulFine', i: 4, l: 'Fine', min: -50, max: 50, d: 0, c: 'bip', f: 'cent' },
  { k: 'pw', i: 5, l: 'Width', min: 0.05, max: 0.95, d: 0.5, f: 'pct' },
  { k: 'triLvl', i: 6, l: 'Level', min: 0, max: 1, d: 0, f: 'pct' },
  { k: 'triSemi', i: 7, l: 'Semi', min: -24, max: 24, d: 0, c: 'int', f: 'st' },
  { k: 'subLvl', i: 8, l: 'Sub', min: 0, max: 1, d: 0, f: 'pct' },
  { k: 'noise', i: 9, l: 'Noise', min: 0, max: 1, d: 0, f: 'pct' },
  { k: 'cutoff', i: 10, l: 'Cutoff', min: 20, max: 20000, d: 4000, c: 'log', f: 'hz', send: Math.log2 },
  { k: 'res', i: 11, l: 'Reso', min: 0, max: 1, d: 0.2, f: 'pct' },
  { k: 'keytrk', i: 12, l: 'Key trk', min: 0, max: 1, d: 0.5, f: 'pct' },
  { k: 'fEnv', i: 13, l: 'Env amt', min: -7, max: 7, d: 2, c: 'bip', f: 'oct' },
  { k: 'fVel', i: 14, l: 'Vel', min: 0, max: 1, d: 0.3, f: 'pct' },
  { k: 'fA', i: 15, l: 'A', min: 0.001, max: 10, d: 0.003, c: 'log', f: 'time' },
  { k: 'fD', i: 16, l: 'D', min: 0.005, max: 10, d: 0.4, c: 'log', f: 'time' },
  { k: 'fS', i: 17, l: 'S', min: 0, max: 1, d: 0.3, f: 'pct' },
  { k: 'fR', i: 18, l: 'R', min: 0.005, max: 12, d: 0.4, c: 'log', f: 'time' },
  { k: 'aA', i: 19, l: 'A', min: 0.001, max: 10, d: 0.003, c: 'log', f: 'time' },
  { k: 'aD', i: 20, l: 'D', min: 0.005, max: 10, d: 0.5, c: 'log', f: 'time' },
  { k: 'aS', i: 21, l: 'S', min: 0, max: 1, d: 0.8, f: 'pct' },
  { k: 'aR', i: 22, l: 'R', min: 0.005, max: 12, d: 0.35, c: 'log', f: 'time' },
  { k: 'aVel', i: 23, l: 'Vel', min: 0, max: 1, d: 0.5, f: 'pct' },
  { k: 'l1Rate', i: 24, l: 'Rate', min: 0.02, max: 20, d: 0.5, c: 'log', f: 'lfo' },
  { k: 'l1Shape', i: 25, seg: ['SIN', 'TRI', 'SAW', 'SQR', 'S&H'], d: 0 },
  { k: 'l2Rate', i: 26, l: 'Rate', min: 0.02, max: 20, d: 5, c: 'log', f: 'lfo' },
  { k: 'l2Shape', i: 27, seg: ['SIN', 'TRI', 'SAW', 'SQR', 'S&H'], d: 0 },
  { k: 'm1Pitch', i: 28, l: 'Pitch', min: -12, max: 12, d: 0, c: 'bip3', f: 'st2' },
  { k: 'm1Pwm', i: 29, l: 'PWM', min: -0.45, max: 0.45, d: 0, c: 'bip', f: 'pwm' },
  { k: 'm1Cut', i: 30, l: 'Cutoff', min: -4, max: 4, d: 0, c: 'bip', f: 'oct' },
  { k: 'm1Amp', i: 31, l: 'Amp', min: 0, max: 1, d: 0, f: 'pct' },
  { k: 'm2Pitch', i: 32, l: 'Pitch', min: -12, max: 12, d: 0, c: 'bip3', f: 'st2' },
  { k: 'm2Pwm', i: 33, l: 'PWM', min: -0.45, max: 0.45, d: 0, c: 'bip', f: 'pwm' },
  { k: 'm2Cut', i: 34, l: 'Cutoff', min: -4, max: 4, d: 0, c: 'bip', f: 'oct' },
  { k: 'm2Amp', i: 35, l: 'Amp', min: 0, max: 1, d: 0, f: 'pct' },
  { k: 'drive', i: 36, l: 'Drive', min: 0, max: 1, d: 0.1, f: 'pct' },
  { k: 'dTime', i: 37, l: 'Time', min: 0.02, max: 1.5, d: 0.375, c: 'log', f: 'time' },
  { k: 'dFb', i: 38, l: 'Fdbk', min: 0, max: 0.95, d: 0.35, f: 'pct' },
  { k: 'dTone', i: 39, l: 'Tone', min: 400, max: 16000, d: 5000, c: 'log', f: 'hz', send: Math.log2 },
  { k: 'dMix', i: 40, l: 'Level', min: 0, max: 1, d: 0.15, f: 'pct' },
  { k: 'rSize', i: 41, l: 'Decay', min: 0, max: 0.98, d: 0.6, f: 'pct' },
  { k: 'rDamp', i: 42, l: 'Damp', min: 0, max: 0.95, d: 0.45, f: 'pct' },
  { k: 'rPre', i: 43, l: 'Pre', min: 0, max: 0.1, d: 0.02, f: 'time' },
  { k: 'rMix', i: 44, l: 'Level', min: 0, max: 1, d: 0.18, f: 'pct' },
  { k: 'master', i: 45, l: 'Master', min: -48, max: 4, d: -2, f: 'db', send: v => Math.pow(10, v / 20) },
  { k: 'bend', i: 46, min: -2, max: 2, d: 0, hidden: true },
  { k: 'modWheel', i: 47, min: 0, max: 1, d: 0, hidden: true },
  { k: 'fMode', i: 48, seg: ['LP24', 'LP12', 'BP', 'HP'], d: 0 },
];
const P = {}; PARAMS.forEach(p => { P[p.k] = p; p.c = p.c || (p.seg ? 'seg' : 'lin'); });
const DEF = {}; PARAMS.forEach(p => DEF[p.k] = p.d);
const state = { ...DEF };
const sendVal = p => p.send ? p.send(state[p.k]) : state[p.k];
const allVals = () => { const a = new Array(49).fill(0); PARAMS.forEach(p => a[p.i] = sendVal(p)); return a; };

// ══════════════════════════════════════════════════════════════
//  Presets — values in UI units; unspecified keys fall back to INIT
// ══════════════════════════════════════════════════════════════
const PRESETS = [
  { n: 'Sub Bass', t: 'bass', v: { sawLvl: .55, subLvl: .95, triLvl: .3, triSemi: 0, cutoff: 190, res: .32, keytrk: .5, fEnv: 3.4, fVel: .45, fA: .001, fD: .24, fS: .12, fR: .12, aA: .002, aD: .8, aS: .85, aR: .09, aVel: .35, drive: .38, dMix: 0, rMix: .04, master: -3 } },
  { n: 'Glass Pad', t: 'pad', v: { sawLvl: .5, sawFine: -8, pulLvl: .45, pulFine: 9, pw: .38, triLvl: .3, triSemi: 12, cutoff: 1300, res: .28, keytrk: .4, fEnv: 1.3, fA: 1.6, fD: 2.6, fS: .5, fR: 3.2, aA: 1.1, aD: 2, aS: .88, aR: 3.4, l1Rate: .23, l1Shape: 1, m1Pwm: .22, m1Cut: .45, l2Rate: 5.1, m2Pitch: .06, drive: .04, dTime: .42, dFb: .46, dTone: 3400, dMix: .22, rSize: .9, rDamp: .35, rPre: .03, rMix: .45, master: -1 } },
  { n: 'Hyper Lead', t: 'lead', v: { sawLvl: .8, pulLvl: .5, pulSemi: 12, pulFine: 4, pw: .26, subLvl: .22, cutoff: 2400, res: .42, keytrk: .8, fEnv: 2.2, fVel: .4, fA: .001, fD: .35, fS: .45, fR: .25, aA: .004, aD: .3, aS: .92, aR: .22, l2Rate: 5.8, m2Pitch: .13, drive: .45, dTime: .28, dFb: .38, dTone: 6000, dMix: .26, rSize: .7, rMix: .2, master: -5 } },
  { n: 'Glass Pluck', t: 'pluck', v: { sawLvl: 0, pulLvl: .7, pw: .18, triLvl: .6, triSemi: 12, cutoff: 560, res: .55, keytrk: .7, fEnv: 4.6, fVel: .6, fA: .001, fD: .2, fS: 0, fR: .2, aA: .001, aD: .6, aS: 0, aR: .45, aVel: .6, drive: .1, dTime: .333, dFb: .42, dTone: 4200, dMix: .3, rSize: .78, rMix: .3, master: 1 } },
  { n: 'Acid Line', t: 'bass', v: { sawLvl: .9, cutoff: 300, res: .8, keytrk: .3, fEnv: 4.3, fVel: .7, fA: .001, fD: .19, fS: 0, fR: .12, aA: .002, aD: .4, aS: .7, aR: .06, drive: .7, dTime: .19, dFb: .3, dMix: .12, rMix: .06, master: -2 } },
  { n: 'Self-Osc Whistle', t: 'filter', v: { sawLvl: 0, cutoff: 261.6, res: 1, keytrk: 1, fEnv: 0, fVel: 0, aA: .02, aD: .3, aS: 1, aR: .5, aVel: .3, drive: 0, dTime: .45, dFb: .3, dMix: .12, rSize: .8, rMix: .3, master: 1 } },
  { n: 'Wobble', t: 'bass', v: { sawLvl: .7, subLvl: .8, pulLvl: .4, pulFine: -8, cutoff: 160, res: .6, keytrk: .3, fEnv: .6, fA: .002, fS: 1, l1Rate: 2.5, l1Shape: 0, m1Cut: 3.2, aA: .002, aS: .9, aR: .1, drive: .6, dMix: 0, rMix: .08, master: -3 } },
  { n: 'Brass Stab', t: 'keys', v: { sawLvl: .8, pulLvl: .5, pulFine: 6, pw: .42, subLvl: .2, cutoff: 480, res: .15, keytrk: .6, fEnv: 3.3, fVel: .6, fA: .06, fD: .35, fS: .45, fR: .25, aA: .02, aD: .4, aS: .75, aR: .2, l2Rate: 5.5, m2Pitch: .05, drive: .25, dMix: .1, rMix: .2, master: -2 } },
];
const ALIAS_PATCH = { sawLvl: 1, pulLvl: 0, triLvl: 0, subLvl: 0, noise: 0, cutoff: 20000, res: 0, keytrk: 0, fEnv: 0, fVel: 0, aA: .01, aS: 1, aR: .3, aVel: 0,
  m1Pitch: 0, m1Pwm: 0, m1Cut: 0, m1Amp: 0, m2Pitch: 0, m2Pwm: 0, m2Cut: 0, m2Amp: 0, drive: 0, dMix: 0, rMix: 0, master: -6, fMode: 0 };

// ══════════════════════════════════════════════════════════════
//  Audio engine
// ══════════════════════════════════════════════════════════════
const DSP = new URL(import.meta.env.BASE_URL + 'dsp.js', location.href).href;
let engineFailed = false, out = null;
let ctx = null, node = null, anPre = null, anPost = null, sr = 48000, starting = null;
let naive = false, tap = 'pre';
const post = m => { if (node) node.port.postMessage(m); };
const sendParam = p => { post({ t: 'p', i: p.i, v: sendVal(p) }); if (!p.hidden) song?.soundChanged(); };

async function startEngine() {
  if (node) { if (!LINK && ctx.state !== 'running') await ctx.resume(); return; }
  if (starting) return starting;
  starting = (async () => {
    try {
      $('#engineStatus').textContent = 'starting…';
      ctx = LINK ? LINK.ac : new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      sr = ctx.sampleRate;
      // The worklet lives in public/, served under the app's base path.
      await ctx.audioWorklet.addModule(DSP);
      node = new AudioWorkletNode(ctx, 'veritas-8', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 1], processorOptions: { params: allVals() } });
      anPre = ctx.createAnalyser(); anPre.fftSize = 16384; anPre.smoothingTimeConstant = 0;
      anPost = ctx.createAnalyser(); anPost.fftSize = 16384; anPost.smoothingTimeConstant = 0;
      const sink = ctx.createGain(); sink.gain.value = 0;
      out = new GainNode(ctx, { gain: LINK ? 10 ** (OWN_LEVEL / 20) : 1 });   // leaves room for the song
      node.connect(out, 0);
      if (song) song.plugIn(out); else out.connect(ctx.destination);
      node.connect(anPost, 0);
      node.connect(anPre, 1);
      anPre.connect(sink); sink.connect(ctx.destination);   // keeps the analysis branch pulled on every engine
      node.port.onmessage = e => onEngine(e.data);
      post({ t: 'naive', v: naive });
      if (!LINK && ctx.state !== 'running') await ctx.resume();
      $('#power').textContent = '■ Stop engine';
      $('#power').classList.remove('primary');
      $('#engineStatus').textContent = `engine on · ${(sr / 1000).toFixed(1)} kHz · voices @ ${(2 * sr / 1000).toFixed(1)} kHz`;
      $('#engineStatus').classList.add('ok');
      if (!LINK) initMidi();   // inside the DAW nobody has asked for it yet
      for (const [n] of held) post({ t: 'on', n, v: velocity });
    } catch (err) {
      console.error(err);
      node = null; if (ctx && !LINK) { try { ctx.close(); } catch (_) {} } ctx = null;
      $('#engineStatus').textContent = 'engine failed'; engineFailed = true;
      showNotice(`The audio engine could not start (${err && err.message ? err.message : err}). AudioWorklet needs a secure (https) page in a current version of Chrome, Edge, Firefox or Safari.`);
    } finally { starting = null; }
  })();
  return starting;
}
async function toggleEngine() {
  if (!node) return startEngine();
  if (ctx.state === 'running') {
    post({ t: 'panic' });
    await new Promise(r => setTimeout(r, 30));
    await ctx.suspend();
    $('#power').textContent = '▶ Resume engine'; $('#power').classList.add('primary');
    $('#engineStatus').textContent = 'engine suspended'; $('#engineStatus').classList.remove('ok');
  } else {
    await ctx.resume();
    $('#power').textContent = '■ Stop engine'; $('#power').classList.remove('primary');
    $('#engineStatus').textContent = `engine on · ${(sr / 1000).toFixed(1)} kHz · voices @ ${(2 * sr / 1000).toFixed(1)} kHz`; $('#engineStatus').classList.add('ok');
  }
}
function showNotice(text) {
  let n = $('#notice');
  if (!n) { n = document.createElement('p'); n.id = 'notice'; n.className = 'notice'; $('.bench').prepend(n); }
  n.textContent = text;
}

// ══════════════════════════════════════════════════════════════
//  Knobs
// ══════════════════════════════════════════════════════════════
const knobs = {};
const A0 = -135, A1 = 135;
function polar(cx, cy, r, deg) { const a = (deg - 90) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
function arcPath(cx, cy, r, d0, d1) {
  if (Math.abs(d1 - d0) < 0.01) return '';
  const [x0, y0] = polar(cx, cy, r, Math.min(d0, d1)), [x1, y1] = polar(cx, cy, r, Math.max(d0, d1));
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${Math.abs(d1 - d0) > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
function toNorm(p, v) {
  switch (p.c) {
    case 'log': return Math.log(v / p.min) / Math.log(p.max / p.min);
    case 'bip3': { const s = v / p.max; return 0.5 + 0.5 * Math.cbrt(s); }
    default: return (v - p.min) / (p.max - p.min);
  }
}
function fromNorm(p, t) {
  t = clamp(t, 0, 1);
  switch (p.c) {
    case 'log': return p.min * Math.pow(p.max / p.min, t);
    case 'int': return Math.round(p.min + t * (p.max - p.min));
    case 'bip3': { const s = 2 * t - 1; return p.max * s * s * s; }
    default: return p.min + t * (p.max - p.min);
  }
}
class Knob {
  constructor(host, p, big, nolabel) {
    this.p = p;
    const el = this.el = document.createElement('div');
    el.className = 'knob' + (big ? ' lg' : '');
    el.tabIndex = 0; el.setAttribute('role', 'slider');
    el.setAttribute('aria-label', p.aria || p.l);
    el.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true"><path class="track"/><path class="arc"/><circle class="body" cx="24" cy="24" r="15.5"/><circle class="cap" cx="24" cy="24" r="11"/><line class="ptr" x1="24" y1="24" x2="24" y2="12"/></svg>${nolabel ? '' : `<span class="lbl">${p.l}</span>`}<span class="val"></span>`;
    $('.track', el).setAttribute('d', arcPath(24, 24, 20, A0, A1));
    this.arc = $('.arc', el); this.ptr = $('.ptr', el); this.val = $('.val', el);
    host.appendChild(el);
    this.t = toNorm(p, state[p.k]);
    let lastY = 0, acc = 0;
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault(); el.focus(); el.setPointerCapture(e.pointerId); lastY = e.clientY; acc = this.t; el.classList.add('dragging');
    });
    el.addEventListener('pointermove', e => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const dy = lastY - e.clientY; lastY = e.clientY;
      acc = clamp(acc + dy * (e.shiftKey ? 1 / 1800 : 1 / 180), 0, 1);
      this.setNorm(acc, true);
    });
    const end = e => { if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); el.classList.remove('dragging'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('dblclick', () => this.setValue(p.d, true));
    el.addEventListener('wheel', e => { e.preventDefault(); this.setNorm(this.t - Math.sign(e.deltaY) * (e.shiftKey ? 0.002 : 0.02), true); }, { passive: false });
    el.addEventListener('keydown', e => {
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault(); e.stopPropagation();
        const step = p.c === 'int' ? 1 / (p.max - p.min) : (e.shiftKey ? 0.002 : 0.02);
        this.setNorm(this.t + (e.code === 'ArrowUp' ? step : -step), true);
      } else if (e.code === 'Home' || e.code === 'Delete') { e.preventDefault(); this.setValue(p.d, true); }
    });
    this.render();
  }
  setNorm(t, user) { const v = fromNorm(this.p, t); this.t = clamp(t, 0, 1); this.commit(v, user); }
  setValue(v, user) { this.t = clamp(toNorm(this.p, v), 0, 1); this.commit(v, user); }
  commit(v, user) {
    const p = this.p;
    state[p.k] = v;
    this.render();
    if (user) { sendParam(p); onParamChanged(p.k); markPresetDirty(); }
  }
  render() {
    const p = this.p, t = this.t, deg = A0 + t * (A1 - A0);
    const bip = p.c === 'bip' || p.c === 'bip3';
    this.arc.setAttribute('d', arcPath(24, 24, 20, bip ? 0 : A0, deg));
    const [x, y] = polar(24, 24, 10.5, deg);
    this.ptr.setAttribute('x2', x.toFixed(2)); this.ptr.setAttribute('y2', y.toFixed(2));
    const text = fmt[p.f](state[p.k]);
    this.val.textContent = text;
    this.el.setAttribute('aria-valuetext', text);
    this.el.setAttribute('aria-valuenow', (+state[p.k]).toFixed(4));
  }
}
class Seg {
  constructor(host, p) {
    this.p = p; this.btns = p.seg.map((lab, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = lab;
      b.addEventListener('click', () => { this.set(i); sendParam(p); onParamChanged(p.k); markPresetDirty(); });
      host.appendChild(b); return b;
    });
    this.set(state[p.k]);
  }
  set(i) { state[this.p.k] = i; this.btns.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i))); }
  setValue(v) { this.set(v); }
}
function buildControls() {
  for (const host of $$('[data-knobs]')) {
    const big = host.dataset.size === 'lg', nolabel = host.hasAttribute('data-nolabel');
    for (const k of host.dataset.knobs.split(',')) {
      const p = P[k];
      if (nolabel) p.aria = (k[1] === '1' ? 'LFO 1 → ' : 'LFO 2 → ') + p.l;
      knobs[k] = new Knob(host, p, big, nolabel);
    }
  }
  for (const host of $$('[data-seg]')) knobs[host.dataset.seg] = new Seg(host, P[host.dataset.seg]);
}
function setAll(values) {
  for (const p of PARAMS) {
    if (p.hidden) continue;
    const v = values[p.k] !== undefined ? values[p.k] : DEF[p.k];
    if (knobs[p.k]) knobs[p.k].setValue(v, false); else state[p.k] = v;
  }
  post({ t: 'all', v: allVals() });
  drawEnvs();
  song?.soundChanged();
}

// ══════════════════════════════════════════════════════════════
//  Presets + alias demo
// ══════════════════════════════════════════════════════════════
let currentPreset = -1, demo = null;
function buildPresets() {
  const nav = $('#presets');
  PRESETS.forEach((pr, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'preset';
    b.innerHTML = `<b>${pr.n}</b><span>${String(i + 1).padStart(2, '0')} · ${pr.t}</span>`;
    b.addEventListener('click', () => loadPreset(i));
    nav.appendChild(b);
  });
  const init = document.createElement('button'); init.type = 'button'; init.className = 'preset';
  init.innerHTML = '<b>Init</b><span>raw saw</span>'; init.addEventListener('click', () => loadPreset(-1));
  nav.appendChild(init);
}
function loadPreset(i) {
  if (demo) stopDemo(false);
  currentPreset = i;
  setAll(i < 0 ? {} : PRESETS[i].v);
  if (i >= 0) song?.presetChosen(PRESETS[i].t);
  $$('.preset').forEach((b, j) => b.setAttribute('aria-pressed', String(i < 0 ? j === PRESETS.length : j === i)));
}
function markPresetDirty() { if (currentPreset >= 0) $$('.preset')[currentPreset].querySelector('span').textContent = `${String(currentPreset + 1).padStart(2, '0')} · ${PRESETS[currentPreset].t} · edited`; }
async function startDemo() {
  await startEngine(); if (!node) return;
  demo = { saved: { ...state }, note: 96 };
  setAll(ALIAS_PATCH);
  $('#aliasDemo').textContent = 'Stop demo'; $('#aliasDemo').classList.add('on');
  setTap('pre');
  press(96, 0.9, 'demo');
}
function stopDemo(restore = true) {
  if (!demo) return;
  release(96, 'demo');
  if (restore) setAll(demo.saved);
  demo = null;
  $('#aliasDemo').textContent = 'Alias demo'; $('#aliasDemo').classList.remove('on');
}

// ══════════════════════════════════════════════════════════════
//  Notes: computer keyboard, on-screen keys, Web MIDI
// ══════════════════════════════════════════════════════════════
const held = new Map();   // note → Set(sources)
let octave = 3, velocity = 0.8, sustainPedal = false;
const noteOn = (n, v, src) => (song ? song.on(n, v, src) : press(n, v, src));
const noteOff = (n, src) => (song ? song.off(n, src) : release(n, src));
function press(n, v, src) {
  if (n < 0 || n > 127) return;
  if (!node && !engineFailed) startEngine();
  let s = held.get(n);
  if (!s) { s = new Set(); held.set(n, s); }
  const first = s.size === 0; s.add(src);
  if (first) post({ t: 'on', n, v: clamp(v, 0.01, 1) });
  paintKeys();
}
function release(n, src) {
  const s = held.get(n); if (!s) return;
  s.delete(src);
  if (s.size === 0) { held.delete(n); post({ t: 'off', n }); }
  paintKeys();
}
const KEYMAP = {
  KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11, Comma: 12, KeyL: 13, Period: 14, Semicolon: 15, Slash: 16,
  KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24, Digit9: 25, KeyO: 26, Digit0: 27, KeyP: 28, BracketLeft: 29, Equal: 30, BracketRight: 31,
};
const KEYCHAR = { KeyZ: 'Z', KeyS: 'S', KeyX: 'X', KeyD: 'D', KeyC: 'C', KeyV: 'V', KeyG: 'G', KeyB: 'B', KeyH: 'H', KeyN: 'N', KeyJ: 'J', KeyM: 'M', Comma: ',', KeyL: 'L', Period: '.', Semicolon: ';', Slash: '/',
  KeyQ: 'Q', Digit2: '2', KeyW: 'W', Digit3: '3', KeyE: 'E', KeyR: 'R', Digit5: '5', KeyT: 'T', Digit6: '6', KeyY: 'Y', Digit7: '7', KeyU: 'U', KeyI: 'I', Digit9: '9', KeyO: 'O', Digit0: '0', KeyP: 'P', BracketLeft: '[', Equal: '=', BracketRight: ']' };
const codeNote = new Map();
const base = () => 12 * (octave + 1);
function onKeyDown(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) setNaive(!naive); return; }
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); if (!e.repeat) shiftOct(e.code === 'ArrowRight' ? 1 : -1); return; }
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); velocity = clamp(velocity + (e.code === 'ArrowUp' ? 0.1 : -0.1), 0.1, 1); $('#velV').textContent = Math.round(velocity * 127); return; }
  if (!(e.code in KEYMAP)) return;
  e.preventDefault();
  if (e.repeat || codeNote.has(e.code)) return;
  const n = base() + KEYMAP[e.code];
  codeNote.set(e.code, n);
  noteOn(n, velocity, 'k:' + e.code);
}
function onKeyUp(e) {
  if (!codeNote.has(e.code)) return;
  noteOff(codeNote.get(e.code), 'k:' + e.code); codeNote.delete(e.code);
}
function releaseAllKeys() { for (const [code, n] of codeNote) noteOff(n, 'k:' + code); codeNote.clear(); }
function setOct(o) { octave = clamp(o, 0, 7); $('#octV').textContent = 'C' + octave; buildKeys(); song?.moved(); }
const shiftOct = d => setOct(octave + d);

let keyEls = new Map(), kbLo = 36, kbHi = 84;
function buildKeys() {
  const wrap = $('#keys'); wrap.innerHTML = ''; keyEls.clear();
  const w = wrap.clientWidth || 800, pads = song?.pads(octave, w > 640 ? 15 : 8);
  wrap.classList.toggle('pads', !!pads);
  if (pads) {   // only the notes of the song's scale, all of them equally wide
    for (const n of pads) {
      const k = document.createElement('div');
      k.className = 'key'; k.dataset.note = n; k.textContent = noteName(n);
      wrap.appendChild(k); keyEls.set(n, k);
    }
    return paintKeys();
  }
  const octs = w > 980 ? 4 : w > 640 ? 3 : 2;
  kbLo = clamp(base() - (octs >= 4 ? 12 : 0), 0, 127 - octs * 12); kbHi = kbLo + octs * 12;
  const labels = new Map(); for (const [code, off] of Object.entries(KEYMAP)) labels.set(base() + off, KEYCHAR[code]);   // upper row wins where the rows overlap
  const whites = []; for (let n = kbLo; n <= kbHi; n++) if (![1, 3, 6, 8, 10].includes(n % 12)) whites.push(n);
  const ww = 100 / whites.length;
  for (let n = kbLo; n <= kbHi; n++) {
    const blk = [1, 3, 6, 8, 10].includes(n % 12);
    const k = document.createElement('div');
    k.className = 'key' + (blk ? ' blk' : ''); k.dataset.note = n;
    k.textContent = labels.get(n) || '';
    if (!blk && n % 12 === 0) { const c = document.createElement('span'); c.className = 'cn'; c.textContent = noteName(n); k.appendChild(c); }
    if (blk) { const wi = whites.filter(x => x < n).length; k.style.left = `calc(${wi * ww}% - ${ww * 0.3}%)`; k.style.width = `${ww * 0.6}%`; }
    wrap.appendChild(k); keyEls.set(n, k);
  }
  paintKeys();
}
function paintKeys() {
  for (const [n, el] of keyEls) el.classList.toggle('down', held.has(n));
  const names = [...held.keys()].sort((a, b) => a - b).map(noteName);
  $('#heldV').textContent = 'held: ' + (names.length ? names.join(' ') : '—');
}
function initPointerKeys() {
  const wrap = $('#keys'); const active = new Map();   // pointerId → note
  const hit = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest && el.closest('.key') ? el.closest('.key') : null; };
  const velOf = (el, y) => { const r = el.getBoundingClientRect(); return clamp(0.35 + 0.65 * (y - r.top) / r.height, 0.2, 1); };
  wrap.addEventListener('pointerdown', e => {
    const el = hit(e.clientX, e.clientY); if (!el) return;
    e.preventDefault(); wrap.setPointerCapture(e.pointerId);
    const n = +el.dataset.note; active.set(e.pointerId, n); noteOn(n, velOf(el, e.clientY), 'p' + e.pointerId);
  });
  wrap.addEventListener('pointermove', e => {
    if (!active.has(e.pointerId)) return;
    const el = hit(e.clientX, e.clientY); if (!el) return;
    const n = +el.dataset.note, prev = active.get(e.pointerId);
    if (n !== prev) { noteOff(prev, 'p' + e.pointerId); active.set(e.pointerId, n); noteOn(n, velOf(el, e.clientY), 'p' + e.pointerId); }
  });
  const up = e => { if (!active.has(e.pointerId)) return; noteOff(active.get(e.pointerId), 'p' + e.pointerId); active.delete(e.pointerId); };
  wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
}
function initWheels() {
  const bend = $('#bendWheel'), mod = $('#modWheel');
  const place = (el, t) => { $('i', el).style.top = `calc(${(1 - t) * 100}% - ${(1 - t) * 14}px)`; };
  const drag = (el, onVal, spring) => {
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); move(e); });
    const move = e => { if (!el.hasPointerCapture(e.pointerId)) return; const r = el.getBoundingClientRect(); onVal(clamp(1 - (e.clientY - r.top) / r.height, 0, 1)); };
    el.addEventListener('pointermove', move);
    const up = e => { if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); if (spring) onVal(0.5); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  setBend = t => { state.bend = (t - 0.5) * 4; place(bend, t); sendParam(P.bend); };
  setMod = t => { state.modWheel = t; place(mod, t); $('.fill', mod).style.height = `calc(${t * 100}% - 6px)`; sendParam(P.modWheel); };
  drag(bend, setBend, true); drag(mod, setMod, false);
  place(bend, 0.5); place(mod, 0);
}
let setBend = () => {}, setMod = () => {};
let midiAccess = null;
function initMidi() {
  if (midiAccess || !navigator.requestMIDIAccess) { if (!navigator.requestMIDIAccess) $('#midiStatus').textContent = 'MIDI unsupported here'; return; }
  navigator.requestMIDIAccess({ sysex: false }).then(acc => {
    midiAccess = acc;
    const hook = () => {
      const ins = [...acc.inputs.values()];
      ins.forEach(i => i.onmidimessage = onMidi);
      $('#midiStatus').textContent = ins.length ? `MIDI · ${ins.length === 1 ? ins[0].name : ins.length + ' inputs'}` : 'MIDI · no device';
      $('#midiStatus').classList.toggle('ok', ins.length > 0);
    };
    hook(); acc.onstatechange = hook;
  }, () => { $('#midiStatus').textContent = 'MIDI blocked'; });
}
function onMidi(e) {
  const [st, d1, d2] = e.data, cmd = st & 0xf0;
  if (cmd === 0x90 && d2 > 0) noteOn(d1, d2 / 127, 'midi');
  else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) noteOff(d1, 'midi');
  else if (cmd === 0xE0) setBend((((d2 << 7) | d1) / 16383));
  else if (cmd === 0xB0) {
    if (d1 === 1) setMod(d2 / 127);
    else if (d1 === 64) { const on = d2 >= 64; if (on !== sustainPedal) { sustainPedal = on; post({ t: 'sus', v: on }); } }
    else if (d1 === 123 || d1 === 120) { for (const n of [...held.keys()]) { held.delete(n); post({ t: 'off', n }); } paintKeys(); }
  }
}

// ══════════════════════════════════════════════════════════════
//  A/B + tap
// ══════════════════════════════════════════════════════════════
function setNaive(v) {
  naive = v; post({ t: 'naive', v });
  $('#ab').classList.toggle('naive', v);
  $('#abBlep').setAttribute('aria-pressed', String(!v)); $('#abNaive').setAttribute('aria-pressed', String(v));
}
function setTap(t) { tap = t; $$('#tapSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tap === t))); scopePrev = null; }

// ══════════════════════════════════════════════════════════════
//  Engine status: CPU meter + voice slots
// ══════════════════════════════════════════════════════════════
const cpuHist = new Float32Array(160); let cpuHead = 0, lastVoices = [], cpuEma = null;
function onEngine(m) {
  if (m.t === 'st') {
    if (!m.hires) { cpuEma = cpuEma === null ? m.cpu : cpuEma + (m.cpu - cpuEma) * 0.15; m.cpu = cpuEma; }   // 1 ms clock → average over ~0.3 s
    cpuHist[cpuHead] = m.cpu; cpuHead = (cpuHead + 1) % cpuHist.length;
    const num = $('#cpuNum'); num.textContent = m.cpu.toFixed(1) + '%'; num.classList.toggle('bad', m.cpu > 40);
    $('#cpuFill').style.width = clamp(m.cpu, 0, 100) + '%';
    $('#cpuFill').style.background = m.cpu > 40 ? 'var(--hot)' : 'var(--light)';
    const budget = (128 / sr * 1000).toFixed(2);
    $('#cpuSub').innerHTML = `of one core · peak <b>${m.hires ? m.peak.toFixed(1) + '%' : 'n/a'}</b> · budget <b>${budget} ms</b>/quantum · <b>${m.n}</b> voice${m.n === 1 ? '' : 's'} · Newton <b>${m.newton.toFixed(2)}</b> it/sample${m.hires ? '' : ' · ms-clock avg'}`;
    const cb = $('#cpuBadge'); cb.textContent = m.cpu < 40 ? 'under 40% budget' : 'over 40%'; cb.className = 'badge ' + (m.cpu < 40 ? 'good' : 'bad');
    const vs = []; for (let i = 0; i < m.v.length; i += 4) vs.push({ id: m.v[i], note: m.v[i + 1], st: m.v[i + 2], lv: m.v[i + 3] });
    lastVoices = vs;
    paintVoices(vs);
  } else if (m.t === 'ir') onIR(m);
}
function paintVoices(vs) {
  const box = $('#voices');
  const sounding = vs.filter(v => v.st !== 5), fading = vs.filter(v => v.st === 5);
  const cells = [...sounding, ...fading].slice(0, 8);
  const ST = ['', 'A', 'D', 'S', 'R', 'steal'];
  let html = '';
  for (let i = 0; i < 8; i++) {
    const v = cells[i];
    html += v ? `<div class="voice st${v.st}"><b>${noteName(v.note)}</b>${ST[v.st]} ${v.st === 5 ? '' : Math.round(v.lv * 100)}</div>` : `<div class="voice">·<br>idle</div>`;
  }
  box.innerHTML = html;
}

// ══════════════════════════════════════════════════════════════
//  DSP helpers for the analysis panel
// ══════════════════════════════════════════════════════════════
class FFT {
  constructor(n) {
    this.n = n; this.rev = new Uint32Array(n); this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / n); this.sin[i] = -Math.sin(2 * Math.PI * i / n); }
  }
  run(re, im) {
    const n = this.n, rev = this.rev;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half, c = this.cos[k], s = this.sin[k];
        const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}
const SPEC_N = 8192, AUDIO_TOP = 20000;
const fftS = new FFT(SPEC_N), fftIR = new FFT(8192);
const bhWin = new Float64Array(SPEC_N); let bhSum = 0;
for (let i = 0; i < SPEC_N; i++) { const t = 2 * Math.PI * i / SPEC_N; bhWin[i] = 0.35875 - 0.48829 * Math.cos(t) + 0.14128 * Math.cos(2 * t) - 0.01168 * Math.cos(3 * t); bhSum += bhWin[i]; }
const sRe = new Float64Array(SPEC_N), sIm = new Float64Array(SPEC_N);
const specDb = new Float32Array(SPEC_N / 2).fill(-160), specShow = new Float32Array(SPEC_N / 2).fill(-160);
const tBuf = new Float32Array(16384);

// The screens take their colors from the page, and inside the DAW the page takes them from the song's look.
const SCR = {};
const seeThrough = (color, share) => color + Math.round(share * 255).toString(16).padStart(2, '0');
function onLook() {
  if (LINK) for (const [name, value] of Object.entries(LINK.look)) document.documentElement.style.setProperty(name, value);
  const css = getComputedStyle(document.documentElement), color = name => css.getPropertyValue(name).trim();
  const ink = color('--ink');
  Object.assign(SCR, { grid: seeThrough(ink, 0.08), gridHi: seeThrough(ink, 0.17), text: color('--grey'), trace: color('--light'), alias: color('--hot'), amber: color('--warm'), scope: ink });
  drawScopeGrid();
  drawEnvs();
}

function fitCanvas(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv._dirty = true; }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); return { c, w, h };
}
const LOGF = (f, f0, f1, x0, x1) => x0 + (Math.log(f / f0) / Math.log(f1 / f0)) * (x1 - x0);
function freqGrid(c, x0, x1, y0, y1, fMin, fMax, labelY) {
  c.font = '10px "Share Tech Mono", ui-monospace, monospace'; c.textAlign = 'center'; c.textBaseline = 'top';
  const marks = [20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 20000];
  const lab = { 20: '20 Hz', 50: '50', 100: '100', 200: '200', 500: '500', 1000: '1k', 2000: '2k', 5000: '5k', 10000: '10k', 20000: '20k' };
  for (const f of marks) {
    if (f < fMin || f > fMax) continue;
    const x = Math.round(LOGF(f, fMin, fMax, x0, x1)) + 0.5;
    c.strokeStyle = lab[f] ? SCR.gridHi : SCR.grid; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke();
    if (lab[f] && labelY != null) { c.fillStyle = SCR.text; c.fillText(lab[f], x, labelY); }
  }
}

// ══════════════════════════════════════════════════════════════
//  Spectrum analyser
// ══════════════════════════════════════════════════════════════
let inhSmooth = null;
const dbg = window.veritasDebug = { marks: [] };   // exposed for automated checks
function soundingF0s() {
  // fundamental set of every oscillator in every sounding voice (for the harmonic-grid classifier)
  const notes = lastVoices.filter(v => v.st !== 5).map(v => v.note);
  const bendR = Math.pow(2, state.bend / 12), out = [];
  for (const n of notes) {
    const f = midiHz(n) * bendR;
    if (state.sawLvl > 0.001) out.push(f * Math.pow(2, state.sawFine / 1200));
    if (state.pulLvl > 0.001) out.push(f * Math.pow(2, (state.pulSemi + state.pulFine / 100) / 12));
    if (state.triLvl > 0.001) out.push(f * Math.pow(2, state.triSemi / 12));
    if (state.subLvl > 0.001) out.push(f / 2);
    if (out.length === 0 || (state.sawLvl + state.pulLvl + state.triLvl + state.subLvl) < 0.001) out.push(f);   // self-oscillating filter tracks the key
  }
  return out;
}
function nearHarmonic(f, f0s, tol) {
  for (const f0 of f0s) { const h = Math.round(f / f0); if (h >= 1 && Math.abs(f - h * f0) <= tol) return true; }
  return false;
}
function drawSpectrum() {
  const cv = $('#cvSpec'); const { c, w, h } = fitCanvas(cv);
  const L = 40, R = 10, T = 8, B = 20, x0 = L, x1 = w - R, y0 = T, y1 = h - B;
  const dbTop = 0, dbBot = -130, fMin = 20, fMax = sr / 2;
  const Y = db => y0 + (dbTop - db) / (dbTop - dbBot) * (y1 - y0);
  c.clearRect(0, 0, w, h);
  // grid
  c.lineWidth = 1;
  freqGrid(c, x0, x1, y0, y1, fMin, fMax, y1 + 5);
  c.textAlign = 'right'; c.textBaseline = 'middle';
  for (let db = 0; db >= dbBot; db -= 10) {
    const y = Math.round(Y(db)) + 0.5; c.strokeStyle = db % 20 === 0 ? SCR.gridHi : SCR.grid; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke();
    if (db % 20 === 0) { c.fillStyle = SCR.text; c.fillText(db === 0 ? '0 dBFS' : String(db), x0 - 5, y); }
  }
  const xn = LOGF(fMax, fMin, fMax, x0, x1), xa = LOGF(AUDIO_TOP, fMin, fMax, x0, x1);
  c.fillStyle = SCR.grid; c.fillRect(xa, y0, xn - xa, y1 - y0);   // 20 kHz … fs/2 guard band (decimator transition)
  c.fillStyle = SCR.text; c.textAlign = 'right'; c.textBaseline = 'top'; c.fillText(`20k–fs/2 guard · fs/2 = ${(fMax / 1000).toFixed(2)} kHz`, xn - 4, y0 + 18);

  const an = tap === 'pre' ? anPre : anPost;
  if (!an) {
    c.fillStyle = SCR.text; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '13px "Share Tech Mono", ui-monospace, monospace';
    c.fillText('Start the engine, then play — or press “Alias demo”', (x0 + x1) / 2, (y0 + y1) / 2);
    return;
  }
  an.getFloatTimeDomainData(tBuf);
  const off = tBuf.length - SPEC_N;
  for (let i = 0; i < SPEC_N; i++) { sRe[i] = tBuf[off + i] * bhWin[i]; sIm[i] = 0; }
  fftS.run(sRe, sIm);
  const norm = 2 / bhSum, K = SPEC_N / 2, bin = sr / SPEC_N;
  let pSig = 0;
  for (let k = 0; k < K; k++) {
    const a = Math.hypot(sRe[k], sIm[k]) * norm;
    const db = 20 * Math.log10(a + 1e-12);
    specDb[k] = db;
    const s = specShow[k]; specShow[k] = db > s ? db : s + (db - s) * 0.3;   // fast attack, eased fall
    pSig += a * a;
  }
  // curve: per pixel column take the max over its bins; interpolate where a column is narrower than a bin
  const fx = x => fMin * Math.pow(fMax / fMin, (x - x0) / (x1 - x0));
  c.beginPath();
  let first = true;
  for (let x = x0; x <= x1; x += 1) {
    const kA = fx(x) / bin, kB = fx(x + 1) / bin;
    let db;
    if (kB - kA >= 1) { db = -200; for (let k = Math.floor(kA); k <= Math.min(K - 1, Math.ceil(kB)); k++) if (specShow[k] > db) db = specShow[k]; }
    else { const k = Math.floor(kA), f = kA - k; db = specShow[Math.min(K - 1, k)] * (1 - f) + specShow[Math.min(K - 1, k + 1)] * f; }
    const y = clamp(Y(db), y0, y1);
    if (first) { c.moveTo(x, y); first = false; } else c.lineTo(x, y);
  }
  c.strokeStyle = naive ? SCR.alias : SCR.trace; c.lineWidth = 1.4; c.stroke();
  c.lineTo(x1, y1); c.lineTo(x0, y1); c.closePath(); c.fillStyle = seeThrough(naive ? SCR.alias : SCR.trace, 0.13); c.fill();

  // partial classification against the harmonic grid of everything sounding
  const f0s = soundingF0s();
  const pkEl = $('#specPeak');
  if (f0s.length && pSig > 1e-10) {
    const tol = Math.max(6 * bin, 0);
    let pH = 0, pI = 0, nAlias = 0, worst = -200;
    for (let k = 2; k < K; k++) {
      const f = k * bin; if (f > 20000) break;
      const p = Math.pow(10, specDb[k] / 10);
      if (nearHarmonic(f, f0s, tol)) pH += p; else pI += p;
    }
    // peaks: local maxima standing clear of the floor
    const marks = [];
    for (let k = 4; k < K - 4; k++) {
      const v = specShow[k];
      if (v < -118) continue;
      if (v < specShow[k - 1] || v < specShow[k + 1] || v < specShow[k - 2] || v < specShow[k + 2]) continue;
      const floor = Math.min(specShow[k - 4], specShow[k + 4]);
      if (v - floor < 14) continue;
      const f = k * bin; if (f < fMin || f > AUDIO_TOP) continue;
      if (v < -100) continue;   // below the 16-bit floor: not counted as a visible partial
      const harm = nearHarmonic(f, f0s, tol);
      if (!harm) { nAlias++; if (v > worst) worst = v; }
      marks.push([f, v, harm]);
    }
    dbg.marks = marks;
    for (const [f, v, harm] of marks) {
      const x = LOGF(f, fMin, fMax, x0, x1), y = Y(v);
      if (harm) { c.strokeStyle = seeThrough(SCR.trace, 0.55); c.lineWidth = 1; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y0 + 6); c.stroke(); }
      else {
        c.fillStyle = SCR.alias; c.beginPath(); c.moveTo(x, y - 9); c.lineTo(x - 4, y - 16); c.lineTo(x + 4, y - 16); c.closePath(); c.fill();
        c.strokeStyle = seeThrough(SCR.alias, 0.35); c.beginPath(); c.moveTo(x + 0.5, y); c.lineTo(x + 0.5, y1); c.stroke();
      }
    }
    const ratio = 10 * Math.log10((pI + 1e-30) / (pH + 1e-30));
    inhSmooth = inhSmooth === null ? ratio : inhSmooth + (ratio - inhSmooth) * 0.15;
    const box = $('#inh'); $('#inhV').textContent = (inhSmooth > 0 ? '+' : '') + inhSmooth.toFixed(1) + ' dB';
    box.className = 'inh ' + (inhSmooth < -60 ? 'good' : inhSmooth > -40 ? 'bad' : '');
    const caveat = (Math.abs(state.m1Pitch) + Math.abs(state.m2Pitch) + state.modWheel > 0.001 || state.noise > 0.001 || state.drive > 0.001 && tap === 'post') ? ' · pitch mod / noise / drive active → metric approximate' : '';
    pkEl.innerHTML = `inharmonic peaks <b style="color:${nAlias ? 'var(--hot)' : 'var(--light)'}">${nAlias}</b>${nAlias ? ` · loudest <b>${worst.toFixed(1)} dBFS</b>` : ''}${caveat}`;
  } else { $('#inhV').textContent = '—'; $('#inh').className = 'inh'; inhSmooth = null; pkEl.textContent = 'play a note to classify partials'; }
  if (naive) { c.fillStyle = SCR.alias; c.font = '700 11px "Share Tech Mono", ui-monospace, monospace'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('NAIVE OSCILLATORS — harmonics above fs/2 fold back', x0 + 8, y0 + 4); }
  else { c.fillStyle = SCR.trace; c.font = '700 11px "Share Tech Mono", ui-monospace, monospace'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('BAND-LIMITED (polyBLEP @2× + half-band)', x0 + 8, y0 + 4); }
}

// ══════════════════════════════════════════════════════════════
//  Oscilloscope — rising-edge trigger with hysteresis on a low-passed copy,
//  candidate edges scored against the previous frame, sub-sample interpolation
// ══════════════════════════════════════════════════════════════
let scopePrev = null, scopeScale = 0.5;
const trigSig = new Float32Array(16384);
function drawScopeGrid() {
  const cv = $('#cvScopeG'); const { c, w, h } = fitCanvas(cv);
  c.clearRect(0, 0, w, h); c.lineWidth = 1;
  for (let i = 0; i <= 10; i++) { const x = Math.round(i * (w - 1) / 10) + 0.5; c.strokeStyle = i === 5 ? SCR.gridHi : SCR.grid; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
  for (let i = 0; i <= 8; i++) { const y = Math.round(i * (h - 1) / 8) + 0.5; c.strokeStyle = i === 4 ? SCR.gridHi : SCR.grid; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
}
function drawScope() {
  const cv = $('#cvScope'); const { c, w, h } = fitCanvas(cv);
  if (cv._dirty) { drawScopeGrid(); cv._dirty = false; }
  const an = tap === 'pre' ? anPre : anPost;
  // phosphor persistence: fade the previous frame instead of clearing it
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over';
  if (!an) return;
  const buf = tBuf, N = buf.length;   // already filled by drawSpectrum this frame
  const f0s = lastVoices.filter(v => v.st !== 5).map(v => midiHz(v.note) * Math.pow(2, state.bend / 12));
  const f0 = f0s.length ? Math.min(...f0s) : 0;
  const W = Math.round(clamp(f0 ? 3 / f0 : 0.01, 0.0015, 0.05) * sr);
  let rms = 0; for (let i = N - W; i < N; i++) rms += buf[i] * buf[i]; rms = Math.sqrt(rms / W);
  const badge = $('#trigBadge');
  if (rms < 1e-5) { badge.textContent = 'no signal'; badge.className = 'badge'; $('#scopeRead').innerHTML = `<span>timebase <b>${(W / sr * 100).toFixed(2)} ms/div</b></span>`; scopePrev = null; return; }
  // trigger signal: 2 × one-pole low-pass at ~1.3·f0 (removes upper partials that would double-trigger)
  const fcT = clamp(f0 ? f0 * 1.3 : 800, 30, 4000), a = 1 - Math.exp(-2 * Math.PI * fcT / sr);
  const period = f0 ? sr / f0 : sr / 100;
  const sEnd = N - W - 2, sStart = Math.max(8, Math.floor(sEnd - Math.max(4 * period, 256)));
  const pre = Math.max(0, sStart - Math.round(6 * sr / fcT));
  let l1 = buf[pre], l2 = buf[pre], mean = 0;
  for (let i = pre; i <= sEnd; i++) mean += buf[i]; mean /= (sEnd - pre + 1);   // AC-couple the trigger path
  l1 = l2 = 0;
  for (let i = pre; i <= sEnd; i++) { l1 += (buf[i] - mean - l1) * a; l2 += (l1 - l2) * a; trigSig[i] = l2; }
  let tr = 0; for (let i = sStart; i <= sEnd; i++) tr += trigSig[i] * trigSig[i]; tr = Math.sqrt(tr / (sEnd - sStart + 1));
  const hyst = 0.08 * tr;
  const cands = []; let armed = false;
  for (let i = sStart; i <= sEnd; i++) {
    const v = trigSig[i];
    if (v < -hyst) armed = true;
    if (armed && trigSig[i - 1] < 0 && v >= 0) { cands.push(i - 1 + (-trigSig[i - 1]) / (v - trigSig[i - 1])); armed = false; }
  }
  const sample = (pos) => { const i = Math.floor(pos), f = pos - i; return buf[i] + (buf[i + 1] - buf[i]) * f; };
  let start = N - W - 2, locked = false;
  if (cands.length) {
    locked = true; start = cands[cands.length - 1];
    if (scopePrev && scopePrev.W === W && cands.length > 1) {
      let best = -Infinity;
      for (const cpos of cands.slice(-8)) {
        let sc = 0; for (let j = 0; j < 64; j++) sc += sample(cpos + j * W / 64) * scopePrev.pts[j];
        if (sc > best) { best = sc; start = cpos; }
      }
    }
  }
  const pts = new Float32Array(64); for (let j = 0; j < 64; j++) pts[j] = sample(start + j * W / 64);
  scopePrev = { W, pts };
  // vertical auto-range with hysteresis
  let pk = 0; for (let i = 0; i < W; i++) pk = Math.max(pk, Math.abs(buf[Math.floor(start) + i]));
  const ranges = [1, 0.5, 0.25, 0.1, 0.05];
  let want = ranges[0]; for (const r of ranges) if (pk * 1.08 < r) want = r;
  if (want > scopeScale || pk < scopeScale * 0.35) scopeScale = want;
  const yOf = v => h / 2 - v / scopeScale * (h / 2) * 0.92;
  c.beginPath();
  const steps = Math.min(W, Math.round(w * 2));
  for (let j = 0; j <= steps; j++) {
    const x = j / steps * w, v = sample(start + j * W / steps);
    if (j === 0) c.moveTo(x, yOf(v)); else c.lineTo(x, yOf(v));
  }
  c.strokeStyle = SCR.scope; c.lineWidth = 1.6; c.shadowColor = SCR.scope; c.shadowBlur = 6; c.stroke(); c.shadowBlur = 0;
  // trigger marker
  c.fillStyle = SCR.amber; c.beginPath(); c.moveTo(0, h / 2 - 5); c.lineTo(7, h / 2); c.lineTo(0, h / 2 + 5); c.closePath(); c.fill();
  badge.textContent = locked ? 'trig ↑ locked' : 'free-run'; badge.className = 'badge ' + (locked ? 'good' : 'warn');
  $('#scopeRead').innerHTML = `<span>timebase <b>${(W / sr * 100).toFixed(2)} ms/div</b></span><span>scale <b>±${scopeScale} FS</b></span><span>trigger <b>↑ 0 · LP ${fcT.toFixed(0)} Hz</b></span>${f0 ? `<span>f0 <b>${f0.toFixed(2)} Hz</b></span>` : ''}`;
}

// ══════════════════════════════════════════════════════════════
//  Measured filter response
// ══════════════════════════════════════════════════════════════
let irMag = null, irShow = null, irInfo = null;
const irRe = new Float64Array(8192), irIm = new Float64Array(8192);
function onIR(m) {
  const n = 8192, full = m.ir.length;   // spectrum from the first 8192 samples; the tail analysis uses the whole capture
  for (let i = 0; i < n; i++) { irRe[i] = m.ir[i]; irIm[i] = 0; }
  fftIR.run(irRe, irIm);
  const mag = new Float32Array(n / 2);
  for (let k = 0; k < n / 2; k++) mag[k] = 20 * Math.log10(Math.hypot(irRe[k], irIm[k]) + 1e-12);
  let e1 = 0, e2 = 0; for (let i = n / 2; i < 3 * n / 4; i++) e1 += m.ir[i] * m.ir[i]; for (let i = 3 * n / 4; i < n; i++) e2 += m.ir[i] * m.ir[i];
  const nn2 = full;
  const bin = m.sr / n;
  let km = 1; for (let k = 1; k < n / 2 && k * bin < 22000; k++) if (mag[k] > mag[km]) km = k;
  const a = mag[km - 1], b = mag[km], cc = mag[km + 1] ?? b, d = (a - 2 * b + cc) ? 0.5 * (a - cc) / (a - 2 * b + cc) : 0;
  // settled oscillation frequency from the tail: interpolated rising zero crossings over the last half
  let oscF = 0;
  { const ir = m.ir; let first = -1, last = -1, cnt = 0;
    for (let i = (nn2 >> 1) + 1; i < nn2; i++) if (ir[i - 1] < 0 && ir[i] >= 0) { const t = i - 1 + (-ir[i - 1]) / (ir[i] - ir[i - 1]); if (first < 0) first = t; last = t; cnt++; }
    if (cnt >= 2) oscF = m.sr * (cnt - 1) / (last - first); }
  irInfo = { ...m, bin, peakF: (km + d) * bin, peakDb: b - 0.25 * (a - cc) * d, selfOsc: e1 > 0 && e2 / e1 > 0.5, oscF };
  irMag = mag;
  if (!irShow || irShow.length !== mag.length) irShow = Float32Array.from(mag);
}
function drawResp() {
  const cv = $('#cvResp'); const { c, w, h } = fitCanvas(cv);
  const L = 36, R = 10, T = 8, B = 18, x0 = L, x1 = w - R, y0 = T, y1 = h - B;
  const dbTop = 48, dbBot = -60, fMin = 20, fMax = 20000;
  const Y = db => y0 + (dbTop - db) / (dbTop - dbBot) * (y1 - y0);
  c.clearRect(0, 0, w, h); c.lineWidth = 1;
  freqGrid(c, x0, x1, y0, y1, fMin, fMax, y1 + 4);
  c.textAlign = 'right'; c.textBaseline = 'middle'; c.font = '10px "Share Tech Mono", ui-monospace, monospace';
  for (let db = 48; db >= -60; db -= 12) { const y = Math.round(Y(db)) + 0.5; c.strokeStyle = db === 0 ? SCR.gridHi : SCR.grid; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); if (db % 24 === 0) { c.fillStyle = SCR.text; c.fillText(db > 0 ? '+' + db : db === 0 ? '0 dB' : String(db), x0 - 4, y); } }
  if (!irMag) {
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(node ? 'measuring…' : 'measured once the engine runs', (x0 + x1) / 2, (y0 + y1) / 2);
    return;
  }
  for (let k = 0; k < irShow.length; k++) irShow[k] += (irMag[k] - irShow[k]) * 0.5;   // ease between measurements
  const bin = irInfo.bin, fx = x => fMin * Math.pow(fMax / fMin, (x - x0) / (x1 - x0));
  // cutoff marker
  const xc = LOGF(clamp(irInfo.fc, fMin, fMax), fMin, fMax, x0, x1);
  c.strokeStyle = seeThrough(SCR.amber, 0.55); c.setLineDash([3, 3]); c.beginPath(); c.moveTo(xc, y0); c.lineTo(xc, y1); c.stroke(); c.setLineDash([]);
  c.fillStyle = SCR.amber; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('fc', xc + 3, y0 + 2);
  c.beginPath(); let clipped = false;
  for (let x = x0; x <= x1; x++) {
    const kA = fx(x) / bin, k = Math.floor(kA), f = kA - k;
    const db = irShow[Math.min(irShow.length - 1, k)] * (1 - f) + irShow[Math.min(irShow.length - 1, k + 1)] * f;
    if (db > dbTop) clipped = true;
    const y = clamp(Y(db), y0, y1);
    if (x === x0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  const col = irInfo.selfOsc ? SCR.alias : SCR.amber;
  c.strokeStyle = col; c.lineWidth = 1.8; c.stroke();
  c.lineTo(x1, y1); c.lineTo(x0, y1); c.closePath(); c.fillStyle = seeThrough(col, 0.12); c.fill();
  if (clipped) { const xp = LOGF(clamp(irInfo.oscF || irInfo.peakF, fMin, fMax), fMin, fMax, x0, x1); c.fillStyle = col; c.beginPath(); c.moveTo(xp, y0); c.lineTo(xp - 5, y0 + 8); c.lineTo(xp + 5, y0 + 8); c.closePath(); c.fill(); }
  const badge = $('#resBadge');
  const kNorm = irInfo.k / 4;
  if (irInfo.selfOsc) {
    const fo = irInfo.oscF || irInfo.peakF;
    const nn = 69 + 12 * Math.log2(fo / 440), nr = Math.round(nn), cents = (nn - nr) * 100;
    badge.textContent = `self-oscillating · ${fo.toFixed(1)} Hz`; badge.className = 'badge bad';
    $('#respRead').innerHTML = `<span>settled at <b>${fo.toFixed(2)} Hz</b> = <b>${noteName(nr)} ${cents >= 0 ? '+' : ''}${cents.toFixed(1)}¢</b></span><span>fc <b>${fmt.hz(irInfo.fc)} Hz</b></span><span>k/4 <b>${kNorm.toFixed(3)}</b> &gt; 1</span><span>probe <b>${irInfo.live ? 'voice ' + noteName(irInfo.note) : 'C4 ref (idle)'}</b></span>`;
  } else {
    badge.textContent = kNorm > 0.75 ? 'resonant' : 'stable'; badge.className = 'badge ' + (kNorm > 0.75 ? 'warn' : 'good');
    const pdb = Math.abs(irInfo.peakDb) < 0.05 ? '0.0' : (irInfo.peakDb > 0 ? '+' : '') + irInfo.peakDb.toFixed(1);
    $('#respRead').innerHTML = `<span>fc <b>${fmt.hz(irInfo.fc)} Hz</b></span><span>peak <b>${pdb} dB</b> @ <b>${irInfo.peakF < 20 ? 'DC' : fmt.hz(irInfo.peakF) + ' Hz'}</b></span><span>k/4 <b>${kNorm.toFixed(3)}</b></span><span>probe <b>${irInfo.live ? 'voice ' + noteName(irInfo.note) + ' (live env+LFO)' : 'C4 ref'}</b> @ ${(irInfo.sr / 1000).toFixed(0)} kHz</span>`;
  }
}

// ══════════════════════════════════════════════════════════════
//  CPU sparkline + envelope thumbnails
// ══════════════════════════════════════════════════════════════
function drawSpark() {
  const cv = $('#cvSpark'); const { c, w, h } = fitCanvas(cv);
  c.clearRect(0, 0, w, h);
  const css = getComputedStyle(document.documentElement);
  const line = css.getPropertyValue('--light').trim(), grid = css.getPropertyValue('--dim').trim(), bad = css.getPropertyValue('--hot').trim(), dim = css.getPropertyValue('--grey').trim();
  const top = 50, Y = v => h - 2 - clamp(v, 0, top) / top * (h - 4);
  c.strokeStyle = bad; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(0, Y(40)); c.lineTo(w, Y(40)); c.stroke(); c.setLineDash([]);
  c.fillStyle = dim; c.font = '9px "Share Tech Mono", ui-monospace, monospace'; c.textAlign = 'right'; c.textBaseline = 'bottom'; c.fillText('40%', w - 2, Y(40) - 1);
  c.strokeStyle = grid; c.beginPath(); c.moveTo(0, h - 1.5); c.lineTo(w, h - 1.5); c.stroke();
  const n = cpuHist.length; c.beginPath();
  for (let i = 0; i < n; i++) { const v = cpuHist[(cpuHead + i) % n], x = i / (n - 1) * w; if (i === 0) c.moveTo(x, Y(v)); else c.lineTo(x, Y(v)); }
  c.strokeStyle = line; c.lineWidth = 1.5; c.stroke();
  c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.globalAlpha = 0.15; c.fillStyle = line; c.fill(); c.globalAlpha = 1;
  const last = cpuHist[(cpuHead + n - 1) % n]; c.fillStyle = line; c.beginPath(); c.arc(w - 2, Y(last), 2.5, 0, Math.PI * 2); c.fill();
}
function drawEnv(id, A, D, S, R) {
  const cv = $(id); const { c, w, h } = fitCanvas(cv);
  const css = getComputedStyle(document.documentElement);
  c.clearRect(0, 0, w, h);
  // time axis compressed with sqrt so 1 ms and 10 s both remain readable
  const ta = Math.sqrt(A), td = Math.sqrt(D), th = 0.6, tr = Math.sqrt(R), tot = ta + td + th + tr;
  const X = t => 2 + t / tot * (w - 4), Yv = v => h - 3 - v * (h - 6);
  const rA = Math.log((1 + 0.3) / 0.3), rD = Math.log((1 + 1e-4) / 1e-4);
  c.beginPath(); c.moveTo(X(0), Yv(0));
  for (let i = 1; i <= 40; i++) { const u = i / 40; const v = Math.min(1, (1 + 0.3) * (1 - Math.exp(-rA * u))); c.lineTo(X(ta * u), Yv(v)); }
  for (let i = 1; i <= 40; i++) { const u = i / 40; const v = S + (1 - S) * Math.exp(-rD * u); c.lineTo(X(ta + td * u), Yv(v)); }
  c.lineTo(X(ta + td + th), Yv(S));
  for (let i = 1; i <= 40; i++) { const u = i / 40; const v = Math.max(0, S * Math.exp(-rD * u)); c.lineTo(X(ta + td + th + tr * u), Yv(v)); }
  c.strokeStyle = css.getPropertyValue('--light').trim(); c.lineWidth = 1.6; c.stroke();
  c.lineTo(X(tot), Yv(0)); c.closePath(); c.globalAlpha = 0.14; c.fillStyle = c.strokeStyle; c.fill(); c.globalAlpha = 1;
}
function drawEnvs() { drawEnv('#envF', state.fA, state.fD, state.fS, state.fR); drawEnv('#envA', state.aA, state.aD, state.aS, state.aR); }
function onParamChanged(k) { if (/^[fa][ADSR]$/.test(k)) drawEnvs(); }

// ══════════════════════════════════════════════════════════════
//  Frame loop
// ══════════════════════════════════════════════════════════════
let sparkTick = 0;
let benchSeen = true;
function frame() {
  if (benchSeen) {
    drawSpectrum();
    drawScope();
    drawResp();
    if ((sparkTick++ & 3) === 0) drawSpark();
  }
  song?.frame(keyEls);
  requestAnimationFrame(frame);
}

// ══════════════════════════════════════════════════════════════
//  Boot
// ══════════════════════════════════════════════════════════════
function boot() {
  buildControls();
  buildPresets();
  if (LINK) {
    song = joinSong(LINK, {
      post, press, release, setOct, noteName, buildKeys, dsp: DSP,
      patch: () => Object.fromEntries(PARAMS.filter(p => !p.hidden).map(p => [p.k, state[p.k]])),
      load(values) { currentPreset = -1; setAll(values); $$('.preset').forEach(b => b.setAttribute('aria-pressed', 'false')); },
      choose: loadPreset,
      set(k, v) { knobs[k].setValue(v, false); sendParam(P[k]); },
      // The dry voices with their drive. The mixer of the DAW adds room and echo.
      dryValues() { const a = allVals(); for (const k of ['dMix', 'rMix', 'bend', 'modWheel']) a[P[k].i] = 0; return a; },
      close() { post({ t: 'end' }); for (const n of [node, out, anPre]) n?.disconnect(); },
    });
    onLook();
    LINK.onChange(onLook);
    startEngine();
  } else { onLook(); loadPreset(2); }
  buildKeys();
  initPointerKeys();
  initWheels();
  paintVoices([]);
  drawEnvs();
  $('#power').addEventListener('click', toggleEngine);
  $('#abBlep').addEventListener('click', () => setNaive(false));
  $('#abNaive').addEventListener('click', () => setNaive(true));
  $('#aliasDemo').addEventListener('click', () => demo ? stopDemo() : startDemo());
  $$('#tapSeg button').forEach(b => b.addEventListener('click', () => setTap(b.dataset.tap)));
  $('#octDn').addEventListener('click', () => shiftOct(-1));
  $('#octUp').addEventListener('click', () => shiftOct(1));
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseAllKeys);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAllKeys(); });
  let rz = 0; new ResizeObserver(() => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { buildKeys(); drawEnvs(); }); }).observe($('#keys'));
  new IntersectionObserver(([e]) => { benchSeen = e.isIntersecting; }).observe($('.bench'));
  $('#midiStatus').addEventListener('click', initMidi);
  requestAnimationFrame(frame);
}
boot();
