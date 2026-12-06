// Baut die Browser-Version für GitHub Pages nach docs/.
// Die Oberfläche (web/) und die Fachlogik (server/) werden unverändert übernommen.
// Nur db-Unterbau (sql.js statt node:sqlite) und Kursquellen (browserfähig) werden getauscht.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const W = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ZIEL = path.join(W, 'docs');
const version = JSON.parse(fs.readFileSync(path.join(W, 'package.json'), 'utf8')).version;

fs.rmSync(ZIEL, { recursive: true, force: true });
fs.cpSync(path.join(W, 'web'), ZIEL, { recursive: true });
fs.mkdirSync(path.join(ZIEL, 'server'));
for (const f of ['db.js', 'kern.js', 'auswertung.js', 'jobs.js', 'routen.js']) fs.copyFileSync(path.join(W, 'server', f), path.join(ZIEL, 'server', f));
fs.copyFileSync(path.join(W, 'lokal', 'kurse.js'), path.join(ZIEL, 'server', 'kurse.js'));
fs.mkdirSync(path.join(ZIEL, 'lokal'));
fs.copyFileSync(path.join(W, 'lokal', 'start.js'), path.join(ZIEL, 'lokal', 'start.js'));
fs.cpSync(path.join(W, 'lokal', 'shims'), path.join(ZIEL, 'lokal', 'shims'), { recursive: true });
fs.writeFileSync(path.join(ZIEL, '.nojekyll'), '');

const importmap = { imports: {
  'node:sqlite': './lokal/shims/sqlite.js', 'node:fs': './lokal/shims/fs.js', 'node:path': './lokal/shims/path.js',
  'node:url': './lokal/shims/url.js', 'node:crypto': './lokal/shims/crypto.js',
} };
const idx = path.join(ZIEL, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
if (!html.includes('<script type="module" src="js/app.js"></script>')) throw new Error('index.html: App-Skript nicht gefunden');
html = html
  .replace('<html', `<html data-version="${version}"`)
  .replace('<script type="module" src="js/app.js"></script>',
    `<script type="importmap">${JSON.stringify(importmap)}</script>\n<script src="https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js"></script>\n<script type="module" src="lokal/start.js"></script>`);
fs.writeFileSync(idx, html);
console.log(`docs/ gebaut (Version ${version}).`);
