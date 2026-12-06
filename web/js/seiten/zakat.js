import { api, h, $, $$, eur, kurs, esc, datum, toast, eingabeZahl, formDaten, heuteIso, bestaetigen } from '../basis.js';
import { ARTEN } from '../dialoge.js';
import { laden } from '../app.js';

const HIJRI = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' });
const hijri = d => Object.fromEntries(HIJRI.formatToParts(d).filter(x => x.type !== 'literal').map(x => [x.type, parseInt(x.value)]));
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function zeigen(main) {
  const z = await api('/zakat');
  const e = z.einstellungen || {};
  main.append(h(`<div class="kopf"><div><div class="eyebrow">Mit Live-Kursen · heute ${esc(z.heuteHijri)}</div><h1>Zakat</h1></div></div>`));
  const grid = h('<div class="grid"></div>'); main.append(grid);

  grid.append(h(`<section class="card c7 zakat-karte"><h3>Ergebnis <span class="pill ${z.erreicht ? 'neu' : 'grau'}">${z.erreicht ? 'Nisab erreicht' : 'Nisab nicht erreicht'}</span></h3>
    <small class="mut">${z.erreicht ? 'Fällige Zakat bei heutigen Kursen' : 'Derzeit keine Zakat fällig'}</small>
    <div class="zsum" style="font-size:56px">${eur(z.faellig, 2)}</div>
    <div class="hinweis">${z.satz.toString().replace('.', ',')} % von ${eur(z.summe, 2)} zakatfähigem Vermögen${z.faellig ? ` · monatlich zurücklegen: <b>${eur(z.monatlich, 2)}</b>` : ''}</div>
    <div style="margin:18px 0 6px;display:flex;justify-content:space-between" class="hinweis"><span>Nisab ${eur(z.nisab, 0)}</span><span>${z.nisabFaktor ? z.nisabFaktor.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' × erreicht' : ''}</span></div>
    <div class="meter"><i style="width:${Math.min(100, (z.nisabFaktor || 0) * 100)}%"></i></div>
    <div class="grid" style="grid-template-columns:repeat(3,1fr);gap:10px;margin-top:20px">
      <div class="kpi" style="padding:12px"><small>Schon gezahlt</small><b style="font-size:20px">${eur(z.gezahlt, 0)}</b></div>
      <div class="kpi" style="padding:12px"><small>Noch offen</small><b style="font-size:20px" class="gold">${eur(z.offen, 0)}</b></div>
      <div class="kpi" style="padding:12px"><small>Stichtag</small><b style="font-size:20px">${z.stichtag ? datum(z.stichtag) : '–'}</b><small>${z.tageBis != null ? `in ${z.tageBis} Tagen` : 'festlegen ↓'}</small></div>
    </div>
    ${z.riba ? `<div class="box-hinweis warn" style="margin-top:16px"><b>${eur(z.riba, 2)} erhaltene Zinsen</b> sind nicht dein Vermögen und nicht Teil der Zakat. Sie sollten ohne Belohnungsabsicht abgegeben werden (z. B. für gemeinnützige Zwecke).</div>` : ''}
  </section>`));

  grid.append(h(`<section class="card c5"><h3>Live-Preise</h3>
    <div class="zrow"><span>Gold je Gramm</span><b>${kurs(z.goldProGramm)}</b></div>
    <div class="zrow"><span>Silber je Gramm</span><b>${kurs(z.silberProGramm)}</b></div>
    <div class="zrow"><span>Nisab Gold (85 g)</span><b>${eur(z.goldProGramm * 85, 0)}</b></div>
    <div class="zrow"><span>Nisab Silber (595 g)</span><b>${eur(z.silberProGramm * 595, 0)}</b></div>
    <p class="hinweis" style="margin-top:12px">Gold und Silber kommen als Spotpreis (gold-api.com) in Euro umgerechnet und werden alle 3 Minuten aktualisiert.</p></section>`));

  grid.append(h(`<section class="card c7"><h3>Aufstellung</h3><div class="scroll"><table><thead><tr><th>Posten</th><th class="r">Wert</th><th class="r">zakatfähig</th><th>Grund</th></tr></thead><tbody>
    ${z.zeilen.map(r => `<tr><td>${esc(r.name)} <small class="mut">${esc(ARTEN[r.art] || '')}</small></td><td class="r">${eur(r.wert, 0)}</td><td class="r ${r.art === 'schuld' && r.zakatfaehig ? 'down' : ''}">${eur(r.zakatfaehig, 0)}</td><td class="mut" style="white-space:normal">${esc(r.grund)}</td></tr>`).join('')}
    <tr><td><b>Summe</b></td><td></td><td class="r"><b>${eur(z.summe, 0)}</b></td><td></td></tr></tbody></table></div>
    <p class="hinweis" style="margin-top:12px">Ob ein Posten zählt, stellst du beim Wert ein (Kurse → Wert bearbeiten, bzw. Konten &amp; Immobilien → …).</p></section>`));

  const monate = z.monate;
  const ein = h(`<section class="card c5"><h3>Einstellungen</h3><div class="felder" style="grid-template-columns:1fr">
    <label class="feld">Rechtsschule<select name="schule"><option value="hanafi">Hanafi</option><option value="schafii">Schafi'i / Maliki / Hanbali</option></select></label>
    <label class="feld">Nisab nach<select name="basis"><option value="gold">Gold (85 g)</option><option value="silber">Silber (595 g)</option></select></label>
    <label class="feld">Stichtag (islamischer Kalender)<div style="display:flex;gap:8px"><select name="htag" style="width:90px">${Array.from({ length: 30 }, (_, i) => `<option>${i + 1}</option>`).join('')}</select><select name="hmonat"><option value="">– wählen –</option>${monate.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></div></label>
    <label class="feld">… oder ein gewöhnliches Datum umrechnen<input type="date" name="gdatum"></label>
    <label class="feld">Aktien &amp; Fonds zählen mit (%)<input name="aktienAnteil" inputmode="decimal" value="${e.aktienAnteil ?? 100}"><small>100 % = voller Marktwert (vorsichtig). Manche Gelehrte erlauben bei langfristig gehaltenen Aktien nur den zakatfähigen Anteil des Firmenvermögens (oft ca. 25–30 %).</small></label>
    <label class="check"><input type="checkbox" name="schuldenAbziehen" ${e.schuldenAbziehen !== false ? 'checked' : ''}> fällige Schulden abziehen</label>
    <label class="check"><input type="checkbox" name="solarjahr" ${e.solarjahr ? 'checked' : ''}> nach Sonnenjahr rechnen (2,577 % statt 2,5 %)</label>
    <div class="aktionen"><button class="btn gold" id="speichern">Speichern</button>${z.stichtag ? '<button class="btn" id="ics">Stichtag in den Kalender</button>' : ''}</div>
  </div></section>`);
  grid.append(ein);
  $('[name=schule]', ein).value = e.schule || 'hanafi';
  $('[name=basis]', ein).value = e.basis || 'gold';
  if (e.hijri) { $('[name=htag]', ein).value = e.hijri.tag; $('[name=hmonat]', ein).value = e.hijri.monat; }
  $('[name=schule]', ein).onchange = ev => { $('[name=schuldenAbziehen]', ein).checked = ev.target.value === 'hanafi'; };
  $('[name=gdatum]', ein).onchange = ev => { if (!ev.target.value) return; const hh = hijri(new Date(ev.target.value + 'T12:00')); $('[name=htag]', ein).value = hh.day; $('[name=hmonat]', ein).value = hh.month; toast(`= ${hh.day}. ${monate[hh.month - 1]} ${hh.year} AH`); };
  $('#speichern', ein).onclick = async () => {
    const d = formDaten(ein);
    await api('/zakat', { methode: 'PUT', daten: { schule: d.schule, basis: d.basis, hijri: d.hmonat ? { monat: +d.hmonat, tag: +d.htag } : null, aktienAnteil: Math.max(0, Math.min(100, eingabeZahl(d.aktienAnteil) ?? 100)), schuldenAbziehen: d.schuldenAbziehen, solarjahr: d.solarjahr } });
    toast('Gespeichert', { art: 'ok' }); laden();
  };
  if (z.stichtag) $('#ics', ein).onclick = () => {
    const d = z.stichtag.replace(/-/g, ''), n = new Date(z.stichtag + 'T12:00'); n.setDate(n.getDate() + 1);
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Depot-Cockpit//DE', 'BEGIN:VEVENT', `UID:zakat-${d}@depot-cockpit`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${iso(n).replace(/-/g, '')}`, `SUMMARY:Zakat-Stichtag · ${z.stichtagHijri}`, `DESCRIPTION:Geschätzt ${eur(z.faellig, 2)} bei den Kursen vom ${datum(heuteIso())}`, 'BEGIN:VALARM', 'TRIGGER:-PT12H', 'ACTION:DISPLAY', 'DESCRIPTION:Zakat-Stichtag morgen', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = `zakat-stichtag-${z.stichtag}.ics`; a.click();
  };

  // Zahlungen
  const zahl = h(`<section class="card c7"><h3>Schon entrichtet <span class="norm mut">seit dem letzten Stichtag${z.letzterStichtag ? ' (' + datum(z.letzterStichtag) + ')' : ''}</span></h3>
    <div id="zl">${z.zahlungen.map(p => `<div class="zeile"><div class="haupt">${esc(p.empfaenger)}<small>${p.datum ? datum(p.datum) : 'ohne Datum'}</small></div><b>${eur(p.betrag, 2)}</b><button class="btn text" data-del="${p.id}">×</button></div>`).join('') || '<div class="leer">Noch nichts eingetragen</div>'}</div>
    <div class="felder" style="grid-template-columns:2fr 1fr 1fr auto;align-items:end;margin-top:14px"><label class="feld">Empfänger<input name="empfaenger" placeholder="z. B. Waisenhaus"></label><label class="feld">Betrag<input name="betrag" inputmode="decimal"></label><label class="feld">Datum<input type="date" name="datum" value="${heuteIso()}"></label><button class="btn gold" id="zadd">Hinzufügen</button></div></section>`);
  grid.append(zahl);
  $('#zadd', zahl).onclick = async () => { const d = formDaten(zahl); const b = eingabeZahl(d.betrag); if (!d.empfaenger || !b) return toast('Empfänger und Betrag eingeben', { art: 'fehler' }); await api('/zakat/zahlungen', { methode: 'POST', daten: { empfaenger: d.empfaenger, betrag: b, datum: d.datum } }); laden(); };
  $$('[data-del]', zahl).forEach(b => b.onclick = async () => { if (await bestaetigen('Zahlung löschen?', 'Der Eintrag wird entfernt.')) { await api('/zakat/zahlungen/' + b.dataset.del, { methode: 'DELETE' }); laden(); } });

  // Hidschri-Kalender
  const heute = new Date(); heute.setHours(12);
  const hj = hijri(heute).year, starts = [];
  const d = new Date(heute); d.setDate(d.getDate() - 360);
  for (let i = 0; i < 760 && starts.length < 12; i++) { const x = hijri(d); if (x.year === hj && x.day === 1) starts.push({ monat: x.month, datum: iso(d) }); d.setDate(d.getDate() + 1); }
  const ramadan = starts.find(s => s.monat === 9);
  const bisR = ramadan ? Math.round((new Date(ramadan.datum + 'T12:00') - heute) / 864e5) : null;
  grid.append(h(`<section class="card c5"><h3>Jahr ${hj} AH</h3>${starts.map(s => `<div class="zrow"><span${s.monat === 9 ? ' class="gold"' : ''}>${monate[s.monat - 1]}</span><b>${datum(s.datum)}</b></div>`).join('')}
    ${bisR != null && bisR > 0 ? `<p class="hinweis" style="margin-top:10px">Ramadan beginnt voraussichtlich in <b>${bisR} Tagen</b>.</p>` : ''}<p class="hinweis" style="margin-top:6px">Umm-al-Qura-Rechnung – vor Ort kann der Monatsbeginn 1–2 Tage abweichen.</p></section>`));

  grid.append(h(`<section class="card c12"><h3>Wissen</h3>${WISSEN.map(([t, x]) => `<details class="klapp" style="border-bottom:1px solid var(--line);padding:12px 0"><summary style="cursor:pointer;font-weight:500">${t}</summary><div class="hinweis" style="margin-top:8px;font-size:13.5px">${x}</div></details>`).join('')}</section>`));
}

