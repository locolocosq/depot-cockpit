import { api, h, $, $$, eur, eurVz, esc, datum, dialog, toast, eingabeZahl, formDaten, bestaetigen, klasse } from '../basis.js';
import { spark } from '../charts.js';
import { wertDialog, wertstandDialog } from '../dialoge.js';
import { laden } from '../app.js';

const GRUPPEN = [['konto', 'Konten & Tagesgeld'], ['immobilie', 'Immobilien'], ['sonstiges', 'Sonstiges (Auto, Schmuck, Forderungen …)'], ['schuld', 'Schulden']];

export async function zeigen(main) {
  const [u, werte] = await Promise.all([api('/uebersicht'), api('/werte')]);
  const man = werte.filter(w => GRUPPEN.some(g => g[0] === w.art));
  const pos = Object.fromEntries(u.positionen.map(p => [p.id, p]));
  const summe = art => man.filter(w => w.art === art && w.aktiv).reduce((s, w) => s + Math.abs(pos[w.id]?.wert || 0), 0);
  main.append(h(`<div class="kopf"><div><div class="eyebrow">Alles außer Börse</div><h1>Konten &amp; Immobilien</h1></div><div class="aktionen"><button class="btn gold" id="neu">+ Anlegen</button></div></div>`));
  main.append(h(`<div class="kpis">${GRUPPEN.map(([k, t]) => `<div class="kpi"><small>${t.split(' (')[0]}</small><b class="${k === 'schuld' && summe(k) ? 'down' : ''}">${k === 'schuld' && summe(k) ? '−' : ''}${eur(summe(k), 0)}</b><small>${man.filter(w => w.art === k && w.aktiv).length} Posten</small></div>`).join('')}</div>`));
  if (!man.length) main.append(h(`<div class="card leer-gross"><h2>Noch nichts angelegt</h2><p>Leg dein Girokonto, Tagesgeld, Bargeld, Immobilien oder Schulden an. Den Wert trägst du von Zeit zu Zeit neu ein – das Cockpit merkt sich den Verlauf.</p></div>`));
  for (const [art, titel] of GRUPPEN) {
    const liste = man.filter(w => w.art === art);
    if (!liste.length) continue;
    const karte = h(`<section class="card" style="margin-bottom:18px"><h3>${titel}</h3></section>`);
    for (const w of liste) {
      const st = await api(`/werte/${w.id}/staende`);
      const akt = st[st.length - 1], vor = st[st.length - 2];
      const diff = akt && vor ? akt.betrag - vor.betrag : null;
      const z = h(`<div class="zeile ${w.aktiv ? '' : 'gelesen'}" style="flex-wrap:wrap">
        <div class="ico" style="background:${esc(w.farbe || '#8FA7C9')}">${esc(w.symbol.slice(0, 4))}</div>
        <div class="haupt"><b style="font-weight:500">${esc(w.name)}</b>${w.aktiv ? '' : ' <span class="pill grau">ausgeblendet</span>'}
          <small>${akt ? `Stand ${datum(akt.datum)}${akt.notiz ? ' · ' + esc(akt.notiz) : ''}` : 'noch kein Wert'}${w.zakat === 'frei' ? ' · zakatfrei' : w.zakat === 'ertrag' ? ' · Zakat nur auf Erträge' : ''}${w.riba ? ` · <span class="warn">${eur(w.riba, 2)} Zinsen abzugeben</span>` : ''}</small></div>
        ${st.length > 1 ? `<div class="hide-m">${spark(st.map(s => s.betrag), 'var(--gold)', 110, 30)}</div>` : ''}
        <div class="r" style="min-width:120px"><b class="serif" style="font-size:19px;font-weight:400">${akt ? (art === 'schuld' ? '−' : '') + eur(akt.betrag, 2) : '–'}</b>${diff ? `<small class="${klasse(art === 'schuld' ? -diff : diff)}" style="display:block">${eurVz(diff, 0)}</small>` : ''}</div>
        <div class="aktionen"><button class="btn klein gold" data-a="stand">Neuer Stand</button><button class="btn klein" data-a="verlauf">Verlauf</button><button class="btn klein" data-a="bearb">…</button></div></div>`);
      $('[data-a=stand]', z).onclick = () => wertstandDialog(w, laden);
      $('[data-a=verlauf]', z).onclick = () => verlaufDialog(w, st);
      $('[data-a=bearb]', z).onclick = () => bearbeiten(w);
      karte.append(z);
    }
    main.append(karte);
  }
  main.append(h(`<div class="box-hinweis" style="margin-top:6px"><b>Zinsen sind Riba.</b> Bei Konten mit Zinsen (z. B. Tagesgeld) trägst du unter „…“ ein, wie viel Zinsen du erhalten hast. Das Cockpit zieht sie von der Zakat-Grundlage ab und zeigt sie als „abzugeben“ – das Kapital selbst bleibt deins.</div>`));
  $('#neu', main).onclick = () => wertDialog({ manuell: true, nachher: () => laden() });
}

