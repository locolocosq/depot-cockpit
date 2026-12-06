import { api, h, $, $$, esc, kurs, zeit } from '../basis.js';
import { laden, rahmen } from '../app.js';

let nurNeu = false;
export async function zeigen(main) {
  const [m, wk] = await Promise.all([api('/meldungen'), api('/wecker')]);
  main.append(h(`<div class="kopf"><div><div class="eyebrow">Was ist passiert?</div><h1>Meldungen</h1></div>
    <div class="aktionen"><a class="btn" href="#/einstellungen">ntfy &amp; Schwellen</a><button class="btn" id="alle">Alle gelesen</button></div></div>`));
  const grid = h('<div class="grid"></div>'); main.append(grid);
  const liste = m.filter(x => !nurNeu || !x.gelesen);
  const k = h(`<section class="card c8"><h3><div class="tabs"><button data-n="0" class="${nurNeu ? '' : 'on'}">Alle</button><button data-n="1" class="${nurNeu ? 'on' : ''}">Ungelesen (${m.filter(x => !x.gelesen).length})</button></div></h3>
    ${liste.map(x => `<div class="alert ${x.gelesen ? 'gelesen' : ''}" data-id="${x.id}"><i class="${esc(x.art)}"></i><div style="flex:1">${esc(x.titel)}<small>${esc(x.text || '')}</small><small>${zeit(x.zeit.replace(' ', 'T'))}</small></div>
      <div class="aktionen" style="align-self:center">${x.schluessel?.startsWith('dup-') ? '<a class="btn klein" href="#/buchungen">Prüfen</a>' : ''}${x.gelesen ? '' : '<button class="btn klein" data-g>Gelesen</button>'}<button class="btn text" data-d title="Löschen">×</button></div></div>`).join('') || '<div class="leer">Keine Meldungen</div>'}</section>`);
  grid.append(k);
  grid.append(h(`<section class="card c4"><h3>Kurs-Wecker</h3>${wk.map(w => `<div class="zeile"><div class="haupt">${esc(w.name)} ${w.richtung === 'ueber' ? 'über' : 'unter'} <b>${kurs(w.preis)}</b><small>${w.aktiv ? 'aktiv' : 'ausgelöst ' + esc(w.ausgeloest || '')}</small></div><button class="btn text" data-wd="${w.id}">×</button></div>`).join('') || '<div class="leer">Kein Wecker gestellt.<br>Unter Kurse → Wert → „Kurs-Wecker“.</div>'}
    <p class="hinweis" style="margin-top:14px">Das Cockpit meldet sich automatisch bei: starken Kursbewegungen, möglichen Doppelungen, ablaufender Haltefrist (steuerfrei nach 1 Jahr), Zakat-Stichtag (30/7/1 Tage vorher), neuem Vermögens-Hoch und Konten, die lange nicht aktualisiert wurden.</p></section>`));
  $$('.tabs button', k).forEach(b => b.onclick = () => { nurNeu = b.dataset.n === '1'; laden(); });
  $('#alle', main).onclick = async () => { await api('/meldungen/gelesen', { methode: 'POST', daten: {} }); laden(); };
  $$('[data-g]', k).forEach(b => b.onclick = async () => { await api('/meldungen/gelesen', { methode: 'POST', daten: { id: +b.closest('[data-id]').dataset.id } }); b.closest('.alert').classList.add('gelesen'); b.remove(); rahmen(); });
  $$('[data-d]', k).forEach(b => b.onclick = async () => { await api('/meldungen/' + b.closest('[data-id]').dataset.id, { methode: 'DELETE' }); b.closest('.alert').remove(); rahmen(); });
  $$('[data-wd]', main).forEach(b => b.onclick = async () => { await api('/wecker/' + b.dataset.wd, { methode: 'DELETE' }); laden(); });
}
