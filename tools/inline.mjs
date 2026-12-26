// Copies engine.js into index.html's <script id="engine-src"> tag, so the page works from a double-click
// (browsers won't start a worker from a separate file opened that way).   node tools/inline.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'engine.js'), 'utf8');
if (/<\/script/i.test(src)) throw new Error('engine.js contains a closing script tag; the page cannot embed it');
const page = join(root, 'index.html'), html = readFileSync(page, 'utf8');
const re = /(<script id="engine-src" type="text\/plain">)[\s\S]*?(<\/script>)/;
if (!re.test(html)) throw new Error('index.html has no <script id="engine-src" type="text/plain"> tag');
writeFileSync(page, html.replace(re, (_, a, b) => a + '\n' + src + '\n' + b));
console.log(`inlined engine.js (${(src.length / 1024).toFixed(0)} KB) into index.html`);
