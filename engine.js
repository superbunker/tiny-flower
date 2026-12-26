// engine.js — tiny flower: slow, endless music made only of sine waves. No dependencies.
//
// The sound is a set of notes. Each note is a few sines about a cent apart, so it shimmers by beating against
// itself, and each note has its own loop of slow swells. No two loops are the same length, and they change a
// little as they go round, so the combination never repeats.
//
// The notes belong to four characters (wide, low, dark, series). The piece holds one, or wanders between them.
//
// It plays as an endless stream, one second at a time (Stream), or renders a fixed length to WAV (render), which
// is the first N seconds of the same stream. Same seed + same options = same audio, in a given JS engine.
//
//   Web Worker  load this file's text as a worker; the protocol is at the bottom of the file
//   Node        const { render } = require('./engine.js')      (bin/render.mjs writes WAVs)
//   page        <script src=engine.js> defines globalThis.TinyFlower
(function (root) {
'use strict';
const VERSION = '1.1.0';
const TAU = 2 * Math.PI;
const BLOCK = 64;            // envelopes, tuning and live controls move once per block, and glide between blocks
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

function RNG(seed) {
  let a = (seed >>> 0) || 1;
  const next = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { random: next, uniform: (lo, hi) => lo + (hi - lo) * next(), int: (lo, hi) => lo + Math.floor(next() * (hi - lo)), choice: arr => arr[Math.floor(next() * arr.length)] };
}
function hash32(a, b) { let h = Math.imul((a >>> 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b >>> 0) + 0x632be59b, 0xc2b2ae35); h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16; return (h >>> 0) || 1; }

// ---------------- tuning ----------------
// Notes are named in semitones from the root. At tuning = 0 they are equal-tempered, as on the album; at 1 they are
// whole-number ratios. In between, each note sits part of the way.
const RATIO = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 7 / 5, 3 / 2, 8 / 5, 5 / 3, 7 / 4, 15 / 8];
const RATIO_NAMES = ['1/1', '16/15', '9/8', '6/5', '5/4', '4/3', '7/5', '3/2', '8/5', '5/3', '7/4', '15/8'];
function octaves(semi, tuning) {      // distance from the root in octaves
  const o = Math.floor(semi / 12), k = semi - 12 * o;
  return (1 - tuning) * semi / 12 + tuning * (o + Math.log2(RATIO[k]));
}

// ---------------- the notes ----------------
// level: loudness at the top of a swell. p: how often a swell sounds at the middle density setting.
const ROOT = 93.73;          // the album's root, in Hz: an F# about 23 cents sharp
const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];      // at concert pitch (A = 440), C2 to B2
const rootOf = key => { const i = KEYS.indexOf(key); return i < 0 ? ROOT : 440 * Math.pow(2, (i - 33) / 12); };
const PULSE = 3.22;          // the shared pulse of the series, in seconds; its phrases are 8 pulses long
const n = (semi, level, p) => ({ semi, level, p });
const CHARACTERS = [
  { id: 'wide', name: 'wide', desc: 'slow open chords', gain: .46, notes: [
    n(-5, .06, 1), n(0, .8, .9), n(2, .06, .6), n(4, .05, .35), n(5, 1, .85), n(7, .65, .55), n(9, .5, .4), n(10, .7, .22),
    n(12, .85, .6), n(14, .65, .32), n(17, .8, .5), n(19, .5, .3), n(24, .6, .25)] },
  { id: 'low', name: 'low', desc: 'deeper and sparser', gain: .6, notes: [
    n(-5, .08, 1), n(0, 1, 1), n(2, .07, .5), n(4, .07, .45), n(7, .75, .45), n(9, .65, .4), n(12, .85, .55), n(14, .5, .22)] },
  { id: 'dark', name: 'dark', desc: 'a restless cluster over very low notes', gain: .32, notes: [
    n(-31, .5, 1), n(-19, .85, 1), n(-15, .5, 1), n(-12, .6, 1), n(0, .85, 1), n(12, .9, .9), n(16, .5, .85), n(17, .7, .85), n(19, .5, .85)] },
  { id: 'series', name: 'series', desc: 'whole-number harmonics pulsing together, and a small high tune', gain: .42, notes: [
    ...[[1, .05], [2, .25], [3, .13], [4, .42], [5, .1], [6, .16], [7, .05], [8, .07], [9, .04], [10, .22], [11, .06], [12, .18], [13, .04], [14, .18], [15, .04], [16, .1], [18, .09], [19, .04], [20, .17], [22, .06]]
      .map(([h, level]) => ({ harmonic: h, level, p: .95 })),
    n(24, .75, .7), n(31, .6, .6), n(33, .6, .45), n(36, .95, .7), n(38, .6, .5)] },
];
const DEFAULTS = { seed: 7, seconds: 300, character: 'wander', key: 'album', pace: .5, tuning: 0, shimmer: 1.1, density: .5, depth: .5, width: .7, small: false };
function normalizeOptions(p = {}) {
  const o = Object.assign({}, DEFAULTS);
  for (const k of Object.keys(DEFAULTS)) if (p[k] !== undefined && p[k] !== null) o[k] = p[k];
  const num = (k, a, b) => { const v = +o[k]; o[k] = Number.isFinite(v) ? clamp(v, a, b) : DEFAULTS[k]; };
  num('seed', 0, 4294967295); o.seed = Math.floor(o.seed);
  num('seconds', 5, 1200); num('pace', .05, 1); num('tuning', 0, 1); num('shimmer', 0, 6); num('density', 0, 1); num('depth', 0, 1); num('width', 0, 1);
  if (o.character !== 'wander' && !CHARACTERS.some(c => c.id === o.character)) o.character = 'wander';
  if (!KEYS.includes(o.key)) o.key = 'album';
  o.small = !!o.small && o.small !== 'false';
  return o;
}

