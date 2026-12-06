// Einstieg: Router und Rahmen (Seitenleiste, Zähler, Goldpreis).
import { api, $, $$, kurs, pct, klasse, fehlerToast, esc } from './basis.js';

const SEITEN = {
  uebersicht: () => import('./seiten/uebersicht.js'),
  kurse: () => import('./seiten/kurse.js'),
  buchungen: () => import('./seiten/buchungen.js'),
  verteilung: () => import('./seiten/verteilung.js'),
  vermoegen: () => import('./seiten/vermoegen.js'),
  zakat: () => import('./seiten/zakat.js'),
  import: () => import('./seiten/import.js'),
  meldungen: () => import('./seiten/meldungen.js'),
  haushalt: () => import('./seiten/haushalt.js'),
  einstellungen: () => import('./seiten/einstellungen.js'),
};

let aktuell = null;
export async function laden() {
  const teile = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const name = SEITEN[teile[0]] ? teile[0] : 'uebersicht';
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.s === name));
  $('#seite').classList.remove('offen');
  const main = $('#inhalt');
  const nr = aktuell = Symbol();
  try {
    const mod = await SEITEN[name]();
    if (nr !== aktuell) return;
    main.innerHTML = '';
    main.scrollTop = 0; if (!teile[1]) window.scrollTo(0, 0);
    await mod.zeigen(main, teile.slice(1));
    document.title = (main.querySelector('h1')?.textContent || 'Übersicht') + ' · Depot-Cockpit';
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="leer-gross"><h2>Das hat nicht geklappt</h2><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Neu laden</button></div>`;
  }
  rahmen();
}

export async function rahmen() {
  try {
    const [u, m] = await Promise.all([api('/uebersicht'), api('/meldungen')]);
    const gold = u.positionen.find(p => p.kursquelle === 'yahoo:GC=F');
    if (gold?.kurs) $('#sideGold').innerHTML = `<small>Gold live</small><b>${kurs(gold.kurs)}/g</b><small class="${klasse(gold.heuteProzent)}">${pct(gold.heuteProzent)} heute</small>`;
    const ung = m.filter(x => !x.gelesen);
    $('#z-meld').textContent = ung.length || '';
    $('#z-meld').className = 'zahl' + (ung.some(x => x.art === 'warnung') ? '' : ' gold');
    $('#z-dup').textContent = ung.filter(x => x.art === 'warnung' && x.titel.startsWith('Mögliche Doppelung')).length || '';
  } catch { /* Rahmen ist nur Zusatz */ }
}

window.addEventListener('hashchange', laden);
$('#menuKnopf').onclick = () => $('#seite').classList.toggle('offen');
document.addEventListener('click', e => { if ($('#seite').classList.contains('offen') && !e.target.closest('aside') && !e.target.closest('#menuKnopf')) $('#seite').classList.remove('offen'); });
window.addEventListener('unhandledrejection', e => fehlerToast(e.reason || e));
laden();
setInterval(rahmen, 60000);
