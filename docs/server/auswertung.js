// Auswertungen: Vermögensverlauf, Plus/Minus je Jahr, Verteilung, Zakat.
import { alle, eins, einstellung } from './db.js';
import { werte, positionen, MANUELL, TYPEN, tagIso, heute, lose } from './kern.js';
import { historieSicherstellen, intraday } from './kurse.js';

export const BEREICHE = { '1T': 1, '1W': 7, '1M': 30, '6M': 182, '1J': 365, '3J': 1095, '5J': 1826, 'Max': null };
const plusTage = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return tagIso(d); };

function ersterTag() {
  const a = eins('select min(substr(zeitpunkt,1,10)) d from buchungen').d;
  const b = eins('select min(datum) d from wertstaende').d;
  return [a, b].filter(Boolean).sort()[0] || heute();
}

/** Tageswerte von..bis: Marktwert, manuelle Werte, netto eingezahlt. */
export async function tageswerte(von, bis = heute()) {
  const alleW = werte();
  const markt = alleW.filter(w => !MANUELL.has(w.art));
  const manuell = alleW.filter(w => MANUELL.has(w.art) && w.aktiv);
  await Promise.all(markt.filter(w => eins('select 1 from buchungen where wert_id=? limit 1', w.id))
    .map(w => historieSicherstellen(w, plusTage(von, -10)).catch(() => {})));

  const tage = []; for (let d = von; d <= bis; d = plusTage(d, 1)) tage.push(d);
  const reihe = tage.map(d => ({ datum: d, markt: 0, manuell: 0, eingezahlt: 0, je: {} }));
  for (const w of markt) {
    const bs = alle('select typ, zeitpunkt, menge, betrag, gebuehr from buchungen where wert_id=? order by zeitpunkt', w.id);
    if (!bs.length) continue;
    const kurse = alle('select datum, schluss from kurs_tage where symbol=? and datum<=? order by datum', w.symbol, bis);
    let ki = 0, kurs = kurse.length ? kurse[0].schluss : null, bi = 0, menge = 0, netto = 0;
    for (const z of reihe) {
      while (bi < bs.length && bs[bi].zeitpunkt.slice(0, 10) <= z.datum) {
        const b = bs[bi++], v = TYPEN[b.typ]?.vorzeichen ?? 0;
        menge += v * b.menge;
        if (b.typ === 'kauf') netto += (b.betrag || 0) + (b.gebuehr || 0);
        if (b.typ === 'verkauf') netto -= (b.betrag || 0) - (b.gebuehr || 0);
      }
      while (ki < kurse.length && kurse[ki].datum <= z.datum) kurs = kurse[ki++].schluss;
      const wert = kurs != null ? Math.max(0, menge) * kurs : 0;
      z.markt += wert; z.eingezahlt += netto; if (wert) z.je[w.symbol] = wert;
    }
  }
  for (const w of manuell) {
    const st = alle('select datum, betrag from wertstaende where wert_id=? order by datum', w.id);
    let si = 0, wert = 0;
    for (const z of reihe) {
      while (si < st.length && st[si].datum <= z.datum) wert = st[si++].betrag;
      const v = w.art === 'schuld' ? -wert : wert;
      z.manuell += v; if (v) z.je[w.symbol] = v;
    }
  }
  // Heute mit Live-Kursen
  const letzte = reihe[reihe.length - 1];
  if (letzte && letzte.datum === heute()) {
    const pos = positionen();
    letzte.markt = pos.filter(p => !p.manuell).reduce((s, p) => s + (p.wert || 0), 0);
    letzte.manuell = pos.filter(p => p.manuell).reduce((s, p) => s + (p.wert || 0), 0);
  }
  return reihe;
}

/** Verlauf für die Charts. mit='alles' | 'markt' */
export async function verlauf(bereich = '1J', mit = 'alles') {
  const pos = positionen();
  if (bereich === '1T' || bereich === '1W') {
    const fest = pos.filter(p => p.manuell).reduce((s, p) => s + p.wert, 0);
    const aktiv = pos.filter(p => !p.manuell && p.menge > 0);
    const serien = await Promise.all(aktiv.map(p => intraday(p, bereich === '1T' ? '1d' : '5d').catch(() => [])));
    const zeiten = [...new Set(serien.flat().map(x => x.t))].sort((a, b) => a - b);
    const idx = serien.map(() => 0), letzt = serien.map(s => s[0]?.p ?? null);
    const punkte = zeiten.map(t => {
      let s = mit === 'markt' ? 0 : fest;
      serien.forEach((se, i) => { while (idx[i] < se.length && se[idx[i]].t <= t) letzt[i] = se[idx[i]++].p; if (letzt[i] != null) s += aktiv[i].menge * letzt[i]; });
      return { t, wert: s };
    });
    const jetzt = (mit === 'markt' ? 0 : fest) + aktiv.reduce((s, p) => s + (p.wert || 0), 0);
    if (punkte.length) punkte.push({ t: Date.now(), wert: jetzt });
    return { bereich, punkte, eingezahlt: null };
  }
  const n = BEREICHE[bereich];
  const erst = ersterTag();
  let von = n ? plusTage(heute(), -n) : erst;
  if (von < erst) von = erst;
  const reihe = await tageswerte(von);
  const schritt = reihe.length > 800 ? 7 : reihe.length > 400 ? 2 : 1;
  const punkte = reihe.filter((z, i) => i % schritt === 0 || i === reihe.length - 1).map(z => ({
    t: new Date(z.datum + 'T12:00').getTime(), datum: z.datum,
    wert: mit === 'markt' ? z.markt : z.markt + z.manuell, eingezahlt: z.eingezahlt + (mit === 'markt' ? 0 : z.manuell),
  }));
  return { bereich, punkte };
}

