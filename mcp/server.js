// Depot-Cockpit – MCP-Server (stdio, JSON-RPC, ohne Fremdpakete).
// Claude liest hier den Bestand und trägt neue Buchungen ein – immer erst prüfen, dann ausführen.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { oeffnen, alle, eins, tun, BELEGE } from '../server/db.js';
import * as K from '../server/kern.js';
import * as A from '../server/auswertung.js';
import { suchen } from '../server/kurse.js';

oeffnen();

const ANLEITUNG = `Depot-Cockpit: Vermögensverwaltung des Nutzers (Krypto, Edelmetalle, Aktien, Konten, Immobilien).
Ablauf beim Eintragen von Listen, Rechnungen, Screenshots oder PDFs:
1. werte_liste aufrufen. Fehlt ein Wert, mit wert_suchen das Yahoo-Symbol finden und wert_anlegen (Edelmetalle in Gramm, faktor 1/31.1034768 bei Quelle GC=F/SI=F/PL=F/PA=F).
2. Jede Zeile der Vorlage einzeln als Buchung abbilden: wert, typ (kauf|verkauf|eingang|abgang|gebuehr|transfer), zeitpunkt (so genau wie möglich, Ortszeit), menge (immer positiv), betrag in EUR (ohne Gebühr) oder preis je Einheit, gebuehr in EUR, ort (Bitvavo, Binance, Bison, Händlername …), extern_id (Transaktions-ID aus der Liste, falls vorhanden – sehr wichtig gegen Doppelungen).
3. import_pruefen aufrufen und das Ergebnis dem Nutzer kurz zeigen: neu / schon vorhanden / Warnung (ähnliche Buchung) / Fehler.
4. import_ausfuehren mit dem pruef_token. Zeilen mit Warnung NUR eintragen, wenn der Nutzer es ausdrücklich bestätigt (Index in „erlauben“). „vorhanden“ wird nie eingetragen.
5. Belege (Rechnung, PDF, Screenshot) mit beleg_ablegen an die Buchungen hängen.
Löschen (buchung_loeschen, import_rueckgaengig) nur nach ausdrücklicher Zustimmung des Nutzers.
Konten, Tagesgeld, Immobilien, Schulden: als Wert der Art konto/immobilie/schuld anlegen und mit wertstand_setzen pflegen.`;

const BUCHUNG = {
  type: 'object',
  properties: {
    wert: { type: 'string', description: 'Symbol oder Name, z. B. BTC, XAU, Gold, MSTR' },
    typ: { type: 'string', enum: Object.keys(K.TYPEN), description: 'Standard: kauf' },
    zeitpunkt: { type: 'string', description: 'YYYY-MM-DD HH:MM[:SS] Ortszeit, oder ISO mit Z/Offset (wird umgerechnet), oder TT.MM.JJJJ HH:MM' },
    menge: { type: 'number', description: 'Menge in der Einheit des Wertes (Gold/Silber in Gramm), immer positiv' },
    betrag: { type: 'number', description: 'Gesamtbetrag in EUR ohne Gebühr' },
    preis: { type: 'number', description: 'Preis je Einheit in EUR (alternativ zu betrag)' },
    gebuehr: { type: 'number', description: 'Gebühr in EUR' },
    ort: { type: 'string', description: 'Börse, Broker oder Händler' },
    extern_id: { type: 'string', description: 'Transaktions-ID aus der Quelle' },
    notiz: { type: 'string' },
  },
  required: ['wert', 'zeitpunkt', 'menge', 'ort'],
};

const tokenFuer = liste => crypto.createHash('sha1').update(JSON.stringify(liste.map(x => K.normalisieren(x).b))).digest('hex').slice(0, 16);
const kurz = p => ({
  symbol: p.symbol, name: p.name, art: p.art, menge: p.menge, einheit: p.einheit,
  kurs_eur: p.kurs != null ? +p.kurs.toFixed(4) : null, wert_eur: p.wert != null ? +p.wert.toFixed(2) : null,
  einstand_eur: p.einstand != null ? +p.einstand.toFixed(2) : null, gewinn_eur: p.gewinn != null ? +p.gewinn.toFixed(2) : null,
  buchungen: p.buchungen, stand: p.stand,
});

