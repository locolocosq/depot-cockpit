// Datenbank: eine SQLite-Datei. Server und MCP-Server öffnen dieselbe Datei (WAL-Modus).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HIER = path.dirname(fileURLToPath(import.meta.url));
export const WURZEL = path.resolve(HIER, '..');
export const DATEN = process.env.DEPOT_DATEN || path.join(WURZEL, 'daten');
export const BELEGE = path.join(DATEN, 'belege');
export const SICHERUNGEN = path.join(DATEN, 'sicherungen');

const MIGRATIONEN = [
// 1 – Grundschema
`
create table werte(
  id integer primary key,
  symbol text not null unique,
  name text not null,
  art text not null,                 -- krypto | edelmetall | aktie | etf | konto | immobilie | sonstiges | schuld
  einheit text not null default 'Stk',
  kursquelle text,                   -- z. B. yahoo:BTC-EUR, yahoo:GC=F, manuell
  faktor real not null default 1,    -- Umrechnung Quellkurs -> Kurs je Einheit (Gold: 1/31,1035 für Gramm)
  zakat text not null default 'voll',-- voll | frei | handel | ertrag
  farbe text,
  riba real not null default 0,      -- erhaltene Zinsen (zum Abgeben), nur Konten
  notiz text,
  aktiv integer not null default 1,
  erstellt text not null default (datetime('now','localtime'))
);
create table pakete(
  id integer primary key,
  erstellt text not null default (datetime('now','localtime')),
  quelle text not null,              -- mcp | csv | hand
  ort text, datei text, anzahl integer not null default 0, notiz text,
  rueckgaengig text
);
create table buchungen(
  id integer primary key,
  wert_id integer not null references werte(id),
  typ text not null,                 -- kauf | verkauf | einlieferung | auslieferung | ertrag | gebuehr | transfer
  zeitpunkt text not null,           -- 'YYYY-MM-DDTHH:MM' oder mit Sekunden, Ortszeit
  menge real not null,
  preis real,                        -- EUR je Einheit
  betrag real,                       -- EUR gesamt ohne Gebühr
  gebuehr real not null default 0,   -- EUR
  ort text not null,
  extern_id text,
  fingerabdruck text not null,
  paket_id integer references pakete(id),
  beleg text, notiz text,
  geprueft text,                     -- 'ok' | 'trotz-warnung'
  erstellt text not null default (datetime('now','localtime'))
);
create unique index buchungen_fp on buchungen(fingerabdruck);
create unique index buchungen_ext on buchungen(ort, extern_id) where extern_id is not null and extern_id <> '';
create index buchungen_wert on buchungen(wert_id, zeitpunkt);
create table wertstaende(
  id integer primary key,
  wert_id integer not null references werte(id) on delete cascade,
  datum text not null, betrag real not null, notiz text,
  unique(wert_id, datum)
);
create table kurs_live(
  symbol text primary key, preis real not null, vortag real, zeit text not null, quelle text
);
create table kurs_tage(
  symbol text not null, datum text not null, schluss real not null,
  primary key(symbol, datum)
);
create table snapshots(datum text primary key, gesamt real not null, investiert real, details text);
create table meldungen(
  id integer primary key, zeit text not null default (datetime('now','localtime')),
  art text not null, titel text not null, text text, schluessel text unique, gelesen integer not null default 0
);
create table wecker(
  id integer primary key, wert_id integer not null references werte(id) on delete cascade,
  richtung text not null, preis real not null, aktiv integer not null default 1, ausgeloest text,
  erstellt text not null default (datetime('now','localtime'))
);
create table einstellungen(schluessel text primary key, wert text not null);
create table zakat_zahlungen(id integer primary key, datum text, empfaenger text not null, betrag real not null);
`,
];

let db = null;

export function oeffnen(datei) {
  if (db) return db;
  fs.mkdirSync(DATEN, { recursive: true });
  fs.mkdirSync(BELEGE, { recursive: true });
  fs.mkdirSync(SICHERUNGEN, { recursive: true });
  db = new DatabaseSync(datei || path.join(DATEN, 'depot.db'));
  db.exec('pragma journal_mode=wal; pragma foreign_keys=on; pragma busy_timeout=5000;');
  const v = db.prepare('pragma user_version').get().user_version;
  for (let i = v; i < MIGRATIONEN.length; i++) {
    db.exec('begin');
    try { db.exec(MIGRATIONEN[i]); db.exec(`pragma user_version=${i + 1}`); db.exec('commit'); }
    catch (e) { db.exec('rollback'); throw e; }
  }
  if (v === 0) grundwerte();
  return db;
}

export function schliessen() { if (db) { db.close(); db = null; } }

export const alle = (sql, ...p) => db.prepare(sql).all(...p);
export const eins = (sql, ...p) => db.prepare(sql).get(...p);
export const tun = (sql, ...p) => db.prepare(sql).run(...p);

export function transaktion(fn) {
  db.exec('begin immediate');
  try { const r = fn(); db.exec('commit'); return r; }
  catch (e) { db.exec('rollback'); throw e; }
}

export function einstellung(k, standard = null) {
  const r = eins('select wert from einstellungen where schluessel=?', k);
  return r ? JSON.parse(r.wert) : standard;
}
export function einstellungSetzen(k, w) {
  tun('insert into einstellungen(schluessel,wert) values(?,?) on conflict(schluessel) do update set wert=excluded.wert', k, JSON.stringify(w));
}

// Werte, die von Anfang an da sind. Weitere legt der Nutzer oder Claude an.
const GRAMM = 1 / 31.1034768;
function grundwerte() {
  const w = [
    ['BTC', 'Bitcoin', 'krypto', 'BTC', 'yahoo:BTC-EUR', 1, '#D6B36A'],
    ['ETH', 'Ethereum', 'krypto', 'ETH', 'yahoo:ETH-EUR', 1, '#8FA7C9'],
    ['SOL', 'Solana', 'krypto', 'SOL', 'yahoo:SOL-EUR', 1, '#9C8CD9'],
    ['XAU', 'Gold', 'edelmetall', 'g', 'yahoo:GC=F', GRAMM, '#F1D9A0'],
    ['XAG', 'Silber', 'edelmetall', 'g', 'yahoo:SI=F', GRAMM, '#C7C9CE'],
    ['XPT', 'Platin', 'edelmetall', 'g', 'yahoo:PL=F', GRAMM, '#7FB9A6'],
    ['XPD', 'Palladium', 'edelmetall', 'g', 'yahoo:PA=F', GRAMM, '#B39B7A'],
    ['MSTR', 'MicroStrategy', 'aktie', 'Stk', 'yahoo:MSTR', 1, '#C9796B'],
  ];
  const st = db.prepare('insert into werte(symbol,name,art,einheit,kursquelle,faktor,farbe) values(?,?,?,?,?,?,?)');
  for (const x of w) st.run(...x);
  einstellungSetzen('zakat', { basis: 'gold', schule: 'hanafi', stichtag: null, hijri: null, aktienAnteil: 100, schuldenAbziehen: true });
  einstellungSetzen('meldungen', { bewegungProzent: 5, ntfyUrl: '', haltefristTage: 14 });
}
