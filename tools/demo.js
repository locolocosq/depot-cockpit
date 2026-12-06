// Füllt die Testinstanz (.devdata) mit Beispieldaten. Nie auf echte Daten anwenden.
process.env.DEPOT_DATEN = new URL('../.devdata', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const { oeffnen } = await import('../server/db.js');
const K = await import('../server/kern.js');
oeffnen();
const b = [
  ['BTC', 'kauf', '2023-02-10 18:22', 0.12, 2650, 'Bitvavo', 'bv-1001'],
  ['BTC', 'kauf', '2023-11-03 09:40', 0.08, 2480, 'Bison', 'bi-77'],
  ['BTC', 'kauf', '2024-06-14 21:05', 0.1, 6100, 'Bitvavo', 'bv-1188'],
  ['BTC', 'verkauf', '2025-03-20 10:15', 0.05, 4100, 'Bitvavo', 'bv-1301'],
  ['BTC', 'kauf', '2025-12-12 14:32', 0.05, 4300, 'Bison', 'bi-301'],
  ['ETH', 'kauf', '2023-05-02 12:00', 2, 3450, 'Binance', 'bn-5'],
  ['ETH', 'kauf', '2024-09-01 08:30', 1.5, 3300, 'Binance', 'bn-9'],
  ['SOL', 'kauf', '2024-02-15 19:00', 20, 2100, 'Binance', 'bn-12'],
  ['SOL', 'eingang', '2025-01-10 00:00', 1.2, 0, 'Binance', 'bn-stake-1'],
  ['XAU', 'kauf', '2023-03-01 11:00', 62.2, 3650, 'Pro Aurum', null],
  ['XAU', 'kauf', '2025-11-28 09:10', 31.1, 3240, 'Pro Aurum', null],
  ['XAG', 'kauf', '2024-04-04 15:00', 1000, 820, 'Pro Aurum', null],
  ['MSTR', 'kauf', '2024-11-02 15:30', 10, 3050, 'Trade Republic', null],
].map(([wert, typ, zeitpunkt, menge, betrag, ort, extern_id]) => ({ wert, typ, zeitpunkt, menge, betrag, ort, extern_id, gebuehr: typ === 'kauf' ? Math.round(betrag * 0.0025 * 100) / 100 : 0 }));
console.log(K.importieren(b, { quelle: 'hand', notiz: 'Demo' }).eingetragen, 'Buchungen');
const tg = K.wertAnlegen({ symbol: 'TG', name: 'Tagesgeld', art: 'konto' });
K.wertstandSetzen(tg.id, '2024-01-01', 5000); K.wertstandSetzen(tg.id, '2025-06-01', 7200); K.wertstandSetzen(tg.id, K.heute(), 8000);
K.wertAendern(tg.id, { riba: 140 });
const giro = K.wertAnlegen({ symbol: 'GIRO', name: 'Girokonto', art: 'konto' }); K.wertstandSetzen(giro.id, K.heute(), 2350);
const wo = K.wertAnlegen({ symbol: 'WOHNUNG', name: 'Eigentumswohnung', art: 'immobilie' }); K.wertstandSetzen(wo.id, '2024-05-01', 240000);
const kr = K.wertAnlegen({ symbol: 'KREDIT', name: 'Privatdarlehen (Familie)', art: 'schuld' }); K.wertstandSetzen(kr.id, K.heute(), 6500);
// Haushalt-Beispiel
const { einstellungSetzen } = await import('../server/db.js');
const zw = [['zw1', 'Bar', 'bargeld'], ['zw2', 'Überweisung', 'giro'], ['zw3', 'Lastschrift', 'giro'], ['zw4', 'Tagesgeld', 'tagesgeld']].map(([id, name, kontotyp]) => ({ id, name, kontotyp }));
const tags = [{ id: 'tag_sparen', name: 'Sparen', farbe: 'p2', fest: true }, { id: 't1', name: 'Wohnen', farbe: 'p1' }, { id: 't2', name: 'Auto', farbe: 'p3' }, { id: 't3', name: 'Versicherung', farbe: 'p5' }, { id: 't4', name: 'Abo', farbe: 'p6' }, { id: 't5', name: 'Kündbar', farbe: 'p6' }, { id: 't6', name: 'Lebensmittel', farbe: 'p8' }];
const A = (id, name, euro, intervall, zahlungsweg, tags, prioritaet, faelligTag = 1, startMonat = 1, extra = {}) => ({ id, name, betragCent: euro * 100, intervall, zahlungsweg, tags, prioritaet, faelligTag, startMonat, aktiv: true, ...extra });
einstellungSetzen('haushalt', { einnahmen: [{ id: 'e1', name: 'Gehalt', betragCent: 285000, intervall: 'monatlich', eingangTag: 28, aktiv: true }],
  ausgaben: [A('a1', 'Miete warm', 950, 'monatlich', 'zw2', ['t1'], 'fix', 1), A('a2', 'Strom', 68, 'monatlich', 'zw3', ['t1'], 'fix', 15), A('a3', 'Lebensmittel', 420, 'monatlich', 'zw1', ['t6'], 'variabel', 1),
    A('a4', 'KFZ-Versicherung', 540, 'jaehrlich', 'zw3', ['t2', 't3'], 'fix', 1, 1), A('a5', 'Sprit', 140, 'monatlich', 'zw1', ['t2'], 'variabel', 1), A('a6', 'Streaming', 13, 'monatlich', 'zw3', ['t4', 't5'], 'luxus', 5),
    A('a7', 'Fitness', 35, 'monatlich', 'zw3', ['t4', 't5'], 'luxus', 1), A('a8', 'Handy', 20, 'monatlich', 'zw3', [], 'fix', 20), A('a9', 'Haftpflicht', 65, 'jaehrlich', 'zw3', ['t3'], 'fix', 1, 3),
    A('a10', 'Notgroschen', 150, 'monatlich', 'zw4', ['tag_sparen'], 'fix', 1, 1, { bestandCent: 420000, zielCent: 900000, renditeProzent: 0 }),
    A('a11', 'Gold-Sparplan', 200, 'monatlich', 'zw2', ['tag_sparen'], 'fix', 2, 1, { bestandCent: 1050000, renditeProzent: 5 })],
  tags, zahlungswege: zw, konten: [], einstellungen: { ansicht: 'monat', inflation: 2, sparSteigerung: 0, wochenstunden: 40, hochrechnungJahre: 10 } });
console.log('Haushalt-Beispiel angelegt');