// ---------------- one note: a few sines and a loop of swells ----------------
class Voice {
  constructor(seed, ci, spec) {
    const r = this.r = RNG(seed); this.ci = ci; this.kind = CHARACTERS[ci].id; this.spec = spec;
    this.series = spec.harmonic !== undefined; this.dark = this.kind === 'dark';
    const oct = this.series ? Math.log2(spec.harmonic / 4) : spec.semi / 12; this.high = clamp((oct + .5) / 2.5, 0, 1);
    // the sines. off: position within the shimmer, -.5 to .5. hz: the dark cluster is spread by a fixed few tenths of a hertz instead.
    const k = this.dark ? r.int(3, 6) : this.series ? 1 : r.choice([2, 3, 3]);
    this.sines = [];
    for (let i = 0; i < k; i++) this.sines.push({
      off: this.dark ? 0 : k === 1 ? 0 : i === 0 ? -.5 : i === 1 ? .5 : r.uniform(-.4, .4),
      hz: this.dark ? r.uniform(-.42, .42) : 0,
      a: i === 0 ? 1 : r.uniform(.6, .95), pan: this.series ? 0 : (i % 2 ? 1 : -1) * r.uniform(.5, 1), ph: r.uniform(0, TAU) });
    const s = this.sines.reduce((x, q) => x + q.a, 0); for (const q of this.sines) q.a /= s;
    this.pulsePh = r.uniform(0, TAU); this.pulseDepth = r.uniform(.45, 1);
    this.k0 = Math.max(2, Math.ceil(110 / (ROOT * Math.pow(2, oct)))); this.isLow = oct < .1;    // for small speakers
    this.anchor = spec.semi === 0 || spec.harmonic === 4;        // the root is nearly always there, so the piece never falls silent
    this.newLength();
    this.swells = this.anchor ? 4 : this.dark ? 3 : this.series ? r.int(1, 3) : r.int(2, 4);
    this.loop = []; for (let i = 0; i < this.swells; i++) this.loop.push(this.newSwell(i));
    this.live = []; this.t0 = -r.uniform(0, this.len); if (this.series) this.t0 = -PULSE * 8 * Math.floor(-this.t0 / (PULSE * 8));
    this.begin(); this.gl = this.gr = 0;
  }
  newLength() {
    const r = this.r;
    this.len = this.series ? PULSE * 8 * r.choice(this.anchor ? [1, 2] : [1, 2, 2, 4]) : (76 - 46 * this.high) * r.uniform(.8, 1.3) * (this.kind === 'series' ? 1.3 : 1);
  }
  newSwell(i) {              // the i-th swell keeps to its own part of the loop
    const r = this.r, q = this.dark ? 1.5 : this.series ? 1 : 1.15 - .45 * this.high;
    return { at: (i + r.random()) / this.swells, up: r.uniform(4, 11) * q, hold: r.random() < .5 ? 0 : r.uniform(2, 12) * q, down: r.uniform(5, 14) * q, g: r.uniform(.55, 1), u: r.random(),
             pan: this.dark || this.series ? 0 : this.high > .3 && r.random() < .4 ? (r.random() < .5 ? -1 : 1) : r.uniform(-.25, .25) };
  }
  begin() { for (const s of this.loop) this.live.push({ s, t: this.t0 + s.at * this.len, gate: -1 }); }
  turn() {              // the loop comes round: now and then a swell or the length changes
    const r = this.r; this.t0 += this.len;
    if (r.random() < .4) { const i = r.int(0, this.swells); this.loop[i] = this.newSwell(i); }
    if (r.random() < .15) this.newLength();
    this.begin();
  }
  freq(o) { return this.series ? o.root * this.spec.harmonic / 4 : o.root * Math.pow(2, octaves(this.spec.semi, o.tuning)); }
  // loudness left and right at piece time t (dt is real seconds, for the density control), before the character's own level
  envelope(t, dt, o) {
    while (t >= this.t0 + this.len) this.turn();
    let l = 0, r = 0, keep = 0; const p = Math.max(this.anchor ? .7 : 0, clamp(this.spec.p * o.density * 2, 0, 1));
    for (const e of this.live) {
      const s = e.s, x = t - e.t, end = s.up + s.hold + s.down;
      if (x > end) continue;
      this.live[keep++] = e; if (x < 0) continue;
      const want = s.u < p ? 1 : 0; e.gate = e.gate < 0 ? want : e.gate + clamp(want - e.gate, -dt / 5, dt / 5);
      const v = smooth(x / s.up) * smooth((end - x) / s.down) * s.g * e.gate, a = (clamp(s.pan * o.width * 1.4, -1, 1) + 1) * Math.PI / 4;
      l += v * Math.cos(a); r += v * Math.sin(a);
    }
    this.live.length = keep;
    if (this.series) { const m = 1 - this.pulseDepth * (.5 - .5 * Math.cos(TAU * t / PULSE + this.pulsePh)); l *= m; r *= m; }
    if (this.anchor) { l = .15 + .85 * l; r = .15 + .85 * r; }     // a trace of the root stays through the gaps, however slow the pace
    const top = Math.max(1, l, r); return [l / top, r / top];      // overlapping swells don't pile up
  }
}

