// Kurse für die Browser-Version (GitHub-Seite). Wird beim Bauen als server/kurse.js abgelegt.
// Yahoo erlaubt keine Abrufe aus dem Browser, darum:
//   Krypto      → Binance (EUR-Paar, sonst USDT umgerechnet), Suche über CoinGecko
//   Edelmetalle → gold-api.com (Spot), Gold-Verlauf über PAXG (1 PAXG = 1 Unze Gold)
//   Aktien/ETFs → Twelve Data mit eigenem kostenlosen Schlüssel (Einstellungen)
//   Wechselkurse→ EZB über frankfurter.dev
// Die Kursquelle in der Datenbank bleibt „yahoo:…“ – so passt die Datei auch zur PC-Version.
import { alle, eins, tun, transaktion, einstellung } from './db.js';
import { werte, MANUELL, tagIso, zeitIso } from './kern.js';

const SPOT = { 'GC=F': 'XAU', 'SI=F': 'XAG', 'PL=F': 'XPT', 'PA=F': 'XPD' };
const BORSE = { DE: 'XETR', F: 'XFRA', L: 'XLON', PA: 'XPAR', AS: 'XAMS', SW: 'XSWX', MI: 'XMIL', VI: 'XWBO', MC: 'XMAD', TO: 'XTSE' };
const cache = new Map();

async function holeJson(url, ms = 12000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  const j = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(j?.msg || j?.message || `${r.status} bei ${new URL(url).host}`); e.status = r.status; throw e; }
  return j;
}
async function gemerkt(schluessel, sekunden, fn) {
  const c = cache.get(schluessel);
  if (c && Date.now() - c.t < sekunden * 1000) return c.v;
  const v = await fn(); cache.set(schluessel, { t: Date.now(), v }); return v;
}
const yahooSym = w => (w.kursquelle || '').startsWith('yahoo:') ? w.kursquelle.slice(6) : null;
const schluessel = () => (einstellung('kurse', {}) || {}).twelveKey || '';

function quelle(w) {
  const s = yahooSym(w); if (!s) return null;
  if (SPOT[s]) return { art: 'metall', metall: SPOT[s] };
  const k = s.match(/^([A-Z0-9]+)-(EUR|USD)$/i);
  if (k) return { art: 'krypto', basis: k[1].toUpperCase() };
  const [sym, suffix] = s.split('.');
  return { art: 'aktie', sym, mic: suffix ? BORSE[suffix.toUpperCase()] : null };
}

// ---------- Wechselkurse (Einheiten Fremdwährung je 1 EUR) ----------
async function fx() { return gemerkt('fx', 3600, async () => ({ EUR: 1, ...(await holeJson('https://api.frankfurter.dev/v1/latest?base=EUR')).rates })); }
export async function eurUsd() { return (await fx()).USD; }
async function fxTage(von, waehrung = 'USD') {
  return gemerkt(`fx-${waehrung}-${von}`, 3600, async () => {
    const start = tagIso(new Date(new Date(von) - 10 * 864e5));
    const j = await holeJson(`https://api.frankfurter.dev/v1/${start}..?base=EUR&symbols=${waehrung}`);
    return Object.entries(j.rates || {}).map(([d, r]) => [d, r[waehrung]]).sort((a, b) => a[0] < b[0] ? -1 : 1);
  });
}
function fxAm(liste, tag) { let r = liste[0]?.[1] || 1; for (const [d, v] of liste) { if (d > tag) break; r = v; } return r; }
async function inEur(waehrung) {
  const c = String(waehrung || 'EUR');
  if (c === 'GBp' || c === 'GBX') return 1 / ((await fx()).GBP * 100);
  const r = (await fx())[c.toUpperCase()]; if (!r) throw new Error(`Währung ${c} unbekannt`);
  return 1 / r;
}

// ---------- Binance (Krypto, PAXG) ----------
async function paar(basis) {
  return gemerkt('paar-' + basis, 86400, async () => {
    for (const [p, usd] of [[basis + 'EUR', false], [basis + 'USDT', true], [basis + 'USDC', true]]) {
      try { await holeJson(`https://api.binance.com/api/v3/ticker/price?symbol=${p}`, 8000); return { p, usd }; } catch (e) { if (e.status !== 400) throw e; }
    }
    throw new Error(`${basis} gibt es bei Binance nicht`);
  });
}
async function kerzen(p, intervall, { start, limit = 1000 } = {}) {
  const alle_ = [];
  let von = start;
  for (let i = 0; i < 20; i++) {
    const j = await holeJson(`https://api.binance.com/api/v3/klines?symbol=${p}&interval=${intervall}&limit=${limit}${von ? '&startTime=' + von : ''}`);
    alle_.push(...j.map(k => ({ t: k[0], p: Number(k[4]) })));
    if (!start || j.length < limit) break;
    von = j[j.length - 1][0] + 1;
  }
  return alle_;
}

