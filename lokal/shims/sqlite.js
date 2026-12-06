// Ersatz für node:sqlite im Browser: dieselbe DatabaseSync-Schnittstelle, darunter sql.js (SQLite als WebAssembly).
// Nach jedem Schreiben meldet die Datenbank sich über beimSchreiben – start.js speichert sie dann ins IndexedDB.
let SQL = null, startDaten = null, beimSchreiben = () => {};

export function vorbereiten(sql, daten, schreibHaken) { SQL = sql; startDaten = daten; beimSchreiben = schreibHaken; }

const LESEN = /^\s*(select|pragma\s+\w+\s*$|pragma\s+user_version\s*$|with\s+[\s\S]*\bselect\b)/i;
const werte = p => p.map(x => x === undefined ? null : typeof x === 'boolean' ? +x : x);

export class DatabaseSync {
  constructor() { this.db = new SQL.Database(startDaten || undefined); startDaten = null; }
  exec(sql) { this.db.exec(sql); if (!LESEN.test(sql)) beimSchreiben(); }
  prepare(sql) { return new Anweisung(this, sql); }
  close() { this.db.close(); }
  /** Ganze Datenbank als Bytes (für IndexedDB und „Sicherung herunterladen“). */
  bytes() { const b = this.db.export(); this.db.exec('pragma foreign_keys=on'); return b; }
}

class Anweisung {
  constructor(o, sql) { this.o = o; this.sql = sql; }
  #mit(p, fn) { const st = this.o.db.prepare(this.sql); try { if (p.length) st.bind(werte(p)); return fn(st); } finally { st.free(); } }
  all(...p) { return this.#mit(p, st => { const r = []; while (st.step()) r.push(st.getAsObject()); return r; }); }
  get(...p) { return this.#mit(p, st => st.step() ? st.getAsObject() : undefined); }
  run(...p) {
    this.#mit(p, st => { st.step(); });
    const changes = this.o.db.getRowsModified();
    const lastInsertRowid = this.o.db.exec('select last_insert_rowid()')[0].values[0][0];
    beimSchreiben();
    return { changes, lastInsertRowid };
  }
}
