// Tema terang / gelap / otomatis (ikut sistem).
// Catatan: tema juga dipasang lebih awal oleh skrip kecil di <head> index.html supaya tidak berkedip.
import { $ } from '../core/dom.js';
import { ui, saveUi } from '../core/ui-state.js';
import { registerPage, refreshSettings } from './settings.js';

const THEME_NAMES = { auto: 'Otomatis (ikut sistem)', light: 'Terang', dark: 'Gelap' };
registerPage('theme', {
  title: 'Tampilan',
  summary: () => THEME_NAMES[ui.theme] + (ui.hideAmounts ? ' · nominal disembunyikan' : ''),
});

const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
const themeMetas = [...document.querySelectorAll('meta[name="theme-color"]')];
themeMetas.forEach((m) => { m.dataset.orig = m.content; });

const SUN = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g></svg>';
const MOON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>';

const isDark = () => ui.theme === 'dark' || (ui.theme === 'auto' && darkMq.matches);

function applyTheme() {
  const root = document.documentElement;
  if (ui.theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = ui.theme;

  const dark = isDark();
  themeMetas.forEach((m) => {
    m.content = ui.theme === 'auto' ? m.dataset.orig : (dark ? '#121413' : '#0f766e');
  });

  const btn = $('#btnTheme');
  btn.innerHTML = dark ? SUN : MOON; // SVG statis milik app sendiri
  btn.setAttribute('aria-label', dark ? 'Pakai mode terang' : 'Pakai mode gelap');
  btn.title = btn.getAttribute('aria-label');
  $('#themeSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.theme === ui.theme));
}

function setTheme(theme) {
  ui.theme = theme;
  saveUi();
  applyTheme();
  refreshSettings();
}

$('#btnTheme').addEventListener('click', () => setTheme(isDark() ? 'light' : 'dark'));
$('#themeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-theme]');
  if (b) setTheme(b.dataset.theme);
});
darkMq.addEventListener('change', applyTheme);
applyTheme();