// ---------------- the stream ----------------
class Stream {
  constructor(opts, sr = 44100) {
    this.sr = sr; this.o = normalizeOptions(opts); this.to = Object.assign({}, this.o);
    this.o.root = rootOf(this.o.key); this.smallMix = this.o.small ? 1 : 0; this.pos = 0;
    this.time = 0;       // piece time: runs at the pace, so swells, loops, the series pulse and wandering all stretch together
    this.r = RNG(hash32(this.o.seed, 1)); this.sections = []; this.plan(0);
    this.w = this.weights(0);
    this.voices = []; CHARACTERS.forEach((c, ci) => c.notes.forEach((spec, i) => this.voices.push(new Voice(hash32(this.o.seed, 100 * (ci + 1) + i), ci, spec))));
  }
  set(p = {}) { const seed = this.to.seed; this.to = normalizeOptions(Object.assign({}, this.to, p)); this.to.seed = seed; }   // heard from the next chunk; everything glides
  // wander: a character, or two at once, for 2.5 to 5 minutes, then another
  plan(t) {
    while (!this.sections.length || this.sections[this.sections.length - 1].end <= t) {
      const prev = this.sections[this.sections.length - 1], r = this.r, ids = [0, 1, 2, 3].filter(i => !prev || !prev.of.includes(i));
      const of = [r.choice(ids)]; if (r.random() < .35) of.push(r.choice([0, 1, 2, 3].filter(i => i !== of[0])));
      const start = prev ? prev.end : 0; this.sections.push({ of, start, end: start + r.uniform(150, 300) });
    }
    while (this.sections.length > 1 && this.sections[0].end <= t) this.sections.shift();
    return this.sections[0];
  }
  weights(t) {
    const s = this.plan(t), c = this.to.character;
    return CHARACTERS.map((ch, i) => c === 'wander' ? (s.of.includes(i) ? (s.of.length > 1 ? .7 : 1) : 0) : ch.id === c ? 1 : 0);
  }
  next(frames = this.sr) {
    const sr = this.sr, N = Math.ceil(frames / BLOCK) * BLOCK, L = new Float32Array(N), R = new Float32Array(N), o = this.o, to = this.to, dt = BLOCK / sr;
    const glide = 1 - Math.exp(-dt / 1.2), wander = to.character === 'wander';
    const want = this.weights(this.time);
    for (let b = 0; b < N; b += BLOCK) {
      const t = this.time, cross = wander ? dt * o.pace / 40 : dt / 8;
      for (const k of ['pace', 'tuning', 'shimmer', 'depth', 'width']) o[k] += (to[k] - o[k]) * glide;
      o.density = to.density; o.root *= Math.pow(rootOf(to.key) / o.root, glide); this.smallMix += ((to.small ? 1 : 0) - this.smallMix) * glide;
      for (let i = 0; i < 4; i++) this.w[i] += clamp(want[i] - this.w[i], -cross, cross);
      this.time += dt * o.pace;
      for (const v of this.voices) {
        const w = smooth(this.w[v.ci]), [el, er] = v.envelope(t, dt, o), f = v.freq(o);
        const tilt = Math.pow(10, clamp(-(Math.log2(f / o.root)) * (o.depth - .5) * 14, -30, 7) / 20);
        const g = w * CHARACTERS[v.ci].gain * v.spec.level * tilt, l1 = el * g, r1 = er * g, l0 = v.gl, r0 = v.gr;
        v.gl = l1; v.gr = r1;
        const silent = l0 + r0 + l1 + r1 < 1e-7, sm = v.isLow ? this.smallMix : 0;
        for (const s of v.sines) {
          const inc = TAU * (f * Math.pow(2, s.off * o.shimmer / 1200) + s.hz * o.shimmer / 1.1) / sr;
          if (!silent) {
            const pan = clamp(s.pan * o.width * 1.6, -1, 1), pl = s.a * Math.min(1, 1 - pan), pr = s.a * Math.min(1, 1 + pan);
            const dl = (l1 - l0) / BLOCK, dr = (r1 - r0) / BLOCK; let ph = s.ph;
            for (let i = 0; i < BLOCK; i++) {
              const y = Math.sin(ph); let x = y + .016 * (1 - 2 * y * y);       // the album's faint second harmonic
              if (sm > .001) x += sm * (.4 * Math.sin(v.k0 * ph) + .28 * Math.sin((v.k0 + 1) * ph) + .18 * Math.sin((v.k0 + 2) * ph));
              L[b + i] += x * pl * (l0 + dl * i); R[b + i] += x * pr * (r0 + dr * i); ph += inc;
            }
          }
          s.ph = (s.ph + inc * BLOCK) % TAU;
        }
      }
    }
    // fade in at the very start, and round off anything loud
    const fade = 4 * sr;
    for (const x of [L, R]) for (let i = 0; i < N; i++) {
      let y = x[i]; if (this.pos + i < fade) y *= smooth((this.pos + i) / fade);
      const a = Math.abs(y); if (a > .7) y = Math.sign(y) * (.7 + .28 * Math.tanh((a - .7) / .28)); x[i] = y;
    }
    const start = this.pos / sr; this.pos += N;
    return { L, R, start, state: this.state() };
  }
  state() {              // what is sounding now, for the page
    const total = this.w.map((w, i) => [CHARACTERS[i].name, w]).filter(x => x[1] > .15).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    const f = new Set(); for (const v of this.voices) if ((v.gl + v.gr) / CHARACTERS[v.ci].gain > .05) f.add(v.freq(this.o).toFixed(1));
    return { characters: total, notes: [...f].map(Number).sort((a, b) => a - b) };
  }
}

