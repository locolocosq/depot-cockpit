# Depot-Cockpit

Dein ganzes Vermögen an einem Ort: Krypto, Gold und Silber, Aktien, Konten, Tagesgeld, Immobilien und Schulden. Dazu kommen Live-Kurse, Charts, ein Zakat-Rechner mit Live-Preisen und ein eigener Bereich für die Monatsausgaben (aus Lohnwerk).

Neue Käufe trägst du nicht mühsam selbst ein. Du schickst Claude die Exportliste (Bitvavo, Binance, Bison …), eine Rechnung, ein PDF oder einen Screenshot. Claude prüft über die eingebaute Schnittstelle, was schon drin ist, und trägt **nur Neues** ein.

---

## Starten

- **Doppelklick auf `Depot-Cockpit starten.cmd`.** Der Browser öffnet sich mit **http://localhost:8120**.
- **Automatisch bei jeder Anmeldung:** Rechtsklick auf `autostart-einrichten.ps1` → *Mit PowerShell ausführen*. Wieder entfernen kannst du das mit `autostart-entfernen.ps1`.
- **Am Handy im Heimnetz:** `handy-freigeben.ps1` als Administrator ausführen. Das Skript zeigt dir die Adresse an. Es gibt kein Passwort, also nur im eigenen WLAN nutzen.

Nötig ist nur **Node.js** (ab Version 22, auf diesem PC ist 24 installiert). Fremdpakete werden nicht installiert.

## GitHub-Seite (Browser-Version zum Mitnehmen)

**https://locolocosq.github.io/depot-cockpit/** – derselbe Funktionsumfang im Browser, z. B. am Handy (dort „Zum Startbildschirm hinzufügen“).

- Alles, was du dort eingibst, bleibt **nur in diesem Browser auf diesem Gerät** (IndexedDB). Nichts wird zu GitHub oder einem Server übertragen. GitHub liefert nur das Programm aus.
- Jedes Gerät hat seinen eigenen Datenstand. Unter *Einstellungen → Daten auf diesem Gerät* gibt es **Sicherung herunterladen / laden**. Das ist dieselbe Datei wie `daten\depot.db` der PC-Version, du kannst also Daten zwischen PC und Handy hin- und herschieben.
- Kurse: Krypto von Binance, Edelmetalle von gold-api.com (Gold-Verlauf über PAXG), Wechselkurse von der EZB. Für **Aktien und ETFs** brauchst du einen kostenlosen Schlüssel von Twelve Data (unter *Einstellungen → Kurse* eintragen). Silber, Platin und Palladium haben ohne Schlüssel noch keinen langen Verlauf, der baut sich nach und nach auf.
- Kurse und Meldungen laufen nur, solange die Seite offen ist. Die MCP-Schnittstelle für Claude gibt es nur in der PC-Version.
- Neu bauen nach Änderungen: `npm run pages` (schreibt `docs/`), dann committen und pushen. Vorschau: `node tools/pages_vorschau.js` → http://localhost:8122/depot-cockpit/

## Die Bereiche

| Bereich | Was du dort findest |
|---|---|
| **Übersicht** | Gesamtvermögen, Veränderung heute und seit 1 Jahr, Verlauf (1 Tag bis Max), Verteilung, alle Positionen mit 30-Tage-Linie, Plus/Minus je Jahr, Zakat, letzte Buchungen, Meldungen |
| **Kurse** | Live-Kurs je Wert mit Chart (Tag bis Max), deine Käufe als Punkte im Chart, Ø-Kaufpreis, offene Käufe nach FIFO, steuerfrei ab …, Kurs-Wecker. „+ Wert hinzufügen“ sucht bei Yahoo Finance nach jeder Aktie, jedem ETF und jedem Coin |
| **Buchungen** | Jeder Kauf einzeln mit Ort, genauer Zeit, Menge, Preis und Beleg. Filter, Suche, Export für Excel |
| **Verteilung** | Kreisdiagramme nach Wert, Art und Ort sowie eine **Ziel-Aufteilung** („um auf Ziel zu kommen: 2.000 € Gold dazukaufen“) |
| **Konten & Immobilien** | Girokonto, Tagesgeld, Bargeld, Immobilien, Sonstiges, Schulden. Du trägst von Zeit zu Zeit den Stand ein, das Cockpit merkt sich den Verlauf |
| **Zakat** | Live-Rechnung mit Nisab (Gold oder Silber), Aufstellung, Stichtag im islamischen Kalender, Kalender-Datei fürs Handy, schon gezahlte Zakat, Wissen zum Aufklappen |
| **Import** | CSV selbst einlesen (Spalten werden erkannt), mit Prüfung und Rückgängig je Import |
| **Meldungen** | Alles, was das Cockpit dir meldet. Auf Wunsch kommen die Meldungen auch per ntfy aufs Handy |
| **Haushalt · Monatsausgaben** | Eigener Bereich mit eigener Leiste, vom Depot getrennt: Übersicht, Monatsblatt, Einnahmen, Ausgaben, Sparen mit Hochrechnung, Analyse (Quoten, 50/30/20, teure Monate, Kalender, Was-wäre-wenn), Rechner. Lohnwerk-Sicherung lässt sich übernehmen |

