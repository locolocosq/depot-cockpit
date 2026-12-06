// Haushalt (aus Lohnwerk übernommen): Einnahmen, Monatsausgaben, Sparen, Analyse, Rechner.
// Eigener Bereich – wird nicht mit dem Depot vermischt. Beträge intern in ganzen Cent.
import { api, h, $, $$, esc, dialog, toast, bestaetigen, eingabeZahl, formDaten } from '../basis.js';
import { linie, ring, FARBEN } from '../charts.js';

const INTERVALLE = {
  woechentlich: { name: 'wöchentlich', faktor: 52, kalender: false }, vierzehntaegig: { name: '14-tägig', faktor: 26, kalender: false },
  monatlich: { name: 'monatlich', faktor: 12, kalender: true }, zweimonatlich: { name: 'zweimonatlich', faktor: 6, kalender: true },
  vierteljaehrlich: { name: 'vierteljährlich', faktor: 4, kalender: true }, halbjaehrlich: { name: 'halbjährlich', faktor: 2, kalender: true },
  jaehrlich: { name: 'jährlich', faktor: 1, kalender: true }, einmalig: { name: 'einmalig (aufs Jahr verteilt)', faktor: 1, kalender: true },
};
const PRIO = { fix: 'Fixkosten', variabel: 'Variabel', luxus: 'Luxus' };
const KONTOTYPEN = { bargeld: 'Bargeld', giro: 'Girokonto', tagesgeld: 'Tagesgeld', depot: 'Depot', kreditkarte: 'Kreditkarte' };
const TAGFARBE = { p1: '#8FA7C9', p2: '#7FB9A6', p3: '#D6B36A', p4: '#9C8CD9', p5: '#5E9FB0', p6: '#C9796B', p7: '#8C93A0', p8: '#A8A26B' };
const SPAR = 'tag_sparen';
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const id = p => p + Math.random().toString(36).slice(2, 9);

function neu() {
  const wege = [['Bar', 'bargeld'], ['Überweisung', 'giro'], ['Dauerauftrag', 'giro'], ['Lastschrift', 'giro'], ['Kreditkarte', 'kreditkarte'], ['Tagesgeld', 'tagesgeld']].map(([name, kontotyp]) => ({ id: id('zw'), name, kontotyp }));
  const tags = [{ id: SPAR, name: 'Sparen', farbe: 'p2', fest: true }, ...[['Wohnen', 'p1'], ['Fixkosten', 'p7'], ['Variabel', 'p5'], ['Auto', 'p3'], ['Versicherung', 'p5'], ['Abo', 'p6'], ['Kündbar', 'p6'], ['Jährlich fällig', 'p4'], ['Lebensmittel', 'p8']].map(([name, farbe]) => ({ id: id('tg'), name, farbe }))];
  return { einnahmen: [], ausgaben: [], tags, zahlungswege: wege, konten: [], einstellungen: { ansicht: 'monat', inflation: 2, sparSteigerung: 0, wochenstunden: 0, hochrechnungJahre: 10 } };
}

let S = null, reiter = 'uebersicht', suche = '', tagFilter = null;
let speichernT;
function speichern() { clearTimeout(speichernT); speichernT = setTimeout(() => api('/haushalt', { methode: 'PUT', daten: S }).catch(e => toast('Speichern fehlgeschlagen: ' + e.message, { art: 'fehler' })), 300); }

// ---------- Rechnen ----------
const jahr = p => p && p.aktiv !== false && INTERVALLE[p.intervall] ? Math.round((p.betragCent || 0) * INTERVALLE[p.intervall].faktor) : 0;
const istSparen = p => (p.tags || []).includes(SPAR);
const ein = () => S.einnahmen.filter(x => x.aktiv !== false);
const posten = () => S.ausgaben.filter(x => x.aktiv !== false);
const ausg = () => posten().filter(x => !istSparen(x));
const spar = () => posten().filter(istSparen);
const summe = l => l.reduce((s, x) => s + jahr(x), 0);
const weg = p => S.zahlungswege.find(w => w.id === p.zahlungsweg) || S.zahlungswege[0] || { name: '—', kontotyp: 'giro' };
const monatAnsicht = () => S.einstellungen.ansicht !== 'jahr';
const z = j => monatAnsicht() ? j / 12 : j; // Jahres-Cent im gewählten Zeitraum
const E = (cent, d = 2) => (cent / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d });
const EZ = (j, d) => E(z(j), d);
const zw = () => monatAnsicht() ? 'im Monat' : 'im Jahr';

function kennzahlen(sz = null) {
  let p = posten(); if (sz?.aus?.size) p = p.filter(a => !sz.aus.has(a.id));
  const fE = sz?.fE ?? 1, fA = sz?.fA ?? 1;
  const aus = p.filter(a => !istSparen(a)), sp = p.filter(istSparen);
  const einnahmenJahr = Math.round(summe(ein()) * fE), ausgabenJahr = Math.round(summe(aus) * fA), sparplanJahr = Math.round(summe(sp) * fA);
  const ueberschussJahr = einnahmenJahr - ausgabenJahr, freiJahr = ueberschussJahr - sparplanJahr;
  const nachPrio = k => Math.round(aus.filter(a => (a.prioritaet || 'variabel') === k).reduce((s, a) => s + jahr(a), 0) * fA);
  return {
    einnahmenJahr, ausgabenJahr, sparplanJahr, ueberschussJahr, freiJahr,
    sparquote: einnahmenJahr > 0 ? ueberschussJahr / einnahmenJahr * 100 : null,
    fixJahr: nachPrio('fix'), varJahr: nachPrio('variabel'), luxJahr: nachPrio('luxus'),
    barJahr: Math.round(p.filter(a => weg(a).kontotyp === 'bargeld').reduce((s, a) => s + jahr(a), 0) * fA),
    ruecklageJahr: Math.round(aus.filter(a => !['monatlich', 'woechentlich', 'vierzehntaegig'].includes(a.intervall)).reduce((s, a) => s + jahr(a), 0) * fA),
  };
}
function faelligImMonat(p, m) {
  const iv = INTERVALLE[p.intervall]; if (!iv?.kalender) return false;
  if (p.intervall === 'einmalig') return m === (p.startMonat || 1);
  const schritt = 12 / iv.faktor; return (((m - 1) - ((p.startMonat || 1) - 1) + 12) % 12) % schritt === 0;
}
const betragImMonat = (p, m) => INTERVALLE[p.intervall]?.kalender ? (faelligImMonat(p, m) ? p.betragCent : 0) : p.betragCent * INTERVALLE[p.intervall].faktor / 12;
function naechste(n = 6) {
  const jetzt = new Date(), t = [];
  for (let v = 0; v < 3; v++) {
    const d = new Date(jetzt.getFullYear(), jetzt.getMonth() + v, 1), m = d.getMonth() + 1, tage = new Date(d.getFullYear(), m, 0).getDate();
    for (const a of posten()) { if (!INTERVALLE[a.intervall]?.kalender || !faelligImMonat(a, m)) continue; const tag = Math.min(a.faelligTag || 1, tage); if (v === 0 && tag < jetzt.getDate()) continue; t.push({ a, tag, m, v, s: v * 100 + tag }); }
  }
  return t.sort((x, y) => x.s - y.s || y.a.betragCent - x.a.betragCent).slice(0, n);
}
function sparVerlauf(start, proJahr, rendite, jahre, inflation = 0, stg = 0) {
  const r = (rendite || 0) / 100, i = inflation / 100, g = stg / 100, reihe = [];
  let wert = Math.max(0, start || 0), eingezahlt = wert, rate = Math.max(0, proJahr || 0);
  reihe.push({ jahr: 0, wert, eingezahlt, kaufkraft: wert });
  for (let j = 1; j <= jahre; j++) { for (let m = 0; m < 12; m++) wert = wert * (1 + r / 12) + rate / 12; eingezahlt += rate; reihe.push({ jahr: j, wert, eingezahlt, kaufkraft: i > 0 ? wert / (1 + i) ** j : wert }); rate *= 1 + g; }
  return reihe;
}
function monateBisZiel(start, proMonat, ziel, rendite) {
  if (!(ziel > 0)) return null; if (start >= ziel) return 0; if (!(proMonat > 0)) return null;
  let w = start; for (let m = 1; m <= 1200; m++) { w = w * (1 + (rendite || 0) / 1200) + proMonat; if (w >= ziel) return m; } return null;
}
const tagFarbe = t => TAGFARBE[t?.farbe] || '#8C93A0';
const tagChip = tid => { const t = S.tags.find(x => x.id === tid); return t ? `<span class="tagchip" style="color:${tagFarbe(t)};border-color:${tagFarbe(t)}55">${esc(t.name)}</span>` : ''; };
const unterzeile = a => [INTERVALLE[a.intervall]?.name, a.intervall !== 'monatlich' && !['woechentlich', 'vierzehntaegig'].includes(a.intervall) ? `${E(a.betragCent)} je Zahlung` : '', weg(a).name, INTERVALLE[a.intervall]?.kalender ? `am ${a.faelligTag || 1}.` : ''].filter(Boolean).join(' · ');

