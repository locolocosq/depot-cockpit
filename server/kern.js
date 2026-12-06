// Fachlogik: Werte, Buchungen, Doppelungsprüfung, Import, Bestand (FIFO), Positionen.
import crypto from 'node:crypto';
import { alle, eins, tun, transaktion } from './db.js';

export const TYPEN = {
  kauf: { name: 'Kauf', vorzeichen: 1 },
  verkauf: { name: 'Verkauf', vorzeichen: -1 },
  eingang: { name: 'Eingang (ohne Kauf)', vorzeichen: 1 },   // Geschenk, Staking-Ertrag, Einlieferung
  abgang: { name: 'Abgang (ohne Verkauf)', vorzeichen: -1 }, // verschenkt, verloren, Zakat in Gold gezahlt
  gebuehr: { name: 'Gebühr in Stück', vorzeichen: -1 },     // Netzwerkgebühr in Coins
  transfer: { name: 'Umbuchung', vorzeichen: 0 },           // zwischen eigenen Orten, ändert den Bestand nicht
};
export const ARTEN = {
  krypto: 'Krypto', edelmetall: 'Edelmetall', aktie: 'Aktie', etf: 'ETF / Fonds',
  konto: 'Konto', immobilie: 'Immobilie', sonstiges: 'Sonstiges', schuld: 'Schuld',
};
export const MANUELL = new Set(['konto', 'immobilie', 'sonstiges', 'schuld']);
const STEUERFREI_NACH_JAHR = new Set(['krypto', 'edelmetall']); // § 23 EStG, privates Veräußerungsgeschäft

const ORTE = { bitvavo: 'Bitvavo', binance: 'Binance', bison: 'Bison', 'trade republic': 'Trade Republic', scalable: 'Scalable Capital', 'scalable capital': 'Scalable Capital', kraken: 'Kraken', coinbase: 'Coinbase' };

