// "Build" of a static site: validate and stamp the service worker with a content hash so phones pick up updates.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shell = ['index.html', 'css/app.css', 'js/app.js', 'js/logic.js', 'js/learn.js', 'js/drive.js', 'js/demo.js', 'js/config.js', 'manifest.webmanifest'];
const hash = crypto.createHash('sha1');
for (const f of shell) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) { console.error('BUILD: falta ' + f); process.exit(1); }
  hash.update(fs.readFileSync(p));
}
const version = hash.digest('hex').slice(0, 10);
const swPath = path.join(root, 'sw.js');
const sw = fs.readFileSync(swPath, 'utf8');
const out = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
if (out !== sw) fs.writeFileSync(swPath, out);
JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
console.log('build OK, versión ' + version);