// ---------- Seite ----------
export async function zeigen(main) {
  S = await api('/haushalt');
  if (!S) { S = neu(); speichern(); }
  S.einstellungen ||= {}; S.tags ||= []; S.zahlungswege ||= neu().zahlungswege; S.konten ||= [];
  if (!S.tags.some(t => t.id === SPAR)) S.tags.unshift({ id: SPAR, name: 'Sparen', farbe: 'p2', fest: true });
  zeichnen(main);
}

function zeichnen(main) {
  main.innerHTML = '';
  main.append(h(`<div class="kopf"><div><div class="eyebrow">Haushalt · Lohnwerk</div><h1>Monatsausgaben</h1></div>
    <div class="aktionen"><div class="tabs" id="zr"><button data-z="monat" class="${monatAnsicht() ? 'on' : ''}">Monat</button><button data-z="jahr" class="${monatAnsicht() ? '' : 'on'}">Jahr</button></div><button class="btn gold" id="neuA">+ Ausgabe</button></div></div>`));
  const leiste = h(`<div class="unterleiste">${[['uebersicht', 'Übersicht'], ['blatt', 'Monatsblatt'], ['einnahmen', 'Einnahmen'], ['ausgaben', 'Ausgaben'], ['sparen', 'Sparen'], ['analyse', 'Analyse'], ['rechner', 'Rechner'], ['einrichten', 'Einrichten']].map(([k, t]) => `<button data-r="${k}" class="${k === reiter ? 'on' : ''}">${t}</button>`).join('')}</div>`);
  main.append(leiste);
  const box = h('<div></div>'); main.append(box);
  $$('[data-r]', leiste).forEach(b => b.onclick = () => { reiter = b.dataset.r; zeichnen(main); });
  $$('[data-z]', main).forEach(b => b.onclick = () => { S.einstellungen.ansicht = b.dataset.z; speichern(); zeichnen(main); });
  $('#neuA', main).onclick = () => ausgabeDialog(null, () => zeichnen(main));
  const neuZ = () => zeichnen(main);
  ({ uebersicht, blatt, einnahmen, ausgaben, sparen, analyse, rechner, einrichten })[reiter](box, neuZ);
}

function leerHinweis(box, neuZ) {
  box.append(h(`<div class="card leer-gross"><h2>Dein Monat auf einen Blick</h2><p>Trag ein, was reinkommt und was rausgeht – das Cockpit rechnet aus, was übrig bleibt, was du sparen kannst und in welchen Monaten es teuer wird. Hast du Lohnwerk schon benutzt? Dann lade unter „Einrichten“ einfach deine Lohnwerk-Sicherung.</p>
    <div class="aktionen" style="justify-content:center"><button class="btn" id="le">Einnahme eintragen</button><button class="btn gold" id="la">Ausgabe eintragen</button></div></div>`));
  $('#le', box).onclick = () => einnahmeDialog(null, neuZ); $('#la', box).onclick = () => ausgabeDialog(null, neuZ);
}

