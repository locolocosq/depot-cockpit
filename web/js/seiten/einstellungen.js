import { api, h, $, esc, toast, eingabeZahl, formDaten, datum, bestaetigen } from '../basis.js';

export async function zeigen(main) {
  const [e, st] = await Promise.all([api('/einstellungen'), api('/status')]);
  const m = e.meldungen || {};
  main.append(h(`<div class="kopf"><div><div class="eyebrow">Version ${esc(e.version)}</div><h1>Einstellungen</h1></div></div>`));
  const grid = h('<div class="grid"></div>'); main.append(grid);
  const mk = h(`<section class="card c6"><h3>Meldungen</h3><div class="felder" style="grid-template-columns:1fr">
    <label class="feld">Melden ab Tagesbewegung von (%)<input name="bewegungProzent" inputmode="decimal" value="${m.bewegungProzent ?? 5}"></label>
    <label class="feld">Haltefrist-Hinweis wie viele Tage vorher<input name="haltefristTage" inputmode="numeric" value="${m.haltefristTage ?? 14}"></label>
    <label class="feld">ntfy-Adresse fürs Handy<input name="ntfyUrl" value="${esc(m.ntfyUrl || '')}" placeholder="https://ntfy.sh/mein-geheimer-kanal-name"><small>In der ntfy-App denselben Kanal abonnieren. Den Namen lang und zufällig wählen – jeder, der ihn kennt, kann mitlesen.</small></label>
    <div class="aktionen"><button class="btn gold" id="ms">Speichern</button><button class="btn" id="mt">Testmeldung senden</button></div></div></section>`);
  grid.append(mk);
  $('#ms', mk).onclick = async () => { const d = formDaten(mk); await api('/einstellungen', { methode: 'PUT', daten: { meldungen: { bewegungProzent: eingabeZahl(d.bewegungProzent) || 5, haltefristTage: Math.round(eingabeZahl(d.haltefristTage) || 14), ntfyUrl: d.ntfyUrl.trim() } } }); toast('Gespeichert', { art: 'ok' }); };
  $('#mt', mk).onclick = async () => { await $('#ms', mk).onclick(); await api('/meldungen/test', { methode: 'POST' }); toast('Testmeldung erzeugt – schau in Meldungen bzw. aufs Handy'); };

  if (e.lokal) return lokaleKarten(grid, e, st);

  const sk = h(`<section class="card c6"><h3>Sicherung</h3>
    <p class="hinweis">Das Cockpit sichert die Datenbank einmal am Tag automatisch und hebt die letzten 30 Sicherungen auf. Letzte Sicherung: <b>${e.letzteSicherung ? datum(e.letzteSicherung) : 'noch keine'}</b>.</p>
    <div class="felder" style="grid-template-columns:1fr;margin-top:14px">
      <label class="feld">Datenordner<input value="${esc(e.daten)}" readonly></label>
      <label class="feld">Zusätzlich sichern nach (z. B. NAS oder OneDrive)<input name="sicherungOrdner" value="${esc(e.sicherungOrdner || '')}" placeholder="\\\\NAS\\Sicherung\\Depot oder D:\\Backup"></label>
      <div class="aktionen"><button class="btn gold" id="ss">Speichern</button><button class="btn" id="jetzt">Jetzt sichern</button><a class="btn" href="/api/export/buchungen.csv">Buchungen als CSV</a></div></div></section>`);
  grid.append(sk);
  $('#ss', sk).onclick = async () => { await api('/einstellungen', { methode: 'PUT', daten: { sicherungOrdner: $('[name=sicherungOrdner]', sk).value.trim() } }); toast('Gespeichert', { art: 'ok' }); };
  $('#jetzt', sk).onclick = async () => { const r = await api('/sicherung', { methode: 'POST' }); toast('Gesichert: ' + r.datei, { art: 'ok', dauer: 8000 }); };

  grid.append(h(`<section class="card c12"><h3>Claude anbinden (MCP)</h3>
    <p class="hinweis">Über die MCP-Schnittstelle liest Claude deinen Bestand und trägt neue Buchungen ein – immer erst als Probelauf mit Doppelungsprüfung, dann nur die neuen Zeilen. Eingerichtet wird sie einmal in Claude Code:</p>
    <pre class="mono" style="background:#0E0E11;border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:12px 0;white-space:pre-wrap">claude mcp add --scope user depot-cockpit -- node "${esc(e.daten.replace(/\\daten$/, ''))}\\mcp\\server.js"</pre>
    <p class="hinweis">Danach einfach schreiben: „Trag diese Bitvavo-Liste ins Depot-Cockpit ein“ und die Datei anhängen. Werkzeuge: Übersicht, Werte, Buchungen suchen, Import prüfen/ausführen/rückgängig, Wertstand setzen, Beleg ablegen, Zakat, Meldungen.</p></section>`));
  grid.append(h(`<section class="card c12"><h3>Kurse</h3><p class="hinweis">Kurse kommen von Yahoo Finance (Krypto, Aktien, ETFs, Edelmetall-Verlauf) und gold-api.com (Edelmetall-Spotpreis). Sie werden alle 3 Minuten geholt. Letzter Abruf: <b>${st.letzteKurse ? new Date(st.letzteKurse).toLocaleString('de-DE') : '–'}</b>${st.kursFehler?.length ? `<br><span class="warn">Fehler: ${esc(st.kursFehler.join(' · '))}</span>` : ''}</p></section>`));
}

