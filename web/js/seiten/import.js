import { api, h, $, $$, esc, eur, zahl, zeit, toast, bestaetigen, datum } from '../basis.js';
import { laden } from '../app.js';

const FELDER = {
  zeitpunkt: ['date(utc)', 'utc_time', 'datum', 'date', 'timestamp', 'zeitpunkt', 'zeit', 'created', 'time'],
  uhrzeit: ['time', 'uhrzeit'],
  typ: ['type', 'side', 'operation', 'transaktionstyp', 'typ', 'art', 'transaction type'],
  wert: ['currency', 'coin', 'asset', 'pair', 'symbol', 'kryptowährung', 'währung', 'market', 'instrument'],
  menge: ['amount', 'executed', 'menge', 'quantity', 'anzahl', 'change', 'stück', 'volume'],
  betrag: ['received / paid amount', 'total', 'betrag', 'gesamt', 'value', 'eur', 'summe', 'quote amount'],
  preis: ['quote price', 'price', 'preis', 'kurs', 'rate'],
  gebuehr: ['fee amount', 'fee', 'gebühr', 'gebuehr', 'kosten'],
  extern_id: ['transaction id', 'transaktions-id', 'order id', 'trade id', 'txid', 'id', 'referenz'],
  notiz: ['remark', 'notiz', 'note', 'beschreibung'],
};
const NAMEN = { zeitpunkt: 'Datum / Zeitpunkt', uhrzeit: 'Uhrzeit (falls extra)', typ: 'Art (Kauf/Verkauf)', wert: 'Wert (Coin/Asset)', menge: 'Menge', betrag: 'Betrag EUR', preis: 'Preis je Einheit', gebuehr: 'Gebühr EUR', extern_id: 'Buchungs-ID', notiz: 'Notiz' };
const TYP_RATEN = [[/buy|kauf|bought|purchase|einkauf/i, 'kauf'], [/sell|verkauf|sold/i, 'verkauf'], [/stak|reward|bonus|airdrop|interest|eingang|deposit|einzahlung|einlieferung/i, 'eingang'], [/withdraw|auszahlung|send|abgang/i, 'transfer'], [/fee|gebühr/i, 'gebuehr']];

function csvLesen(text) {
  text = text.replace(/^﻿/, '');
  const erste = text.split(/\r?\n/)[0];
  const trenner = [';', ',', '\t'].map(t => [t, erste.split(t).length]).sort((a, b) => b[1] - a[1])[0][0];
  const zeilen = []; let z = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === trenner) { z.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; z.push(f); f = ''; if (z.some(x => x.trim())) zeilen.push(z); z = []; }
    else f += c;
  }
  z.push(f); if (z.some(x => x.trim())) zeilen.push(z);
  return { kopf: zeilen[0].map(s => s.trim()), daten: zeilen.slice(1) };
}