function uebersicht(box, neuZ) {
  if (!S.einnahmen.length && !S.ausgaben.length) return leerHinweis(box, neuZ);
  const k = kennzahlen();
  const teile = [['Fixkosten', k.fixJahr, '#8C93A0'], ['Variabel', k.varJahr, '#5E9FB0'], ['Luxus', k.luxJahr, '#C9796B'], ['Sparplan', k.sparplanJahr, '#7FB9A6'], ['Frei', Math.max(0, k.freiJahr), '#D6B36A']];
  const basis = Math.max(k.einnahmenJahr, teile.reduce((s, t) => s + t[1], 0)) || 1;
  box.append(h(`<div class="hh-hero">
    <section class="card"><div class="eyebrow">Bleibt ${zw()} frei</div><div class="big ${k.freiJahr < 0 ? 'down' : ''}">${EZ(k.freiJahr, 0)}</div>
      <div class="delta"><span class="mut">Einnahmen</span> ${EZ(k.einnahmenJahr, 0)} <span class="mut">− Ausgaben</span> ${EZ(k.ausgabenJahr, 0)} <span class="mut">− Sparplan</span> ${EZ(k.sparplanJahr, 0)}</div>
      <div class="flussbalken">${teile.map(([n, v, c]) => `<i style="width:${v / basis * 100}%;background:${c}" title="${n}: ${EZ(v)}"></i>`).join('')}</div>
      <div class="legende-zeile">${teile.map(([n, v, c]) => `<span><i style="background:${c}"></i>${n} ${EZ(v, 0)}</span>`).join('')}</div>
      ${k.freiJahr < 0 ? `<div class="box-hinweis rot" style="margin-top:14px">Du gibst ${EZ(-k.freiJahr, 0)} ${zw()} mehr aus (inkl. Sparplan), als reinkommt.</div>` : ''}</section>
    <div class="kpis" style="grid-template-columns:1fr 1fr;margin:0">
      <div class="kpi"><small>Sparquote</small><b class="${k.sparquote >= 20 ? 'up' : k.sparquote < 5 ? 'down' : ''}">${k.sparquote != null ? k.sparquote.toFixed(1).replace('.', ',') + ' %' : '–'}</b><small>Überschuss ÷ Einnahmen</small></div>
      <div class="kpi"><small>Gespart ${zw()}</small><b class="up">${EZ(Math.max(0, k.ueberschussJahr), 0)}</b><small>Sparplan + was übrig bleibt</small></div>
      <div class="kpi"><small>Rücklage für Jahresrechnungen</small><b>${E(k.ruecklageJahr / 12, 0)}</b><small>jeden Monat beiseitelegen</small></div>
      <div class="kpi"><small>Bar bereitlegen</small><b>${EZ(k.barJahr, 0)}</b><small>${zw()} in bar</small></div>
    </div></div>`));
  const grid = h('<div class="grid"></div>'); box.append(grid);
  const nachTag = new Map(); let ohne = 0;
  for (const a of ausg()) { const t = S.tags.find(x => x.id === (a.tags || []).find(i => i !== SPAR)); if (!t) { ohne += jahr(a); continue; } nachTag.set(t.id, { name: t.name, wert: (nachTag.get(t.id)?.wert || 0) + jahr(a), farbe: tagFarbe(t) }); }
  const tl = [...nachTag.values()].sort((a, b) => b.wert - a.wert); if (ohne) tl.push({ name: 'Ohne Tag', wert: ohne, farbe: '#5F5C56' });
  grid.append(h(`<section class="card c5"><h3>Ausgaben nach Tag</h3><div class="ringwrap">${ring(tl.map(t => ({ ...t, wert: t.wert / 100 })))}<div class="legend">${tl.slice(0, 9).map(t => `<div><i style="background:${t.farbe}"></i><em>${esc(t.name)}</em><span>${EZ(t.wert, 0)}</span></div>`).join('')}</div></div></section>`));
  const n = naechste(7);
  grid.append(h(`<section class="card c7"><h3>Nächste Abbuchungen</h3>${n.map(x => `<div class="zeile klick" data-id="${x.a.id}"><div class="ico" style="background:var(--card3);color:var(--text);width:44px">${x.tag}.<br>${MON[x.m - 1].slice(0, 3)}</div><div class="haupt">${esc(x.a.name)}<small>${esc(weg(x.a).name)}${istSparen(x.a) ? ' · Sparen' : ''}</small></div><b>${E(x.a.betragCent)}</b></div>`).join('') || '<div class="leer">Keine festen Termine</div>'}</section>`));
  $$('[data-id]', grid).forEach(r => r.onclick = () => ausgabeDialog(S.ausgaben.find(a => a.id === r.dataset.id), neuZ));
  // Überweisungsplan
  const proWeg = new Map();
  for (const a of posten()) { const w = weg(a); const e = proWeg.get(w.id) || { w, aus: 0, sp: 0 }; if (istSparen(a)) e.sp += jahr(a); else e.aus += jahr(a); proWeg.set(w.id, e); }
  const verb = t => t === 'bargeld' ? 'abheben' : t === 'giro' ? 'auf dem Girokonto lassen' : t === 'kreditkarte' ? 'für die Kreditkarte bereithalten' : 'überweisen';
  grid.append(h(`<section class="card c12"><h3>Am Monatsanfang <span class="norm mut">Was muss nach dem Gehaltseingang wohin?</span></h3><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px">
    ${[...proWeg.values()].sort((a, b) => b.aus + b.sp - a.aus - a.sp).map(e => `${e.aus ? `<div class="kpi"><small>${esc(e.w.name)} · ${verb(e.w.kontotyp)}</small><b>${E(e.aus / 12)}</b></div>` : ''}${e.sp ? `<div class="kpi"><small>${esc(e.w.name)} · zur Seite legen</small><b class="up">${E(e.sp / 12)}</b></div>` : ''}`).join('')}
    <div class="kpi"><small>Rücklage (Jahresrechnungen)</small><b>${E(k.ruecklageJahr / 12)}</b></div><div class="kpi"><small>Frei verfügbar</small><b class="${k.freiJahr < 0 ? 'down' : 'gold'}">${E(k.freiJahr / 12)}</b></div></div></section>`));
}

function blatt(box, neuZ) {
  const k = kennzahlen();
  const proWeg = new Map();
  for (const a of posten()) { const w = weg(a); if (!proWeg.has(w.id)) proWeg.set(w.id, { w, l: [] }); proWeg.get(w.id).l.push(a); }
  box.append(h(`<div><section class="card" style="margin-bottom:18px"><h3>Einkommen <span class="norm">${EZ(k.einnahmenJahr)}</span></h3>${ein().map(e => `<div class="zrow"><span>${esc(e.name)}</span><b>${EZ(jahr(e))}</b></div>`).join('') || '<div class="leer">Keine Einnahmen</div>'}</section>
    <div class="monatsblatt">${[...proWeg.values()].map(({ w, l }) => `<div class="blk"><h4>${esc(w.name)}<span>${EZ(summe(l))}</span></h4>${l.sort((a, b) => jahr(b) - jahr(a)).map(a => `<div class="zrow klick" data-id="${a.id}" style="cursor:pointer"><span>${esc(a.name)}${istSparen(a) ? ' <span class="up">· Sparen</span>' : ''}</span><b>${EZ(jahr(a))}</b></div>`).join('')}<div class="zrow"><span>pro Jahr</span><b class="mut">${E(summe(l))}</b></div></div>`).join('')}</div>
    <section class="card" style="margin-top:18px"><div class="zrow"><span>Einkommen</span><b class="ergebnis">${EZ(k.einnahmenJahr)}</b></div><div class="zrow"><span>− Ausgaben</span><b class="ergebnis">${EZ(k.ausgabenJahr)}</b></div><div class="zrow"><span>− zur Seite legen</span><b class="ergebnis up">${EZ(k.sparplanJahr)}</b></div><div class="zrow"><span>= bleibt übrig</span><b class="ergebnis ${k.freiJahr < 0 ? 'down' : 'gold'}">${EZ(k.freiJahr)}</b></div>
    <div class="aktionen" style="margin-top:14px"><button class="btn" id="kopie">Zusammenfassung kopieren</button></div></section></div>`));
  $$('[data-id]', box).forEach(r => r.onclick = () => ausgabeDialog(S.ausgaben.find(a => a.id === r.dataset.id), neuZ));
  $('#kopie', box).onclick = () => {
    const t = [`Einkommen ${EZ(k.einnahmenJahr)}`, ...[...proWeg.values()].map(({ w, l }) => `− ${w.name} ${EZ(summe(l))}`), `= bleibt übrig ${EZ(k.freiJahr)}`].join('\n');
    navigator.clipboard.writeText(t).then(() => toast('Kopiert', { art: 'ok' }));
  };
}

function einnahmen(box, neuZ) {
  const k = kennzahlen();
  box.append(h(`<section class="card"><h3>Einnahmen <span class="norm">${EZ(k.einnahmenJahr)} ${zw()}</span></h3>
    ${S.einnahmen.slice().sort((a, b) => jahr(b) - jahr(a)).map(e => `<div class="zeile klick ${e.aktiv === false ? 'gelesen' : ''}" data-id="${e.id}"><div class="haupt">${esc(e.name)}<small>${INTERVALLE[e.intervall]?.name} · Eingang am ${e.eingangTag || 1}.${e.notiz ? ' · ' + esc(e.notiz) : ''}${e.aktiv === false ? ' · pausiert' : ''}</small></div><b>${EZ(jahr(e))}</b></div>`).join('') || '<div class="leer">Noch keine Einnahmen</div>'}
    <div class="aktionen" style="margin-top:14px"><button class="btn gold" id="neu">+ Einnahme</button></div></section>`));
  $$('[data-id]', box).forEach(r => r.onclick = () => einnahmeDialog(S.einnahmen.find(a => a.id === r.dataset.id), neuZ));
  $('#neu', box).onclick = () => einnahmeDialog(null, neuZ);
}