const TOOLS = {
  uebersicht: {
    description: 'Gesamtvermögen und alle Positionen mit Menge, Kurs, Wert und Einstand.',
    schema: { type: 'object', properties: {} },
    fn: () => { const pos = K.positionen(); return { gesamt_eur: +pos.reduce((s, p) => s + (p.wert || 0), 0).toFixed(2), positionen: pos.map(kurz) }; },
  },
  werte_liste: {
    description: 'Alle angelegten Werte (Symbol, Name, Art, Einheit, Kursquelle).',
    schema: { type: 'object', properties: {} },
    fn: () => K.werte().map(w => ({ id: w.id, symbol: w.symbol, name: w.name, art: w.art, einheit: w.einheit, kursquelle: w.kursquelle, faktor: w.faktor, zakat: w.zakat, aktiv: !!w.aktiv })),
  },
  wert_suchen: {
    description: 'Sucht ein Wertpapier/Krypto bei Yahoo Finance, um das richtige Kurssymbol zu finden (z. B. "Bitcoin EUR", "MicroStrategy").',
    schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    fn: async a => suchen(a.text),
  },
  wert_anlegen: {
    description: 'Legt einen neuen Wert an. Marktwerte brauchen eine Kursquelle "yahoo:SYMBOL" (Krypto in EUR, z. B. yahoo:ADA-EUR). Konten/Immobilien/Schulden: art konto|immobilie|schuld|sonstiges, Kurs manuell.',
    schema: { type: 'object', properties: {
      symbol: { type: 'string' }, name: { type: 'string' }, art: { type: 'string', enum: Object.keys(K.ARTEN) },
      einheit: { type: 'string', description: 'g, Stk, BTC, EUR …' }, kursquelle: { type: 'string' },
      faktor: { type: 'number', description: 'Umrechnung Quellkurs -> Kurs je Einheit; 0.0321507466 für Unze -> Gramm' },
      zakat: { type: 'string', enum: ['voll', 'frei', 'handel', 'ertrag'], description: 'Immobilie selbst genutzt: frei; vermietet: ertrag' },
      notiz: { type: 'string' } }, required: ['symbol', 'name', 'art'] },
    fn: a => K.wertAnlegen(a),
  },
  buchungen_suchen: {
    description: 'Sucht vorhandene Buchungen (neueste zuerst). Nutze das, um vor einem Import zu sehen, was schon drin ist.',
    schema: { type: 'object', properties: { wert: { type: 'string' }, ort: { type: 'string' }, von: { type: 'string', description: 'YYYY-MM-DD' }, bis: { type: 'string' }, typ: { type: 'string' }, suche: { type: 'string' }, limit: { type: 'number' } } },
    fn: a => { const r = K.buchungen({ limit: 100, ...a }); return { gesamt: r.gesamt, zeilen: r.zeilen.map(z => ({ id: z.id, zeitpunkt: z.zeitpunkt, wert: z.symbol, typ: z.typ, menge: z.menge, preis: z.preis, betrag: z.betrag, gebuehr: z.gebuehr, ort: z.ort, extern_id: z.extern_id, beleg: z.beleg, notiz: z.notiz, aehnlich_wie: z.warnungen })) }; },
  },
  import_pruefen: {
    description: 'PROBELAUF – speichert nichts. Prüft jede Zeile auf Doppelungen (Transaktions-ID, gleicher Fingerabdruck, ähnliche Buchung am selben Tag ±2 %) und Fehler. Liefert pruef_token für import_ausfuehren.',
    schema: { type: 'object', properties: { buchungen: { type: 'array', items: BUCHUNG } }, required: ['buchungen'] },
    fn: a => {
      const p = K.pruefen(a.buchungen);
      return { pruef_token: tokenFuer(a.buchungen), zusammenfassung: p.zusammenfassung,
        zeilen: p.zeilen.map(z => ({ index: z.index, status: z.status, gruende: z.gruende, buchung: z.buchung && { wert: z.buchung.wert, typ: z.buchung.typ, zeitpunkt: z.buchung.zeitpunkt, menge: z.buchung.menge, betrag: z.buchung.betrag, ort: z.buchung.ort, extern_id: z.buchung.extern_id } })) };
    },
  },
  import_ausfuehren: {
    description: 'Trägt die zuvor geprüfte Liste ein (gleiche Liste wie bei import_pruefen, mit deren pruef_token). Es werden nur „neu“-Zeilen eingetragen, Warnungs-Zeilen nur mit Index in „erlauben“ (nur nach Zustimmung des Nutzers). Alles landet in einem Import-Paket, das sich rückgängig machen lässt.',
    schema: { type: 'object', properties: {
      buchungen: { type: 'array', items: BUCHUNG }, pruef_token: { type: 'string' },
      erlauben: { type: 'array', items: { type: 'number' }, description: 'Indizes von Warnungs-Zeilen, die der Nutzer bestätigt hat' },
      ort: { type: 'string' }, datei: { type: 'string', description: 'Name der Quelldatei' }, notiz: { type: 'string' } }, required: ['buchungen', 'pruef_token'] },
    fn: a => {
      if (a.pruef_token !== tokenFuer(a.buchungen)) throw K.fehler('pruef_token passt nicht zu dieser Liste. Erst import_pruefen mit genau dieser Liste aufrufen.');
      const r = K.importieren(a.buchungen, { quelle: 'mcp', ort: a.ort, datei: a.datei, notiz: a.notiz, erlauben: a.erlauben });
      return { paket_id: r.paket_id, eingetragen: r.eingetragen, uebersprungen: r.uebersprungen,
        eingetragene_ids: r.zeilen.filter(z => z.eingetragen).map(z => ({ index: z.index, id: z.id })),
        nicht_eingetragen: r.zeilen.filter(z => !z.eingetragen).map(z => ({ index: z.index, status: z.status, gruende: z.gruende })) };
    },
  },
  importe_liste: {
    description: 'Die letzten Import-Pakete.',
    schema: { type: 'object', properties: {} },
    fn: () => K.pakete().slice(0, 50),
  },
  import_rueckgaengig: {
    description: 'Löscht alle Buchungen eines Import-Pakets. NUR nach ausdrücklicher Zustimmung des Nutzers.',
    schema: { type: 'object', properties: { paket_id: { type: 'number' } }, required: ['paket_id'] },
    fn: a => K.paketRueckgaengig(a.paket_id),
  },
  buchung_aendern: {
    description: 'Ändert Felder einer Buchung (z. B. Korrektur von Preis, Zeit oder Notiz).',
    schema: { type: 'object', properties: { id: { type: 'number' }, ...BUCHUNG.properties }, required: ['id'] },
    fn: a => { const { id, ...rest } = a; if (rest.wert) { rest.wert_id = K.wertFinden(rest.wert)?.id; delete rest.wert; } return K.buchungAendern(id, rest); },
  },
  buchung_loeschen: {
    description: 'Löscht eine Buchung. NUR nach ausdrücklicher Zustimmung des Nutzers.',
    schema: { type: 'object', properties: { id: { type: 'number' } }, required: ['id'] },
    fn: a => { K.buchungLoeschen(a.id); return { geloescht: a.id }; },
  },
  wertstand_setzen: {
    description: 'Setzt den Wert eines Kontos, Tagesgelds, einer Immobilie, Schuld oder eines sonstigen Postens zu einem Datum (Betrag in EUR, Schulden positiv angeben).',
    schema: { type: 'object', properties: { wert: { type: 'string' }, betrag: { type: 'number' }, datum: { type: 'string' }, notiz: { type: 'string' } }, required: ['wert', 'betrag'] },
    fn: a => { K.wertstandSetzen(K.wertFinden(a.wert)?.id ?? a.wert, a.datum, a.betrag, a.notiz); return { ok: true, staende: K.wertstaende(K.wertFinden(a.wert).id).slice(-5) }; },
  },
  beleg_ablegen: {
    description: 'Kopiert eine lokale Datei (PDF, Bild, CSV) in die Belegablage und hängt sie an die angegebenen Buchungen.',
    schema: { type: 'object', properties: { pfad: { type: 'string', description: 'absoluter Pfad der Datei' }, buchung_ids: { type: 'array', items: { type: 'number' } } }, required: ['pfad'] },
    fn: a => {
      if (!fs.existsSync(a.pfad)) throw K.fehler('Datei nicht gefunden: ' + a.pfad);
      const jahr = String(new Date().getFullYear()); const ordner = path.join(BELEGE, jahr); fs.mkdirSync(ordner, { recursive: true });
      const name = `${Date.now()}-${path.basename(a.pfad).replace(/[^\w.\-äöüÄÖÜß ]/g, '_')}`;
      fs.copyFileSync(a.pfad, path.join(ordner, name));
      const rel = `${jahr}/${name}`;
      for (const id of a.buchung_ids || []) tun('update buchungen set beleg=? where id=?', rel, id);
      return { beleg: rel, verknuepft: (a.buchung_ids || []).length };
    },
  },
  zakat: {
    description: 'Aktuelle Zakat-Berechnung mit Live-Kursen (Nisab, zakatfähiges Vermögen, fälliger Betrag, Stichtag).',
    schema: { type: 'object', properties: {} },
    fn: () => { const z = A.zakat(); return { nisab: z.nisab, basis: z.basis, summe: z.summe, faellig: z.faellig, gezahlt: z.gezahlt, offen: z.offen, stichtag: z.stichtag, stichtag_hijri: z.stichtagHijri, zeilen: z.zeilen }; },
  },
  meldungen: {
    description: 'Ungelesene Meldungen (Doppelungs-Warnungen, Kursbewegungen, Fristen).',
    schema: { type: 'object', properties: {} },
    fn: () => alle('select id, zeit, art, titel, text from meldungen where gelesen=0 order by id desc limit 50'),
  },
};

