// Depot-Cockpit – Webserver (ohne Fremdpakete). Start: node server/main.js
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { oeffnen, WURZEL, BELEGE, DATEN } from './db.js';
import * as K from './kern.js';
import * as J from './jobs.js';
import { routenBauen } from './routen.js';

const PORT = Number(process.env.DEPOT_PORT || 8120);
// Standard: nur dieser PC. Mit --netz (siehe handy-freigeben.ps1) auch im Heimnetz erreichbar.
const HOST = process.env.DEPOT_HOST || (process.argv.includes('--netz') ? '0.0.0.0' : '127.0.0.1');
const WEB = path.join(WURZEL, 'web');
const VERSION = JSON.parse(fs.readFileSync(path.join(WURZEL, 'package.json'), 'utf8')).version;
const TYPEN_MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pdf': 'application/pdf', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

oeffnen();

const routen = routenBauen({
  version: VERSION, daten: DATEN,
  belegSpeichern(name, roh) {
    const ordner = path.join(BELEGE, String(new Date().getFullYear())); fs.mkdirSync(ordner, { recursive: true });
    const datei = `${Date.now()}-${name}`; fs.writeFileSync(path.join(ordner, datei), roh);
    return `${new Date().getFullYear()}/${datei}`;
  },
  ordnerGibtEs: o => fs.existsSync(o),
  sicherung: () => J.sicherung(),
});

// ---------- HTTP ----------
function lesen(req) {
  return new Promise((ok, nein) => { const t = []; let n = 0; req.on('data', c => { n += c.length; if (n > 30e6) { nein(K.fehler('Datei zu groß (max. 30 MB)', 413)); req.destroy(); } else t.push(c); }); req.on('end', () => ok(Buffer.concat(t))); req.on('error', nein); });
}
function senden(res, status, daten, typ = 'application/json; charset=utf-8', extra = {}) {
  const body = typeof daten === 'string' || Buffer.isBuffer(daten) ? daten : JSON.stringify(daten);
  res.writeHead(status, { 'Content-Type': typ, 'Cache-Control': 'no-store', ...extra }); res.end(body);
}
function statisch(res, basis, rel) {
  const datei = path.normalize(path.join(basis, rel));
  if (!datei.startsWith(basis)) return senden(res, 403, 'verboten', 'text/plain');
  fs.stat(datei, (e, st) => {
    if (e || !st.isFile()) return senden(res, 404, 'nicht gefunden', 'text/plain');
    res.writeHead(200, { 'Content-Type': TYPEN_MIME[path.extname(datei).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(datei).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const pfad = decodeURIComponent(url.pathname);
  try {
    if (pfad.startsWith('/api/')) {
      for (const ro of routen) {
        if (ro.methode !== req.method) continue;
        const m = pfad.match(ro.re); if (!m) continue;
        const roh = ['POST', 'PUT'].includes(req.method) ? await lesen(req) : Buffer.alloc(0);
        const istJson = (req.headers['content-type'] || '').includes('json');
        const body = istJson && roh.length ? JSON.parse(roh.toString('utf8')) : {};
        const erg = await ro.fn(Object.fromEntries(url.searchParams), body, m.groups || {}, roh);
        if (erg && erg.__roh !== undefined) return senden(res, 200, erg.__roh, erg.__typ, { 'Content-Disposition': `attachment; filename="${erg.__name}"` });
        return senden(res, 200, erg ?? null);
      }
      return senden(res, 404, { fehler: 'Unbekannte Schnittstelle' });
    }
    if (pfad.startsWith('/belege/')) return statisch(res, BELEGE, pfad.slice(8));
    return statisch(res, WEB, pfad === '/' ? 'index.html' : pfad.slice(1));
  } catch (e) {
    if (!e.status) console.error(req.method, pfad, e);
    senden(res, e.status || 500, { fehler: e.message, daten: e.daten });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Depot-Cockpit ${VERSION} läuft auf http://localhost:${PORT}  (Daten: ${DATEN})`);
  if (!process.env.DEPOT_OHNE_KURSE) J.starten(3);
});
