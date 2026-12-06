// Gemeinsame Dialoge: Buchung erfassen/ändern, Wert anlegen, Beleg hochladen.
import { api, h, $, $$, esc, dialog, toast, fehlerToast, eingabeZahl, formDaten, zahl, eur, zeit, heuteIso, bestaetigen } from './basis.js';

const TYPEN = { kauf: 'Kauf', verkauf: 'Verkauf', eingang: 'Eingang (ohne Kauf – Geschenk, Staking …)', abgang: 'Abgang (ohne Verkauf)', gebuehr: 'Gebühr in Stück', transfer: 'Umbuchung (eigene Orte)' };
export const TYP_KURZ = { kauf: 'Kauf', verkauf: 'Verkauf', eingang: 'Eingang', abgang: 'Abgang', gebuehr: 'Gebühr', transfer: 'Umbuchung' };
export const ARTEN = { krypto: 'Krypto', edelmetall: 'Edelmetall', aktie: 'Aktie', etf: 'ETF / Fonds', konto: 'Konto / Tagesgeld', immobilie: 'Immobilie', sonstiges: 'Sonstiges', schuld: 'Schuld / Kredit' };
const MANUELL = ['konto', 'immobilie', 'sonstiges', 'schuld'];

export async function belegHochladen(datei) {
  return (await api(`/belege?name=${encodeURIComponent(datei.name)}`, { methode: 'POST', roh: datei })).pfad;
}

function jetztLokal() { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }

