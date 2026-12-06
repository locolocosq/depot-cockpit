// Hintergrund: Kurse holen, Tages-Snapshot, Meldungen erzeugen, tägliche Sicherung.
import fs from 'node:fs';
import path from 'node:path';
import { alle, eins, tun, einstellung, SICHERUNGEN } from './db.js';
import { positionen, werte, lose, steuerfreiAb, warnungenFuer, MANUELL, heute, fmtEur, fmtMenge, tagIso } from './kern.js';
import { liveAktualisieren } from './kurse.js';
import { zakat } from './auswertung.js';

export const status = { letzteKurse: null, kursFehler: [], laeuft: false };
// Im Browser (GitHub-Seite) gibt es keine Dateien – dort wird die tägliche Sicherung abgeschaltet.
export const umgebung = { sicherung: true };
const base64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

export async function meldung(art, titel, text = '', schluessel = null) {
  const r = tun('insert or ignore into meldungen(art,titel,text,schluessel) values(?,?,?,?)', art, titel, text, schluessel);
  if (!r.changes) return false;
  const url = einstellung('meldungen', {}).ntfyUrl;
  if (url) {
    try {
      await fetch(url, { method: 'POST', body: text || titel, headers: { Title: `=?UTF-8?B?${base64(titel)}?=`, Tags: { warnung: 'warning', minus: 'chart_with_downwards_trend', plus: 'chart_with_upwards_trend', zakat: 'star_and_crescent' }[art] || 'bell' }, signal: AbortSignal.timeout(8000) });
    } catch { /* ntfy nicht erreichbar – Meldung steht trotzdem im Tool */ }
  }
  return true;
}

const plusTage = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return tagIso(d); };

export async function pruefeMeldungen() {
  const e = einstellung('meldungen', { bewegungProzent: 5, haltefristTage: 14 });
  const t = heute();
  const pos = positionen();
  // 1. starke Kursbewegung
  for (const p of pos) if (p.heuteProzent != null && p.menge > 0 && Math.abs(p.heuteProzent) >= (e.bewegungProzent || 5)) {
    const runter = p.heuteProzent < 0;
    await meldung(runter ? 'minus' : 'plus', `${p.name} ${runter ? '' : '+'}${p.heuteProzent.toFixed(1).replace('.', ',')} % heute`,
      `Dein Bestand ${fmtMenge(p.menge)} ${p.einheit}: ${runter ? '' : '+'}${fmtEur(p.heuteDiff)} · Kurs ${fmtEur(p.kurs)}`, `bew-${p.symbol}-${t}-${runter ? 'r' : 'h'}`);
  }
  // 2. Kurs-Wecker
  for (const w of alle('select k.*, w.symbol, w.name, w.einheit from wecker k join werte w on w.id=k.wert_id where k.aktiv=1')) {
    const p = pos.find(x => x.id === w.wert_id); if (!p?.kurs) continue;
    if ((w.richtung === 'ueber' && p.kurs >= w.preis) || (w.richtung === 'unter' && p.kurs <= w.preis)) {
      tun(`update wecker set aktiv=0, ausgeloest=datetime('now','localtime') where id=?`, w.id);
      await meldung('wecker', `Kurs-Wecker: ${w.name} ${w.richtung === 'ueber' ? 'über' : 'unter'} ${fmtEur(w.preis)}`, `Aktuell ${fmtEur(p.kurs)} je ${w.einheit}`, `wecker-${w.id}`);
    }
  }
  // 3. Haltefrist (steuerfrei nach 1 Jahr: Krypto, physische Edelmetalle)
  const grenze = plusTage(e.haltefristTage || 14);
  for (const w of werte(true)) if (w.art === 'krypto' || w.art === 'edelmetall') for (const l of lose(w.id).offen) {
    const ab = steuerfreiAb(l.zeit);
    if (ab >= t && ab <= grenze) await meldung('frist', `Haltefrist: ${fmtMenge(l.menge)} ${w.einheit} ${w.name} ab ${ab.split('-').reverse().join('.')} steuerfrei`, `Kauf vom ${l.zeit.slice(0, 10).split('-').reverse().join('.')} bei ${l.ort}. Vorher verkaufen wäre steuerpflichtig.`, `frist-${l.id}`);
  }
  // 4. Zakat-Stichtag
  try {
    const z = zakat();
    if (z.stichtag && [30, 7, 1, 0].includes(z.tageBis)) await meldung('zakat', z.tageBis === 0 ? 'Heute ist dein Zakat-Stichtag' : `Zakat-Stichtag in ${z.tageBis} ${z.tageBis === 1 ? 'Tag' : 'Tagen'}`,
      z.erreicht ? `Fällig bei heutigen Kursen: ${fmtEur(z.faellig)} (${z.stichtagHijri})` : `Nisab derzeit nicht erreicht (${z.stichtagHijri})`, `zakat-${z.stichtag}-${z.tageBis}`);
  } catch { /* ohne Goldkurs keine Zakat-Meldung */ }
  // 5. mögliche Doppelungen, die noch nicht bestätigt sind
  for (const b of alle(`select b.*, w.name wname from buchungen b join werte w on w.id=b.wert_id where b.geprueft is null or b.geprueft<>'ok'`)) {
    const w = warnungenFuer(b);
    if (w.length) await meldung('warnung', `Mögliche Doppelung: ${b.wname} bei ${b.ort}`, `${b.zeitpunkt.replace('T', ' ')} · ${fmtMenge(b.menge)} · ${fmtEur(b.betrag)} – ähnlich wie #${w.join(', #')}. Bitte in „Buchungen“ prüfen.`, `dup-${b.id}`);
  }
  // 6. Wertstände, die lange nicht gepflegt wurden
  for (const p of pos.filter(p => p.manuell && p.stand)) {
    const tage = (new Date(t) - new Date(p.stand)) / 864e5;
    if (tage > 120) await meldung('info', `${p.name}: Wert seit ${Math.round(tage)} Tagen nicht aktualisiert`, `Letzter Stand ${fmtEur(p.wert)} vom ${p.stand.split('-').reverse().join('.')}.`, `alt-${p.symbol}-${t.slice(0, 7)}`);
  }
  // 7. neues Hoch
  const gesamt = pos.reduce((s, p) => s + (p.wert || 0), 0);
  const snaps = eins('select count(*) n, max(gesamt) m from snapshots where datum<?', t);
  if (snaps.n >= 30 && gesamt > snaps.m * 1.001) await meldung('plus', `Neues Vermögens-Hoch: ${fmtEur(gesamt)}`, `Bisheriges Hoch ${fmtEur(snaps.m)}.`, `ath-${t}`);
}