/** Plus/Minus je Kalenderjahr – nur Marktwerte (Konten und Immobilien verfälschen sonst durch Einzahlungen). */
export async function jahre() {
  const erst = ersterTag();
  const reihe = await tageswerte(plusTage(erst, -1));
  const proJahr = new Map();
  let vorher = { markt: 0, eingezahlt: 0 };
  for (const z of reihe) {
    const j = z.datum.slice(0, 4);
    if (!proJahr.has(j)) proJahr.set(j, { jahr: Number(j), anfang: vorher.markt, anfangEin: vorher.eingezahlt });
    const e = proJahr.get(j); e.ende = z.markt; e.endeEin = z.eingezahlt;
    vorher = z;
  }
  const realisiert = {};
  for (const w of werte()) if (!MANUELL.has(w.art)) for (const v of lose(w.id).verkaeufe) {
    const j = v.zeit.slice(0, 4); realisiert[j] = (realisiert[j] || 0) + v.gewinn;
  }
  return [...proJahr.values()].map(e => ({
    jahr: e.jahr, anfang: e.anfang, ende: e.ende, zufluss: e.endeEin - e.anfangEin,
    ergebnis: e.ende - e.anfang - (e.endeEin - e.anfangEin),
    prozent: (e.anfang + Math.max(0, e.endeEin - e.anfangEin)) > 0 ? (e.ende - e.anfang - (e.endeEin - e.anfangEin)) / (e.anfang + Math.max(0, e.endeEin - e.anfangEin)) * 100 : null,
    realisiert: realisiert[e.jahr] || 0,
  })).filter(e => e.ende || e.anfang);
}

export function verteilung() {
  const pos = positionen().filter(p => (p.wert || 0) > 0);
  const gesamt = pos.reduce((s, p) => s + p.wert, 0);
  const nachArt = {}, nachOrt = {};
  for (const p of pos) nachArt[p.art] = (nachArt[p.art] || 0) + p.wert;
  for (const p of pos.filter(p => !p.manuell && p.menge > 0)) {
    const proOrt = {};
    for (const b of alle('select typ, menge, ort from buchungen where wert_id=?', p.id)) proOrt[b.ort] = (proOrt[b.ort] || 0) + (TYPEN[b.typ]?.vorzeichen ?? 0) * b.menge;
    const summe = Object.values(proOrt).reduce((s, m) => s + Math.max(0, m), 0) || 1;
    for (const [o, m] of Object.entries(proOrt)) if (m > 0) nachOrt[o] = (nachOrt[o] || 0) + p.wert * m / summe;
  }
  for (const p of pos.filter(p => p.manuell)) nachOrt[p.name] = (nachOrt[p.name] || 0) + p.wert;
  return { gesamt, werte: pos.map(p => ({ symbol: p.symbol, name: p.name, art: p.art, farbe: p.farbe, wert: p.wert })).sort((a, b) => b.wert - a.wert), nachArt, nachOrt };
}