/** Buchung anlegen oder ändern. vorgabe: { wert, typ } oder bestehende Buchung (mit id) */
export async function buchungDialog(vorgabe = {}, nachher = () => {}) {
  const [werte, orte] = await Promise.all([api('/werte'), api('/orte')]);
  const markt = werte.filter(w => !MANUELL.includes(w.art) && (w.aktiv || w.id === vorgabe.wert_id));
  const bearbeiten = !!vorgabe.id;
  const wertSym = vorgabe.symbol || vorgabe.wert || markt[0]?.symbol;
  const f = h(`<div class="felder">
    <label class="feld">Wert<select name="wert">${markt.map(w => `<option value="${esc(w.symbol)}" ${w.symbol === wertSym ? 'selected' : ''}>${esc(w.name)} (${esc(w.symbol)})</option>`).join('')}</select></label>
    <label class="feld">Art<select name="typ">${Object.entries(TYPEN).map(([k, v]) => `<option value="${k}" ${k === (vorgabe.typ || 'kauf') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="feld">Zeitpunkt<input type="datetime-local" name="zeitpunkt" value="${esc((vorgabe.zeitpunkt || jetztLokal()).slice(0, 16))}"></label>
    <label class="feld">Ort (Börse / Händler)<input name="ort" list="orteListe" value="${esc(vorgabe.ort || '')}" placeholder="z. B. Bitvavo, Bison, Pro Aurum"><datalist id="orteListe">${['Bitvavo', 'Binance', 'Bison', ...orte.map(o => o.ort)].filter((v, i, a) => a.indexOf(v) === i).map(o => `<option value="${esc(o)}">`).join('')}</datalist></label>
    <label class="feld">Menge <span class="einh"></span><input name="menge" inputmode="decimal" value="${vorgabe.menge != null ? String(vorgabe.menge).replace('.', ',') : ''}" placeholder="0,015"></label>
    <label class="feld">Betrag in EUR (ohne Gebühr)<input name="betrag" inputmode="decimal" value="${vorgabe.betrag != null ? String(vorgabe.betrag).replace('.', ',') : ''}" placeholder="oder Preis je Einheit unten"></label>
    <label class="feld">Preis je Einheit (EUR)<input name="preis" inputmode="decimal" value="${vorgabe.preis != null && vorgabe.betrag == null ? String(vorgabe.preis).replace('.', ',') : ''}" placeholder="optional"></label>
    <label class="feld">Gebühr (EUR)<input name="gebuehr" inputmode="decimal" value="${vorgabe.gebuehr ? String(vorgabe.gebuehr).replace('.', ',') : ''}" placeholder="0"></label>
    <label class="feld">Buchungs-ID der Börse<input name="extern_id" value="${esc(vorgabe.extern_id || '')}" placeholder="optional – schützt vor Doppelungen"></label>
    <label class="feld">Beleg (Rechnung, PDF, Foto)<input type="file" name="_beleg" accept="image/*,application/pdf">${vorgabe.beleg ? `<small><a href="/belege/${esc(vorgabe.beleg)}" target="_blank">vorhandener Beleg</a></small>` : ''}</label>
    <label class="feld ganz">Notiz<input name="notiz" value="${esc(vorgabe.notiz || '')}"></label>
    <div class="ganz" id="pruefHinweis"></div>
  </div>`);
  const einh = () => { const w = markt.find(x => x.symbol === $('[name=wert]', f).value); $('.einh', f).textContent = w ? `(${w.einheit})` : ''; };
  $('[name=wert]', f).onchange = einh; einh();
  let trotzdem = false;
  const speichern = async () => {
    const d = formDaten(f);
    const b = { wert: d.wert, typ: d.typ, zeitpunkt: d.zeitpunkt.replace('T', ' '), ort: d.ort, menge: eingabeZahl(d.menge), betrag: eingabeZahl(d.betrag), preis: eingabeZahl(d.preis), gebuehr: eingabeZahl(d.gebuehr) || 0, extern_id: d.extern_id || null, notiz: d.notiz || null };
    const datei = $('[name=_beleg]', f).files[0];
    if (datei) b.beleg = await belegHochladen(datei);
    if (bearbeiten) { await api(`/buchungen/${vorgabe.id}`, { methode: 'PUT', daten: b }); toast('Buchung geändert', { art: 'ok' }); nachher(); return; }
    try {
      await api('/buchungen', { methode: 'POST', daten: { ...b, trotzdem } });
      toast('Buchung eingetragen', { art: 'ok' }); nachher();
    } catch (e) {
      const z = e.daten;
      if (z?.status === 'warnung') {
        $('#pruefHinweis', f).innerHTML = `<div class="box-hinweis warn"><b>Mögliche Doppelung.</b><br>${z.gruende.map(esc).join('<br>')}<br><br>Ist das wirklich ein zweiter, eigener Kauf? Dann noch einmal auf <b>Trotzdem eintragen</b> klicken.</div>`;
        trotzdem = true; $('.dlg-fuss .gold').textContent = 'Trotzdem eintragen';
        return false;
      }
      if (z?.status === 'vorhanden') { $('#pruefHinweis', f).innerHTML = `<div class="box-hinweis rot"><b>Schon erfasst.</b><br>${z.gruende.map(esc).join('<br>')}</div>`; return false; }
      throw e;
    }
  };
  const knoepfe = [{ text: 'Abbrechen' }, { text: bearbeiten ? 'Speichern' : 'Eintragen', art: 'gold', aktion: speichern }];
  if (bearbeiten) {
    knoepfe.unshift({ text: 'Löschen', art: 'gefahr', aktion: async () => {
      if (!await bestaetigen('Buchung löschen?', `${vorgabe.wname || ''} ${zahl(vorgabe.menge)} vom ${zeit(vorgabe.zeitpunkt)} bei ${vorgabe.ort} wird endgültig gelöscht.`)) return false;
      await api(`/buchungen/${vorgabe.id}`, { methode: 'DELETE' }); toast('Buchung gelöscht', { art: 'ok' }); nachher();
    } });
    if (vorgabe.warnungen?.length && vorgabe.geprueft !== 'ok') {
      $('#pruefHinweis', f).innerHTML = `<div class="box-hinweis warn"><b>Mögliche Doppelung</b> – ähnlich wie Buchung #${vorgabe.warnungen.join(', #')} (gleicher Wert, gleicher Tag, fast gleiche Menge oder Betrag). Wenn es wirklich zwei Käufe waren: „Keine Doppelung“. Sonst diese hier löschen.</div>`;
      knoepfe.splice(1, 0, { text: 'Keine Doppelung', aktion: async () => { await api(`/buchungen/${vorgabe.id}/ok`, { methode: 'POST' }); for (const w of vorgabe.warnungen) await api(`/buchungen/${w}/ok`, { methode: 'POST' }); toast('Als geprüft markiert', { art: 'ok' }); nachher(); } });
    }
  }
  dialog({ titel: bearbeiten ? `Buchung #${vorgabe.id}` : 'Buchung erfassen', inhalt: f, breit: true, knoepfe });
}