// ---------- Twelve Data (Aktien, ETFs, Metall-Verlauf) ----------
async function twelve(pfad, params) {
  const key = schluessel();
  if (!key) throw new Error('Für Aktien und ETFs fehlt der kostenlose Twelve-Data-Schlüssel (Einstellungen → Kurse).');
  const j = await holeJson(`https://api.twelvedata.com/${pfad}?${new URLSearchParams({ ...params, apikey: key })}`);
  if (j?.status === 'error') throw new Error('Twelve Data: ' + j.message);
  return j;
}
const twelveParams = q => q.mic ? { symbol: q.sym, mic_code: q.mic } : { symbol: q.sym };

// ---------- Live ----------
async function liveEines(w, q) {
  if (q.art === 'krypto') {
    const { p, usd } = await paar(q.basis);
    const t = await holeJson(`https://api.binance.com/api/v3/ticker/24hr?symbol=${p}`);
    const f = (w.faktor || 1) / (usd ? await eurUsd() : 1);
    return { preis: Number(t.lastPrice) * f, vortag: Number(t.openPrice) * f, quelle: 'Binance' };
  }
  if (q.art === 'metall') {
    const j = await holeJson(`https://api.gold-api.com/price/${q.metall}`, 8000);
    const preis = j.price / await eurUsd() * (w.faktor || 1);
    // Vortag: letzter gespeicherter Tageskurs vor heute
    const v = eins('select schluss from kurs_tage where symbol=? and datum<? order by datum desc limit 1', w.symbol, tagIso(new Date()));
    let vortag = v?.schluss ?? null;
    if (q.metall === 'XAU') { // Gold: 24-Stunden-Änderung aus PAXG übernehmen
      try { const t = await holeJson('https://api.binance.com/api/v3/ticker/24hr?symbol=PAXGUSDT', 8000); vortag = preis * Number(t.openPrice) / Number(t.lastPrice); } catch { }
    }
    return { preis, vortag, quelle: 'gold-api (Spot)', tag: true };
  }
  const j = await twelve('quote', twelveParams(q));
  const f = (w.faktor || 1) * await inEur(j.currency);
  return { preis: Number(j.close) * f, vortag: j.previous_close ? Number(j.previous_close) * f : null, quelle: 'Twelve Data' };
}

export async function liveAktualisieren() {
  const fehler = [];
  for (const w of werte(true)) {
    if (MANUELL.has(w.art)) continue;
    const q = quelle(w); if (!q) continue;
    if (q.art === 'aktie' && !schluessel()) { fehler.push(`${w.symbol}: kein Twelve-Data-Schlüssel`); continue; }
    try {
      const r = await liveEines(w, q);
      tun(`insert into kurs_live(symbol,preis,vortag,zeit,quelle) values(?,?,?,?,?)
           on conflict(symbol) do update set preis=excluded.preis, vortag=excluded.vortag, zeit=excluded.zeit, quelle=excluded.quelle`,
        w.symbol, r.preis, r.vortag, zeitIso(new Date()), r.quelle);
      // Ohne freie Verlaufsquelle (Silber, Platin, Palladium) baut sich der Verlauf aus den Live-Kursen auf.
      if (r.tag) tun('insert or replace into kurs_tage(symbol,datum,schluss) values(?,?,?)', w.symbol, tagIso(new Date()), r.preis);
    } catch (e) { fehler.push(`${w.symbol}: ${e.message}`); }
  }
  return { fehler };
}

// ---------- Historie (Tagesschlusskurse) ----------
async function tagesreihe(w, q, start) {
  if (q.art === 'krypto' || (q.art === 'metall' && q.metall === 'XAU')) {
    const { p, usd } = q.art === 'krypto' ? await paar(q.basis) : { p: 'PAXGUSDT', usd: true };
    const k = await kerzen(p, '1d', { start: new Date(start).getTime() });
    const fxl = usd ? await fxTage(start) : null;
    return k.map(x => { const d = tagIso(new Date(x.t)); return [d, x.p * (w.faktor || 1) / (fxl ? fxAm(fxl, d) : 1)]; });
  }
  if (!schluessel()) return [];
  const params = q.art === 'metall' ? { symbol: q.metall + '/USD' } : twelveParams(q);
  const j = await twelve('time_series', { ...params, interval: '1day', start_date: start, outputsize: 5000 });
  const cur = q.art === 'metall' ? 'USD' : j.meta?.currency || 'USD';
  const fxl = cur === 'EUR' ? null : await fxTage(start, cur === 'GBp' ? 'GBP' : cur);
  const teiler = cur === 'GBp' ? 100 : 1;
  return (j.values || []).map(v => [v.datetime.slice(0, 10), Number(v.close) * (w.faktor || 1) / teiler / (fxl ? fxAm(fxl, v.datetime.slice(0, 10)) : 1)]);
}