function ausgaben(box, neuZ) {
  const filtern = () => S.ausgaben.filter(a => (!tagFilter || (a.tags || []).includes(tagFilter)) && (!suche || (a.name + ' ' + (a.notiz || '') + ' ' + (a.tags || []).map(t => S.tags.find(x => x.id === t)?.name).join(' ')).toLowerCase().includes(suche.toLowerCase())));
  const k = h(`<section class="card"><h3><span id="sum"></span><button class="btn gold klein" id="neu">+ Ausgabe</button></h3>
    <input id="such" placeholder="Suchen …" value="${esc(suche)}" style="margin-bottom:10px">
    <div class="chips" style="margin-bottom:12px"><button class="chip ${!tagFilter ? 'on' : ''}" data-t="">Alle</button>${S.tags.map(t => `<button class="chip ${tagFilter === t.id ? 'on' : ''}" data-t="${t.id}">${esc(t.name)}</button>`).join('')}</div><div id="liste"></div></section>`);
  box.append(k);
  const liste = () => {
    const l = filtern().sort((a, b) => jahr(b) - jahr(a));
    const sa = l.filter(a => a.aktiv !== false && !istSparen(a)).reduce((s, a) => s + jahr(a), 0), ss = l.filter(a => a.aktiv !== false && istSparen(a)).reduce((s, a) => s + jahr(a), 0);
    $('#sum', k).innerHTML = `Ausgaben ${EZ(sa)} <span class="norm up">· Sparen ${EZ(ss)}</span>`;
    $('#liste', k).innerHTML = l.map(a => `<div class="zeile klick ${a.aktiv === false ? 'gelesen' : ''}" data-id="${a.id}"><div class="haupt">${esc(a.name)} ${(a.tags || []).map(tagChip).join('')}<small>${esc(unterzeile(a))}${a.aktiv === false ? ' · pausiert' : ''}</small></div><b class="${istSparen(a) ? 'up' : ''}">${EZ(jahr(a))}</b></div>`).join('') || '<div class="leer">Keine Ausgaben</div>';
    $$('[data-id]', k).forEach(r => r.onclick = () => ausgabeDialog(S.ausgaben.find(a => a.id === r.dataset.id), neuZ));
  };
  $('#such', k).oninput = e => { suche = e.target.value; liste(); };
  $$('[data-t]', k).forEach(b => b.onclick = () => { tagFilter = b.dataset.t || null; $$('[data-t]', k).forEach(x => x.classList.toggle('on', x === b)); liste(); });
  $('#neu', k).onclick = () => ausgabeDialog(null, neuZ);
  liste();
}

function sparen(box, neuZ) {
  const k = kennzahlen(), sp = spar();
  const st = S.einstellungen, jahre = st.hochrechnungJahre || 10;
  const bestand = sp.reduce((s, a) => s + (a.bestandCent || 0), 0);
  const ges = []; for (let j = 0; j <= jahre; j++) ges.push({ jahr: j, wert: 0, eingezahlt: 0, kaufkraft: 0 });
  for (const a of sp) sparVerlauf(a.bestandCent, jahr(a), a.renditeProzent, jahre, st.inflation || 0, st.sparSteigerung || 0).forEach((r, i) => { ges[i].wert += r.wert; ges[i].eingezahlt += r.eingezahlt; ges[i].kaufkraft += r.kaufkraft; });
  if (k.freiJahr > 0) sparVerlauf(0, k.freiJahr, 0, jahre, st.inflation || 0, st.sparSteigerung || 0).forEach((r, i) => { ges[i].wert += r.wert; ges[i].eingezahlt += r.eingezahlt; ges[i].kaufkraft += r.kaufkraft; });
  const end = ges[ges.length - 1];
  box.append(h(`<div class="kpis"><div class="kpi"><small>Sparplan ${zw()}</small><b class="up">${EZ(k.sparplanJahr, 0)}</b></div><div class="kpi"><small>+ frei übrig ${zw()}</small><b>${EZ(Math.max(0, k.freiJahr), 0)}</b></div><div class="kpi"><small>Schon zurückgelegt</small><b>${E(bestand, 0)}</b></div><div class="kpi gold"><small>In ${jahre} Jahren (Prognose)</small><b>${E(end.wert, 0)}</b><small>Kaufkraft heute: ${E(end.kaufkraft, 0)}</small></div></div>`));
  const grid = h('<div class="grid"></div>'); box.append(grid);
  const c = h(`<section class="card c8"><h3>Hochrechnung <div class="tabs">${[5, 10, 20, 30].map(j => `<button data-j="${j}" class="${j === jahre ? 'on' : ''}">${j} J.</button>`).join('')}</div></h3><div id="ch"></div><p class="hinweis" style="margin-top:8px">Linie: erwarteter Wert · gestrichelt: eingezahlt. Inflation ${String(st.inflation || 0).replace('.', ',')} %${st.sparSteigerung ? `, Sparrate steigt jährlich um ${String(st.sparSteigerung).replace('.', ',')} %` : ''} (unter Einrichten änderbar). Was am Monatsende übrig bleibt, wird ohne Ertrag mitgerechnet. Alles Prognose, kein Kontostand.</p></section>`);
  grid.append(c);
  const t0 = new Date().getFullYear();
  linie($('#ch', c), ges.map(g => ({ t: new Date(t0 + g.jahr, 0, 1).getTime(), wert: g.wert / 100 })), { zweite: ges.map(g => ({ t: new Date(t0 + g.jahr, 0, 1).getTime(), wert: g.eingezahlt / 100 })), zweiteName: 'Eingezahlt', hoehe: 260, format: v => (v).toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }), abNull: true });
  $$('[data-j]', c).forEach(b => b.onclick = () => { st.hochrechnungJahre = +b.dataset.j; speichern(); neuZ(); });
  grid.append(h(`<section class="card c4"><h3>Nach ${jahre} Jahren</h3><div class="zrow"><span>Wert</span><b>${E(end.wert, 0)}</b></div><div class="zrow"><span>davon eingezahlt</span><b>${E(end.eingezahlt, 0)}</b></div><div class="zrow"><span>davon Ertrag</span><b class="up">${E(end.wert - end.eingezahlt, 0)}</b></div><div class="zrow"><span>Kaufkraft in heutigem Geld</span><b>${E(end.kaufkraft, 0)}</b></div></section>`));
  grid.append(h(`<section class="card c12"><h3>Sparposten <span class="norm mut">Ausgaben mit dem Tag „Sparen“</span></h3>${sp.map(a => {
    const mon = monateBisZiel(a.bestandCent || 0, jahr(a) / 12, a.zielCent, a.renditeProzent);
    const anteil = a.zielCent ? Math.min(100, (a.bestandCent || 0) / a.zielCent * 100) : null;
    return `<div class="zeile klick" data-id="${a.id}" style="flex-wrap:wrap"><div class="haupt">${esc(a.name)}<small>${E(jahr(a) / 12)} im Monat · Ertrag ${String(a.renditeProzent || 0).replace('.', ',')} % p. a. · zurückgelegt ${E(a.bestandCent || 0, 0)}${a.zielCent ? ` · Ziel ${E(a.zielCent, 0)}${mon === 0 ? ' – erreicht ✓' : mon ? ` – in ${mon >= 24 ? (mon / 12).toFixed(1).replace('.', ',') + ' Jahren' : mon + ' Monaten'}` : ' – mit dieser Rate nicht erreichbar'}` : ''}</small>${anteil != null ? `<div class="meter" style="margin-top:6px;max-width:360px"><i style="width:${anteil}%"></i></div>` : ''}</div><b class="up">${EZ(jahr(a))}</b></div>`;
  }).join('') || '<div class="leer">Noch keine Sparposten. Gib einer Ausgabe den Tag „Sparen“ – dann zählt sie als Geld, das dir bleibt.</div>'}</section>`));
  $$('[data-id]', grid).forEach(r => r.onclick = () => ausgabeDialog(S.ausgaben.find(a => a.id === r.dataset.id), neuZ));
}

