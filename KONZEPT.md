# Depot-Cockpit – Konzept (Entwurf 2026-12-05)

Ein Tool, das dein gesamtes Vermögen an einem Ort zeigt: Krypto, Edelmetalle, Aktien, Konten, Tagesgeld, Immobilien und Sonstiges. Dazu kommen Live-Kurse, Charts, Zakat und ein KI-Import, der Doppelungen sicher verhindert.

## Aufbau (Vorschlag)
- **Server-Programm** als Windows-Dienst auf deinem PC, wie bei Mizan. Du öffnest es im Browser, auch am Handy im Heimnetz.
- **Datenbank** SQLite. Jede Buchung ist eine eigene Zeile mit Ort, genauer Zeit, Menge, Preis, Gebühr, Quelle und Fingerabdruck.
- **MCP-Server**, über den ich (Claude) Daten lese und eintrage. Werkzeuge:
  - `bestand_lesen`, `buchungen_suchen`: nachsehen, was schon drin ist
  - `import_pruefen`: Probelauf. Er zeigt, welche Zeilen neu sind, welche schon drin sind und welche verdächtig sind, und speichert noch nichts.
  - `import_ausfuehren`: trägt nur die geprüften neuen Zeilen ein
  - `beleg_anhaengen`: hängt Rechnung, Screenshot oder PDF an die Buchung

## Doppelungsschutz (3 Stufen)
1. **Exakt:** Eine Buchungs-ID der Börse (Bitvavo, Binance, Bison) wird nie zweimal angenommen.
2. **Fingerabdruck:** Ort, Wert, Zeit (auf die Minute), Menge und Preis ergeben einen Fingerabdruck. Ist er gleich, wird die Zeile blockiert.
3. **Ähnlich:** gleicher Wert am selben Tag, Menge ±2 %. Dann erscheint eine Warnung, du entscheidest. Das gilt auch, wenn derselbe Goldkauf einmal als Rechnung und einmal als Bankbuchung kommt.

Jeder Import kommt als **Import-Paket** mit Ursprungsdatei und lässt sich als Ganzes rückgängig machen.

## Funktionen
- Gesamtvermögen mit Veränderung heute, gestern, Woche, Monat, Jahr, 3 Jahre, seit Beginn
- Verlauf als Chart, Kreisdiagramm nach Wert, Art und Ort, Plus/Minus je Jahr (realisiert und unrealisiert)
- Live-Kurse mit Tages- und Mehrjahreschart je Wert: Gold, Silber, Platin, Palladium, BTC, ETH, SOL, MSTR. Weitere Werte lassen sich frei hinzufügen.
- Buchungsliste mit Filter (Wert, Ort, Zeitraum) und Beleg-Vorschau
- Einstandspreis nach FIFO, Gebühren, Ø-Kaufpreis
- **Steuer-Hinweis Deutschland:** Bei Krypto und physischem Gold ist ein Verkauf nach mehr als 1 Jahr Haltedauer steuerfrei. Das Tool zeigt je Kauf, ab wann er steuerfrei ist.
- **Zakat-Rechner mit Live-Kursen:** Nisab nach Gold (85 g) oder Silber (595 g), zakatpflichtiges Vermögen nach Art, Stichtag (Hawl) mit Erinnerung, Verlauf gezahlter Zakat
- Konten, Tagesgeld, Immobilien und Sonstiges mit manuellem Wert. Die selbst genutzte Immobilie zählt nicht zur Zakat.
- **Meldungen** im Tool und per ntfy: starke Kursbewegungen, mögliche Doppelungen, Zakat-Stichtag naht, Haltefrist läuft ab, Kurs-Wecker (z. B. „Gold unter X“)
- Snapshot jeden Tag. So gibt es echte Verläufe, auch für Konten und Immobilien.
- Sicherung (Datei und wählbarer Ordner), Export als CSV oder PDF

## Anbindungen
- **Bitvavo, Binance:** Beide bieten Read-only-API-Schlüssel und sind einfach anzubinden. Sie kommen optional später dazu.
- **Bison:** keine offene API für Privatkunden. Daten kommen per CSV-Export und Import.
- Kurse: Krypto über CoinGecko, Edelmetalle über gold-api, Aktien über Yahoo. Alles kostenlos und ohne Schlüssel.

## Islamische Hinweise
- **Tagesgeld-Zinsen sind Riba.** Das Tool kann das Konto führen. Zinsen zeigt es getrennt an und mit dem Hinweis, sie abzugeben. In die Zakat zählt nur das eigene Kapital.
- Zur Krypto gibt es unter Gelehrten unterschiedliche Meinungen. Staking und Lending sind besonders umstritten. Das Tool rechnet nur und wertet nicht.
- MSTR: Das Unternehmen finanziert sich stark über Wandelanleihen und Vorzugsaktien. Ob die Aktie die AAOIFI-Schulden-Grenze einhält, ist fraglich. Mizan kann das prüfen.
