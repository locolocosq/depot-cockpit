import { api, h, $, $$, eur, eurVz, pct, zahl, kurs, klasse, esc, datum, zeit } from '../basis.js';
import { linie, ring, balken, spark, FARBEN } from '../charts.js';
import { buchungDialog, buchungZeile, belegHochladen } from '../dialoge.js';
import { laden } from '../app.js';

let bereich = '1J';
const farbe = (p, i) => p.farbe || FARBEN[i % FARBEN.length];

export async function zeigen(main) {
  const u = await api('/uebersicht');
  const pos = u.positionen;
  const mitWert = pos.filter(p => (p.wert || 0) !== 0).sort((a, b) => b.wert - a.wert);
  const leer = !pos.some(p => p.buchungen > 0 || p.manuell && p.wert);
  const markt = pos.filter(p => !p.manuell);
  const jahrDiff = u.vorJahr ? u.gesamt - u.vorJahr : null;

  main.append(h(`<div>
    <div class="ticker">${markt.filter(p => p.kurs != null).map(p => `<a href="#/kurse/${esc(p.symbol)}">${esc(p.name)}<b>${kurs(p.kurs)}${p.einheit === 'g' ? '/g' : ''}</b><span class="${klasse(p.heuteProzent)}">${pct(p.heuteProzent)}</span></a>`).join('')}</div>
    <div class="kopf">
      <div>
        <div class="eyebrow">Gesamtvermögen · ${datum(new Date().toISOString())}</div>
        <div class="big">${esc(eur(u.gesamt, 0).replace(/\s?€/, ''))} <span>€</span></div>
        <div class="delta"><span><span class="${klasse(u.heuteDiff)}">${eurVz(u.heuteDiff, 0)} (${pct(u.heuteProzent, 2)})</span> <span class="mut">heute</span></span>
        ${jahrDiff != null ? `<span><span class="${klasse(jahrDiff)}">${eurVz(jahrDiff, 0)}</span> <span class="mut">seit 1 Jahr</span></span>` : ''}
        <span class="mut" title="${esc(u.status.kursFehler?.join('\n') || '')}">Kurse ${u.status.letzteKurse ? new Date(u.status.letzteKurse).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '…'}${u.status.kursFehler?.length ? ' ⚠' : ''}</span></div>
      </div>
      <div class="aktionen"><button class="btn" id="beleg">Beleg hochladen</button><button class="btn gold" id="neu">+ Buchung</button></div>
    </div>
  </div>`));

  if (leer) {
    main.append(h(`<div class="card leer-gross"><h2>Willkommen im Depot-Cockpit</h2>
      <p>Noch ist nichts eingetragen. Schick Claude deine Exportlisten (Bitvavo, Binance, Bison …) oder Rechnungen – oder trag die erste Buchung selbst ein. Konten, Tagesgeld und Immobilien legst du unter „Konten &amp; Immobilien“ an.</p>
      <div class="aktionen" style="justify-content:center"><a class="btn" href="#/import">CSV importieren</a><a class="btn" href="#/vermoegen">Konto anlegen</a><button class="btn gold" id="neu2">Erste Buchung</button></div></div>`));
    $('#neu2', main).onclick = () => buchungDialog({}, laden);
  }

  main.append(h(`<div class="kpis">
    <div class="kpi"><small>Investiert (Marktwerte)</small><b>${eur(u.einstand, 0)}</b><small>Einstand der offenen Bestände</small></div>
    <div class="kpi"><small>Unrealisiert</small><b class="${klasse(u.unrealisiert)}">${eurVz(u.unrealisiert, 0)}</b><small>${u.einstand ? pct(u.unrealisiert / u.einstand * 100) : '–'}</small></div>
    <div class="kpi"><small>Realisiert ${new Date().getFullYear()}</small><b class="${klasse(u.realisiertJahr)}">${eurVz(u.realisiertJahr, 0)}</b><small>aus Verkäufen (FIFO)</small></div>
    <a class="kpi gold" href="#/zakat"><small>Zakat ${u.zakat?.erreicht ? 'fällig' : ''}</small><b>${u.zakat ? eur(u.zakat.offen, 0) : '–'}</b><small>${u.zakat?.tageBis != null ? `Stichtag in ${u.zakat.tageBis} Tagen` : u.zakat && !u.zakat.erreicht ? 'Nisab nicht erreicht' : 'Stichtag festlegen →'}</small></a>
  </div>`));

  const grid = h('<div class="grid"></div>'); main.append(grid);
  grid.append(h(`<section class="card c8"><h3>Vermögensverlauf <div class="tabs" id="tabs">${['1T', '1W', '1M', '6M', '1J', '3J', 'Max'].map(k => `<button data-k="${k}" class="${k === bereich ? 'on' : ''}">${k}</button>`).join('')}</div></h3>
    <div id="verlaufInfo" class="hinweis" style="margin:-6px 0 8px;min-height:19px"></div><div id="verlauf"></div></section>`));
  grid.append(h(`<section class="card c4"><h3>Verteilung <a class="norm" href="#/verteilung">Details →</a></h3>
    <div class="ringwrap">${ring(mitWert.filter(p => p.wert > 0).map((p, i) => ({ name: p.name, wert: p.wert, farbe: farbe(p, i) })))}
    <div class="legend">${mitWert.filter(p => p.wert > 0).slice(0, 9).map((p, i) => `<div><i style="background:${farbe(p, i)}"></i><em>${esc(p.name)}</em><span>${(p.wert / u.gesamt * 100).toFixed(1).replace('.', ',')} %</span></div>`).join('')}</div></div></section>`));

  // Positionen
  const zeilen = mitWert.concat(markt.filter(p => !p.wert && p.buchungen)).map((p, i) => p.manuell
    ? `<tr class="klick" data-l="#/vermoegen"><td><div class="asset"><div class="ico" style="background:${farbe(p, i)}">${esc(p.symbol.slice(0, 4))}</div><div>${esc(p.name)}<small>${esc(p.art === 'schuld' ? 'Schuld' : p.art === 'immobilie' ? 'Immobilie' : p.art === 'konto' ? 'Konto' : 'Sonstiges')}</small></div></div></td>
      <td class="r mut">Stand ${datum(p.stand)}</td><td class="r"><b style="font-weight:500">${eur(p.wert, 0)}</b></td><td class="r mut hide-m">–</td><td class="r mut">–</td><td class="r mut hide-m">–</td><td></td></tr>`
    : `<tr class="klick" data-l="#/kurse/${esc(p.symbol)}"><td><div class="asset"><div class="ico" style="background:${farbe(p, i)}">${esc(p.symbol.slice(0, 4))}</div><div>${esc(p.name)}<small>${kurs(p.kurs)}${p.einheit === 'g' ? '/g' : ''}</small></div></div></td>
      <td class="r">${zahl(p.menge)} ${esc(p.einheit)}</td><td class="r"><b style="font-weight:500">${eur(p.wert, 0)}</b></td>
      <td class="r hide-m mut">${eur(p.einstand, 0)}</td><td class="r ${klasse(p.heuteProzent)}">${pct(p.heuteProzent)}</td>
      <td class="r hide-m ${klasse(p.gewinn)}">${eurVz(p.gewinn, 0)}<br><small>${pct(p.gewinnProzent)}</small></td><td class="r" data-spark="${esc(p.symbol)}"></td></tr>`).join('');
  grid.append(h(`<section class="card c12"><h3>Positionen <span class="norm">${mitWert.length} Werte · live</span></h3>
    <div class="scroll"><table><thead><tr><th>Wert</th><th class="r">Bestand</th><th class="r">Wert</th><th class="r hide-m">Einstand</th><th class="r">Heute</th><th class="r hide-m">Gewinn</th><th class="r">30 Tage</th></tr></thead><tbody>${zeilen || '<tr><td colspan="7" class="leer">Noch keine Positionen</td></tr>'}</tbody></table></div></section>`));

  grid.append(h(`<section class="card c6"><h3>Plus / Minus je Jahr <span class="norm mut">Marktwerte, ohne Einzahlungen</span></h3><div id="jahre"><div class="leer">lädt …</div></div></section>`));
  grid.append(h(`<section class="card c6 zakat-karte" id="zakatKarte"><h3>Zakat · Live</h3><div class="leer">lädt …</div></section>`));
  grid.append(h(`<section class="card c8"><h3>Letzte Buchungen <a class="norm" href="#/buchungen">Alle →</a></h3><div class="scroll"><table id="tx"></table></div></section>`));
  grid.append(h(`<section class="card c4"><h3>Meldungen <a class="norm" href="#/meldungen">Alle →</a></h3><div id="alerts"></div></section>`));

  $('#neu', main).onclick = () => buchungDialog({}, laden);
  $('#beleg', main).onclick = () => { const i = h('<input type="file" accept="image/*,application/pdf">'); i.onchange = async () => { const p = await belegHochladen(i.files[0]); buchungDialog({ beleg: p }, laden); }; i.click(); };
  $$('tr[data-l]', main).forEach(tr => tr.onclick = () => location.hash = tr.dataset.l);

  const zeichneVerlauf = async () => {
    const box = $('#verlauf', main);
    const v = await api(`/verlauf?bereich=${bereich}`);
    const pk = v.punkte;
    if (pk.length > 1) {
      const d = pk[pk.length - 1].wert - pk[0].wert;
      $('#verlaufInfo', main).innerHTML = `<span class="${klasse(d)}">${eurVz(d, 0)} (${pct(pk[0].wert ? d / pk[0].wert * 100 : null)})</span> im Zeitraum${pk[0].eingezahlt != null ? ' · gestrichelt: netto eingezahlt' : ''}`;
    } else $('#verlaufInfo', main).textContent = '';
    linie(box, pk, { farbe: pk.length > 1 && pk[pk.length - 1].wert < pk[0].wert ? 'var(--down)' : 'var(--gold)', zweite: pk[0]?.eingezahlt != null ? pk.map(p => ({ t: p.t, wert: p.eingezahlt })) : null, zweiteName: 'Eingezahlt', vergleichStart: true, hoehe: 270, format: v => eur(v, 0) });
  };
  $('#tabs', main).onclick = e => { const b = e.target.closest('button'); if (!b) return; bereich = b.dataset.k; $$('#tabs button', main).forEach(x => x.classList.toggle('on', x === b)); zeichneVerlauf(); };
  zeichneVerlauf();

  // nachladen
  api('/jahre').then(j => {
    $('#jahre', main).innerHTML = j.length ? balken(j.map(x => ({ label: String(x.jahr), wert: x.ergebnis, unter: x.prozent != null ? pct(x.prozent) : '', titel: `Anfang ${eur(x.anfang, 0)} · Ende ${eur(x.ende, 0)} · eingezahlt netto ${eur(x.zufluss, 0)} · realisiert ${eur(x.realisiert, 0)}` }))) : '<div class="leer">Noch keine Jahre</div>';
  });
  api('/zakat').then(z => {
    $('#zakatKarte', main).innerHTML = `<h3>Zakat · Live <span class="pill ${z.erreicht ? 'neu' : 'grau'}">${z.erreicht ? 'Nisab erreicht' : 'Nisab nicht erreicht'}</span></h3>
      <div class="zrow"><span>Nisab (${z.basis === 'silber' ? '595 g Silber' : '85 g Gold'} × ${kurs(z.basis === 'silber' ? z.silberProGramm : z.goldProGramm)})</span><b>${eur(z.nisab, 0)}</b></div>
      ${Object.entries(z.zeilen.reduce((m, x) => { const k = { krypto: 'Krypto', edelmetall: 'Edelmetalle', aktie: 'Aktien & Fonds', etf: 'Aktien & Fonds', konto: 'Konten (ohne Zinsen)', immobilie: 'Immobilien', schuld: 'Schulden (abgezogen)', sonstiges: 'Sonstiges' }[x.art]; m[k] = (m[k] || 0) + (x.art === 'schuld' ? x.zakatfaehig : x.zakatfaehig); return m; }, {})).map(([k, v]) => `<div class="zrow"><span>${k}</span><b>${eur(v, 0)}</b></div>`).join('')}
      <div class="zsum">${eur(z.offen, 2)}</div><small class="mut">${z.satz.toString().replace('.', ',')} % von ${eur(z.summe, 0)}${z.gezahlt ? ` · ${eur(z.gezahlt, 0)} schon gezahlt` : ''}${z.stichtag ? ` · Stichtag ${datum(z.stichtag)} (${z.stichtagHijri})` : ' · <a href="#/zakat">Stichtag festlegen</a>'}</small>`;
  });
  api('/buchungen?limit=7').then(b => {
    $('#tx', main).innerHTML = b.zeilen.length ? `<thead><tr><th>Zeit</th><th>Wert</th><th>Art</th><th>Ort</th><th class="r">Menge</th><th class="r">Betrag</th><th class="r hide-m">Preis</th><th>Status</th></tr></thead><tbody>${b.zeilen.map(x => buchungZeile(x)).join('')}</tbody>` : '<tr><td class="leer">Noch keine Buchungen</td></tr>';
    $$('#tx tr[data-id]', main).forEach(tr => tr.onclick = () => buchungDialog(b.zeilen.find(x => x.id == tr.dataset.id), laden));
  });
  api('/meldungen').then(m => {
    const neu = m.slice(0, 5);
    $('#alerts', main).innerHTML = neu.length ? neu.map(x => `<div class="alert ${x.gelesen ? 'gelesen' : ''}"><i class="${esc(x.art)}"></i><div>${esc(x.titel)}<small>${esc(x.text || '')}</small></div></div>`).join('') : '<div class="leer">Alles ruhig – keine Meldungen</div>';
  });
  // Sparklines (30 Tage)
  for (const td of $$('[data-spark]', main)) {
    api(`/chart/${encodeURIComponent(td.dataset.spark)}?bereich=1M`).then(c => {
      const w = c.punkte.map(p => p.wert); td.innerHTML = spark(w, w[w.length - 1] >= w[0] ? 'var(--up)' : 'var(--down)');
    }).catch(() => {});
  }
}
