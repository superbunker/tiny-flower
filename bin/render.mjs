// Render a WAV from the command line.
//   node bin/render.mjs --seed 7 --seconds 300 --character wide --tuning 1 --out renders/
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const TF = createRequire(import.meta.url)('../engine.js');
const args = process.argv.slice(2), opt = {}; let out = '.', name = null;
for (let i = 0; i < args.length; i += 2) {
  const k = args[i].replace(/^--/, ''), v = args[i + 1];
  if (k === 'out') out = v; else if (k === 'name') name = v;
  else if (k in TF.DEFAULTS) opt[k] = v; else { console.error(`unknown option --${k}. Options: out, name, ${Object.keys(TF.DEFAULTS).join(', ')}`); process.exit(1); }
}
const res = TF.render(opt, f => process.stderr.write(`\r${Math.round(f * 100)}%`)); process.stderr.write('\n');
mkdirSync(out, { recursive: true }); const file = join(out, name || TF.fileName(res.info));
writeFileSync(file, Buffer.from(res.wav)); console.log(file, JSON.stringify(res.info.settings));