function analyse(box, neuZ) {
  const k = kennzahlen();
  const grid = h('<div class="grid"></div>'); box.append(grid);
  const q = (t, v) => v == null ? '–' : (v * 100).toFixed(1).replace('.', ',') + ' %';
  const bedarf = ausg().filter(a => a.prioritaet !== 'luxus').reduce((s, a) => s + jahr(a), 0), wunsch = ausg().filter(a => a.prioritaet === 'luxus').reduce((s, a) => s + jahr(a), 0), sp503 = Math.max(0, k.ueberschussJahr);
  const b = k.einnahmenJahr || 1;
  grid.append(h(`<section class="card c6"><h3>Quoten</h3>
    <div class="zrow"><span>Sparquote</span><b>${q('', k.einnahmenJahr ? k.ueberschussJahr / b : null)}</b></div>
    <div class="zrow"><span>Fixkosten-Quote</span><b>${q('', k.einnahmenJahr ? k.fixJahr / b : null)}</b></div>
    <div class="zrow"><span>Luxus-Anteil</span><b>${q('', k.einnahmenJahr ? k.luxJahr / b : null)}</b></div>
    <div class="zrow"><span>Notgroschen (3 Monate Fixkosten)</span><b>${E(k.fixJahr / 4, 0)}</b></div>
    <div class="zrow"><span>Notgroschen (6 Monate Fixkosten)</span><b>${E(k.fixJahr / 2, 0)}</b></div></section>`));
  grid.append(h(`<section class="card c6"><h3>50 / 30 / 20-Regel</h3>${[['Bedarf', bedarf, 50, '#8C93A0'], ['Wünsche', wunsch, 30, '#C9796B'], ['Sparen', sp503, 20, '#7FB9A6']].map(([n, v, soll, c]) => `<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between"><span>${n}</span><span><b>${(v / b * 100).toFixed(0)} %</b> <span class="mut">Ziel ${soll} %</span></span></div><div class="meter"><i style="width:${Math.min(100, v / b * 100)}%;background:${c}"></i></div></div>`).join('')}<p class="hinweis">Faustregel: die Hälfte für das Nötige, knapp ein Drittel für Wünsche, ein Fünftel zum Sparen.</p></section>`));
  // Jahresverlauf
  const werte = Array.from({ length: 12 }, (_, i) => ausg().reduce((s, a) => s + betragImMonat(a, i + 1), 0));
  const mx = Math.max(...werte, 1), avg = werte.reduce((s, v) => s + v, 0) / 12;
  grid.append(h(`<section class="card c12"><h3>Belastung je Monat <span class="norm mut">Ø ${E(avg, 0)}</span></h3><div class="bars" style="height:200px">${werte.map((v, i) => `<div class="bar"><em class="${v > avg * 1.15 ? 'warn' : ''}">${E(v, 0)}</em><div class="col"><div class="ob" style="height:100%;border:0"><div class="p" style="height:${v / mx * 100}%;${v > avg * 1.15 ? 'background:linear-gradient(180deg,#f0c27a,var(--warn))' : ''}"></div></div></div><span>${MON[i].slice(0, 3)}</span></div>`).join('')}</div><p class="hinweis" style="margin-top:8px">Orange: teure Monate (über 15 % über dem Schnitt) – dafür ist die Rücklage da.</p></section>`));
  // Kalender
  const jetzt = new Date(), m = jetzt.getMonth() + 1, tage = new Date(jetzt.getFullYear(), m, 0).getDate(), erster = (new Date(jetzt.getFullYear(), m - 1, 1).getDay() + 6) % 7;
  const proTag = {}; for (const a of posten()) { if (!INTERVALLE[a.intervall]?.kalender || !faelligImMonat(a, m)) continue; const t = Math.min(a.faelligTag || 1, tage); (proTag[t] ||= []).push(a); }
  grid.append(h(`<section class="card c7"><h3>${MON[m - 1]}: wann geht was ab?</h3><div class="kalender">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(t => `<div class="kopfzeile">${t}</div>`).join('')}${'<div class="leer"></div>'.repeat(erster)}${Array.from({ length: tage }, (_, i) => { const l = proTag[i + 1]; return `<div class="${l ? 'hat' : ''}" title="${l ? esc(l.map(a => a.name + ' ' + E(a.betragCent)).join('\n')) : ''}"><span>${i + 1}</span>${l ? `<b>${E(l.reduce((s, a) => s + a.betragCent, 0), 0)}</b>` : ''}</div>`; }).join('')}</div></section>`));
  // Kündigungskandidaten
  const kt = S.tags.find(t => t.name.toLowerCase().startsWith('kündbar'));
  const kk = ausg().filter(a => a.prioritaet === 'luxus' || (kt && (a.tags || []).includes(kt.id))).sort((a, b) => jahr(b) - jahr(a));
  const std = S.einstellungen.wochenstunden, lohn = std > 0 && k.einnahmenJahr > 0 ? k.einnahmenJahr / (std * 52) : null;
  grid.append(h(`<section class="card c5"><h3>Sparpotenzial</h3>${kk.map(a => `<div class="zrow"><span>${esc(a.name)}</span><b>${E(jahr(a), 0)}/Jahr${lohn ? ` <small class="mut">≈ ${(jahr(a) / lohn).toFixed(0)} Std. Arbeit</small>` : ''}</b></div>`).join('') || '<div class="leer">Keine Luxus- oder kündbaren Posten markiert</div>'}${kk.length ? `<p class="hinweis" style="margin-top:10px">Zusammen ${E(summe(kk), 0)} im Jahr.</p>` : ''}</section>`));
  // Was wäre wenn
  const ww = h(`<section class="card c12"><h3>Was wäre wenn?</h3><div class="felder"><label class="slider">Einnahmen <b id="fe">±0 %</b><input type="range" min="-50" max="50" value="0" id="se"></label><label class="slider">Ausgaben <b id="fa">±0 %</b><input type="range" min="-50" max="50" value="0" id="sa"></label></div>
    <div class="chips" style="margin:14px 0" id="weg">${ausg().sort((a, b) => jahr(b) - jahr(a)).slice(0, 20).map(a => `<button class="chip" data-id="${a.id}">ohne ${esc(a.name)}</button>`).join('')}</div><div class="kpis" style="margin:0" id="wwk"></div></section>`);
  grid.append(ww);
  const aus = new Set();
  const rechne = () => {
    const fE = 1 + $('#se', ww).value / 100, fA = 1 + $('#sa', ww).value / 100;
    $('#fe', ww).textContent = ($('#se', ww).value > 0 ? '+' : '') + $('#se', ww).value + ' %'; $('#fa', ww).textContent = ($('#sa', ww).value > 0 ? '+' : '') + $('#sa', ww).value + ' %';
    const n = kennzahlen({ fE, fA, aus });
    $('#wwk', ww).innerHTML = [['Einnahmen', n.einnahmenJahr, k.einnahmenJahr], ['Ausgaben', n.ausgabenJahr, k.ausgabenJahr], ['Frei', n.freiJahr, k.freiJahr], ['Sparquote', n.sparquote, k.sparquote, true]].map(([t, v, alt, p]) => `<div class="kpi"><small>${t}</small><b>${p ? (v != null ? v.toFixed(1).replace('.', ',') + ' %' : '–') : EZ(v, 0)}</b><small class="${(v - alt) > 0 === (t !== 'Ausgaben') ? 'up' : 'down'}">${v === alt ? 'unverändert' : p ? `vorher ${alt?.toFixed(1).replace('.', ',')} %` : `${v - alt > 0 ? '+' : '−'}${EZ(Math.abs(v - alt), 0)}`}</small></div>`).join('');
  };
  $('#se', ww).oninput = rechne; $('#sa', ww).oninput = rechne;
  $$('#weg .chip', ww).forEach(c => c.onclick = () => { aus.has(c.dataset.id) ? aus.delete(c.dataset.id) : aus.add(c.dataset.id); c.classList.toggle('on'); rechne(); });
  rechne();
}

function rechner(box) {
  const grid = h('<div class="grid"></div>'); box.append(grid);
  const vr = h(`<section class="card c7"><h3>Vermögensrechner</h3><div class="felder">
    <label class="feld">Startkapital (€)<input name="start" value="10000" inputmode="decimal"></label><label class="feld">Einzahlung je Monat (€)<input name="rate" value="300" inputmode="decimal"></label>
    <label class="feld">Erwartete Rendite p. a. (%)<input name="rendite" value="5" inputmode="decimal"></label><label class="feld">Laufzeit (Jahre)<input name="jahre" value="20" inputmode="numeric"></label>
    <label class="feld">Inflation p. a. (%)<input name="inflation" value="${S.einstellungen.inflation ?? 2}" inputmode="decimal"></label><label class="feld">Rate steigt jährlich um (%)<input name="stg" value="0" inputmode="decimal"></label></div>
    <div class="kpis" style="margin:16px 0" id="vk"></div><div id="vc"></div><p class="hinweis" style="margin-top:8px">Ändert nichts an deinen Daten. „Rendite“ meint den Ertrag einer Anlage (z. B. Gold, Aktien, Beteiligung) – keine Zinsen.</p></section>`);
  grid.append(vr);
  const vRechnen = () => {
    const d = formDaten(vr), n = v => eingabeZahl(v) || 0, J = Math.max(1, Math.min(60, Math.round(n(d.jahre))));
    const r = sparVerlauf(n(d.start) * 100, n(d.rate) * 1200, n(d.rendite), J, n(d.inflation), n(d.stg)), e = r[r.length - 1];
    $('#vk', vr).innerHTML = `<div class="kpi gold"><small>Endbetrag</small><b>${E(e.wert, 0)}</b></div><div class="kpi"><small>Eingezahlt</small><b>${E(e.eingezahlt, 0)}</b></div><div class="kpi"><small>Ertrag</small><b class="up">${E(e.wert - e.eingezahlt, 0)}</b></div><div class="kpi"><small>Kaufkraft heute</small><b>${E(e.kaufkraft, 0)}</b></div>`;
    const t0 = new Date().getFullYear();
    linie($('#vc', vr), r.map(x => ({ t: new Date(t0 + x.jahr, 0, 1).getTime(), wert: x.wert / 100 })), { zweite: r.map(x => ({ t: new Date(t0 + x.jahr, 0, 1).getTime(), wert: x.eingezahlt / 100 })), zweiteName: 'Eingezahlt', hoehe: 220, abNull: true, format: v => v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }) });
  };
  vr.addEventListener('input', vRechnen); vRechnen();
  const zr = h(`<section class="card c5"><h3>Sparziel-Rechner</h3><div class="felder" style="grid-template-columns:1fr">
    <label class="feld">Ziel (€)<input name="ziel" value="50000" inputmode="decimal"></label><label class="feld">Schon da (€)<input name="start" value="5000" inputmode="decimal"></label>
    <label class="feld">Rendite p. a. (%)<input name="rendite" value="4" inputmode="decimal"></label><label class="feld">In wie vielen Jahren?<input name="jahre" value="8" inputmode="numeric"></label></div>
    <div class="zsum" id="zk" style="font-size:36px"></div><p class="hinweis" id="zt"></p></section>`);
  grid.append(zr);
  const zRechnen = () => {
    const d = formDaten(zr), n = v => eingabeZahl(v) || 0, ziel = n(d.ziel), start = n(d.start), r = n(d.rendite) / 1200, m = Math.max(1, Math.round(n(d.jahre) * 12));
    const fv = start * (1 + r) ** m, rest = Math.max(0, ziel - fv);
    const rate = rest <= 0 ? 0 : r > 0 ? rest * r / ((1 + r) ** m - 1) : rest / m;
    $('#zk', zr).textContent = rate.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }) + ' / Monat';
    $('#zt', zr).textContent = rest <= 0 ? 'Schon mit dem vorhandenen Geld erreichbar.' : `So viel musst du ${m} Monate lang zurücklegen. Eingezahlt insgesamt ${(start + rate * m).toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })}.`;
  };
  zr.addEventListener('input', zRechnen); zRechnen();
}