// Browser-Version (GitHub-Seite): Daten liegen nur auf diesem Gerät.
function lokaleKarten(grid, e, st) {
  const L = globalThis.__depotLokal;
  const dk = h(`<section class="card c6"><h3>Daten auf diesem Gerät</h3>
    <p class="hinweis">Alles, was du hier eingibst, bleibt <b>nur in diesem Browser auf diesem Gerät</b>. Nichts geht an GitHub oder einen Server. Löschst du die Browserdaten, ist alles weg – lade darum ab und zu eine Sicherung herunter.</p>
    <p class="hinweis" style="margin-top:8px">Die Sicherung ist dieselbe Datei wie in der PC-Version: Du kannst sie dort als <span class="mono">daten\depot.db</span> einsetzen oder eine Sicherung vom PC hier laden.</p>
    <div class="aktionen" style="margin-top:14px"><button class="btn gold" id="dl">Sicherung herunterladen</button><label class="btn">Sicherung laden<input type="file" id="ul" accept=".db,.sqlite,application/octet-stream" hidden></label><a class="btn" href="/api/export/buchungen.csv">Buchungen als CSV</a></div>
    <div class="aktionen" style="margin-top:10px"><button class="btn" id="weg" style="color:var(--down)">Alle Daten auf diesem Gerät löschen</button></div></section>`);
  grid.append(dk);
  $('#dl', dk).onclick = () => L.herunterladen();
  $('#ul', dk).onchange = async ev => {
    const f = ev.target.files[0]; if (!f) return;
    if (!await bestaetigen('Sicherung laden?', `„${f.name}“ ersetzt die jetzigen Daten auf diesem Gerät.`, { knopf: 'Laden', gefahr: false })) return;
    try { await L.laden(f); } catch (x) { toast(x.message, { art: 'fehler' }); }
  };
  $('#weg', dk).onclick = async () => {
    if (!await bestaetigen('Alle Daten löschen?', 'Alle Daten auf diesem Gerät werden gelöscht. Das lässt sich nicht rückgängig machen – lade vorher eine Sicherung herunter.', { knopf: 'Alles löschen' })) return;
    await L.allesLoeschen();
  };

  const k = e.kurse || {};
  const kk = h(`<section class="card c6"><h3>Kurse</h3>
    <p class="hinweis">Krypto kommt von Binance, Edelmetalle von gold-api.com, Wechselkurse von der EZB – ohne Anmeldung. Für <b>Aktien und ETFs</b> (z. B. MicroStrategy) brauchst du einen kostenlosen Schlüssel von Twelve Data (twelvedata.com → kostenlos registrieren → API Key). Er bleibt nur auf diesem Gerät.</p>
    <div class="felder" style="grid-template-columns:1fr;margin-top:14px">
      <label class="feld">Twelve-Data-Schlüssel<input name="twelveKey" value="${esc(k.twelveKey || '')}" autocomplete="off" spellcheck="false"></label>
      <div class="aktionen"><button class="btn gold" id="ks">Speichern</button><button class="btn" id="kj">Kurse jetzt holen</button></div></div>
    <p class="hinweis" style="margin-top:12px">Letzter Abruf: <b>${st.letzteKurse ? new Date(st.letzteKurse).toLocaleString('de-DE') : '–'}</b>${st.kursFehler?.length ? `<br><span class="warn">${esc(st.kursFehler.join(' · '))}</span>` : ''}<br>Kurse werden nur geholt, solange die Seite offen ist.</p></section>`);
  grid.append(kk);
  $('#ks', kk).onclick = async () => { await api('/einstellungen', { methode: 'PUT', daten: { kurse: { ...k, twelveKey: $('[name=twelveKey]', kk).value.trim() } } }); toast('Gespeichert', { art: 'ok' }); };
  $('#kj', kk).onclick = async () => { await $('#ks', kk).onclick(); await api('/kurse/aktualisieren', { methode: 'POST' }); location.reload(); };

  grid.append(h(`<section class="card c12"><h3>Diese Version und die PC-Version</h3>
    <p class="hinweis">Das hier ist die Browser-Version zum Mitnehmen. Claude kann hier nichts direkt eintragen (die MCP-Schnittstelle gibt es nur in der PC-Version) – den CSV-Import unter <a href="#/import">Import</a> mit Doppelungsprüfung gibt es aber auch hier. Meldungen per ntfy kommen nur, solange die Seite offen ist.</p></section>`));
}
