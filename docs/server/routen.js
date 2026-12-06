// Schnittstelle (/api/…) – gemeinsam für den Node-Server und die Browser-Version (GitHub-Seite).
import { alle, eins, tun, einstellung, einstellungSetzen } from './db.js';
import * as K from './kern.js';
import * as A from './auswertung.js';
import * as J from './jobs.js';
import { suchen, tageskurse, historieSicherstellen, intraday } from './kurse.js';

export function routenBauen(umg) {
const routen = [];
const r = (methode, muster, fn) => routen.push({ methode, re: new RegExp('^' + muster.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

// --- Übersicht ---
r('GET', '/api/status', () => ({ version: umg.version, ...J.status, daten: umg.daten, lokal: !!umg.lokal }));
r('GET', '/api/uebersicht', () => {
  const pos = K.positionen();
  const gesamt = pos.reduce((s, p) => s + (p.wert || 0), 0);
  const markt = pos.filter(p => !p.manuell);
  const heuteDiff = markt.reduce((s, p) => s + (p.heuteDiff || 0), 0);
  const einstand = markt.reduce((s, p) => s + (p.einstand || 0), 0);
  const marktwert = markt.reduce((s, p) => s + (p.wert || 0), 0);
  let zakat = null; try { zakat = A.zakat(); } catch { }
  const jahrAlt = eins(`select gesamt from snapshots where datum<=date('now','localtime','-1 year') order by datum desc limit 1`);
  return {
    gesamt, heuteDiff, heuteProzent: gesamt - heuteDiff ? heuteDiff / (gesamt - heuteDiff) * 100 : 0,
    einstand, marktwert, unrealisiert: marktwert - einstand,
    realisiertJahr: markt.reduce((s, p) => s + (p.realisiertJahr || 0), 0),
    zakat: zakat && { faellig: zakat.faellig, offen: zakat.offen, tageBis: zakat.tageBis, erreicht: zakat.erreicht },
    vorJahr: jahrAlt?.gesamt ?? null,
    ungelesen: eins('select count(*) n from meldungen where gelesen=0').n,
    positionen: pos, status: J.status,
  };
});
r('GET', '/api/verlauf', (q) => A.verlauf(q.bereich || '1J', q.mit || 'alles'));
r('GET', '/api/jahre', () => A.jahre());
r('GET', '/api/verteilung', () => A.verteilung());

// --- Werte & Kurse ---
r('GET', '/api/werte', () => K.werte());
r('POST', '/api/werte', (q, b) => K.wertAnlegen(b));
r('PUT', '/api/werte/:id', (q, b, p) => K.wertAendern(p.id, b));
r('DELETE', '/api/werte/:id', (q, b, p) => { K.wertLoeschen(p.id); return { ok: true }; });
r('GET', '/api/werte/:id/staende', (q, b, p) => K.wertstaende(p.id));
r('POST', '/api/werte/:id/staende', (q, b, p) => { K.wertstandSetzen(p.id, b.datum, b.betrag, b.notiz); return { ok: true }; });
r('DELETE', '/api/staende/:id', (q, b, p) => { tun('delete from wertstaende where id=?', p.id); return { ok: true }; });
r('GET', '/api/suche', (q) => suchen(q.q || ''));
r('POST', '/api/kurse/aktualisieren', async () => { await J.runde(); return J.status; });
r('GET', '/api/chart/:symbol', async (q, b, p) => {
  const w = K.wertFinden(p.symbol); if (!w) throw K.fehler('Wert nicht gefunden', 404);
  const bereich = q.bereich || '1J';
  if (bereich === '1T' || bereich === '1W') return { punkte: (await intraday(w, bereich === '1T' ? '1d' : '5d')).map(x => ({ t: x.t, wert: x.p })) };
  const n = A.BEREICHE[bereich] ?? 365 * 15;
  const von = K.tagIso(new Date(Date.now() - n * 864e5));
  await historieSicherstellen(w, von);
  const pkt = tageskurse(w.symbol, von, K.heute()).map(x => ({ t: new Date(x.datum + 'T12:00').getTime(), wert: x.schluss }));
  const live = eins('select preis from kurs_live where symbol=?', w.symbol);
  if (live) pkt.push({ t: Date.now(), wert: live.preis });
  const schritt = pkt.length > 900 ? 5 : pkt.length > 450 ? 2 : 1;
  const kaeufe = alle(`select zeitpunkt, typ, menge, preis, ort from buchungen where wert_id=? and zeitpunkt>=? and typ in ('kauf','verkauf') order by zeitpunkt`, w.id, von);
  return { punkte: pkt.filter((x, i) => i % schritt === 0 || i === pkt.length - 1), kaeufe };
});
r('GET', '/api/lose/:symbol', (q, b, p) => { const w = K.wertFinden(p.symbol); const l = K.lose(w.id); return { offen: l.offen.map(x => ({ ...x, steuerfreiAb: K.steuerfreiAb(x.zeit) })), verkaeufe: l.verkaeufe }; });

// --- Buchungen & Import ---
r('GET', '/api/buchungen', (q) => K.buchungen(q));
r('POST', '/api/buchungen', (q, b) => {
  const res = K.importieren([b], { quelle: 'hand', erlauben: b.trotzdem ? [0] : [] });
  if (!res.eingetragen) { const z = res.zeilen[0]; const e = K.fehler(z.gruende.join(' ')); e.daten = z; throw e; }
  return res;
});
r('PUT', '/api/buchungen/:id', (q, b, p) => K.buchungAendern(Number(p.id), b));
r('DELETE', '/api/buchungen/:id', (q, b, p) => { K.buchungLoeschen(Number(p.id)); return { ok: true }; });
r('POST', '/api/buchungen/:id/ok', (q, b, p) => { K.buchungAlsGeprueft(Number(p.id)); tun('update meldungen set gelesen=1 where schluessel=?', `dup-${p.id}`); return { ok: true }; });
r('POST', '/api/pruefen', (q, b) => K.pruefen(b.buchungen || []));
r('POST', '/api/import', async (q, b) => {
  const res = K.importieren(b.buchungen || [], { quelle: b.quelle || 'csv', ort: b.ort, datei: b.datei, notiz: b.notiz, erlauben: b.erlauben });
  J.pruefeMeldungen().catch(() => {});
  return res;
});
r('GET', '/api/pakete', () => K.pakete());
r('POST', '/api/pakete/:id/rueckgaengig', (q, b, p) => K.paketRueckgaengig(Number(p.id)));
r('GET', '/api/orte', () => alle('select ort, count(*) n from buchungen group by ort order by n desc'));

// --- Belege ---
r('POST', '/api/belege', (q, b, p, roh) => {
  const name = (q.name || 'beleg').replace(/[^\w.\-äöüÄÖÜß ]/g, '_').slice(-80);
  return { pfad: umg.belegSpeichern(name, roh) };
});

// --- Zakat ---
r('GET', '/api/zakat', () => ({ ...A.zakat(), monate: A.HIJRI_MONATE }));
r('PUT', '/api/zakat', (q, b) => { einstellungSetzen('zakat', { ...einstellung('zakat', {}), ...b }); return A.zakat(); });
r('POST', '/api/zakat/hijri', (q, b) => { const h = A.hijri(new Date(b.datum + 'T12:00')); return { ...h, text: A.hijriText(new Date(b.datum + 'T12:00')) }; });
r('POST', '/api/zakat/zahlungen', (q, b) => { tun('insert into zakat_zahlungen(datum,empfaenger,betrag) values(?,?,?)', b.datum || null, b.empfaenger, Number(b.betrag)); return A.zakat(); });
r('DELETE', '/api/zakat/zahlungen/:id', (q, b, p) => { tun('delete from zakat_zahlungen where id=?', p.id); return A.zakat(); });

// --- Meldungen & Wecker ---
r('GET', '/api/meldungen', () => alle('select * from meldungen order by id desc limit 200'));
r('POST', '/api/meldungen/gelesen', (q, b) => { if (b.id) tun('update meldungen set gelesen=1 where id=?', b.id); else tun('update meldungen set gelesen=1'); return { ok: true }; });
r('DELETE', '/api/meldungen/:id', (q, b, p) => { tun('delete from meldungen where id=?', p.id); return { ok: true }; });
r('GET', '/api/wecker', () => alle('select k.*, w.symbol, w.name, w.einheit from wecker k join werte w on w.id=k.wert_id order by k.aktiv desc, k.id desc'));
r('POST', '/api/wecker', (q, b) => { const w = K.wertFinden(b.wert); if (!w) throw K.fehler('Wert nicht gefunden'); tun('insert into wecker(wert_id,richtung,preis) values(?,?,?)', w.id, b.richtung === 'unter' ? 'unter' : 'ueber', Number(b.preis)); return { ok: true }; });
r('DELETE', '/api/wecker/:id', (q, b, p) => { tun('delete from wecker where id=?', p.id); return { ok: true }; });

// --- Einstellungen, Haushalt, Sicherung ---
r('GET', '/api/einstellungen', () => ({ meldungen: einstellung('meldungen', {}), sicherungOrdner: einstellung('sicherungOrdner', ''), letzteSicherung: einstellung('letzteSicherung'), ziele: einstellung('ziele', {}), kurse: einstellung('kurse', {}), daten: umg.daten, version: umg.version, lokal: !!umg.lokal }));
r('PUT', '/api/einstellungen', (q, b) => {
  if (b.meldungen) einstellungSetzen('meldungen', b.meldungen);
  if (b.ziele) einstellungSetzen('ziele', b.ziele);
  if (b.kurse) einstellungSetzen('kurse', b.kurse);
  if (b.sicherungOrdner !== undefined) {
    if (b.sicherungOrdner && !umg.ordnerGibtEs(b.sicherungOrdner)) throw K.fehler('Diesen Ordner gibt es nicht oder er ist nicht erreichbar.');
    einstellungSetzen('sicherungOrdner', b.sicherungOrdner);
  }
  return { ok: true };
});
r('POST', '/api/meldungen/test', async () => { const ok = await J.meldung('info', 'Test vom Depot-Cockpit', 'Wenn du das liest, funktionieren die Meldungen.', `test-${Date.now()}`); return { ok }; });
r('GET', '/api/haushalt', () => einstellung('haushalt', null));
r('PUT', '/api/haushalt', (q, b) => { einstellungSetzen('haushalt', b); return { ok: true }; });
r('POST', '/api/sicherung', () => ({ datei: umg.sicherung() }));
r('GET', '/api/export/buchungen.csv', () => {
  const z = K.buchungen({ limit: 100000 }).zeilen;
  const esc = v => v == null ? '' : /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const num = v => v == null ? '' : String(v).replace('.', ',');
  const kopf = 'ID;Zeitpunkt;Wert;Typ;Menge;Einheit;Preis EUR;Betrag EUR;Gebühr EUR;Ort;Buchungs-ID;Notiz';
  return { __roh: '﻿' + [kopf, ...z.map(x => [x.id, x.zeitpunkt.replace('T', ' '), x.wname, x.typ, num(x.menge), x.einheit, num(x.preis), num(x.betrag), num(x.gebuehr), x.ort, x.extern_id, x.notiz].map(esc).join(';'))].join('\r\n'), __typ: 'text/csv; charset=utf-8', __name: `buchungen-${K.heute()}.csv` };
});
return routen;
}