function einrichten(box, neuZ) {
  const st = S.einstellungen;
  const grid = h('<div class="grid"></div>'); box.append(grid);
  const an = h(`<section class="card c6"><h3>Annahmen</h3><div class="felder">
    <label class="feld">Inflation p. a. (%)<input name="inflation" value="${String(st.inflation ?? 2).replace('.', ',')}"></label><label class="feld">Sparrate steigt jährlich (%)<input name="sparSteigerung" value="${String(st.sparSteigerung ?? 0).replace('.', ',')}"></label>
    <label class="feld">Arbeitsstunden je Woche<input name="wochenstunden" value="${st.wochenstunden || ''}" placeholder="für „Stunden Arbeit“"></label></div><div class="aktionen" style="margin-top:12px"><button class="btn gold" id="as">Speichern</button></div></section>`);
  grid.append(an);
  $('#as', an).onclick = () => { const d = formDaten(an); st.inflation = eingabeZahl(d.inflation) ?? 2; st.sparSteigerung = eingabeZahl(d.sparSteigerung) ?? 0; st.wochenstunden = eingabeZahl(d.wochenstunden) || 0; speichern(); toast('Gespeichert', { art: 'ok' }); };
  const lw = h(`<section class="card c6"><h3>Lohnwerk übernehmen</h3><p class="hinweis">Lade deine Lohnwerk-Sicherung (<code>lohnwerk-sicherung-….json</code>, in Lohnwerk unter Einstellungen → Sicherung speichern). Übernommen werden Einnahmen, Ausgaben, Sparposten, Tags, Zahlungswege und Konten des gewählten Profils. Zakat und Vermögen bleiben im Depot-Bereich.</p>
    <div class="aktionen" style="margin-top:12px"><button class="btn gold" id="lw">Sicherung laden</button><button class="btn" id="ex">Haushalt als JSON sichern</button></div></section>`);
  grid.append(lw);
  $('#lw', lw).onclick = () => { const i = h('<input type="file" accept=".json,application/json">'); i.onchange = async () => { try { lohnwerkLaden(JSON.parse(await i.files[0].text()), neuZ); } catch (e) { toast('Datei nicht lesbar: ' + e.message, { art: 'fehler' }); } }; i.click(); };
  $('#ex', lw).onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); a.download = `haushalt-${new Date().toISOString().slice(0, 10)}.json`; a.click(); };
  // Tags
  const tg = h(`<section class="card c4"><h3>Tags <button class="btn klein" id="tn">+ Tag</button></h3>${S.tags.map(t => `<div class="zeile"><div class="haupt"><span class="tagchip" style="color:${tagFarbe(t)};border-color:${tagFarbe(t)}55">${esc(t.name)}</span>${t.fest ? '<small>fest eingebaut</small>' : ''}</div>${t.fest ? '' : `<button class="btn text" data-te="${t.id}">ändern</button>`}</div>`).join('')}</section>`);
  grid.append(tg);
  $('#tn', tg).onclick = () => tagDialog(null, neuZ);
  $$('[data-te]', tg).forEach(b => b.onclick = () => tagDialog(S.tags.find(t => t.id === b.dataset.te), neuZ));
  const zw2 = h(`<section class="card c4"><h3>Zahlungswege <button class="btn klein" id="zn">+ Weg</button></h3>${S.zahlungswege.map(w => `<div class="zeile"><div class="haupt">${esc(w.name)}<small>${KONTOTYPEN[w.kontotyp] || ''}</small></div><button class="btn text" data-we="${w.id}">ändern</button></div>`).join('')}</section>`);
  grid.append(zw2);
  $('#zn', zw2).onclick = () => wegDialog(null, neuZ);
  $$('[data-we]', zw2).forEach(b => b.onclick = () => wegDialog(S.zahlungswege.find(w => w.id === b.dataset.we), neuZ));
  const kt = h(`<section class="card c4"><h3>Konten <button class="btn klein" id="kn">+ Konto</button></h3>${S.konten.map(k => `<div class="zeile"><div class="haupt">${esc(k.name)}<small>${KONTOTYPEN[k.typ] || ''}</small></div><button class="btn text" data-ke="${k.id}">×</button></div>`).join('') || '<div class="leer">Keine Konten</div>'}<p class="hinweis">Nur zur Zuordnung von Einnahmen. Kontostände pflegst du im Vermögen unter „Konten &amp; Immobilien“.</p></section>`);
  grid.append(kt);
  $('#kn', kt).onclick = () => { const f = h(`<div class="felder"><label class="feld">Name<input name="name"></label><label class="feld">Typ<select name="typ">${Object.entries(KONTOTYPEN).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>`); dialog({ titel: 'Konto', inhalt: f, knoepfe: [{ text: 'Abbrechen' }, { text: 'Anlegen', art: 'gold', aktion: () => { const d = formDaten(f); if (!d.name) return false; S.konten.push({ id: id('ko'), ...d }); speichern(); neuZ(); } }] }); };
  $$('[data-ke]', kt).forEach(b => b.onclick = () => { S.konten = S.konten.filter(k => k.id !== b.dataset.ke); speichern(); neuZ(); });
  const rs = h(`<section class="card c12"><h3>Zurücksetzen</h3><p class="hinweis">Löscht alle Haushaltsdaten (nicht das Depot). Zur Sicherheit vorher „Haushalt als JSON sichern“.</p><div class="aktionen" style="margin-top:10px"><button class="btn gefahr" id="rs">Haushalt leeren</button></div></section>`);
  grid.append(rs);
  $('#rs', rs).onclick = async () => { if (!await bestaetigen('Haushalt leeren?', 'Alle Einnahmen, Ausgaben, Tags und Zahlungswege werden gelöscht.')) return; S = neu(); speichern(); neuZ(); };
}