## Schutz vor Doppelungen

Jede neue Buchung wird vor dem Eintragen geprüft, und zwar in drei Stufen:

1. **Buchungs-ID der Börse.** Ist sie schon da, wird die Zeile nie ein zweites Mal angenommen.
2. **Fingerabdruck.** Gleicher Ort, Wert, Zeit (minutengenau), Menge und Betrag gelten als dieselbe Buchung und werden blockiert.
3. **Ähnlichkeit.** Gleicher Wert am selben Tag mit fast gleicher Menge oder fast gleichem Betrag (±2 %), auch bei unterschiedlichem Ort. Dann gibt es eine **Warnung**, und die Zeile wird erst eingetragen, wenn du es bestätigst. Fehlt bei einer Buchung die Uhrzeit, wird ±1 Tag verglichen.

Auch innerhalb einer Liste werden doppelte Zeilen erkannt. Jeder Import ist ein eigenes Paket und lässt sich unter *Import* als Ganzes rückgängig machen. Was trotz Warnung drin ist, erscheint in *Buchungen* mit ⚠ und in den *Meldungen*.

## Mit Claude eintragen (MCP)

Die Schnittstelle ist in Claude Code schon angemeldet:

```
claude mcp add --scope user depot-cockpit -- node C:\Dev\depot-cockpit\mcp\server.js
```

Danach schreibst du z. B. „Trag diese Bitvavo-Liste ins Depot-Cockpit ein“ und hängst die Datei an. Claude geht dann so vor:

1. Claude schaut nach, welche Werte und Buchungen schon da sind.
2. Claude macht einen **Probelauf** (`import_pruefen`). Dabei wird noch nichts gespeichert.
3. Claude zeigt dir: neu, schon vorhanden, Warnungen.
4. Claude trägt nur die neuen Zeilen ein (`import_ausfuehren`, das geht nur mit dem Prüf-Schlüssel aus Schritt 2). Zeilen mit Warnung kommen nur rein, wenn du zustimmst.
5. Den Beleg (Rechnung, PDF) hängt Claude an die Buchung.

Die MCP-Werkzeuge greifen direkt auf die Datenbank zu. Der Webserver muss dafür nicht laufen.

## Kurse

- Krypto, Aktien, ETFs und der Verlauf der Edelmetalle kommen von **Yahoo Finance**, in Euro umgerechnet.
- Gold, Silber, Platin und Palladium kommen live als **Spotpreis von gold-api.com**, je Gramm.
- Der Abruf läuft alle 3 Minuten. Dabei werden keine deiner Daten übertragen.

## Meldungen

Das Cockpit meldet sich bei:
- starker Tagesbewegung (Schwelle einstellbar)
- Kurs-Wecker
- **Haltefrist:** Ein Kauf von Krypto oder Edelmetall wird bald steuerfrei (nach 1 Jahr, § 23 EStG)
- Zakat-Stichtag in 30, 7 oder 1 Tagen
- möglicher Doppelung
- neuem Vermögens-Hoch
- Konten, die länger als 4 Monate nicht aktualisiert wurden

Unter *Einstellungen* kannst du eine **ntfy**-Adresse eintragen, dann kommen die Meldungen aufs Handy.

## Daten und Sicherung

- Alles liegt in `daten\depot.db` (SQLite), die Belege in `daten\belege\`.
- Die Datenbank wird **täglich automatisch gesichert** nach `daten\sicherungen\` (die letzten 30 Sicherungen bleiben). Zusätzlich kannst du unter *Einstellungen* einen eigenen Ordner wählen, z. B. NAS oder OneDrive.
- Zurückholen: Programm beenden, gewünschte Sicherung nach `daten\depot.db` kopieren, wieder starten.

## Islamische Hinweise

- **Tagesgeld-Zinsen sind Riba.** Trag erhaltene Zinsen beim Konto unter „…“ ein. Sie zählen nicht zur Zakat und werden als „abzugeben“ angezeigt.
- **Krypto:** Unter Gelehrten gibt es dazu unterschiedliche Meinungen, bei Staking und Lending besonders. Das Cockpit rechnet nur und bewertet nicht.
- **MicroStrategy** finanziert sich stark über Schulden. Ob die Aktie die AAOIFI-Grenzen einhält, kann Mizan prüfen.
- Der Zakat-Rechner ist eine Hilfe, keine Rechtsauskunft.

## Für Entwickler

- `server/` enthält Webserver (`main.js`), Datenbank (`db.js`), Fachlogik und Doppelungsprüfung (`kern.js`), Kurse (`kurse.js`), Auswertungen und Zakat (`auswertung.js`) sowie Hintergrundaufgaben (`jobs.js`).
- `mcp/server.js` ist der MCP-Server (stdio, JSON-RPC, ohne SDK).
- `web/` ist die Oberfläche (Vanilla-JS-Module, SVG-Charts ohne Bibliothek).
- Tests: `npm test`
- Testinstanz mit Beispieldaten: `node tools/demo.js`, dann `node dev_server.js` (Port 8121, Ordner `.devdata`).