/** Neuen Wert anlegen – Marktwert (mit Yahoo-Suche) oder manueller Posten. */
export function wertDialog({ manuell = false, nachher = () => {} } = {}) {
  const f = h(`<div class="felder">
    <label class="feld">Art<select name="art">${Object.entries(ARTEN).filter(([k]) => manuell === MANUELL.includes(k)).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    ${manuell ? '' : `<label class="feld">Suchen${globalThis.__depotApi ? '' : ' (Yahoo Finance)'}<input name="_suche" placeholder="z. B. Cardano, Apple, iShares MSCI"></label>
    <div class="ganz" id="treffer"></div>`}
    <label class="feld">Name<input name="name" placeholder="${manuell ? 'z. B. Tagesgeld ING, Wohnung Köln' : ''}"></label>
    <label class="feld">Kürzel<input name="symbol" placeholder="${manuell ? 'z. B. TG-ING' : 'z. B. ADA'}"></label>
    ${manuell ? '' : `<label class="feld">Kursquelle<input name="kursquelle" placeholder="yahoo:ADA-EUR"></label>
    <label class="feld">Einheit<input name="einheit" value="Stk"></label>
    <label class="feld">Umrechnungsfaktor<input name="faktor" value="1"><small>Edelmetall in Gramm bei Kurs je Unze: 0,0321507</small></label>`}
    <label class="feld">Zakat<select name="zakat"><option value="voll">zählt voll</option><option value="frei">zakatfrei (Eigenbedarf, selbst genutzt)</option><option value="ertrag">nur Erträge zählen (vermietet)</option><option value="handel">Handelsware (voller Wert)</option></select></label>
    <label class="feld ganz">Notiz<input name="notiz"></label>
  </div>`);
  const art = $('[name=art]', f);
  const zakatVorgabe = () => { $('[name=zakat]', f).value = art.value === 'immobilie' ? 'frei' : 'voll'; };
  art.onchange = zakatVorgabe; zakatVorgabe();
  if (!manuell) {
    let t;
    $('[name=_suche]', f).oninput = e => {
      clearTimeout(t); const q = e.target.value.trim(); if (q.length < 2) return;
      t = setTimeout(async () => {
        try {
          const r = await api('/suche?q=' + encodeURIComponent(q));
          $('#treffer', f).innerHTML = r.length ? `<div class="chips">${r.map((x, i) => `<button class="chip" data-i="${i}">${esc(x.name)} · <b>${esc(x.symbol)}</b> <span class="mut">${esc(x.typ || '')} ${esc(x.boerse || '')}</span></button>`).join('')}</div>` : '<span class="mut">Nichts gefunden</span>';
          $$('#treffer .chip', f).forEach(b => b.onclick = ev => {
            ev.preventDefault(); const x = r[b.dataset.i];
            $('[name=name]', f).value = x.name; $('[name=kursquelle]', f).value = 'yahoo:' + x.symbol;
            const basis = x.symbol.replace(/-EUR$|-USD$|\..*$/, '');
            $('[name=symbol]', f).value = basis.toUpperCase();
            const a = { CRYPTOCURRENCY: 'krypto', EQUITY: 'aktie', ETF: 'etf', MUTUALFUND: 'etf', FUTURE: 'edelmetall' }[x.typ]; if (a) art.value = a;
            $('[name=einheit]', f).value = a === 'krypto' ? basis.toUpperCase() : a === 'edelmetall' ? 'g' : 'Stk';
            if (a === 'edelmetall') $('[name=faktor]', f).value = '0,0321507466';
            if (a === 'krypto' && /-USD$/.test(x.symbol)) toast('Tipp: Für Krypto das -EUR-Paar nehmen, wenn es eins gibt.');
            $$('#treffer .chip', f).forEach(c => c.classList.toggle('on', c === b));
          });
        } catch (e) { fehlerToast(e); }
      }, 350);
    };
  }
  dialog({ titel: manuell ? 'Konto, Immobilie oder Posten anlegen' : 'Wert hinzufügen', inhalt: f, breit: true, knoepfe: [{ text: 'Abbrechen' }, { text: 'Anlegen', art: 'gold', aktion: async () => {
    const d = formDaten(f); delete d._suche;
    if (d.faktor) d.faktor = eingabeZahl(d.faktor);
    if (manuell && !d.symbol) d.symbol = d.name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 16);
    const w = await api('/werte', { methode: 'POST', daten: d });
    toast(`${w.name} angelegt`, { art: 'ok' }); nachher(w);
  } }] });
}