// ---------------- WAV ----------------
function stamp(d) { const p = v => String(v).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; }
const fileName = info => `tf-${info.seed}-${info.created}.wav`;
function infoChunk(info) {   // the settings, as a comment after the audio
  const bytes = [], str = s => { for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); bytes.push(c < 128 ? c : 63); } }, u32 = v => bytes.push(v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24 & 255);
  str('INFO');
  for (const [id, s] of [['ISFT', 'tiny flower ' + VERSION], ['ICMT', `tiny flower ${VERSION} | seed ${info.seed} | ${info.created}\nsettings: ${JSON.stringify(info.settings)}`]]) { str(id); u32(s.length + 1); str(s); bytes.push(0); if (bytes.length & 1) bytes.push(0); }
  const body = bytes.splice(0); str('LIST'); u32(body.length); return Uint8Array.from(bytes.concat(body));
}
function render(opts, onProgress = () => {}) {   // -> { wav, info }: 16-bit stereo, 44.1 kHz, dithered, faded out at the end
  const sr = 44100, st = new Stream(opts, sr), settings = normalizeOptions(st.o), total = Math.round(settings.seconds * sr), info = { seed: settings.seed, created: stamp(new Date()), seconds: total / sr, settings };
  const tail = infoChunk(info), buf = new ArrayBuffer(44 + total * 4 + tail.length), v = new DataView(buf), d = RNG(hash32(settings.seed, 7777)), out = Math.min(12, settings.seconds / 3) * sr;
  const str = (p, s) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + total * 4 + tail.length, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, total * 4, true);
  for (let i = 0, p = 44; i < total;) {
    const c = st.next();
    for (let j = 0; j < c.L.length && i < total; j++, i++) {
      const g = smooth((total - i) / out);
      for (const x of [c.L[j], c.R[j]]) { v.setInt16(p, clamp(Math.round(x * g * 32767 + d.random() - d.random()), -32768, 32767), true); p += 2; }
    }
    onProgress(i / total);
  }
  new Uint8Array(buf).set(tail, 44 + total * 4);
  return { wav: buf, info };
}

