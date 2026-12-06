import { api, h, $, $$, esc, eur } from '../basis.js';
import { buchungDialog, buchungZeile, TYP_KURZ } from '../dialoge.js';
import { laden } from '../app.js';

const filter = { wert: '', ort: '', typ: '', von: '', bis: '', suche: '', nurDup: false };

export async function zeigen(main) {
  const [werte, orte] = await Promise.all([api('/werte'), api('/orte')]);
  main.append(h(`<div class="kopf"><div><div class="eyebrow">Jeder Kauf einzeln</div><h1>Buchungen</h1></div>
    <div class="aktionen"><a class="btn" href="/api/export/buchungen.csv">CSV für Excel</a><a class="btn" href="#/import">Import</a><button class="btn gold" id="neu">+ Buchung</button></div></div>`));
  const leiste = h(`<div class="card" style="margin-bottom:18px;padding:16px"><div class="felder" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
    <label class="feld">Wert<select data-f="wert"><option value="">alle</option>${werte.filter(w => !['konto', 'immobilie', 'sonstiges', 'schuld'].includes(w.art)).map(w => `<option value="${esc(w.symbol)}">${esc(w.name)}</option>`).join('')}</select></label>
    <label class="feld">Ort<select data-f="ort"><option value="">alle</option>${orte.map(o => `<option>${esc(o.ort)}</option>`).join('')}</select></label>
    <label class="feld">Art<select data-f="typ"><option value="">alle</option>${Object.entries(TYP_KURZ).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <label class="feld">Von<input type="date" data-f="von"></label><label class="feld">Bis<input type="date" data-f="bis"></label>
    <label class="feld">Suche<input data-f="suche" placeholder="Notiz, ID, Ort …"></label>
  </div><label class="check" style="margin-top:12px"><input type="checkbox" data-f="nurDup"> nur mögliche Doppelungen zeigen</label></div>`);
  main.append(leiste);
  for (const f of $$('[data-f]', leiste)) { if (f.type === 'checkbox') f.checked = filter[f.dataset.f]; else f.value = filter[f.dataset.f]; }
  const karte = h(`<section class="card"><h3><span id="anzahl">…</span><span class="norm mut" id="summe"></span></h3><div class="scroll"><table><thead><tr><th>Zeit</th><th>Wert</th><th>Art</th><th>Ort</th><th class="r">Menge</th><th class="r">Betrag</th><th class="r hide-m">Preis</th><th>Status</th></tr></thead><tbody id="tb"></tbody></table></div>
    <div style="text-align:center;margin-top:14px"><button class="btn" id="mehr" hidden>Mehr laden</button></div></section>`);
  main.append(karte);
  let offset = 0, zeilen = [];
  const holen = async (neu = true) => {
    if (neu) { offset = 0; zeilen = []; }
    const q = new URLSearchParams(Object.entries(filter).filter(([k, v]) => v && k !== 'nurDup')); q.set('limit', filter.nurDup ? 5000 : 200); q.set('offset', offset);
    const r = await api('/buchungen?' + q);
    let neue = r.zeilen; if (filter.nurDup) neue = neue.filter(z => z.warnungen?.length && z.geprueft !== 'ok');
    zeilen = zeilen.concat(neue); offset += r.zeilen.length;
    $('#anzahl', karte).textContent = filter.nurDup ? `${zeilen.length} mögliche Doppelungen` : `${r.gesamt} Buchungen`;
    const kauf = zeilen.filter(z => z.typ === 'kauf').reduce((s, z) => s + (z.betrag || 0) + (z.gebuehr || 0), 0);
    const verk = zeilen.filter(z => z.typ === 'verkauf').reduce((s, z) => s + (z.betrag || 0) - (z.gebuehr || 0), 0);
    $('#summe', karte).textContent = zeilen.length ? `Käufe ${eur(kauf, 0)} · Verkäufe ${eur(verk, 0)} (angezeigt)` : '';
    $('#tb', karte).innerHTML = zeilen.map(z => buchungZeile(z)).join('') || '<tr><td colspan="8" class="leer">Keine Buchungen gefunden</td></tr>';
    $$('#tb tr[data-id]', karte).forEach(tr => tr.onclick = () => buchungDialog(zeilen.find(x => x.id == tr.dataset.id), laden));
    $('#mehr', karte).hidden = filter.nurDup || offset >= r.gesamt;
  };
  let t;
  leiste.addEventListener('input', e => { const f = e.target.closest('[data-f]'); if (!f) return; filter[f.dataset.f] = f.type === 'checkbox' ? f.checked : f.value; clearTimeout(t); t = setTimeout(holen, 250); });
  $('#mehr', karte).onclick = () => holen(false);
  $('#neu', main).onclick = () => buchungDialog({}, laden);
  holen();
}