export async function zeigen(main) {
  const [werte, pakete] = await Promise.all([api('/werte'), api('/pakete')]);
  const markt = werte.filter(w => !['konto', 'immobilie', 'sonstiges', 'schuld'].includes(w.art));
  main.append(h(`<div class="kopf"><div><div class="eyebrow">Listen einlesen – ohne Doppelungen</div><h1>Import</h1></div></div>`));
  main.append(h(`<div class="box-hinweis" style="margin-bottom:18px"><b>Am einfachsten:</b> Schick Claude die Datei, den Screenshot oder die Rechnung. Claude liest jede Zeile, prüft über die Cockpit-Schnittstelle (MCP), was schon drin ist, und trägt nur Neues ein. Hier kannst du CSV-Dateien auch selbst einlesen – mit denselben Prüfungen.</div>`));
  const karte = h(`<section class="card" style="margin-bottom:18px"><h3>CSV-Datei einlesen</h3>
    <div class="felder" style="margin-bottom:14px"><label class="feld">Woher kommt die Liste?<input id="ort" list="orteL" placeholder="Bitvavo, Binance, Bison …"><datalist id="orteL"><option>Bitvavo</option><option>Binance</option><option>Bison</option><option>Trade Republic</option><option>Scalable Capital</option></datalist></label></div>
    <div class="drop" id="drop"><b>CSV hierher ziehen</b>oder klicken zum Auswählen<input type="file" accept=".csv,.txt,text/csv" hidden></div>
    <div id="schritt2"></div></section>`);
  main.append(karte);
  const inp = $('input[type=file]', karte), drop = $('#drop', karte);
  drop.onclick = () => inp.click();
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('ueber'); };
  drop.ondragleave = () => drop.classList.remove('ueber');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('ueber'); if (e.dataTransfer.files[0]) datei(e.dataTransfer.files[0]); };
  inp.onchange = () => inp.files[0] && datei(inp.files[0]);

  async function datei(f) {
    const { kopf, daten } = csvLesen(await f.text());
    if (!daten.length) return toast('Die Datei enthält keine Zeilen', { art: 'fehler' });
    const ort = $('#ort', karte).value || (/bitvavo/i.test(f.name) ? 'Bitvavo' : /binance/i.test(f.name) ? 'Binance' : /bison/i.test(f.name) ? 'Bison' : '');
    $('#ort', karte).value = ort;
    const zuord = {}, klein = kopf.map(k => k.toLowerCase());
    const benutzt = new Set(klein.map((k, j) => /zone|timezone/.test(k) ? j : -1).filter(j => j >= 0));
    for (const genau of [true, false]) for (const [feld, stichworte] of Object.entries(FELDER)) {
      if (zuord[feld] != null) continue;
      for (const s of stichworte) {
        const i = klein.findIndex((k, j) => !benutzt.has(j) && (genau ? k === s : s.length > 3 && k.includes(s)));
        if (i >= 0) { zuord[feld] = i; benutzt.add(i); break; }
      }
    }
    if (zuord.uhrzeit != null && zuord.zeitpunkt == null) { zuord.zeitpunkt = zuord.uhrzeit; delete zuord.uhrzeit; }
    const s2 = $('#schritt2', karte);
    const auswahl = feld => `<label class="feld">${NAMEN[feld]}<select data-feld="${feld}"><option value="">– nicht vorhanden –</option>${kopf.map((k, i) => `<option value="${i}" ${zuord[feld] === i ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>`;
    s2.innerHTML = `<h3 style="margin-top:22px">Spalten zuordnen <span class="norm mut">${esc(f.name)} · ${daten.length} Zeilen</span></h3>
      <div class="zuordnung">${Object.keys(NAMEN).map(auswahl).join('')}</div>
      <div class="felder" style="margin-top:14px"><label class="feld">Fester Wert, wenn keine Wert-Spalte<select id="festWert"><option value="">–</option>${markt.map(w => `<option value="${esc(w.symbol)}">${esc(w.name)}</option>`).join('')}</select></label>
      <label class="feld">Zeitangaben in der Datei sind<select id="tz"><option value="lokal">deutsche Ortszeit</option><option value="utc">UTC (wird umgerechnet)</option></select></label></div>
      <div id="werteMap"></div><div id="typMap"></div>
      <div class="aktionen" style="margin-top:16px"><button class="btn gold" id="pruefen">Prüfen</button></div><div id="ergebnis"></div>`;
    if (/utc/i.test(kopf.join(' ') + ' ' + (daten[0] || []).join(' '))) $('#tz', s2).value = 'utc';
    const spalte = feld => { const v = $(`[data-feld=${feld}]`, s2).value; return v === '' ? null : Number(v); };
    const distinct = i => [...new Set(daten.map(z => (z[i] || '').trim()).filter(Boolean))];
    const werteMap = {}, typMap = {};
    const zeichneMaps = () => {
      const wi = spalte('wert'), ti = spalte('typ');
      $('#werteMap', s2).innerHTML = wi == null ? '' : `<h3 style="margin-top:18px">Werte zuordnen</h3><div class="zuordnung">${distinct(wi).map(v => {
        const basis = v.toUpperCase().replace(/[-_/ ]?(EUR|USDT|USDC|USD)$/, '');
        const tipp = markt.find(w => w.symbol === basis || w.name.toUpperCase() === basis || w.kursquelle?.toUpperCase() === 'YAHOO:' + v.toUpperCase());
        if (!(v in werteMap)) werteMap[v] = tipp?.symbol || '';
        return `<label class="feld">${esc(v)}<select data-wm="${esc(v)}"><option value="">ignorieren</option>${markt.map(w => `<option value="${esc(w.symbol)}" ${werteMap[v] === w.symbol ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>`;
      }).join('')}</div><p class="hinweis" style="margin-top:6px">Fehlt ein Wert? Unter Kurse → „+ Wert hinzufügen“ anlegen, dann die Datei erneut wählen.</p>`;
      $('#typMap', s2).innerHTML = ti == null ? '' : `<h3 style="margin-top:18px">Arten zuordnen</h3><div class="zuordnung">${distinct(ti).map(v => {
        if (!(v in typMap)) typMap[v] = (TYP_RATEN.find(([re]) => re.test(v)) || [])[1] || '';
        return `<label class="feld">${esc(v)}<select data-tm="${esc(v)}"><option value="">ignorieren</option>${[['kauf', 'Kauf'], ['verkauf', 'Verkauf'], ['eingang', 'Eingang'], ['abgang', 'Abgang'], ['gebuehr', 'Gebühr'], ['transfer', 'Umbuchung']].map(([k, n]) => `<option value="${k}" ${typMap[v] === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
      }).join('')}</div><p class="hinweis" style="margin-top:6px">Auszahlungen auf deine eigene Wallet sind „Umbuchung“ (Bestand bleibt). Nur wenn das Geld wirklich weg ist: „Abgang“.</p>`;
      $$('[data-wm]', s2).forEach(s => s.onchange = () => werteMap[s.dataset.wm] = s.value);
      $$('[data-tm]', s2).forEach(s => s.onchange = () => typMap[s.dataset.tm] = s.value);
    };
    $$('[data-feld]', s2).forEach(s => s.onchange = zeichneMaps);
    zeichneMaps();

    const bauen = () => {
      const g = f2 => spalte(f2), ort2 = $('#ort', karte).value.trim();
      if (!ort2) throw new Error('Bitte oben angeben, woher die Liste kommt.');
      if (g('zeitpunkt') == null || g('menge') == null) throw new Error('Datum und Menge müssen zugeordnet sein.');
      const liste = [], quelle = [];
      daten.forEach((z, i) => {
        const wv = g('wert') != null ? werteMap[(z[g('wert')] || '').trim()] : $('#festWert', s2).value;
        const tv = g('typ') != null ? typMap[(z[g('typ')] || '').trim()] : 'kauf';
        if (!wv || !tv) return;
        let zp = (z[g('zeitpunkt')] || '').trim();
        if (g('uhrzeit') != null) zp += ' ' + (z[g('uhrzeit')] || '').trim();
        if ($('#tz', s2).value === 'utc' && !/[zZ]|[+-]\d\d:?\d\d$/.test(zp)) { const m = zp.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2}(:\d{2})?)/); if (m) zp = `${m[1]}T${m[2].padStart(5, '0')}Z`; }
        const val = f2 => g(f2) != null ? (z[g(f2)] || '').trim() : null;
        liste.push({ wert: wv, typ: tv, zeitpunkt: zp, menge: val('menge')?.replace(/^-/, ''), betrag: val('betrag')?.replace(/^-/, '') || null, preis: val('preis') || null, gebuehr: val('gebuehr')?.replace(/^-/, '') || null, ort: ort2, extern_id: val('extern_id') || null, notiz: val('notiz') || null });
        quelle.push(i);
      });
      return { liste, quelle };
    };
    $('#pruefen', s2).onclick = async () => {
      let b; try { b = bauen(); } catch (e) { return toast(e.message, { art: 'fehler' }); }
      if (!b.liste.length) return toast('Keine Zeile passt zur Zuordnung', { art: 'fehler' });
      const p = await api('/pruefen', { methode: 'POST', daten: { buchungen: b.liste } });
      const zs = p.zusammenfassung;
      const erg = $('#ergebnis', s2);
      erg.innerHTML = `<h3 style="margin-top:22px">Prüfung</h3>
        <div class="chips" style="margin-bottom:12px"><span class="pill neu">${zs.neu} neu</span><span class="pill vorhanden">${zs.vorhanden} schon vorhanden</span><span class="pill warnung">${zs.warnung} Warnungen</span><span class="pill fehler">${zs.fehler} Fehler</span></div>
        <div class="scroll" style="max-height:480px;overflow-y:auto"><table><thead><tr><th>Zeile</th><th>Status</th><th>Zeit</th><th>Wert</th><th>Art</th><th class="r">Menge</th><th class="r">Betrag</th><th>Hinweis</th></tr></thead><tbody>
        ${p.zeilen.map(z => `<tr class="${z.status === 'warnung' ? 'dup' : ''}"><td>${b.quelle[z.index] + 2}</td><td><span class="pill ${z.status}">${{ neu: 'neu', vorhanden: 'vorhanden', warnung: 'Warnung', fehler: 'Fehler' }[z.status]}</span>${z.status === 'warnung' ? `<br><label class="check" style="font-size:12px;margin-top:4px"><input type="checkbox" data-erl="${z.index}"> trotzdem</label>` : ''}</td>
          <td>${esc(zeit(z.buchung?.zeitpunkt))}</td><td>${esc(z.buchung?.wert || '')}</td><td>${esc(z.buchung?.typ || '')}</td><td class="r">${zahl(z.buchung?.menge)}</td><td class="r">${eur(z.buchung?.betrag, 2)}</td><td class="mut" style="white-space:normal;min-width:240px">${z.gruende.map(esc).join('<br>')}</td></tr>`).join('')}</tbody></table></div>
        <div class="aktionen" style="margin-top:14px"><button class="btn gold" id="los" ${zs.neu + zs.warnung ? '' : 'disabled'}>${zs.neu} neue Buchungen eintragen</button></div>`;
      const knopf = $('#los', erg);
      const zaehlen = () => { const n = zs.neu + $$('[data-erl]:checked', erg).length; knopf.textContent = `${n} neue Buchungen eintragen`; knopf.disabled = !n; };
      $$('[data-erl]', erg).forEach(c => c.onchange = zaehlen);
      knopf.onclick = async () => {
        const erlauben = $$('[data-erl]:checked', erg).map(c => +c.dataset.erl);
        const r = await api('/import', { methode: 'POST', daten: { buchungen: b.liste, quelle: 'csv', ort: $('#ort', karte).value, datei: f.name, erlauben } });
        toast(`${r.eingetragen} Buchungen eingetragen · ${r.uebersprungen.vorhanden} waren schon da`, { art: 'ok', dauer: 7000 });
        laden();
      };
    };
  }

  main.append(h(`<section class="card"><h3>Bisherige Importe</h3>${pakete.length ? `<div class="scroll"><table><thead><tr><th>#</th><th>Wann</th><th>Quelle</th><th>Ort</th><th>Datei</th><th class="r">Buchungen</th><th></th></tr></thead><tbody>
    ${pakete.map(p => `<tr><td>${p.id}</td><td>${zeit(p.erstellt.replace(' ', 'T'))}</td><td>${{ mcp: 'Claude (MCP)', csv: 'CSV', hand: 'von Hand' }[p.quelle] || esc(p.quelle)}</td><td>${esc(p.ort || '')}</td><td class="mut">${esc(p.datei || p.notiz || '')}</td><td class="r">${p.anzahl}</td>
      <td class="r">${p.rueckgaengig ? `<span class="pill grau">rückgängig ${datum(p.rueckgaengig)}</span>` : `<button class="btn klein" data-rg="${p.id}">Rückgängig</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="leer">Noch keine Importe</div>'}</section>`));
  $$('[data-rg]', main).forEach(b => b.onclick = async () => {
    const p = pakete.find(x => x.id == b.dataset.rg);
    if (!await bestaetigen('Import rückgängig machen?', `Alle ${p.anzahl} Buchungen aus Import #${p.id} werden gelöscht.`, { knopf: 'Rückgängig machen' })) return;
    const r = await api(`/pakete/${p.id}/rueckgaengig`, { methode: 'POST' }); toast(`${r.geloescht} Buchungen entfernt`, { art: 'ok' }); laden();
  });
}
