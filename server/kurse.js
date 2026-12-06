// Kurse: Yahoo Finance (live, Tagesverlauf, Historie) + gold-api.com (Edelmetall-Spot).
// Alle Kurse werden als EUR je Einheit des Wertes gespeichert (Gold: EUR je Gramm).
import { alle, eins, tun, transaktion } from './db.js';
import { werte, MANUELL, tagIso, zeitIso } from './kern.js';

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) DepotCockpit/1.0' };
const SPOT = { 'GC=F': 'XAU', 'SI=F': 'XAG', 'PL=F': 'XPT', 'PA=F': 'XPD' };
const cache = new Map();

async function holeJson(url, ms = 12000) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${r.status} bei ${url.split('?')[0]}`);
  return r.json();
}
async function gemerkt(schluessel, sekunden, fn) {
  const c = cache.get(schluessel);
  if (c && Date.now() - c.t < sekunden * 1000) return c.v;
  const v = await fn(); cache.set(schluessel, { t: Date.now(), v }); return v;
}
const yahooSym = w => (w.kursquelle || '').startsWith('yahoo:') ? w.kursquelle.slice(6) : null;

async function chart(sym, params) {
  const j = await holeJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?${params}`);
  const r = j?.chart?.result?.[0];
  if (!r) throw new Error(j?.chart?.error?.description || `Keine Daten für ${sym}`);
  return r;
}

// EUR je USD-Umrechnung: Yahoo EURUSD=X ist USD je 1 EUR.
export async function eurUsd() {
  return gemerkt('eurusd', 300, async () => (await chart('EURUSD=X', 'range=1d&interval=1d')).meta.regularMarketPrice);
}
async function eurUsdTage(von) {
  return gemerkt('eurusd-tage-' + von, 3600, async () => {
    const r = await chart('EURUSD=X', `period1=${Math.floor(new Date(von) / 1000) - 864000}&period2=${Math.floor(Date.now() / 1000)}&interval=1d`);
    const m = new Map();
    (r.timestamp || []).forEach((t, i) => { const c = r.indicators.quote[0].close[i]; if (c) m.set(tagIso(new Date(t * 1000)), c); });
    return m;
  });
}
function umrechner(meta, w, usd) {
  const cur = (meta.currency || 'EUR').toUpperCase();
  let f = w.faktor || 1;
  if (cur === 'USD') f /= usd;
  else if (cur === 'GBP' || cur === 'GBX' || cur === 'CHF') throw new Error(`Währung ${cur} wird noch nicht umgerechnet.`);
  if (meta.currency === 'GBp') f /= 100;
  return x => x * f;
}

// ---------- Live ----------
export async function liveAktualisieren() {
  const usd = await eurUsd();
  const fehler = [];
  let spot = {};
  try {
    const metalle = [...new Set(werte(true).map(yahooSym).filter(s => SPOT[s]))];
    await Promise.all(metalle.map(async s => { const j = await holeJson(`https://api.gold-api.com/price/${SPOT[s]}`, 8000); if (j?.price) spot[s] = j.price; }));
  } catch (e) { fehler.push('gold-api: ' + e.message); }
  for (const w of werte(true)) {
    if (MANUELL.has(w.art)) continue;
    const sym = yahooSym(w); if (!sym) continue;
    try {
      const r = await chart(sym, 'range=1d&interval=15m');
      const m = r.meta, conv = umrechner(m, w, usd);
      const yPreis = m.regularMarketPrice, yVortag = m.chartPreviousClose ?? m.previousClose;
      let preis = conv(yPreis), vortag = yVortag ? conv(yVortag) : null, quelle = 'Yahoo';
      if (spot[sym] && w.faktor) { // Spotpreis statt Future, Tagesänderung aus dem Future übernehmen
        const p = spot[sym] / usd * w.faktor;
        vortag = vortag != null ? p * (yVortag / yPreis) : null; preis = p; quelle = 'gold-api (Spot)';
      }
      tun(`insert into kurs_live(symbol,preis,vortag,zeit,quelle) values(?,?,?,?,?)
           on conflict(symbol) do update set preis=excluded.preis, vortag=excluded.vortag, zeit=excluded.zeit, quelle=excluded.quelle`,
        w.symbol, preis, vortag, zeitIso(new Date()), quelle);
    } catch (e) { fehler.push(`${w.symbol}: ${e.message}`); }
  }
  return { fehler };
}

