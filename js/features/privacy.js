// Mode privasi: sembunyikan semua nominal (Rp •••••), mis. saat buka app di tempat umum.
// Tombol 👁 di kartu saldo + centang di Pengaturan > Tampilan. Pilihan diingat (ui-state).
import { $ } from '../core/dom.js';
import { setMasked } from '../core/format.js';
import { ui, saveUi } from '../core/ui-state.js';
import { render } from '../core/render.js';

const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

function applyMask() {
  setMasked(ui.hideAmounts);
  const btn = $('#btnMask');
  btn.innerHTML = ui.hideAmounts ? EYE_OFF : EYE; // SVG statis milik app sendiri
  btn.setAttribute('aria-pressed', String(ui.hideAmounts));
  btn.setAttribute('aria-label', ui.hideAmounts ? 'Tampilkan nominal' : 'Sembunyikan nominal');
  btn.title = btn.getAttribute('aria-label');
  $('#maskToggle').checked = ui.hideAmounts;
  document.documentElement.classList.toggle('amounts-hidden', ui.hideAmounts);
}

function setHidden(v) {
  ui.hideAmounts = v;
  saveUi();
  applyMask();
  render();
}

$('#btnMask').addEventListener('click', () => setHidden(!ui.hideAmounts));
$('#maskToggle').addEventListener('change', (e) => setHidden(e.target.checked));

// pasang sebelum render pertama supaya nominal tidak sempat terlihat
applyMask();