export const heute = () => tagIso(new Date());
export function tagIso(d) { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
export function zeitIso(d) { const p = n => String(n).padStart(2, '0'); return `${tagIso(d)}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; }
const rund = (x, n = 8) => Math.round(x * 10 ** n) / 10 ** n;

// ---------- Werte ----------
export function werte(nurAktiv = false) {
  return alle(`select * from werte ${nurAktiv ? 'where aktiv=1' : ''} order by aktiv desc, name`);
}
export function wertFinden(x) {
  if (x == null || x === '') return null;
  if (typeof x === 'number' || /^\d+$/.test(String(x))) return eins('select * from werte where id=?', Number(x)) || null;
  const s = String(x).trim();
  return eins('select * from werte where upper(symbol)=upper(?) or lower(name)=lower(?)', s, s) || null;
}
export function wertAnlegen(d) {
  if (!d.symbol || !d.name || !ARTEN[d.art]) throw fehler('Symbol, Name und eine gültige Art sind Pflicht.');
  if (wertFinden(d.symbol)) throw fehler(`Ein Wert mit dem Symbol ${d.symbol} gibt es schon.`);
  const manuell = MANUELL.has(d.art);
  const r = tun(`insert into werte(symbol,name,art,einheit,kursquelle,faktor,zakat,farbe,notiz) values(?,?,?,?,?,?,?,?,?)`,
    d.symbol.trim().toUpperCase(), d.name.trim(), d.art, d.einheit || (manuell ? 'EUR' : 'Stk'),
    manuell ? 'manuell' : (d.kursquelle || `yahoo:${d.symbol.trim().toUpperCase()}`), Number(d.faktor) || 1,
    d.zakat || standardZakat(d.art), d.farbe || naechsteFarbe(), d.notiz || null);
  return eins('select * from werte where id=?', r.lastInsertRowid);
}
const PALETTE = ['#D6B36A', '#8FA7C9', '#C9796B', '#9C8CD9', '#7FB9A6', '#F1D9A0', '#C7C9CE', '#B39B7A', '#6B8F71', '#D98FA6', '#6F7FA8', '#A8A26B', '#5E9FB0', '#C4A484'];
function naechsteFarbe() { const benutzt = new Set(alle('select farbe from werte').map(r => r.farbe)); return PALETTE.find(f => !benutzt.has(f)) || PALETTE[Math.floor(Math.random() * PALETTE.length)]; }
export function standardZakat(art) { return art === 'immobilie' ? 'frei' : 'voll'; }
export function wertAendern(id, d) {
  const w = wertFinden(id); if (!w) throw fehler('Wert nicht gefunden.', 404);
  const felder = ['name', 'einheit', 'kursquelle', 'faktor', 'zakat', 'farbe', 'riba', 'notiz', 'aktiv'];
  for (const f of felder) if (d[f] !== undefined) tun(`update werte set ${f}=? where id=?`, d[f], w.id);
  return wertFinden(w.id);
}
export function wertLoeschen(id) {
  const w = wertFinden(id); if (!w) throw fehler('Wert nicht gefunden.', 404);
  const n = eins('select count(*) n from buchungen where wert_id=?', w.id).n;
  if (n) throw fehler(`${w.name} hat noch ${n} Buchungen. Erst die Buchungen löschen oder den Wert ausblenden.`);
  tun('delete from werte where id=?', w.id);
}

// Manuell bewertete Dinge (Konto, Immobilie, Schuld …)
export function wertstandSetzen(id, datum, betrag, notiz) {
  const w = wertFinden(id); if (!w) throw fehler('Wert nicht gefunden.', 404);
  if (!MANUELL.has(w.art)) throw fehler('Wertstände gibt es nur für Konten, Immobilien, Sonstiges und Schulden.');
  tun(`insert into wertstaende(wert_id,datum,betrag,notiz) values(?,?,?,?)
       on conflict(wert_id,datum) do update set betrag=excluded.betrag, notiz=excluded.notiz`,
    w.id, datum || heute(), Math.abs(Number(betrag)), notiz || null);
}
export function wertstaende(id) { return alle('select * from wertstaende where wert_id=? order by datum', id); }

// ---------- Buchungen normalisieren ----------
export function zeitNormal(z) {
  if (z == null || z === '') return null;
  let s = String(z).trim();
  // deutsches Format 04.12.2026 14:32
  const de = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (de) s = `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}` + (de[4] ? `T${de[4].padStart(2, '0')}:${de[5]}${de[6] ? ':' + de[6] : ''}` : '');
  if (/^\d{10,13}$/.test(s)) return zeitIso(new Date(Number(s) * (s.length === 10 ? 1000 : 1)));
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(s)) { const d = new Date(s); if (!isNaN(d)) return zeitIso(d); }
  const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  return m[2] ? `${m[1]}T${m[2].padStart(2, '0')}:${m[3]}${m[4] ? ':' + m[4] : ''}` : m[1];
}
export function ortNormal(o) {
  const s = String(o || '').trim();
  return ORTE[s.toLowerCase()] || s;
}
const zahl = v => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  let s = String(v).replace(/[€$\s]|EUR|USD/gi, '');
  if (/,\d{1,8}$/.test(s) && !/\.\d{1,8}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const n = Number(s); return Number.isFinite(n) ? n : null;
};

export function normalisieren(e) {
  const fehlerListe = [];
  const w = wertFinden(e.wert_id ?? e.wert ?? e.symbol);
  if (!w) fehlerListe.push(`Unbekannter Wert „${e.wert ?? e.symbol ?? e.wert_id}“ – erst anlegen (wert_anlegen).`);
  else if (MANUELL.has(w.art)) fehlerListe.push(`${w.name} wird über Wertstände geführt, nicht über Buchungen.`);
  const typ = String(e.typ || 'kauf').toLowerCase();
  if (!TYPEN[typ]) fehlerListe.push(`Unbekannter Typ „${e.typ}“.`);
  const zeitpunkt = zeitNormal(e.zeitpunkt ?? e.zeit ?? e.datum);
  if (!zeitpunkt) fehlerListe.push('Zeitpunkt fehlt oder ist unlesbar.');
  let menge = zahl(e.menge); if (menge != null) menge = Math.abs(menge);
  if (!(menge > 0)) fehlerListe.push('Menge fehlt oder ist 0.');
  let preis = zahl(e.preis), betrag = zahl(e.betrag);
  if (betrag != null) betrag = Math.abs(betrag);
  if (preis == null && betrag != null && menge > 0) preis = betrag / menge;
  if (betrag == null && preis != null && menge > 0) betrag = preis * menge;
  if (['kauf', 'verkauf'].includes(typ) && betrag == null) fehlerListe.push('Bei Kauf und Verkauf braucht es Preis oder Betrag in EUR.');
  const ort = ortNormal(e.ort);
  if (!ort) fehlerListe.push('Ort fehlt (z. B. Bitvavo, Bison, Händler).');
  const b = {
    wert_id: w?.id, wert: w?.symbol, typ, zeitpunkt, menge: menge != null ? rund(menge) : null,
    preis: preis != null ? rund(preis, 6) : null, betrag: betrag != null ? rund(betrag, 2) : null,
    gebuehr: Math.abs(zahl(e.gebuehr) || 0), ort,
    extern_id: e.extern_id != null && String(e.extern_id).trim() ? String(e.extern_id).trim() : null,
    notiz: e.notiz || null, beleg: e.beleg || null,
  };
  if (!fehlerListe.length) b.fingerabdruck = fingerabdruck(b);
  return { b, fehler: fehlerListe };
}

export function fingerabdruck(b) {
  const roh = [b.ort.toLowerCase(), b.wert_id, b.typ, b.zeitpunkt.slice(0, 16), b.menge.toFixed(8), (b.betrag || 0).toFixed(2)].join('|');
  return crypto.createHash('sha1').update(roh).digest('hex').slice(0, 20);
}

// ---------- Doppelungsprüfung ----------
const RICHTUNG = t => Math.sign(TYPEN[t]?.vorzeichen ?? 0);
const naheGleich = (a, b, tol = 0.02) => a != null && b != null && a > 0 && b > 0 && Math.abs(a - b) / Math.max(a, b) <= tol;
const ungenau = z => z.length <= 10 || z.slice(11, 16) === '00:00';
function tageAbstand(a, b) { return Math.abs(new Date(a.slice(0, 10)) - new Date(b.slice(0, 10))) / 864e5; }

function aehnlich(a, b) {
  if (a.wert_id !== b.wert_id || RICHTUNG(a.typ) !== RICHTUNG(b.typ)) return false;
  const tage = tageAbstand(a.zeitpunkt, b.zeitpunkt);
  const erlaubt = (ungenau(a.zeitpunkt) || ungenau(b.zeitpunkt)) ? 1 : 0;
  if (tage > erlaubt) return false;
  return naheGleich(a.menge, b.menge) || naheGleich(a.betrag, b.betrag);
}

/**
 * Prüft eine Liste neuer Buchungen gegen die Datenbank und gegeneinander.
 * status: neu | vorhanden | warnung | fehler
 */
export function pruefen(liste) {
  const ergebnis = [];
  const imPaket = [];
  liste.forEach((roh, index) => {
    const { b, fehler: f } = normalisieren(roh);
    if (f.length) { ergebnis.push({ index, status: 'fehler', gruende: f, buchung: b }); return; }
    const gruende = [], treffer = [];
    let status = 'neu';
    if (b.extern_id) {
      const x = eins('select * from buchungen where ort=? and extern_id=?', b.ort, b.extern_id);
      if (x) { status = 'vorhanden'; gruende.push(`Buchungs-ID ${b.extern_id} von ${b.ort} ist schon erfasst (#${x.id}).`); treffer.push(x.id); }
    }
    if (status === 'neu') {
      const x = eins('select * from buchungen where fingerabdruck=?', b.fingerabdruck);
      if (x) { status = 'vorhanden'; gruende.push(`Gleiche Buchung schon erfasst (#${x.id}, ${x.zeitpunkt}).`); treffer.push(x.id); }
    }
    if (status === 'neu') {
      const frueher = imPaket.find(p => p.b.fingerabdruck === b.fingerabdruck || (b.extern_id && p.b.extern_id === b.extern_id && p.b.ort === b.ort));
      if (frueher) { status = 'vorhanden'; gruende.push(`Steht doppelt in dieser Liste (gleiche Buchung ${frueher.b.zeitpunkt.replace('T', ' ')}).`); }
    }
    if (status === 'neu') {
      const tag = b.zeitpunkt.slice(0, 10);
      const kandidaten = alle(`select b.*, w.name wname from buchungen b join werte w on w.id=b.wert_id
        where b.wert_id=? and substr(b.zeitpunkt,1,10) between date(?, '-1 day') and date(?, '+1 day')`, b.wert_id, tag, tag);
      for (const k of kandidaten) if (aehnlich(b, k)) {
        status = 'warnung'; treffer.push(k.id);
        gruende.push(`Ähnliche Buchung am ${k.zeitpunkt.replace('T', ' ')} bei ${k.ort}: ${fmtMenge(k.menge)} ${k.wname} für ${fmtEur(k.betrag)} (#${k.id}).`);
      }
      for (const p of imPaket) if (p.status !== 'fehler' && p.status !== 'vorhanden' && aehnlich(b, p.b)) {
        status = 'warnung';
        gruende.push(`Sehr ähnlich wie eine andere Zeile dieser Liste (${p.b.zeitpunkt.replace('T', ' ')}, ${fmtMenge(p.b.menge)}).`);
      }
    }
    const eintrag = { index, status, gruende, treffer, buchung: b };
    imPaket.push({ index, b, status });
    ergebnis.push(eintrag);
  });
  const zaehl = s => ergebnis.filter(e => e.status === s).length;
  return { zusammenfassung: { gesamt: liste.length, neu: zaehl('neu'), vorhanden: zaehl('vorhanden'), warnung: zaehl('warnung'), fehler: zaehl('fehler') }, zeilen: ergebnis };
}