export function snapshot() {
  const pos = positionen();
  const gesamt = pos.reduce((s, p) => s + (p.wert || 0), 0);
  if (!gesamt) return;
  const investiert = pos.reduce((s, p) => s + (p.einstand || 0), 0);
  const details = Object.fromEntries(pos.filter(p => p.wert).map(p => [p.symbol, Math.round(p.wert * 100) / 100]));
  tun('insert or replace into snapshots(datum,gesamt,investiert,details) values(?,?,?,?)', heute(), gesamt, investiert, JSON.stringify(details));
}

export function sicherung(ziel = null) {
  const datei = path.join(ziel || SICHERUNGEN, `depot-${heute()}.db`);
  if (fs.existsSync(datei)) fs.unlinkSync(datei);
  tun(`vacuum into ?`, datei);
  if (!ziel) {
    const alte = fs.readdirSync(SICHERUNGEN).filter(f => /^depot-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
    for (const f of alte.slice(0, -30)) fs.unlinkSync(path.join(SICHERUNGEN, f));
  }
  return datei;
}
function taeglicheSicherung() {
  if (!umgebung.sicherung) return;
  const letzte = einstellung('letzteSicherung');
  if (letzte === heute()) return;
  try {
    sicherung();
    const ordner = einstellung('sicherungOrdner', '');
    if (ordner) { try { sicherung(ordner); } catch (e) { meldung('warnung', 'Sicherung in deinen Ordner fehlgeschlagen', `${ordner}: ${e.message}. Die Sicherung liegt im Standardordner.`, `sich-${heute()}`); } }
    tun('insert or replace into einstellungen(schluessel,wert) values(?,?)', 'letzteSicherung', JSON.stringify(heute()));
  } catch (e) { console.error('Sicherung:', e.message); }
}

export async function runde() {
  if (status.laeuft) return; status.laeuft = true;
  try {
    const r = await liveAktualisieren();
    status.letzteKurse = new Date().toISOString(); status.kursFehler = r.fehler;
    snapshot();
    await pruefeMeldungen();
    taeglicheSicherung();
  } catch (e) { status.kursFehler = [e.message]; console.error('Runde:', e.message); }
  finally { status.laeuft = false; }
}

export function starten(minuten = 3) {
  runde();
  return setInterval(runde, minuten * 60 * 1000);
}