function lohnwerkLaden(roh, neuZ) {
  const profile = Array.isArray(roh.profile) ? roh.profile : roh.einnahmen ? [roh] : [];
  if (!profile.length) throw new Error('Keine Lohnwerk-Daten gefunden');
  const nehmen = p => {
    const tags = (p.tags || []).map(t => ({ id: t.id, name: t.name, farbe: t.farbe || 'p7', fest: t.id === SPAR }));
    if (!tags.some(t => t.id === SPAR)) tags.unshift({ id: SPAR, name: 'Sparen', farbe: 'p2', fest: true });
    S = { einnahmen: p.einnahmen || [], ausgaben: (p.ausgaben || []).filter(a => !a.zakatRest), tags, zahlungswege: p.zahlungswege?.length ? p.zahlungswege : neu().zahlungswege, konten: p.konten || [],
      einstellungen: { ansicht: roh.einstellungen?.ansicht || 'monat', inflation: roh.einstellungen?.inflation ?? 2, sparSteigerung: roh.einstellungen?.sparSteigerung ?? 0, wochenstunden: roh.einstellungen?.wochenstunden || 0, hochrechnungJahre: roh.einstellungen?.hochrechnungJahre || 10 } };
    speichern(); toast(`Übernommen: ${S.einnahmen.length} Einnahmen, ${S.ausgaben.length} Ausgaben`, { art: 'ok' }); reiter = 'uebersicht'; neuZ();
  };
  if (profile.length === 1) return nehmen(profile[0]);
  const f = h(`<div><label class="feld">Welches Profil?<select name="p">${profile.map((p, i) => `<option value="${i}" ${p.id === roh.aktivesProfil ? 'selected' : ''}>${esc(p.name)} (${(p.ausgaben || []).length} Ausgaben)</option>`).join('')}</select></label></div>`);
  dialog({ titel: 'Lohnwerk-Profil wählen', inhalt: f, knoepfe: [{ text: 'Abbrechen' }, { text: 'Übernehmen', art: 'gold', aktion: () => nehmen(profile[+formDaten(f).p]) }] });
}