export async function historieSicherstellen(w, von) {
  const q = quelle(w); if (!q) return;
  const heute = tagIso(new Date()), gestern = tagIso(new Date(Date.now() - 864e5));
  const g = eins('select min(datum) a, max(datum) b from kurs_tage where symbol=? and datum<?', w.symbol, heute);
  const fehltVorne = !g.a || g.a > von;
  const fehltHinten = !g.b || g.b < gestern;
  if (!fehltVorne && !fehltHinten) return;
  const start = fehltVorne ? von : g.b;
  try {
    await gemerkt(`hist-${w.symbol}-${start}`, 900, async () => {
      const zeilen = (await tagesreihe(w, q, start)).filter(z => z[0] < heute);
      transaktion(() => { for (const [d, c] of zeilen) tun('insert or replace into kurs_tage(symbol,datum,schluss) values(?,?,?)', w.symbol, d, c); });
      return zeilen.length;
    });
  } catch (e) { console.warn('Verlauf', w.symbol, e.message); }
}

/** Tagesverlauf (heute / 5 Tage) eines Wertes in EUR je Einheit. */
export async function intraday(w, bereich = '1d') {
  const q = quelle(w); if (!q) return [];
  const tag = bereich === '1d';
  return gemerkt(`intra-${w.symbol}-${bereich}`, 180, async () => {
    const live = eins('select preis from kurs_live where symbol=?', w.symbol)?.preis;
    if (q.art === 'krypto' || (q.art === 'metall' && q.metall === 'XAU')) {
      const { p, usd } = q.art === 'krypto' ? await paar(q.basis) : { p: 'PAXGUSDT', usd: true };
      const k = await kerzen(p, tag ? '5m' : '30m', { limit: tag ? 288 : 240 });
      let f = (w.faktor || 1) / (usd ? await eurUsd() : 1);
      const pkt = k.map(x => ({ t: x.t, p: x.p * f }));
      if (q.art === 'metall' && live && pkt.length) { const k_ = live / pkt[pkt.length - 1].p; pkt.forEach(x => x.p *= k_); } // PAXG auf Spot angleichen
      return pkt;
    }
    if (!schluessel()) return [];
    const params = q.art === 'metall' ? { symbol: q.metall + '/USD' } : twelveParams(q);
    const j = await twelve('time_series', { ...params, interval: tag ? '5min' : '30min', outputsize: tag ? 100 : 70 });
    const f = (w.faktor || 1) * await inEur(q.art === 'metall' ? 'USD' : j.meta?.currency);
    return (j.values || []).map(v => ({ t: new Date(v.datetime.replace(' ', 'T')).getTime(), p: Number(v.close) * f })).reverse();
  });
}

export function tageskurse(symbol, von, bis) {
  return alle('select datum, schluss from kurs_tage where symbol=? and datum between ? and ? order by datum', symbol, von, bis);
}

/** Suche für „Wert hinzufügen“: Krypto über CoinGecko, Aktien/ETFs über Twelve Data. Liefert Yahoo-Schreibweise. */
export async function suchen(text) {
  if (!text.trim()) return [];
  const RUECK = Object.fromEntries(Object.entries(BORSE).map(([k, v]) => [v, k]));
  const [krypto, aktien] = await Promise.all([
    holeJson(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(text)}`).then(j => (j.coins || []).slice(0, 6).map(c => ({ symbol: c.symbol.toUpperCase() + '-EUR', name: c.name, typ: 'CRYPTOCURRENCY', boerse: 'Krypto' }))).catch(() => []),
    holeJson(`https://api.twelvedata.com/symbol_search?symbol=${encodeURIComponent(text)}&outputsize=12`).then(j => (j.data || [])
      .filter(d => !/digital currency|physical currency/i.test(d.instrument_type))
      .filter(d => d.country === 'United States' || RUECK[d.mic_code])
      .map(d => ({ symbol: d.symbol + (RUECK[d.mic_code] ? '.' + RUECK[d.mic_code] : ''), name: d.instrument_name, typ: d.instrument_type, boerse: d.exchange }))).catch(() => []),
  ]);
  return [...krypto, ...aktien];
}
