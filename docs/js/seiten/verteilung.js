import { api, h, $, $$, eur, esc, eingabeZahl, toast } from '../basis.js';
import { ring, FARBEN } from '../charts.js';
import { ARTEN } from '../dialoge.js';

const ART_FARBE = { krypto: '#D6B36A', edelmetall: '#F1D9A0', aktie: '#C9796B', etf: '#9C8CD9', konto: '#8FA7C9', immobilie: '#7FB9A6', sonstiges: '#C7C9CE', schuld: '#E26B6B' };

export async function zeigen(main) {
  const [v, e] = await Promise.all([api('/verteilung'), api('/einstellungen')]);
  const ziele = e.ziele || {};
  const g = v.gesamt || 1;
  const anteil = x => (x / g * 100).toFixed(1).replace('.', ',') + ' %';
  main.append(h(`<div class="kopf"><div><div class="eyebrow">Wie ist mein Vermögen aufgeteilt?</div><h1>Verteilung</h1></div><div class="big" style="font-size:34px">${eur(v.gesamt, 0)}</div></div>`));
  const grid = h('<div class="grid"></div>'); main.append(grid);
  const karte = (titel, teile) => h(`<section class="card c4"><h3>${titel}</h3><div class="ringwrap" style="flex-direction:column;align-items:stretch">${ring(teile, { mitte: '' })}
    <div class="legend">${teile.map(t => `<div><i style="background:${t.farbe}"></i><em>${esc(t.name)}</em><span>${eur(t.wert, 0)} · ${anteil(t.wert)}</span></div>`).join('')}</div></div></section>`);
  grid.append(karte('Nach Wert', v.werte.map((w, i) => ({ name: w.name, wert: w.wert, farbe: w.farbe || FARBEN[i % FARBEN.length] }))));
  grid.append(karte('Nach Art', Object.entries(v.nachArt).sort((a, b) => b[1] - a[1]).map(([k, w]) => ({ name: ARTEN[k] || k, wert: w, farbe: ART_FARBE[k] }))));
  grid.append(karte('Nach Ort', Object.entries(v.nachOrt).sort((a, b) => b[1] - a[1]).map(([k, w], i) => ({ name: k, wert: w, farbe: FARBEN[(i + 3) % FARBEN.length] }))));
  for (const c of $$('.ring', grid)) c.style.margin = '0 auto 14px';

  // Zielaufteilung
  const arten = Object.keys(ARTEN).filter(k => k !== 'schuld');
  const z = h(`<section class="card c12"><h3>Ziel-Aufteilung <span class="norm mut">Wie weit liegst du von deinem Wunsch entfernt?</span></h3>
    <label class="check" style="margin-bottom:14px"><input type="checkbox" id="ohneImmo" ${ziele._ohneImmo !== false ? 'checked' : ''}> Immobilien nicht mitrechnen</label>
    <div class="scroll"><table><thead><tr><th>Art</th><th class="r">Ist</th><th class="r">Ist %</th><th class="r">Ziel %</th><th class="r">Abweichung</th><th>Um auf Ziel zu kommen</th></tr></thead><tbody id="zt"></tbody></table></div>
    <div class="aktionen" style="margin-top:14px"><button class="btn gold" id="zs">Ziele speichern</button><span class="hinweis" id="zsum"></span></div></section>`);
  grid.append(z);
  const rechnen = () => {
    const ohne = $('#ohneImmo', z).checked;
    const basis = Object.entries(v.nachArt).filter(([k]) => !(ohne && k === 'immobilie') && k !== 'schuld').reduce((s, [, w]) => s + w, 0) || 1;
    let summeZiel = 0;
    $('#zt', z).innerHTML = arten.filter(k => !(ohne && k === 'immobilie')).map(k => {
      const ist = v.nachArt[k] || 0, istP = ist / basis * 100, ziel = ziele[k] ?? null; summeZiel += ziel || 0;
      const soll = ziel != null ? basis * ziel / 100 : null, diff = soll != null ? soll - ist : null;
      return `<tr><td><span class="tagchip" style="color:${ART_FARBE[k]};border-color:${ART_FARBE[k]}55">${ARTEN[k]}</span></td><td class="r">${eur(ist, 0)}</td><td class="r">${istP.toFixed(1).replace('.', ',')} %</td>
        <td class="r"><input data-z="${k}" value="${ziel != null ? String(ziel).replace('.', ',') : ''}" placeholder="–" style="width:80px;text-align:right;padding:5px 8px"></td>
        <td class="r ${diff == null ? '' : Math.abs(diff) / basis < 0.02 ? 'up' : 'warn'}">${ziel != null ? (istP - ziel > 0 ? '+' : '') + (istP - ziel).toFixed(1).replace('.', ',') + ' Pkt.' : '–'}</td>
        <td class="mut">${diff == null ? '' : Math.abs(diff) < basis * 0.005 ? 'passt' : diff > 0 ? `${eur(diff, 0)} dazukaufen` : `${eur(-diff, 0)} zu viel`}</td></tr>`;
    }).join('');
    $('#zsum', z).textContent = summeZiel ? `Summe der Ziele: ${summeZiel.toLocaleString('de-DE')} %${Math.abs(summeZiel - 100) > 0.01 ? ' – sollte 100 % ergeben' : ''}` : '';
    $$('[data-z]', z).forEach(i => i.onchange = () => { const x = eingabeZahl(i.value); if (x == null) delete ziele[i.dataset.z]; else ziele[i.dataset.z] = x; rechnen(); });
  };
  $('#ohneImmo', z).onchange = e2 => { ziele._ohneImmo = e2.target.checked; rechnen(); };
  $('#zs', z).onclick = async () => { await api('/einstellungen', { methode: 'PUT', daten: { ziele } }); toast('Ziele gespeichert', { art: 'ok' }); };
  rechnen();
}