// ---------- JSON-RPC über stdio ----------
const raus = o => process.stdout.write(JSON.stringify(o) + '\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async zeile => {
  if (!zeile.trim()) return;
  let m; try { m = JSON.parse(zeile); } catch { return raus({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  const antwort = result => m.id !== undefined && raus({ jsonrpc: '2.0', id: m.id, result });
  const fehlerAntwort = (code, message) => m.id !== undefined && raus({ jsonrpc: '2.0', id: m.id, error: { code, message } });
  try {
    switch (m.method) {
      case 'initialize':
        return antwort({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'depot-cockpit', version: '1.0.0' }, instructions: ANLEITUNG });
      case 'notifications/initialized': case 'notifications/cancelled': return;
      case 'ping': return antwort({});
      case 'tools/list':
        return antwort({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: t.schema })) });
      case 'tools/call': {
        const t = TOOLS[m.params?.name];
        if (!t) return fehlerAntwort(-32602, 'Unbekanntes Werkzeug: ' + m.params?.name);
        try {
          const erg = await t.fn(m.params.arguments || {});
          return antwort({ content: [{ type: 'text', text: JSON.stringify(erg, null, 1) }] });
        } catch (e) { return antwort({ content: [{ type: 'text', text: 'Fehler: ' + e.message }], isError: true }); }
      }
      default:
        if (m.id !== undefined) fehlerAntwort(-32601, 'Methode nicht unterstützt: ' + m.method);
    }
  } catch (e) { fehlerAntwort(-32603, e.message); }
});