// ---------- Dialoge ----------
const intervallSelect = w => `<select name="intervall">${Object.entries(INTERVALLE).map(([k, v]) => `<option value="${k}" ${k === (w || 'monatlich') ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`;
const zahlFeld = c => c != null ? String(c / 100).replace('.', ',') : '';

function einnahmeDialog(e, neuZ) {
  const f = h(`<div class="felder"><label class="feld">Bezeichnung<input name="name" value="${esc(e?.name || '')}" placeholder="z. B. Gehalt"></label>
    <label class="feld">Betrag (netto)<input name="betrag" inputmode="decimal" value="${zahlFeld(e?.betragCent)}" placeholder="z. B. 2850 oder 2400+450"></label>
    <label class="feld">Rhythmus${intervallSelect(e?.intervall)}</label><label class="feld">Eingang am<input name="eingangTag" type="number" min="1" max="31" value="${e?.eingangTag || 1}"></label>
    <label class="feld">Konto<select name="kontoId"><option value="">–</option>${S.konten.map(k => `<option value="${k.id}" ${e?.kontoId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label>
    <label class="check" style="align-self:end"><input type="checkbox" name="aktiv" ${e?.aktiv === false ? '' : 'checked'}> aktiv</label>
    <label class="feld ganz">Notiz<input name="notiz" value="${esc(e?.notiz || '')}"></label></div>`);
  const kn = [{ text: 'Abbrechen' }, { text: 'Speichern', art: 'gold', aktion: () => {
    const d = formDaten(f), b = eingabeZahl(d.betrag); if (!d.name || b == null) { toast('Name und Betrag angeben', { art: 'fehler' }); return false; }
    const neuE = { ...(e || { id: id('ei'), art: 'netto' }), name: d.name.trim(), betragCent: Math.round(b * 100), intervall: d.intervall, eingangTag: +d.eingangTag || 1, kontoId: d.kontoId || null, aktiv: d.aktiv, notiz: d.notiz };
    if (e) Object.assign(e, neuE); else S.einnahmen.push(neuE); speichern(); neuZ();
  } }];
  if (e) kn.unshift({ text: 'Löschen', art: 'gefahr', aktion: () => { const i = S.einnahmen.indexOf(e); S.einnahmen.splice(i, 1); speichern(); neuZ(); toast('Gelöscht', { rueckgaengig: () => { S.einnahmen.splice(i, 0, e); speichern(); neuZ(); } }); } });
  dialog({ titel: e ? 'Einnahme ändern' : 'Neue Einnahme', inhalt: f, knoepfe: kn });
}

function ausgabeDialog(a, neuZ) {
  const t = new Set(a?.tags || []);
  const f = h(`<div class="felder"><label class="feld">Bezeichnung<input name="name" value="${esc(a?.name || '')}" placeholder="z. B. Miete, Strom, Netflix"></label>
    <label class="feld">Betrag je Zahlung<input name="betrag" inputmode="decimal" value="${zahlFeld(a?.betragCent)}" placeholder="z. B. 45 oder 30*3"></label>
    <label class="feld">Rhythmus${intervallSelect(a?.intervall)}</label>
    <label class="feld">Zahlungsweg<select name="zahlungsweg">${S.zahlungswege.map(w => `<option value="${w.id}" ${a?.zahlungsweg === w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>
    <label class="feld">Fällig am (Tag)<input name="faelligTag" type="number" min="1" max="31" value="${a?.faelligTag || 1}"></label>
    <label class="feld">Erster Monat<select name="startMonat">${MON.map((m, i) => `<option value="${i + 1}" ${(a?.startMonat || 1) === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    <label class="feld">Art<select name="prioritaet">${Object.entries(PRIO).map(([k, v]) => `<option value="${k}" ${(a?.prioritaet || 'variabel') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="check" style="align-self:end"><input type="checkbox" name="aktiv" ${a?.aktiv === false ? '' : 'checked'}> aktiv</label>
    <div class="feld ganz">Tags<div class="chips" id="tagw">${S.tags.map(x => `<button class="chip ${t.has(x.id) ? 'on' : ''}" data-t="${x.id}">${esc(x.name)}</button>`).join('')}</div></div>
    <div class="ganz felder" id="sparF" style="display:${t.has(SPAR) ? 'grid' : 'none'}">
      <label class="feld">Schon zurückgelegt (€)<input name="bestand" inputmode="decimal" value="${zahlFeld(a?.bestandCent)}"></label>
      <label class="feld">Erwartete Rendite p. a. (%)<input name="rendite" inputmode="decimal" value="${a?.renditeProzent ? String(a.renditeProzent).replace('.', ',') : ''}" placeholder="z. B. Gold, Aktien"></label>
      <label class="feld">Sparziel (€)<input name="ziel" inputmode="decimal" value="${zahlFeld(a?.zielCent)}" placeholder="optional"></label></div>
    <label class="feld ganz">Notiz<input name="notiz" value="${esc(a?.notiz || '')}"></label><div class="ganz hinweis" id="vorschau"></div></div>`);
  $$('#tagw .chip', f).forEach(c => c.onclick = ev => { ev.preventDefault(); t.has(c.dataset.t) ? t.delete(c.dataset.t) : t.add(c.dataset.t); c.classList.toggle('on'); $('#sparF', f).style.display = t.has(SPAR) ? 'grid' : 'none'; });
  const vor = () => { const d = formDaten(f), b = eingabeZahl(d.betrag); $('#vorschau', f).textContent = b != null ? `= ${E(Math.round(b * 100) * INTERVALLE[d.intervall].faktor / 12)} im Monat · ${E(Math.round(b * 100) * INTERVALLE[d.intervall].faktor)} im Jahr` : ''; };
  f.addEventListener('input', vor); vor();
  const kn = [{ text: 'Abbrechen' }, { text: 'Speichern', art: 'gold', aktion: () => {
    const d = formDaten(f), b = eingabeZahl(d.betrag); if (!d.name || b == null) { toast('Name und Betrag angeben', { art: 'fehler' }); return false; }
    const neuA = { ...(a || { id: id('au') }), name: d.name.trim(), betragCent: Math.round(b * 100), intervall: d.intervall, zahlungsweg: d.zahlungsweg, faelligTag: +d.faelligTag || 1, startMonat: +d.startMonat || 1, prioritaet: d.prioritaet, aktiv: d.aktiv, tags: [...t], notiz: d.notiz,
      bestandCent: Math.round((eingabeZahl(d.bestand) || 0) * 100), renditeProzent: eingabeZahl(d.rendite) || 0, zielCent: Math.round((eingabeZahl(d.ziel) || 0) * 100) };
    if (a) Object.assign(a, neuA); else S.ausgaben.push(neuA); speichern(); neuZ();
  } }];
  if (a) {
    kn.unshift({ text: 'Duplizieren', aktion: () => { S.ausgaben.push({ ...structuredClone(a), id: id('au'), name: a.name + ' (Kopie)' }); speichern(); neuZ(); } });
    kn.unshift({ text: 'Löschen', art: 'gefahr', aktion: () => { const i = S.ausgaben.indexOf(a); S.ausgaben.splice(i, 1); speichern(); neuZ(); toast('Gelöscht', { rueckgaengig: () => { S.ausgaben.splice(i, 0, a); speichern(); neuZ(); } }); } });
  }
  dialog({ titel: a ? 'Ausgabe ändern' : 'Neue Ausgabe', inhalt: f, breit: true, knoepfe: kn });
}

function tagDialog(t, neuZ) {
  const f = h(`<div class="felder"><label class="feld">Name<input name="name" value="${esc(t?.name || '')}"></label><label class="feld">Farbe<select name="farbe">${Object.entries(TAGFARBE).map(([k, c], i) => `<option value="${k}" ${t?.farbe === k ? 'selected' : ''} style="color:${c}">${['Blau', 'Grün', 'Ocker', 'Mauve', 'Petrol', 'Terrakotta', 'Schiefer', 'Oliv'][i]}</option>`).join('')}</select></label></div>`);
  const kn = [{ text: 'Abbrechen' }, { text: 'Speichern', art: 'gold', aktion: () => { const d = formDaten(f); if (!d.name) return false; if (t) Object.assign(t, d); else S.tags.push({ id: id('tg'), ...d }); speichern(); neuZ(); } }];
  if (t) kn.unshift({ text: 'Löschen', art: 'gefahr', aktion: () => { S.tags = S.tags.filter(x => x !== t); for (const a of S.ausgaben) a.tags = (a.tags || []).filter(x => x !== t.id); speichern(); neuZ(); } });
  dialog({ titel: t ? 'Tag ändern' : 'Neuer Tag', inhalt: f, knoepfe: kn });
}
function wegDialog(w, neuZ) {
  const f = h(`<div class="felder"><label class="feld">Name<input name="name" value="${esc(w?.name || '')}" placeholder="z. B. PayPal"></label><label class="feld">Geld kommt von<select name="kontotyp">${Object.entries(KONTOTYPEN).map(([k, v]) => `<option value="${k}" ${w?.kontotyp === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>`);
  const kn = [{ text: 'Abbrechen' }, { text: 'Speichern', art: 'gold', aktion: () => { const d = formDaten(f); if (!d.name) return false; if (w) Object.assign(w, d); else S.zahlungswege.push({ id: id('zw'), ...d }); speichern(); neuZ(); } }];
  if (w && S.zahlungswege.length > 1) kn.unshift({ text: 'Löschen', art: 'gefahr', aktion: () => { S.zahlungswege = S.zahlungswege.filter(x => x !== w); speichern(); neuZ(); } });
  dialog({ titel: w ? 'Zahlungsweg ändern' : 'Neuer Zahlungsweg', inhalt: f, knoepfe: kn });
}
