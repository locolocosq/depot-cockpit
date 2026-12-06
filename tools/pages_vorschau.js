// Vorschau der GitHub-Seite (docs/) unter http://localhost:8122/depot-cockpit/ – wie auf GitHub Pages.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!p.startsWith('/depot-cockpit/')) { res.writeHead(302, { Location: '/depot-cockpit/' }); return res.end(); }
  p = p.slice('/depot-cockpit/'.length) || 'index.html';
  const f = path.normalize(path.join(DOCS, p));
  if (!f.startsWith(DOCS) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(8122, () => console.log('Vorschau: http://localhost:8122/depot-cockpit/'));
