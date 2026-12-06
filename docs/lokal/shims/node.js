// Kleine Ersatzteile für node:fs, node:path, node:url und node:crypto im Browser.
// Die Server-Module laufen dadurch unverändert auf der GitHub-Seite. Dateien gibt es dort nicht.

export const fs = {
  mkdirSync() {}, existsSync: () => false, unlinkSync() {}, readdirSync: () => [], writeFileSync() {},
  readFileSync() { throw new Error('Im Browser gibt es keine Dateien.'); },
};

const verbinden = (...t) => t.filter(Boolean).join('/').replace(/\/+/g, '/');
export const path = {
  dirname: p => String(p).replace(/\/[^/]*$/, '') || '/',
  join: verbinden, resolve: verbinden, normalize: p => p,
  extname: p => (String(p).match(/\.[^./]*$/) || [''])[0], sep: '/',
};

export const fileURLToPath = u => String(u);

// SHA-1 (synchron, wie crypto.createHash('sha1') in Node) – für den Fingerabdruck der Buchungen.
function sha1(text) {
  const b = new TextEncoder().encode(text);
  const l = b.length, n = ((l + 8 >> 6) + 1) * 16, w = new Uint32Array(n);
  for (let i = 0; i < l; i++) w[i >> 2] |= b[i] << (24 - (i % 4) * 8);
  w[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
  w[n - 1] = l * 8; w[n - 2] = Math.floor(l / 0x20000000);
  let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
  const x = new Uint32Array(80), rol = (v, s) => (v << s) | (v >>> (32 - s));
  for (let i = 0; i < n; i += 16) {
    for (let t = 0; t < 80; t++) x[t] = t < 16 ? w[i + t] : rol(x[t - 3] ^ x[t - 8] ^ x[t - 14] ^ x[t - 16], 1);
    let a = h0, b_ = h1, c = h2, d = h3, e = h4;
    for (let t = 0; t < 80; t++) {
      const f = t < 20 ? (b_ & c) | (~b_ & d) : t < 40 ? b_ ^ c ^ d : t < 60 ? (b_ & c) | (b_ & d) | (c & d) : b_ ^ c ^ d;
      const k = t < 20 ? 0x5A827999 : t < 40 ? 0x6ED9EBA1 : t < 60 ? 0x8F1BBCDC : 0xCA62C1D6;
      const tmp = (rol(a, 5) + f + e + k + x[t]) >>> 0;
      e = d; d = c; c = rol(b_, 30) >>> 0; b_ = a; a = tmp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b_) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map(v => v.toString(16).padStart(8, '0')).join('');
}
export const crypto = {
  createHash() { let t = ''; return { update(s) { t += s; return this; }, digest: () => sha1(t) }; },
};
