// Project linter: syntax of every JS file + project rules (no forbidden features, no private data in the repo).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (['node_modules', '.git', 'test-results'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const rel = (f) => path.relative(root, f).replaceAll('\\', '/');
const files = walk(root);

for (const f of files.filter((x) => /\.(js|mjs)$/.test(x))) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { problems.push(`${rel(f)}: sintaxis\n${e.stderr}`); }
}
for (const f of files.filter((x) => /\.(js|html)$/.test(x) && rel(x).startsWith('js/') || rel(x) === 'index.html')) {
  const s = fs.readFileSync(f, 'utf8');
  if (/\.innerHTML\s*=|insertAdjacentHTML|document\.write|\beval\(/.test(s)) problems.push(`${rel(f)}: uso inseguro de HTML/eval`);
  // read-only app: no writes to Drive and none of the PC-only features (delete / capture / tag)
  if (/method\s*:\s*['"](DELETE|POST|PUT|PATCH)/i.test(s) || /\b(deleteSong|runCapture|captureAudio|tagMany|assignCategory|trashFile)\b/.test(s)) problems.push(`${rel(f)}: escritura en Drive o función fuera de alcance (borrar/capturar/etiquetar)`);
}
for (const f of files) {
  if (/\.(mp3|m4a|flac|wav)$/i.test(f) || /library(\.local)?\.json$/.test(f) || rel(f).startsWith('covers/')) problems.push(`${rel(f)}: no debe haber música ni datos personales en el repositorio`);
}
for (const need of ['index.html', 'manifest.webmanifest', 'sw.js', 'js/app.js', 'js/logic.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png']) if (!fs.existsSync(path.join(root, need))) problems.push(`falta ${need}`);
const cfg = fs.readFileSync(path.join(root, 'js/config.js'), 'utf8');
if (/client_secret|GOCSPX-/i.test(cfg)) problems.push('js/config.js: parece contener un secreto (solo debe ir el Client ID público)');

if (problems.length) { console.error('LINT: ' + problems.length + ' problema(s)\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`lint OK (${files.length} archivos revisados)`);
