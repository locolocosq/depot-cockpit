import { api, h, $, $$, eur, eurVz, pct, zahl, kurs, klasse, esc, datum, dialog, toast, eingabeZahl, formDaten, bestaetigen, fehlerToast } from '../basis.js';
import { linie } from '../charts.js';
import { buchungDialog, buchungZeile, wertDialog } from '../dialoge.js';
import { laden } from '../app.js';

let bereich = '1J';

export async function zeigen(main, [symbol]) {
  const u = await api('/uebersicht');
  const markt = u.positionen.filter(p => !p.manuell).sort((a, b) => (b.wert || 0) - (a.wert || 0) || a.name.localeCompare(b.name));
  if (!markt.length) { main.innerHTML = '<div class="leer-gross"><h2>Noch keine Werte</h2></div>'; return; }
  const sel = markt.find(p => p.symbol === symbol) || markt[0];

  main.append(h(`<div class="kopf"><div><div class="eyebrow">Live-Kurse</div><h1>Kurse</h1></div>
    <div class="aktionen"><button class="btn" id="aktual">Kurse jetzt holen</button><button class="btn gold" id="neuWert">+ Wert hinzufügen</button></div></div>`));
  const lay = h(`<div class="kurs-layout"><div class="card" style="padding:10px"><div id="wl"></div></div><div id="detail" style="min-width:0;display:flex;flex-direction:column;gap:18px"></div></div>`);
  main.append(lay);
  $('#wl', lay).innerHTML = markt.map(p => `<a class="wl ${p.symbol === sel.symbol ? 'on' : ''}" href="#/kurse/${esc(p.symbol)}" style="text-decoration:none;color:inherit">
    <span><b style="font-weight:600">${esc(p.name)}</b> <small>${esc(p.symbol)}</small></span><span class="r">${kurs(p.kurs)}${p.einheit === 'g' ? '/g' : ''}</span>
    <small>${p.menge ? `${zahl(p.menge, 6)} ${esc(p.einheit)} · ${eur(p.wert, 0)}` : 'kein Bestand'}</small><span class="r ${klasse(p.heuteProzent)}" style="font-size:12.5px">${pct(p.heuteProzent)}</span></a>`).join('');
  $('#aktual', main).onclick = async e => { e.target.disabled = true; e.target.textContent = 'Hole Kurse …'; try { const s = await api('/kurse/aktualisieren', { methode: 'POST' }); toast(s.kursFehler?.length ? 'Teilweise Fehler: ' + s.kursFehler.join(', ') : 'Kurse aktualisiert', { art: s.kursFehler?.length ? 'fehler' : 'ok' }); laden(); } catch (er) { fehlerToast(er); } };
  $('#neuWert', main).onclick = () => wertDialog({ nachher: w => location.hash = '#/kurse/' + w.symbol });

  const p = sel;
  const d = $('#detail', lay);
  d.append(h(`<section class="card">
    <div style="display:flex;align-items:baseline;gap:14px;flex-wrap:wrap">
      <h1 style="margin:0">${esc(p.name)}</h1><span class="big" style="font-size:34px;margin:0">${kurs(p.kurs)}${p.einheit === 'g' ? '<span style="font-size:18px"> je g</span>' : ''}</span>
      <span id="bereichDiff" class="${klasse(p.heuteProzent)}">${pct(p.heuteProzent)} heute</span>
      <div class="tabs" id="tabs" style="margin-left:auto">${['1T', '1W', '1M', '6M', '1J', '3J', '5J', 'Max'].map(k => `<button data-k="${k}" class="${k === bereich ? 'on' : ''}">${k}</button>`).join('')}</div>
    </div>
    <div class="hinweis" style="margin:6px 0 10px">${esc(p.kursquelle || '')} · ${p.kursZeit ? 'Stand ' + p.kursZeit.slice(11, 16) + ' Uhr' : 'noch kein Kurs'}${p.einheit === 'g' ? ` · je Unze ${kurs(p.kurs * 31.1034768)} · je kg ${eur(p.kurs * 1000, 0)}` : ''} · grüne/rote Punkte = deine Käufe/Verkäufe</div>
    <div id="chart"></div>
    <div class="stats">
      <div><small>Bestand</small><b>${zahl(p.menge, 8)} ${esc(p.einheit)}</b></div>
      <div><small>Wert</small><b>${eur(p.wert, 2)}</b></div>
      <div><small>Ø Kaufpreis</small><b>${p.kaufpreisDurchschnitt ? kurs(p.kaufpreisDurchschnitt) : '–'}</b></div>
      <div><small>Gewinn offen</small><b class="${klasse(p.gewinn)}">${eurVz(p.gewinn, 0)} <small style="display:inline">${pct(p.gewinnProzent)}</small></b></div>
      <div><small>Einstand</small><b>${eur(p.einstand, 0)}</b></div>
      <div><small>Realisiert gesamt</small><b class="${klasse(p.realisiert)}">${eurVz(p.realisiert, 0)}</b></div>
      <div><small>Heute</small><b class="${klasse(p.heuteDiff)}">${eurVz(p.heuteDiff, 2)}</b></div>
      <div><small>${p.steuerfreiJetzt != null ? 'Steuerfrei verkaufbar' : 'Steuer'}</small><b>${p.steuerfreiJetzt != null ? `${zahl(p.steuerfreiJetzt, 6)} ${esc(p.einheit)}` : 'Abgeltungsteuer'}</b>${p.steuerfreiNaechstes ? `<small>+${zahl(p.steuerfreiNaechstes.menge, 6)} ab ${datum(p.steuerfreiNaechstes.ab)}</small>` : ''}</div>
    </div>
    <div class="aktionen" style="margin-top:16px"><button class="btn gold" id="kaufen">+ Buchung</button><button class="btn" id="wecker">Kurs-Wecker</button><button class="btn" id="bearbeiten">Wert bearbeiten</button></div>
  </section>`));

  const zeichne = async () => {
    const c = await api(`/chart/${encodeURIComponent(p.symbol)}?bereich=${bereich}`);
    const pk = c.punkte;
    if (pk.length > 1) { const diff = (pk[pk.length - 1].wert / pk[0].wert - 1) * 100; $('#bereichDiff', d).textContent = `${pct(diff)} in ${bereich === '1T' ? 'heute' : bereich}`; $('#bereichDiff', d).className = klasse(diff); }
    const marker = (c.kaeufe || []).map(k => ({ t: new Date(k.zeitpunkt.slice(0, 10) + 'T12:00').getTime(), wert: k.preis, art: k.typ, titel: `${k.typ === 'kauf' ? 'Kauf' : 'Verkauf'} ${zahl(k.menge)} @ ${kurs(k.preis)} (${k.ort})` }));
    linie($('#chart', d), pk, { farbe: pk.length > 1 && pk[pk.length - 1].wert < pk[0].wert ? 'var(--down)' : 'var(--gold)', marker, hoehe: 300, vergleichStart: true, format: v => kurs(v) });
  };
  $('#tabs', d).onclick = e => { const b = e.target.closest('button'); if (!b) return; bereich = b.dataset.k; $$('#tabs button', d).forEach(x => x.classList.toggle('on', x === b)); zeichne(); };
  zeichne();
  $('#kaufen', d).onclick = () => buchungDialog({ wert: p.symbol }, laden);
  $('#wecker', d).onclick = () => weckerDialog(p);
  $('#bearbeiten', d).onclick = () => bearbeiten(p);

  // Lose & Buchungen & Wecker
  const [lose, bs, wk] = await Promise.all([api(`/lose/${encodeURIComponent(p.symbol)}`), api(`/buchungen?wert=${encodeURIComponent(p.symbol)}&limit=200`), api('/wecker')]);
  const steuerRel = p.art === 'krypto' || p.art === 'edelmetall';
  d.append(h(`<section class="card"><h3>Offene Käufe (FIFO) <span class="norm mut">${lose.offen.length} Lose</span></h3>
    <div class="scroll"><table><thead><tr><th>Kauf</th><th>Ort</th><th class="r">Menge</th><th class="r">Kaufpreis</th><th class="r">Wert jetzt</th><th class="r">Gewinn</th>${steuerRel ? '<th>Steuerfrei ab</th>' : ''}</tr></thead><tbody>
    ${lose.offen.map(l => { const w = p.kurs != null ? l.menge * p.kurs : null, g = w != null ? w - l.menge * l.kostenJe : null; const frei = l.steuerfreiAb <= new Date().toISOString().slice(0, 10);
      return `<tr><td>${datum(l.zeit)}</td><td>${esc(l.ort)}</td><td class="r">${zahl(l.menge, 8)}</td><td class="r">${kurs(l.kostenJe)}</td><td class="r">${eur(w, 2)}</td><td class="r ${klasse(g)}">${eurVz(g, 0)}</td>${steuerRel ? `<td>${frei ? '<span class="pill ok">steuerfrei</span>' : `<span class="pill grau">${datum(l.steuerfreiAb)}</span>`}</td>` : ''}</tr>`; }).join('') || '<tr><td colspan="7" class="leer">Kein offener Bestand</td></tr>'}
    </tbody></table></div>
    ${lose.verkaeufe.length ? `<h3 style="margin-top:22px">Verkäufe</h3><div class="scroll"><table><thead><tr><th>Datum</th><th class="r">Menge</th><th class="r">Erlös</th><th class="r">Einstand</th><th class="r">Gewinn</th>${steuerRel ? '<th class="r">davon steuerfrei</th>' : ''}</tr></thead><tbody>${lose.verkaeufe.map(v => `<tr><td>${datum(v.zeit)}</td><td class="r">${zahl(v.menge, 8)}</td><td class="r">${eur(v.erloes, 2)}</td><td class="r">${eur(v.kosten, 2)}</td><td class="r ${klasse(v.gewinn)}">${eurVz(v.gewinn, 2)}</td>${steuerRel ? `<td class="r">${zahl(v.steuerfreiMenge, 8)}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : ''}
  </section>`));
  const meine = wk.filter(w => w.symbol === p.symbol);
  if (meine.length) d.append(h(`<section class="card"><h3>Kurs-Wecker</h3>${meine.map(w => `<div class="zeile"><div class="haupt">${w.richtung === 'ueber' ? 'steigt über' : 'fällt unter'} <b>${kurs(w.preis)}</b><small>${w.aktiv ? 'aktiv' : 'ausgelöst ' + (w.ausgeloest || '')}</small></div><button class="btn text" data-del="${w.id}">Entfernen</button></div>`).join('')}</section>`));
  $$('[data-del]', d).forEach(b => b.onclick = async () => { await api('/wecker/' + b.dataset.del, { methode: 'DELETE' }); laden(); });
  d.append(h(`<section class="card"><h3>Buchungen <span class="norm mut">${bs.gesamt}</span></h3><div class="scroll"><table id="tx"><thead><tr><th>Zeit</th><th>Art</th><th>Ort</th><th class="r">Menge</th><th class="r">Betrag</th><th class="r hide-m">Preis</th><th>Status</th></tr></thead><tbody>${bs.zeilen.map(b => buchungZeile(b, { mitWert: false })).join('') || '<tr><td colspan="7" class="leer">Keine Buchungen</td></tr>'}</tbody></table></div></section>`));
  $$('#tx tr[data-id]', d).forEach(tr => tr.onclick = () => buchungDialog(bs.zeilen.find(x => x.id == tr.dataset.id), laden));
}

function weckerDialog(p) {
  const f = h(`<div class="felder"><label class="feld">Wenn der Kurs<select name="richtung"><option value="ueber">steigt über</option><option value="unter">fällt unter</option></select></label>
    <label class="feld">Preis je ${esc(p.einheit)} (EUR)<input name="preis" inputmode="decimal" value="${p.kurs ? String(Math.round(p.kurs * 100) / 100).replace('.', ',') : ''}"></label>
    <p class="hinweis ganz">Du bekommst eine Meldung im Cockpit – und per ntfy aufs Handy, wenn das in den Einstellungen eingerichtet ist.</p></div>`);
  dialog({ titel: `Kurs-Wecker: ${p.name}`, inhalt: f, knoepfe: [{ text: 'Abbrechen' }, { text: 'Wecker stellen', art: 'gold', aktion: async () => { const d = formDaten(f); await api('/wecker', { methode: 'POST', daten: { wert: p.symbol, richtung: d.richtung, preis: eingabeZahl(d.preis) } }); toast('Wecker gestellt', { art: 'ok' }); laden(); } }] });
}

function bearbeiten(p) {
  const f = h(`<div class="felder"><label class="feld">Name<input name="name" value="${esc(p.name)}"></label>
    <label class="feld">Farbe<input type="color" name="farbe" value="${esc(p.farbe || '#D6B36A')}" style="height:42px"></label>
    <label class="feld">Kursquelle<input name="kursquelle" value="${esc(p.kursquelle || '')}"></label>
    <label class="feld">Umrechnungsfaktor<input name="faktor" value="${String(p.faktor).replace('.', ',')}"></label>
    <label class="feld">Zakat<select name="zakat">${[['voll', 'zählt voll'], ['frei', 'zakatfrei'], ['handel', 'Handelsware'], ['ertrag', 'nur Erträge']].map(([k, v]) => `<option value="${k}" ${p.zakat === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="check" style="align-self:end"><input type="checkbox" name="aktiv" ${p.aktiv ? 'checked' : ''}> in Listen anzeigen</label>
    <label class="feld ganz">Notiz<input name="notiz" value="${esc(p.notiz || '')}"></label></div>`);
  dialog({ titel: `${p.name} bearbeiten`, inhalt: f, knoepfe: [
    { text: 'Löschen', art: 'gefahr', aktion: async () => { if (!await bestaetigen('Wert löschen?', `${p.name} wird gelöscht. Das geht nur, wenn es keine Buchungen mehr gibt.`)) return false; await api('/werte/' + p.id, { methode: 'DELETE' }); location.hash = '#/kurse'; } },
    { text: 'Abbrechen' }, { text: 'Speichern', art: 'gold', aktion: async () => { const d = formDaten(f); d.aktiv = d.aktiv ? 1 : 0; d.faktor = eingabeZahl(d.faktor); await api('/werte/' + p.id, { methode: 'PUT', daten: d }); toast('Gespeichert', { art: 'ok' }); laden(); } }] });
}