const API = { VERSION, DEFAULTS, ROOT, KEYS, rootOf, CHARACTERS, RATIO, RATIO_NAMES, octaves, Stream, render, fileName, normalizeOptions };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else root.TinyFlower = API;

// ---------- worker ----------
//   { cmd: 'render', options }           -> { type: 'progress', fraction } ... { type: 'done', wav, info }
//   { cmd: 'stream-start', options, sr }
//   { cmd: 'stream-next' }               -> { type: 'chunk', L, R, start, state }
//   { cmd: 'stream-set', options }          live changes, from the next chunk
if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
  let stream = null;
  root.onmessage = e => {
    const { cmd, options, sr } = e.data || {};
    try {
      if (cmd === 'render') { let last = 0; const out = render(options, f => { if (f - last > .01) { last = f; root.postMessage({ type: 'progress', fraction: f }); } }); root.postMessage({ type: 'done', ...out }, [out.wav]); }
      if (cmd === 'stream-start') stream = new Stream(options, sr);
      if (cmd === 'stream-set' && stream) stream.set(options);
      if (cmd === 'stream-next' && stream) { const c = stream.next(); root.postMessage({ type: 'chunk', ...c }, [c.L.buffer, c.R.buffer]); }
    } catch (err) { root.postMessage({ type: 'error', message: String((err && err.stack) || err) }); }
  };
}
})(typeof self !== 'undefined' ? self : globalThis);