// ---------- Zakat ----------
const HIJRI = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' });
const HIJRI_NAME = new Intl.DateTimeFormat('de-DE-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' });
export const HIJRI_MONATE = ['Muharram', 'Safar', 'Rabīʿ al-awwal', 'Rabīʿ ath-thānī', 'Dschumādā l-ūlā', 'Dschumādā th-thāniya', 'Radschab', 'Schaʿbān', 'Ramadan', 'Schawwāl', 'Dhū l-qaʿda', 'Dhū l-hiddscha'];
export function hijri(d) {
  const t = Object.fromEntries(HIJRI.formatToParts(d).filter(x => x.type !== 'literal').map(x => [x.type, Number.parseInt(x.value)]));
  return { tag: t.day, monat: t.month, jahr: t.year };
}
export function hijriText(d) { const h = hijri(d); return `${h.tag}. ${HIJRI_MONATE[h.monat - 1]} ${h.jahr} AH`; }
export function naechsterHijriTag(monat, tag, ab = new Date()) {
  const d = new Date(ab); d.setHours(12, 0, 0, 0);
  for (let i = 0; i < 400; i++) { const h = hijri(d); if (h.monat === monat && h.tag === tag) return tagIso(d); d.setDate(d.getDate() + 1); }
  return null;
}
export function vorigerHijriTag(monat, tag, ab = new Date()) {
  const d = new Date(ab); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 1);
  for (let i = 0; i < 400; i++) { const h = hijri(d); if (h.monat === monat && h.tag === tag) return tagIso(d); d.setDate(d.getDate() - 1); }
  return null;
}

export function zakat() {
  const e = einstellung('zakat', {});
  const pos = positionen();
  const gold = pos.find(p => p.kursquelle === 'yahoo:GC=F')?.kurs ?? eins(`select k.preis from kurs_live k join werte w on w.symbol=k.symbol where w.kursquelle='yahoo:GC=F'`)?.preis;
  const silber = pos.find(p => p.kursquelle === 'yahoo:SI=F')?.kurs ?? eins(`select k.preis from kurs_live k join werte w on w.symbol=k.symbol where w.kursquelle='yahoo:SI=F'`)?.preis;
  const basis = e.basis || 'gold';
  const nisab = basis === 'silber' ? (silber ? 595 * silber : null) : (gold ? 85 * gold : null);
  const anteilAktien = (e.aktienAnteil ?? 100) / 100;
  const zeilen = [];
  for (const p of pos) {
    if (!p.wert) continue;
    let zf = 0, grund = '';
    if (p.art === 'schuld') { zf = e.schuldenAbziehen === false ? 0 : p.wert; grund = e.schuldenAbziehen === false ? 'nicht abgezogen' : 'wird abgezogen'; }
    else if (p.zakat === 'frei') { zf = 0; grund = p.art === 'immobilie' ? 'selbst genutzt – zakatfrei' : 'zakatfrei (Eigenbedarf)'; }
    else if (p.zakat === 'ertrag') { zf = 0; grund = 'nur die Mieteinnahmen zählen (liegen auf dem Konto)'; }
    else if (p.zakat === 'handel') { zf = p.wert; grund = 'Handelsware – voller Wert'; }
    else if (p.art === 'aktie' || p.art === 'etf') { zf = p.wert * anteilAktien; grund = anteilAktien < 1 ? `${Math.round(anteilAktien * 100)} % des Werts (Einstellung)` : 'voller Marktwert'; }
    else if (p.art === 'konto') { zf = Math.max(0, p.wert - (p.riba || 0)); grund = p.riba ? 'ohne Zinsen (Riba – abgeben)' : 'Kontostand'; }
    else { zf = p.wert; grund = 'voller Marktwert'; }
    zeilen.push({ symbol: p.symbol, name: p.name, art: p.art, wert: p.wert, zakatfaehig: zf, grund });
  }
  const summe = zeilen.reduce((s, z) => s + z.zakatfaehig, 0);
  const satz = e.solarjahr ? 2.577 : 2.5;
  const faellig = nisab != null && summe >= nisab ? summe * satz / 100 : 0;
  let stichtag = null, letzter = null;
  if (e.hijri?.monat) { stichtag = naechsterHijriTag(e.hijri.monat, e.hijri.tag); letzter = vorigerHijriTag(e.hijri.monat, e.hijri.tag); }
  const zahlungen = alle('select * from zakat_zahlungen order by coalesce(datum, \'\') desc, id desc');
  const imJahr = zahlungen.filter(z => !letzter || !z.datum || z.datum > letzter);
  const gezahlt = imJahr.reduce((s, z) => s + z.betrag, 0);
  const tageBis = stichtag ? Math.round((new Date(stichtag + 'T12:00') - new Date(heute() + 'T12:00')) / 864e5) : null;
  const riba = pos.filter(p => p.art === 'konto').reduce((s, p) => s + (p.riba || 0), 0);
  return {
    einstellungen: e, goldProGramm: gold, silberProGramm: silber, basis, nisab, summe, satz, faellig,
    erreicht: nisab != null && summe >= nisab, nisabFaktor: nisab ? summe / nisab : null,
    zeilen, stichtag, letzterStichtag: letzter, tageBis, stichtagHijri: stichtag ? hijriText(new Date(stichtag + 'T12:00')) : null,
    heuteHijri: hijriText(new Date()), zahlungen: imJahr, gezahlt, offen: Math.max(0, faellig - gezahlt),
    monatlich: faellig / 12, riba,
  };
}