function verlaufDialog(w, st) {
  const inhalt = h(`<div>${st.length ? `<table><thead><tr><th>Datum</th><th class="r">Betrag</th><th>Notiz</th><th></th></tr></thead><tbody>${st.slice().reverse().map(s => `<tr><td>${datum(s.datum)}</td><td class="r">${eur(s.betrag, 2)}</td><td class="mut">${esc(s.notiz || '')}</td><td class="r"><button class="btn text" data-del="${s.id}">Löschen</button></td></tr>`).join('')}</tbody></table>` : '<div class="leer">Noch keine Stände</div>'}</div>`);
  const d = dialog({ titel: `${w.name}: Verlauf`, inhalt, knoepfe: [{ text: 'Schließen' }] });
  $$('[data-del]', inhalt).forEach(b => b.onclick = async () => { if (!await bestaetigen('Stand löschen?', 'Dieser Eintrag wird gelöscht.')) return; await api('/staende/' + b.dataset.del, { methode: 'DELETE' }); d.zu(); laden(); });
}

function bearbeiten(w) {
  const f = h(`<div class="felder"><label class="feld">Name<input name="name" value="${esc(w.name)}"></label>
    <label class="feld">Farbe<input type="color" name="farbe" value="${esc(w.farbe || '#8FA7C9')}" style="height:42px"></label>
    <label class="feld">Zakat<select name="zakat">${[['voll', 'zählt voll'], ['frei', 'zakatfrei (selbst genutzt / Eigenbedarf)'], ['ertrag', 'nur Erträge (vermietet)'], ['handel', 'Handelsware (voller Wert)']].map(([k, v]) => `<option value="${k}" ${w.zakat === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${w.art === 'konto' ? `<label class="feld">Erhaltene Zinsen (Riba), EUR<input name="riba" inputmode="decimal" value="${w.riba ? String(w.riba).replace('.', ',') : ''}" placeholder="0"><small>Wird von der Zakat-Grundlage abgezogen und als „abzugeben“ angezeigt.</small></label>` : ''}
    <label class="check"><input type="checkbox" name="aktiv" ${w.aktiv ? 'checked' : ''}> anzeigen und mitrechnen</label>
    <label class="feld ganz">Notiz<input name="notiz" value="${esc(w.notiz || '')}"></label></div>`);
  dialog({ titel: `${w.name} bearbeiten`, inhalt: f, knoepfe: [
    { text: 'Löschen', art: 'gefahr', aktion: async () => { if (!await bestaetigen('Posten löschen?', `${w.name} und alle seine Stände werden gelöscht.`)) return false; await api('/werte/' + w.id, { methode: 'DELETE' }); laden(); } },
    { text: 'Abbrechen' }, { text: 'Speichern', art: 'gold', aktion: async () => { const d = formDaten(f); d.aktiv = d.aktiv ? 1 : 0; if ('riba' in d) d.riba = eingabeZahl(d.riba) || 0; await api('/werte/' + w.id, { methode: 'PUT', daten: d }); toast('Gespeichert', { art: 'ok' }); laden(); } }] });
}