const WISSEN = [
  ['Was ist Zakat und wann wird sie fällig?', 'Zakat ist eine der fünf Säulen des Islam: 2,5 % auf das Vermögen, das am Stichtag die Mindestgrenze (Nisab) erreicht und ein volles Mondjahr (Hawl) in deinem Besitz war. Sie wird nach dem Stichtag fällig. Vorauszahlung in Raten über das Jahr ist nach der Mehrheit der Gelehrten erlaubt.'],
  ['Gold oder Silber als Nisab?', 'Der Nisab entspricht 85 g Gold oder 595 g Silber. Weil Silber heute viel weniger wert ist, ist der Silber-Nisab deutlich niedriger – damit wird Zakat früher fällig (vorsichtiger, mehr Nutzen für Bedürftige). Viele heutige Räte nehmen für Geldvermögen den Gold-Nisab. Beides wird vertreten.'],
  ['Was zählt – und was nicht?', 'Es zählen: Bargeld, Kontoguthaben, Gold und Silber, Krypto (nach den meisten heutigen Ansichten wie Geld bzw. Handelsware), Aktien und Fonds, Handelsware und sichere Forderungen. Nicht zählen: die selbst genutzte Wohnung, das eigene Auto, Hausrat. Bei vermieteten Immobilien zählen nur die Mieteinnahmen, soweit sie am Stichtag noch da sind. Getragener Goldschmuck: nach Hanafi zakatpflichtig, nach den anderen Rechtsschulen meist nicht.'],
  ['Aktien: voller Wert oder Anteil?', 'Wer Aktien zum Handeln hält, zahlt auf den vollen Marktwert. Bei langfristig gehaltenen Aktien erlauben manche Gelehrte, nur den Anteil zu rechnen, der auf zakatfähiges Firmenvermögen (Bargeld, Forderungen, Vorräte) entfällt. Wer unsicher ist, nimmt den vollen Wert.'],
  ['Schulden', 'Nach hanafitischer Lehre werden fällige Schulden vom Vermögen abgezogen. Bei langfristigen Krediten wird meist nur die in diesem Jahr fällige Rate abgezogen. Die anderen Rechtsschulen sind hier zurückhaltender.'],
  ['Zinsen (Riba)', 'Zinsen sind kein eigenes Vermögen. Sie gehören nicht in die Zakat-Rechnung und sollen ohne Belohnungsabsicht abgegeben werden. Zakat darf nicht mit Zinsgeld bezahlt werden.'],
  ['Wer darf Zakat empfangen?', 'Die acht Gruppen aus Sure 9, Vers 60: Arme, Bedürftige, die Zakat-Verwalter, Menschen, deren Herzen gewonnen werden sollen, zum Freikauf, Verschuldete, auf dem Weg Allahs und Reisende in Not.'],
  ['Mondjahr oder Sonnenjahr', 'Zakat richtet sich nach dem Mondjahr (354 Tage). Wer nach dem Sonnenjahr rechnet, nimmt nach verbreiteter Empfehlung 2,577 % statt 2,5 %, weil das Sonnenjahr 11 Tage länger ist.'],
  ['Wichtiger Hinweis', 'Dieser Rechner ist eine Hilfe, keine Rechtsauskunft (Fatwa). Bei Unklarheiten frag jemanden, der sich auskennt.'],
];
