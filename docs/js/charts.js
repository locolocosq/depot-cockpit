// Diagramme als SVG – ohne Bibliotheken. Linie mit Hover, Ring, Balken.
import { eur, esc } from './basis.js';

const NS = 'http://www.w3.org/2000/svg';
const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

function zeitText(t, spanne, lang = false) {
  const d = new Date(t);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (spanne <= 1.6 * 864e5) return lang ? `${d.getDate()}. ${MON[d.getMonth()]} ${hm}` : hm;
  if (spanne <= 8 * 864e5) return lang ? `${d.getDate()}. ${MON[d.getMonth()]} ${hm}` : `${d.getDate()}. ${MON[d.getMonth()]}`;
  if (spanne <= 400 * 864e5) return lang ? `${d.getDate()}. ${MON[d.getMonth()]} ${d.getFullYear()}` : `${d.getDate()}. ${MON[d.getMonth()]}`;
  return lang ? `${d.getDate()}. ${MON[d.getMonth()]} ${d.getFullYear()}` : `${MON[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
}
function schoeneSchritte(min, max, n = 4) {
  const roh = (max - min) / n || 1, p = 10 ** Math.floor(Math.log10(roh));
  const s = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= roh) || roh;
  const a = Math.floor(min / s) * s, liste = [];
  for (let v = a; v <= max + s * 0.001; v += s) liste.push(v);
  return liste;
}
const kurzEur = v => Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Mio' : Math.abs(v) >= 1e4 ? Math.round(v / 1e3).toLocaleString('de-DE') + 'k' : Math.abs(v) >= 100 ? Math.round(v).toLocaleString('de-DE') : v.toLocaleString('de-DE', { maximumFractionDigits: 2 });

/**
 * Liniendiagramm. punkte: [{t, wert}]
 * opt: farbe, zweite (gestrichelte Vergleichslinie), zweiteName, marker [{t, wert, art}], hoehe, format, achsen
 */
export function linie(box, punkte, opt = {}) {
  box.classList.add('chartbox');
  const zeichnen = () => {
    box.innerHTML = '';
    const W = Math.max(200, box.clientWidth), H = opt.hoehe || 280;
    if (!punkte || punkte.length < 2) { box.innerHTML = `<div class="leer" style="height:${H}px">Noch keine Daten für diesen Zeitraum</div>`; return; }
    const achsen = opt.achsen !== false;
    const pl = 0, pr = achsen ? 54 : 0, pt = 10, pb = achsen ? 24 : 4;
    const alleW = punkte.map(p => p.wert).concat((opt.zweite || []).map(p => p.wert).filter(v => v != null));
    let mn = Math.min(...alleW), mx = Math.max(...alleW);
    if (mn === mx) { mn -= 1; mx += 1; }
    const rand = (mx - mn) * 0.08; mn -= rand; mx += rand;
    if (opt.abNull && mn > 0) mn = 0;
    const t0 = punkte[0].t, t1 = punkte[punkte.length - 1].t, spanne = t1 - t0 || 1;
    const x = t => pl + (t - t0) / spanne * (W - pl - pr);
    const y = v => pt + (1 - (v - mn) / (mx - mn)) * (H - pt - pb);
    const farbe = opt.farbe || 'var(--gold)';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
    const id = 'g' + Math.random().toString(36).slice(2, 8);
    let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${farbe}" stop-opacity=".26"/><stop offset="1" stop-color="${farbe}" stop-opacity="0"/></linearGradient></defs>`;
    if (achsen) {
      for (const v of schoeneSchritte(mn, mx)) { if (v < mn || v > mx) continue; s += `<line x1="0" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${W - pr + 8}" y="${y(v) + 4}" class="al">${kurzEur(v)}</text>`; }
      const n = Math.max(2, Math.min(6, Math.floor(W / 120)));
      for (let i = 0; i <= n; i++) { const t = t0 + spanne * i / n; s += `<text x="${Math.min(W - pr - 4, Math.max(4, x(t)))}" y="${H - 6}" class="al" text-anchor="${i === 0 ? 'start' : i === n ? 'end' : 'middle'}">${zeitText(t, spanne)}</text>`; }
    }
    const d = punkte.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.wert).toFixed(1)).join('');
    s += `<path d="${d}L${x(t1)} ${H - pb}L${x(t0)} ${H - pb}Z" fill="url(#${id})"/>`;
    if (opt.zweite?.length) {
      const z = opt.zweite.filter(p => p.wert != null);
      s += `<path d="${z.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.wert).toFixed(1)).join('')}" fill="none" stroke="var(--mut)" stroke-width="1.3" stroke-dasharray="4 4"/>`;
    }
    s += `<path d="${d}" fill="none" stroke="${farbe}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    for (const m of opt.marker || []) if (m.t >= t0 && m.t <= t1) s += `<circle cx="${x(m.t)}" cy="${y(m.wert)}" r="4.5" class="mk ${m.art}"><title>${esc(m.titel || '')}</title></circle>`;
    s += `<line class="hl" y1="${pt}" y2="${H - pb}" style="display:none"/><circle class="hp" r="4.5" fill="${farbe}" style="display:none"/>`;
    svg.innerHTML = s;
    box.append(svg);
    const tip = document.createElement('div'); tip.className = 'tip'; box.append(tip);
    const hl = svg.querySelector('.hl'), hp = svg.querySelector('.hp');
    const fmt = opt.format || (v => eur(v));
    svg.addEventListener('pointermove', e => {
      const r = svg.getBoundingClientRect(), mxp = (e.clientX - r.left) * W / r.width;
      const t = t0 + (mxp - pl) / (W - pl - pr) * spanne;
      let lo = 0, hi = punkte.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (punkte[m].t < t) lo = m; else hi = m; }
      const p = Math.abs(punkte[lo].t - t) < Math.abs(punkte[hi].t - t) ? punkte[lo] : punkte[hi];
      const px = x(p.t), py = y(p.wert);
      hl.setAttribute('x1', px); hl.setAttribute('x2', px); hl.style.display = ''; hp.setAttribute('cx', px); hp.setAttribute('cy', py); hp.style.display = '';
      const zw = opt.zweite?.find(z => z.t === p.t);
      const diff = opt.vergleichStart ? p.wert - punkte[0].wert : null;
      tip.innerHTML = `<b>${fmt(p.wert)}</b>${diff != null ? `<span class="${diff >= 0 ? 'up' : 'down'}"> ${diff >= 0 ? '+' : '−'}${fmt(Math.abs(diff))}</span>` : ''}${zw && zw.wert != null ? `<br><small>${esc(opt.zweiteName || 'Vergleich')}: ${fmt(zw.wert)}</small>` : ''}<br><small>${zeitText(p.t, spanne, true)}</small>`;
      tip.style.display = 'block';
      const bx = px * r.width / W;
      tip.style.left = Math.min(r.width - tip.offsetWidth - 4, Math.max(4, bx - tip.offsetWidth / 2)) + 'px';
      tip.style.top = Math.max(0, py * r.height / H - tip.offsetHeight - 14) + 'px';
    });
    svg.addEventListener('pointerleave', () => { hl.style.display = 'none'; hp.style.display = 'none'; tip.style.display = 'none'; });
  };
  zeichnen();
  if (box._ro) box._ro.disconnect();
  let breite = box.clientWidth;
  box._ro = new ResizeObserver(() => { if (Math.abs(box.clientWidth - breite) > 4) { breite = box.clientWidth; zeichnen(); } });
  box._ro.observe(box);
}

/** Kleine Linie ohne Achsen (Sparkline) */
export function spark(werte, farbe, w = 90, h = 28) {
  if (!werte || werte.length < 2) return `<svg class="spark" viewBox="0 0 ${w} ${h}"></svg>`;
  const mn = Math.min(...werte), mx = Math.max(...werte);
  const d = werte.map((v, i) => (i ? 'L' : 'M') + (i * w / (werte.length - 1)).toFixed(1) + ' ' + (2 + (h - 4) * (1 - (v - mn) / ((mx - mn) || 1))).toFixed(1)).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="${farbe}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}

/** Ring. teile: [{name, wert, farbe}] */
export function ring(teile, { r = 78, sw = 20, mitte = '' } = {}) {
  const tot = teile.reduce((s, p) => s + Math.max(0, p.wert), 0) || 1;
  let a = -Math.PI / 2;
  const gap = teile.length > 1 ? 0.018 : 0;
  const P = t => (100 + r * Math.cos(t)).toFixed(2) + ' ' + (100 + r * Math.sin(t)).toFixed(2);
  const pfade = teile.filter(p => p.wert > 0).map(p => {
    const f = p.wert / tot * Math.PI * 2; const a0 = a + gap / 2, a1 = a + f - gap / 2; a += f;
    if (f >= Math.PI * 2 - 0.001) return `<circle cx="100" cy="100" r="${r}" stroke="${p.farbe}" stroke-width="${sw}" fill="none"><title>${esc(p.name)}: ${eur(p.wert)}</title></circle>`;
    return `<path d="M${P(a0)}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${P(a1)}" stroke="${p.farbe}" stroke-width="${sw}" fill="none" class="seg"><title>${esc(p.name)}: ${eur(p.wert)} (${(p.wert / tot * 100).toFixed(1).replace('.', ',')} %)</title></path>`;
  }).join('');
  return `<svg class="ring" viewBox="0 0 200 200">${pfade}${mitte ? `<text x="100" y="106" text-anchor="middle" class="ring-mitte">${mitte}</text>` : ''}</svg>`;
}

/** Plus/Minus-Balken je Jahr. daten: [{label, wert, unter}] */
export function balken(daten, { format = v => eur(v, 0) } = {}) {
  const mx = Math.max(1, ...daten.map(d => Math.abs(d.wert)));
  const hatMinus = daten.some(d => d.wert < 0), hatPlus = daten.some(d => d.wert > 0);
  const oben = hatMinus && hatPlus ? 50 : hatPlus ? 100 : 0;
  return `<div class="bars">${daten.map(d => `<div class="bar" title="${esc(d.titel || '')}">
    <em class="${d.wert < 0 ? 'down' : d.wert > 0 ? 'up' : ''}">${d.wert > 0 ? '+' : d.wert < 0 ? '−' : ''}${format(Math.abs(d.wert))}</em>
    <div class="col"><div style="height:${oben}%" class="ob">${d.wert > 0 ? `<div class="p" style="height:${d.wert / mx * 100}%"></div>` : ''}</div>
    <div style="height:${100 - oben}%" class="un">${d.wert < 0 ? `<div class="n" style="height:${-d.wert / mx * 100}%"></div>` : ''}</div></div>
    <span>${esc(d.label)}</span>${d.unter ? `<small>${esc(d.unter)}</small>` : ''}</div>`).join('')}</div>`;
}

export const FARBEN = ['#D6B36A', '#8FA7C9', '#C9796B', '#9C8CD9', '#7FB9A6', '#F1D9A0', '#C7C9CE', '#B39B7A', '#6B8F71', '#D98FA6', '#6F7FA8', '#A8A26B'];