/**
 * Trägt ein: alle „neu“, dazu „warnung“-Zeilen nur, wenn ihr Index in `erlauben` steht.
 * „vorhanden“ und „fehler“ werden nie eingetragen.
 */
export function importieren(liste, { quelle = 'hand', ort = null, datei = null, notiz = null, erlauben = [] } = {}) {
  return transaktion(() => {
    const p = pruefen(liste);
    const erlaubt = new Set((erlauben || []).map(Number));
    const rein = p.zeilen.filter(z => z.status === 'neu' || (z.status === 'warnung' && erlaubt.has(z.index)));
    let paketId = null;
    if (rein.length) {
      paketId = tun('insert into pakete(quelle,ort,datei,notiz,anzahl) values(?,?,?,?,?)', quelle, ort, datei, notiz, rein.length).lastInsertRowid;
      const st = `insert into buchungen(wert_id,typ,zeitpunkt,menge,preis,betrag,gebuehr,ort,extern_id,fingerabdruck,paket_id,beleg,notiz,geprueft) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
      for (const z of rein) {
        const b = z.buchung;
        const r = tun(st, b.wert_id, b.typ, b.zeitpunkt, b.menge, b.preis, b.betrag, b.gebuehr, b.ort, b.extern_id, b.fingerabdruck, paketId, b.beleg, b.notiz, z.status === 'warnung' ? 'trotz-warnung' : 'ok');
        z.id = Number(r.lastInsertRowid); z.eingetragen = true;
      }
    }
    return {
      paket_id: paketId ? Number(paketId) : null,
      eingetragen: rein.length,
      uebersprungen: { vorhanden: p.zusammenfassung.vorhanden, warnung: p.zeilen.filter(z => z.status === 'warnung' && !z.eingetragen).length, fehler: p.zusammenfassung.fehler },
      zeilen: p.zeilen,
    };
  });
}

export function paketRueckgaengig(id) {
  return transaktion(() => {
    const p = eins('select * from pakete where id=?', id);
    if (!p) throw fehler('Import nicht gefunden.', 404);
    if (p.rueckgaengig) throw fehler('Dieser Import wurde schon rückgängig gemacht.');
    const n = tun('delete from buchungen where paket_id=?', id).changes;
    tun(`update pakete set rueckgaengig=datetime('now','localtime') where id=?`, id);
    return { geloescht: n };
  });
}
export function pakete() { return alle('select * from pakete order by id desc limit 200'); }

export function buchungen({ wert, ort, von, bis, typ, suche, limit = 500, offset = 0 } = {}) {
  const w = [], p = [];
  if (wert) { const x = wertFinden(wert); w.push('b.wert_id=?'); p.push(x ? x.id : -1); }
  if (ort) { w.push('lower(b.ort)=lower(?)'); p.push(ortNormal(ort)); }
  if (von) { w.push('b.zeitpunkt>=?'); p.push(von); }
  if (bis) { w.push('b.zeitpunkt<=?'); p.push(bis + 'T99'); }
  if (typ) { w.push('b.typ=?'); p.push(typ); }
  if (suche) { w.push('(b.notiz like ? or b.extern_id like ? or w.name like ? or b.ort like ?)'); const s = `%${suche}%`; p.push(s, s, s, s); }
  const wo = w.length ? 'where ' + w.join(' and ') : '';
  const zeilen = alle(`select b.*, w.symbol, w.name wname, w.einheit, w.art from buchungen b join werte w on w.id=b.wert_id ${wo}
    order by b.zeitpunkt desc, b.id desc limit ? offset ?`, ...p, Number(limit), Number(offset));
  const gesamt = eins(`select count(*) n from buchungen b join werte w on w.id=b.wert_id ${wo}`, ...p).n;
  return { gesamt, zeilen: zeilen.map(z => ({ ...z, warnungen: warnungenFuer(z) })) };
}
// Ähnliche Buchungen zu einer bestehenden Buchung (für die Markierung in der Liste)
export function warnungenFuer(b) {
  const tag = b.zeitpunkt.slice(0, 10);
  return alle(`select id, zeitpunkt, ort, menge, betrag, typ, wert_id from buchungen where wert_id=? and id<>? and substr(zeitpunkt,1,10) between date(?, '-1 day') and date(?, '+1 day')`, b.wert_id, b.id, tag, tag)
    .filter(k => aehnlich(b, k)).map(k => k.id);
}

export function buchungAendern(id, d) {
  return transaktion(() => {
    const alt = eins('select * from buchungen where id=?', id);
    if (!alt) throw fehler('Buchung nicht gefunden.', 404);
    const { b, fehler: f } = normalisieren({ ...alt, wert_id: alt.wert_id, ...d });
    if (f.length) throw fehler(f.join(' '));
    const x = eins('select id from buchungen where fingerabdruck=? and id<>?', b.fingerabdruck, id);
    if (x) throw fehler(`Nach der Änderung wäre die Buchung gleich wie #${x.id}.`);
    tun(`update buchungen set wert_id=?,typ=?,zeitpunkt=?,menge=?,preis=?,betrag=?,gebuehr=?,ort=?,extern_id=?,fingerabdruck=?,beleg=?,notiz=? where id=?`,
      b.wert_id, b.typ, b.zeitpunkt, b.menge, b.preis, b.betrag, b.gebuehr, b.ort, b.extern_id, b.fingerabdruck, b.beleg, b.notiz, id);
    return eins('select * from buchungen where id=?', id);
  });
}
export function buchungLoeschen(id) {
  if (!tun('delete from buchungen where id=?', id).changes) throw fehler('Buchung nicht gefunden.', 404);
}
export function buchungAlsGeprueft(id) { tun(`update buchungen set geprueft='ok' where id=?`, id); }

// ---------- Bestand, FIFO, Gewinn ----------
/** Rechnet für einen Wert alle Lose nach FIFO durch, bis `bisZeit` (inklusive). */
export function lose(wertId, bisZeit = null) {
  const w = eins('select * from werte where id=?', wertId);
  const bs = alle(`select * from buchungen where wert_id=? ${bisZeit ? 'and zeitpunkt<=?' : ''} order by zeitpunkt, id`, ...(bisZeit ? [wertId, bisZeit] : [wertId]));
  const offen = []; // {zeit, menge, kostenJe, ort, id}
  const verkaeufe = [];
  for (const b of bs) {
    const v = TYPEN[b.typ]?.vorzeichen ?? 0;
    if (v > 0) {
      const kosten = b.typ === 'kauf' ? (b.betrag || 0) + (b.gebuehr || 0) : (b.betrag || 0);
      offen.push({ zeit: b.zeitpunkt, menge: b.menge, kostenJe: kosten / b.menge, ort: b.ort, id: b.id });
    } else if (v < 0) {
      let rest = b.menge, kosten = 0, steuerfreiMenge = 0;
      while (rest > 1e-12 && offen.length) {
        const l = offen[0]; const n = Math.min(rest, l.menge);
        kosten += n * l.kostenJe;
        if (STEUERFREI_NACH_JAHR.has(w.art) && steuerfreiAb(l.zeit) <= b.zeitpunkt.slice(0, 10)) steuerfreiMenge += n;
        l.menge -= n; rest -= n;
        if (l.menge <= 1e-12) offen.shift();
      }
      if (b.typ === 'verkauf') {
        const erloes = (b.betrag || 0) - (b.gebuehr || 0);
        verkaeufe.push({ id: b.id, zeit: b.zeitpunkt, menge: b.menge, erloes, kosten, gewinn: erloes - kosten, steuerfreiMenge, fehlmenge: rest > 1e-9 ? rest : 0 });
      }
    }
  }
  return { wert: w, offen, verkaeufe };
}
export function steuerfreiAb(zeit) { const d = new Date(zeit.slice(0, 10)); d.setFullYear(d.getFullYear() + 1); d.setDate(d.getDate() + 1); return tagIso(d); }

export function mengeZum(wertId, bisZeit) {
  const r = eins(`select coalesce(sum(case when typ in ('kauf','eingang') then menge when typ in ('verkauf','abgang','gebuehr') then -menge else 0 end),0) m
    from buchungen where wert_id=? and zeitpunkt<=?`, wertId, bisZeit);
  return r.m;
}
export function manuellZum(wertId, tag) {
  const r = eins('select betrag from wertstaende where wert_id=? and datum<=? order by datum desc limit 1', wertId, tag);
  return r ? r.betrag : 0;
}

/** Alle Positionen mit aktuellem Wert, Einstand, Gewinn, Steuerfrist. */
export function positionen() {
  const jahr = String(new Date().getFullYear());
  const t = heute();
  const liste = [];
  for (const w of werte(true)) {
    if (MANUELL.has(w.art)) {
      const s = eins('select * from wertstaende where wert_id=? order by datum desc limit 1', w.id);
      const vor = s ? eins('select betrag from wertstaende where wert_id=? and datum<? order by datum desc limit 1', w.id, s.datum) : null;
      const wert = s ? (w.art === 'schuld' ? -s.betrag : s.betrag) : 0;
      liste.push({ ...w, manuell: true, menge: null, kurs: null, wert, stand: s?.datum || null, vorwert: vor ? (w.art === 'schuld' ? -vor.betrag : vor.betrag) : null, einstand: null, gewinn: null });
      continue;
    }
    const { offen, verkaeufe } = lose(w.id);
    const menge = offen.reduce((s, l) => s + l.menge, 0);
    const k = eins('select * from kurs_live where symbol=?', w.symbol);
    const kurs = k?.preis ?? null;
    const einstand = offen.reduce((s, l) => s + l.menge * l.kostenJe, 0);
    const wert = kurs != null ? menge * kurs : null;
    const steuerfreiJetzt = STEUERFREI_NACH_JAHR.has(w.art) ? offen.filter(l => steuerfreiAb(l.zeit) <= t).reduce((s, l) => s + l.menge, 0) : null;
    const naechstes = STEUERFREI_NACH_JAHR.has(w.art) ? offen.filter(l => steuerfreiAb(l.zeit) > t).sort((a, b) => a.zeit.localeCompare(b.zeit))[0] : null;
    const anzahl = eins('select count(*) n, min(zeitpunkt) erst from buchungen where wert_id=?', w.id);
    if (!anzahl.n && !w.aktiv) continue;
    liste.push({
      ...w, manuell: false, menge: rund(menge), kurs, vortag: k?.vortag ?? null, kursZeit: k?.zeit ?? null,
      wert, einstand, gewinn: wert != null ? wert - einstand : null,
      gewinnProzent: wert != null && einstand > 0 ? (wert / einstand - 1) * 100 : null,
      heuteDiff: kurs != null && k?.vortag ? menge * (kurs - k.vortag) : null,
      heuteProzent: kurs != null && k?.vortag ? (kurs / k.vortag - 1) * 100 : null,
      kaufpreisDurchschnitt: menge > 0 ? einstand / menge : null,
      realisiert: verkaeufe.reduce((s, v) => s + v.gewinn, 0),
      realisiertJahr: verkaeufe.filter(v => v.zeit.startsWith(jahr)).reduce((s, v) => s + v.gewinn, 0),
      steuerfreiJetzt, steuerfreiNaechstes: naechstes ? { ab: steuerfreiAb(naechstes.zeit), menge: naechstes.menge } : null,
      buchungen: anzahl.n, ersteBuchung: anzahl.erst,
    });
  }
  return liste;
}

export function fmtEur(v) { return v == null ? '–' : v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }); }
export function fmtMenge(v) { return v == null ? '–' : v.toLocaleString('de-DE', { maximumFractionDigits: 8 }); }
export function fehler(text, status = 400) { const e = new Error(text); e.status = status; return e; }