// ---------- Historie (Tagesschlusskurse) ----------
export async function historieSicherstellen(w, von) {
  const sym = yahooSym(w); if (!sym) return;
  const gestern = tagIso(new Date(Date.now() - 864e5));
  const g = eins('select min(datum) a, max(datum) b from kurs_tage where symbol=?', w.symbol);
  const fehltVorne = !g.a || g.a > von;
  const fehltHinten = !g.b || g.b < gestern;
  if (!fehltVorne && !fehltHinten) return;
  const start = fehltVorne ? von : g.b;
  const schluessel = `hist-${w.symbol}-${start}`;
  await gemerkt(schluessel, 900, async () => {
    const r = await chart(sym, `period1=${Math.floor(new Date(start) / 1000) - 7 * 864e2}&period2=${Math.floor(Date.now() / 1000)}&interval=1d`);
    const cur = (r.meta.currency || 'EUR').toUpperCase();
    const fx = cur === 'USD' ? await eurUsdTage(start) : null;
    let letzterFx = fx ? [...fx.values()][0] : 1;
    const zeilen = [];
    (r.timestamp || []).forEach((t, i) => {
      const c = r.indicators.quote[0].close[i]; if (c == null) return;
      const d = tagIso(new Date(t * 1000));
      if (fx) { if (fx.has(d)) letzterFx = fx.get(d); }
      zeilen.push([d, c * (w.faktor || 1) / (fx ? letzterFx : 1)]);
    });
    transaktion(() => { for (const [d, c] of zeilen) tun('insert or replace into kurs_tage(symbol,datum,schluss) values(?,?,?)', w.symbol, d, c); });
    return zeilen.length;
  });
}

/** Tagesverlauf (heute / 5 Tage) eines Wertes in EUR je Einheit. */
export async function intraday(w, bereich = '1d') {
  const sym = yahooSym(w); if (!sym) return [];
  const intervall = bereich === '1d' ? '5m' : '30m';
  return gemerkt(`intra-${w.symbol}-${bereich}`, 180, async () => {
    const r = await chart(sym, `range=${bereich}&interval=${intervall}`);
    const conv = umrechner(r.meta, w, await eurUsd());
    const spotFaktor = await spotKorrektur(w);
    return (r.timestamp || []).map((t, i) => ({ t: t * 1000, p: r.indicators.quote[0].close[i] })).filter(x => x.p != null).map(x => ({ t: x.t, p: conv(x.p) * spotFaktor }));
  });
}
// Futures liegen leicht über dem Spot – im Tagesverlauf auf den aktuellen Spot angleichen.
async function spotKorrektur(w) {
  const sym = yahooSym(w); if (!SPOT[sym]) return 1;
  const live = eins('select preis from kurs_live where symbol=?', w.symbol);
  if (!live) return 1;
  try { const r = await chart(sym, 'range=1d&interval=1d'); const conv = umrechner(r.meta, w, await eurUsd()); return live.preis / conv(r.meta.regularMarketPrice); } catch { return 1; }
}

export function tageskurse(symbol, von, bis) {
  return alle('select datum, schluss from kurs_tage where symbol=? and datum between ? and ? order by datum', symbol, von, bis);
}

/** Wertpapier/Krypto bei Yahoo suchen (für „Wert hinzufügen“). */
export async function suchen(text) {
  const j = await holeJson(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(text)}&quotesCount=12&newsCount=0`);
  return (j.quotes || []).filter(q => q.symbol).map(q => ({
    symbol: q.symbol, name: q.shortname || q.longname || q.symbol, typ: q.quoteType, boerse: q.exchDisp || q.exchange,
  }));
}
