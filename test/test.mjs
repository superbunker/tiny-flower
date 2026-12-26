// node test/test.mjs   (about half a minute)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const TF = createRequire(import.meta.url)('../engine.js');
const test = (name, fn) => { fn(); console.log('ok  ' + name); };
const rms = x => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

test('same seed, same audio; another seed differs', () => {
  const a = TF.render({ seconds: 20 }), b = TF.render({ seconds: 20 }), c = TF.render({ seconds: 20, seed: 8 });
  const pcm = r => Buffer.from(r.wav, 44, 20 * 44100 * 4); assert(pcm(a).equals(pcm(b))); assert(!pcm(a).equals(pcm(c)));
});
test('tuning: equal-tempered at 0, whole-number ratios at 1, octaves fixed', () => {
  assert.equal(TF.octaves(7, 0), 7 / 12); assert(Math.abs(2 ** TF.octaves(7, 1) - 1.5) < 1e-12); assert(Math.abs(2 ** TF.octaves(-31, 1) - 1 / 6) < 1e-12);
  for (const t of [0, .5, 1]) assert.equal(TF.octaves(24, t), 2);
});
test('keys: concert pitch, and the album root by default', () => {
  assert(Math.abs(TF.rootOf('A') - 110) < 1e-9); assert(Math.abs(TF.rootOf('C') - 65.406) < .001); assert.equal(TF.rootOf('album'), TF.ROOT); assert.equal(TF.normalizeOptions({ key: 'H' }).key, 'album');
});
test('live changes to everything at once: no clicks', () => {
  for (const c of TF.CHARACTERS) {
    const s = new TF.Stream({ character: c.id }); let p1 = 0, p2 = 0, worst = 0;
    for (let i = 0; i < 24; i++) {
      if (i === 12) s.set({ pace: 1, key: 'C', tuning: 1, shimmer: 4, density: 1, depth: 1, width: 0, small: true, character: 'low' });
      for (const v of s.next().L) { worst = Math.max(worst, Math.abs(v - 2 * p1 + p2)); p2 = p1; p1 = v; }      // bend from sample to sample
    }
    assert(worst < .02, `${c.id}: ${worst}`);
  }
});
test('pace: half the pace takes twice as long to reach the same moment', () => {
  const env = (pace, secs) => { const s = new TF.Stream({ pace }, 8000); let c; for (let i = 0; i < secs * 125; i++) c = s.next(64); return s.voices.map(v => v.gl + v.gr); };
  const a = env(1, 40), b = env(.5, 80); a.forEach((v, i) => assert(Math.abs(v - b[i]) < 1e-3, `${i}: ${v} ${b[i]}`));
});
test('an hour of wandering: finite, never clipped, never silent, ever changing', () => {
  for (const [seed, pace] of [[1, 1], [2, 1], [3, .5]]) {
    const s = new TF.Stream({ seed, pace }, 4000), seen = new Set(); let quiet = 0;
    for (let i = 0; i < 3600; i++) { const c = s.next(), e = rms(c.L) + rms(c.R); assert(Number.isFinite(e)); assert(c.L.every(v => Math.abs(v) < 1)); quiet = e < .01 ? quiet + 1 : 0; assert(quiet < 12 / pace, `quiet at ${i}s`); c.state.characters.forEach(x => seen.add(x)); }
    assert.equal(seen.size, 4); assert(s.voices.every(v => v.live.length < 40));
  }
});
test('no long hush in any character, even at the slowest pace', () => {
  for (const c of TF.CHARACTERS) for (const pace of [.05, .5]) {
    const s = new TF.Stream({ character: c.id, pace }, 2000); let quiet = 0;
    for (let i = 0; i < 1800; i++) { quiet = rms(s.next().L) < .008 ? quiet + 1 : 0; assert(quiet < 15, `${c.id} at pace ${pace}: quiet at ${i}s`); }
  }
});
test('faster than real time, every option on', () => {
  const s = new TF.Stream({ character: 'dark', small: true, density: 1 }), t = performance.now(); for (let i = 0; i < 20; i++) s.next();
  const x = 20000 / (performance.now() - t); console.log(`    ${x.toFixed(0)}x real time`); assert(x > 10);
});
