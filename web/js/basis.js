// Grundbausteine: API, Formatierung, DOM-Helfer, Dialog, Toast.
export async function api(pfad, { methode = 'GET', daten, roh, kopf } = {}) {
  // Browser-Version (GitHub-Seite): keine Server-Verbindung, die Schnittstelle läuft direkt auf dem Gerät.
  if (globalThis.__depotApi) return globalThis.__depotApi(pfad, { methode, daten, roh });
  const opt = { method: methode, headers: { ...(kopf || {}) } };
  if (daten !== undefined) { opt.body = JSON.stringify(daten); opt.headers['Content-Type'] = 'application/json'; }
  if (roh !== undefined) opt.body = roh;
  const r = await fetch('/api' + pfad, opt);
  const j = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(j?.fehler || `Fehler ${r.status}`); e.daten = j?.daten; throw e; }
  return j;
}

const nf = (min, max) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: min, maximumFractionDigits: max });
const nfE0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const nfE2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const eur = (v, d) => v == null || isNaN(v) ? '–' : (d === 0 || (d == null && Math.abs(v) >= 10000) ? nfE0 : nfE2).format(v);
export const eurVz = (v, d) => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + eur(Math.abs(v), d);
export const pct = (v, d = 1) => v == null || !isFinite(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(d, d).format(Math.abs(v)) + ' %';
export const zahl = (v, max = 8) => v == null ? '–' : nf(0, max).format(v);
export const kurs = v => v == null ? '–' : v >= 1000 ? eur(v, 0) : v >= 1 ? eur(v, 2) : nf(2, 4).format(v) + ' €';
export const datum = iso => iso ? iso.slice(0, 10).split('-').reverse().join('.') : '–';
export const zeit = iso => iso ? datum(iso) + (iso.length > 10 ? ' ' + iso.slice(11, 16) : '') : '–';
export const heuteIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const klasse = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Zahl aus einem Eingabefeld – erlaubt Komma, Punkt und Rechnen wie 45+12,50 */
export function eingabeZahl(s) {
  if (s == null) return null;
  let t = String(s).trim().replace(/[€\s]/g, '');
  if (!t) return null;
  if (/^[\d.,+\-*/()]+$/.test(t)) {
    t = t.replace(/(\d)\.(?=\d{3}(\D|$))/g, '$1').replace(/,/g, '.');
    try { const v = Function(`"use strict";return (${t})`)(); return Number.isFinite(v) ? v : null; } catch { return null; }
  }
  return null;
}

export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
export const $ = (s, w = document) => w.querySelector(s);
export const $$ = (s, w = document) => [...w.querySelectorAll(s)];

// ---------- Toast ----------
export function toast(text, { art = '', rueckgaengig = null, dauer = 5000 } = {}) {
  const b = $('#toasts');
  const t = h(`<div class="toast ${art}"><span>${esc(text)}</span></div>`);
  if (rueckgaengig) { const k = h('<button>Rückgängig</button>'); k.onclick = () => { rueckgaengig(); t.remove(); }; t.append(k); }
  b.append(t); setTimeout(() => t.classList.add('weg'), dauer); setTimeout(() => t.remove(), dauer + 400);
}
export function fehlerToast(e) { toast(e.message || String(e), { art: 'fehler', dauer: 7000 }); }

// ---------- Dialog ----------
export function dialog({ titel, inhalt, knoepfe = [], breit = false, onOffen }) {
  const d = h(`<div class="overlay"><div class="dlg ${breit ? 'breit' : ''}" role="dialog" aria-modal="true">
    <div class="dlg-kopf"><h2>${esc(titel)}</h2><button class="x" aria-label="Schließen">×</button></div>
    <div class="dlg-inhalt"></div><div class="dlg-fuss"></div></div></div>`);
  const body = $('.dlg-inhalt', d);
  if (typeof inhalt === 'string') body.innerHTML = inhalt; else if (inhalt) body.append(inhalt);
  const zu = () => { d.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = e => { if (e.key === 'Escape') zu(); };
  document.addEventListener('keydown', esc_);
  $('.x', d).onclick = zu;
  d.addEventListener('mousedown', e => { if (e.target === d) zu(); });
  for (const k of knoepfe) {
    const b = h(`<button class="btn ${k.art || ''}">${esc(k.text)}</button>`);
    b.onclick = async () => { if (!k.aktion) return zu(); b.disabled = true; try { const r = await k.aktion(body); if (r !== false) zu(); } catch (e) { fehlerToast(e); } finally { b.disabled = false; } };
    $('.dlg-fuss', d).append(b);
  }
  document.body.append(d);
  const f = body.querySelector('input:not([type=hidden]),select,textarea'); if (f) setTimeout(() => f.focus(), 30);
  onOffen?.(body);
  return { zu, body };
}
export function bestaetigen(titel, text, { knopf = 'Löschen', gefahr = true } = {}) {
  return new Promise(ok => {
    dialog({ titel, inhalt: `<p>${esc(text)}</p>`, knoepfe: [{ text: 'Abbrechen', aktion: () => ok(false) }, { text: knopf, art: gefahr ? 'gefahr' : 'gold', aktion: () => ok(true) }] });
  });
}
/** Formularfelder lesen: alle [name] */
export function formDaten(w) {
  const o = {};
  for (const f of $$('[name]', w)) o[f.name] = f.type === 'checkbox' ? f.checked : f.value;
  return o;
}
