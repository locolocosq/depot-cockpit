// Testinstanz mit eigenen Daten (Ordner .devdata, Port 8121) – die echten Daten bleiben unberührt.
process.env.DEPOT_DATEN = new URL('./.devdata', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
process.env.DEPOT_PORT = '8121';
await import('./server/main.js');
