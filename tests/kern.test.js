// Tests für Doppelungsschutz, FIFO und Zeit-Normalisierung. Start: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-test-'));
process.env.DEPOT_DATEN = ordner;
const db = await import('../server/db.js');
const K = await import('../server/kern.js');

before(() => db.oeffnen(path.join(ordner, 'test.db')));
after(() => { db.schliessen(); fs.rmSync(ordner, { recursive: true, force: true }); });

const kauf = (x = {}) => ({ wert: 'BTC', typ: 'kauf', zeitpunkt: '2025-03-01 10:00', menge: 0.1, betrag: 8000, ort: 'Bitvavo', ...x });

test('Zeitformate werden vereinheitlicht', () => {
  assert.equal(K.zeitNormal('04.12.2026 14:32'), '2026-12-04T14:32');
  assert.equal(K.zeitNormal('2026-12-04'), '2026-12-04');
  assert.equal(K.zeitNormal('2026-12-04 9:05'), '2026-12-04T09:05');
  assert.equal(K.zeitNormal('unsinn'), null);
  assert.match(K.zeitNormal('2026-06-01T08:00:00Z'), /^2026-06-01T10:00:00$/); // Sommerzeit in Deutschland
});

test('neue Buchung wird eingetragen, gleiche danach als vorhanden erkannt', () => {
  const r = K.importieren([kauf({ extern_id: 'x1' })]);
  assert.equal(r.eingetragen, 1);
  const p = K.pruefen([kauf({ extern_id: 'x1' })]);
  assert.equal(p.zeilen[0].status, 'vorhanden');
  const p2 = K.pruefen([kauf({ ort: 'bitvavo' })]); // gleicher Fingerabdruck, Ort klein geschrieben
  assert.equal(p2.zeilen[0].status, 'vorhanden');
});

test('ähnliche Buchung am selben Tag (anderer Ort) gibt Warnung und wird ohne Erlaubnis nicht eingetragen', () => {
  const liste = [kauf({ ort: 'Bison', zeitpunkt: '2025-03-01 18:00', menge: 0.1015, betrag: 8100 })];
  assert.equal(K.pruefen(liste).zeilen[0].status, 'warnung');
  assert.equal(K.importieren(liste).eingetragen, 0);
  assert.equal(K.importieren(liste, { erlauben: [0] }).eingetragen, 1);
});

test('Doppelung innerhalb derselben Liste', () => {
  const p = K.pruefen([kauf({ zeitpunkt: '2025-05-05 12:00' }), kauf({ zeitpunkt: '2025-05-05 12:00' })]);
  assert.deepEqual(p.zeilen.map(z => z.status), ['neu', 'vorhanden']);
});

test('Datum ohne Uhrzeit vergleicht ±1 Tag', () => {
  K.importieren([kauf({ wert: 'ETH', zeitpunkt: '2025-07-10 23:30', menge: 1, betrag: 2500, extern_id: 'e1' })]);
  const p = K.pruefen([kauf({ wert: 'ETH', zeitpunkt: '11.07.2025', menge: 1, betrag: 2500, ort: 'Händler' })]);
  assert.equal(p.zeilen[0].status, 'warnung');
});

test('Fehler: unbekannter Wert, fehlende Menge', () => {
  const p = K.pruefen([kauf({ wert: 'GIBTSNICHT' }), kauf({ menge: 0 })]);
  assert.deepEqual(p.zeilen.map(z => z.status), ['fehler', 'fehler']);
});

test('FIFO: Verkauf verbraucht den ältesten Kauf, Haltefrist wird erkannt', () => {
  const w = K.wertAnlegen({ symbol: 'TST', name: 'Testcoin', art: 'krypto', kursquelle: 'yahoo:TST-EUR' });
  K.importieren([
    { wert: 'TST', zeitpunkt: '2023-01-01 10:00', menge: 10, betrag: 100, ort: 'A' },
    { wert: 'TST', zeitpunkt: '2024-06-01 10:00', menge: 10, betrag: 300, ort: 'A' },
    { wert: 'TST', typ: 'verkauf', zeitpunkt: '2024-07-01 10:00', menge: 15, betrag: 600, ort: 'A' },
  ]);
  const l = K.lose(w.id);
  assert.equal(l.offen.length, 1);
  assert.equal(l.offen[0].menge, 5);
  const v = l.verkaeufe[0];
  assert.equal(Math.round(v.kosten), 100 + 150);
  assert.equal(Math.round(v.gewinn), 350);
  assert.equal(v.steuerfreiMenge, 10); // 10 Stück älter als ein Jahr
  assert.equal(K.steuerfreiAb('2024-06-01T10:00'), '2025-06-02');
});

test('Import-Paket lässt sich rückgängig machen', () => {
  const r = K.importieren([kauf({ zeitpunkt: '2025-09-09 09:09', extern_id: 'rg1' })], { quelle: 'csv' });
  assert.ok(r.paket_id);
  assert.equal(K.paketRueckgaengig(r.paket_id).geloescht, 1);
  assert.equal(K.pruefen([kauf({ zeitpunkt: '2025-09-09 09:09', extern_id: 'rg1' })]).zeilen[0].status, 'neu');
});

test('Zahlen mit deutschem Komma und Tausenderpunkt', () => {
  const { b } = K.normalisieren(kauf({ menge: '0,015', betrag: '1.362,50 €' }));
  assert.equal(b.menge, 0.015);
  assert.equal(b.betrag, 1362.5);
});