/** Wertstand (Kontostand, Immobilienwert) setzen */
export function wertstandDialog(w, nachher = () => {}) {
  const f = h(`<div class="felder">
    <label class="feld">Datum<input type="date" name="datum" value="${heuteIso()}"></label>
    <label class="feld">${w.art === 'schuld' ? 'Offene Schuld' : w.art === 'immobilie' ? 'Geschätzter Wert' : 'Stand'} in EUR<input name="betrag" inputmode="decimal" placeholder="0"></label>
    <label class="feld ganz">Notiz<input name="notiz" placeholder="optional, z. B. Gutachten, Kontoauszug"></label></div>`);
  dialog({ titel: `${w.name}: neuer Stand`, inhalt: f, knoepfe: [{ text: 'Abbrechen' }, { text: 'Speichern', art: 'gold', aktion: async () => {
    const d = formDaten(f); const b = eingabeZahl(d.betrag); if (b == null) throw new Error('Bitte einen Betrag eingeben.');
    await api(`/werte/${w.id}/staende`, { methode: 'POST', daten: { datum: d.datum, betrag: b, notiz: d.notiz } }); toast('Gespeichert', { art: 'ok' }); nachher();
  } }] });
}

export function buchungZeile(b, { mitWert = true } = {}) {
  const st = b.warnungen?.length && b.geprueft !== 'ok' ? '<span class="pill dup">⚠ Doppelung?</span>' : b.geprueft === 'trotz-warnung' ? '<span class="pill grau">bestätigt</span>' : '<span class="pill ok">erfasst</span>';
  const vz = { kauf: '+', eingang: '+', verkauf: '−', abgang: '−', gebuehr: '−', transfer: '⇄ ' }[b.typ] || '';
  return `<tr class="klick ${b.warnungen?.length && b.geprueft !== 'ok' ? 'dup' : ''}" data-id="${b.id}">
    <td>${zeit(b.zeitpunkt)}</td>${mitWert ? `<td>${esc(b.wname)}</td>` : ''}<td>${TYP_KURZ[b.typ] || b.typ}</td><td>${esc(b.ort)}</td>
    <td class="r ${vz === '+' ? 'up' : vz === '−' ? 'down' : ''}">${vz}${zahl(b.menge)} ${esc(b.einheit)}</td>
    <td class="r">${b.betrag != null ? eur(b.betrag, 2) : '–'}</td><td class="r hide-m mut">${b.preis != null ? eur(b.preis, 2) : ''}</td>
    <td>${st}${b.beleg ? ` <a href="/belege/${esc(b.beleg)}" target="_blank" title="Beleg" onclick="event.stopPropagation()">📎</a>` : ''}</td></tr>`;
}
