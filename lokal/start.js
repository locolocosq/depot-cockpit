// Start der Browser-Version (GitHub-Seite): Alles läuft auf dem Gerät.
// Die Datenbank (SQLite über sql.js) liegt im IndexedDB des Browsers – nichts davon geht an GitHub oder einen Server.
globalThis.process = { env: {}, argv: [] };

const DB_NAME = 'depot-cockpit', STORE = 'dateien', KEY = 'depot.db';
const SQLJS = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/';

// ---------- IndexedDB ----------
function idb() {
  return new Promise((ok, nein) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error);
  });
}
async function idbTun(modus, fn) {
  const d = await idb();
  return new Promise((ok, nein) => { const t = d.transaction(STORE, modus); const r = fn(t.objectStore(STORE)); t.oncomplete = () => ok(r?.result); t.onerror = () => nein(t.error); });
}
const lesen = () => idbTun('readonly', s => s.get(KEY));
const schreiben = bytes => idbTun('readwrite', s => s.put(bytes, KEY));
const loeschen = () => idbTun('readwrite', s => s.delete(KEY));

function fehlerSeite(titel, text) {
  document.querySelector('#main, main')?.replaceChildren();
  const m = document.querySelector('#main, main') || document.body;
  m.innerHTML = `<div class="leer-gross"><h2>${titel}</h2><p>${text}</p><button class="btn" onclick="location.reload()">Neu laden</button></div>`;
}

// SQLite-Dateien aus der PC-Version stehen oft im WAL-Modus – für sql.js auf den normalen Modus umstellen.
function vorbereitenBytes(b) { const u = new Uint8Array(b); if (u[18] === 2 && u[19] === 2) { u[18] = 1; u[19] = 1; } return u; }

async function starten() {
  // Nur ein Tab gleichzeitig – sonst würden sich zwei Tabs gegenseitig überschreiben.
  if (navigator.locks) {
    const frei = await new Promise(ok => navigator.locks.request('depot-cockpit', { ifAvailable: true }, lock => { ok(!!lock); return lock ? new Promise(() => {}) : null; }));
    if (!frei) return fehlerSeite('Schon offen', 'Das Depot-Cockpit ist in einem anderen Tab schon geöffnet. Bitte dort weiterarbeiten oder den anderen Tab schließen.');
  }
  navigator.storage?.persist?.().catch(() => {});

  const SQL = await globalThis.initSqlJs({ locateFile: f => SQLJS + f });
  const sqlite = await import('./shims/sqlite.js');
  let db = null, timer = null;
  const jetztSpeichern = async () => { clearTimeout(timer); timer = null; if (db) await schreiben(db.bytes()); };
  const speichernBald = () => { clearTimeout(timer); timer = setTimeout(() => jetztSpeichern().catch(e => console.error('Speichern', e)), 600); };
  sqlite.vorbereiten(SQL, await lesen().catch(() => null), speichernBald);

  const D = await import('../server/db.js');
  db = D.oeffnen();
  D.tun('create table if not exists belege_dateien(pfad text primary key, name text, typ text, daten blob not null)');
  const J = await import('../server/jobs.js');
  J.umgebung.sicherung = false;
  const { routenBauen } = await import('../server/routen.js');
  const version = document.documentElement.dataset.version || '';

  const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', heic: 'image/heic', gif: 'image/gif' };
  const routen = routenBauen({
    version, lokal: true, daten: 'Dieses Gerät (Browser-Speicher)',
    belegSpeichern(name, roh) {
      const pfad = `${new Date().getFullYear()}/${Date.now()}-${name}`;
      D.tun('insert into belege_dateien(pfad,name,typ,daten) values(?,?,?,?)', pfad, name, MIME[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream', roh);
      return pfad;
    },
    ordnerGibtEs: () => false,
    sicherung() { herunterladen(); return 'Download'; },
  });

  async function api(pfad, { methode = 'GET', daten, roh } = {}) {
    const url = new URL('/api' + pfad, 'http://x');
    for (const ro of routen) {
      if (ro.methode !== methode) continue;
      const m = url.pathname.match(ro.re); if (!m) continue;
      const rohBytes = roh instanceof Blob ? new Uint8Array(await roh.arrayBuffer()) : roh;
      try {
        const erg = await ro.fn(Object.fromEntries(url.searchParams), daten ?? {}, Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])), rohBytes);
        return erg === undefined ? null : JSON.parse(JSON.stringify(erg));
      } catch (e) {
        const f = new Error(e.message); f.daten = e.daten; f.status = e.status; if (!e.status) console.error(methode, pfad, e); throw f;
      }
    }
    throw new Error('Unbekannte Schnittstelle');
  }
  globalThis.__depotApi = api;

  function speichereDatei(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function herunterladen() { speichereDatei(new Blob([db.bytes()], { type: 'application/vnd.sqlite3' }), `depot-${new Date().toISOString().slice(0, 10)}.db`); }

  // Für die Einstellungen-Seite
  globalThis.__depotLokal = {
    herunterladen,
    async laden(datei) {
      const bytes = vorbereitenBytes(await datei.arrayBuffer());
      try { const t = new SQL.Database(bytes); t.exec('select count(*) from werte; select count(*) from buchungen'); t.close(); }
      catch { throw new Error('Das ist keine Depot-Cockpit-Sicherung.'); }
      clearTimeout(timer); db = null; await schreiben(bytes); location.reload();
    },
    async allesLoeschen() { clearTimeout(timer); db = null; await loeschen(); location.reload(); },
  };

  // Links auf /api/… (CSV-Export) und /belege/… gibt es im Browser nicht als Adresse – hier abfangen.
  document.addEventListener('click', async e => {
    const a = e.target.closest?.('a[href]'); if (!a) return;
    const href = a.getAttribute('href');
    if (href.startsWith('/belege/')) {
      e.preventDefault();
      const fenster = window.open('', '_blank');
      const b = D.eins('select * from belege_dateien where pfad=?', decodeURIComponent(href.slice(8)));
      if (!b) { fenster?.close(); return; }
      const url = URL.createObjectURL(new Blob([b.daten], { type: b.typ }));
      if (fenster) fenster.location = url; else speichereDatei(new Blob([b.daten], { type: b.typ }), b.name);
    } else if (href.startsWith('/api/')) {
      e.preventDefault();
      const erg = await api(href.slice(4));
      if (erg?.__roh !== undefined) speichereDatei(new Blob([erg.__roh], { type: erg.__typ }), erg.__name);
    }
  }, true);

  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) jetztSpeichern(); });
  addEventListener('pagehide', () => { if (timer) jetztSpeichern(); });

  J.starten(3);
  await import('../js/app.js');
}

starten().catch(e => { console.error(e); fehlerSeite('Start fehlgeschlagen', String(e.message || e)); });
