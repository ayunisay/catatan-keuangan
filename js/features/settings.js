// Pengaturan: menu utama + navigasi ke halaman-halaman terpisah.
//
// Isi tiap halaman TIDAK ada di sini. Setiap fitur mendaftarkan halamannya sendiri:
//   registerPage('wallets', { title, summary, render })   -> features/wallets.js
//   registerPage('categories', ...)                        -> features/categories.js
//   registerPage('backup', ...)                            -> features/backup.js
//   registerPage('theme', ...)                             -> features/theme.js
//   registerPage('reset', ...)                             -> features/reset.js
// HTML halamannya: <section data-page="..."> di dalam #settingsDialog (index.html).
import { $ } from '../core/dom.js';
import { state } from '../core/store.js';
import { appVersion } from './pwa.js';

const dialog = $('#settingsDialog');
const pages = {}; // id -> { title, summary?: () => string, render?: () => void }
let current = 'menu';

/**
 * Daftarkan satu halaman pengaturan.
 * @param {string} id      sama dengan data-page di HTML dan data-open di menu
 * @param {{title: string, summary?: () => string, render?: () => void}} def
 */
export function registerPage(id, def) {
  pages[id] = def;
}

export function showPage(id) {
  current = pages[id] ? id : 'menu';
  dialog.querySelectorAll('[data-page]').forEach((s) => { s.hidden = s.dataset.page !== current; });
  $('#settingsTitle').textContent = current === 'menu' ? 'Pengaturan' : pages[current].title;
  $('#settingsBack').hidden = current === 'menu';
  renderCurrent();
  dialog.scrollTop = 0;
}

/** Buka Pengaturan (opsional langsung ke halaman tertentu). */
export function openSettings(page = 'menu') {
  showPage(page);
  if (!dialog.open) dialog.showModal();
}

/** Dipanggil setiap render(): perbarui halaman yang sedang terbuka. */
export function refreshSettings() {
  if (dialog.open) renderCurrent();
}

function renderCurrent() {
  if (current === 'menu') renderMenu();
  else if (pages[current].render) pages[current].render();
}

function renderMenu() {
  dialog.querySelectorAll('[data-summary]').forEach((el) => {
    const p = pages[el.dataset.summary];
    el.textContent = p && p.summary ? p.summary() : '';
  });
  renderStorageInfo();
}

async function renderStorageInfo() {
  const nPhotos = state.tx.filter((t) => t.receipt).length;
  let persisted = '';
  try {
    if (navigator.storage && navigator.storage.persisted && await navigator.storage.persisted()) {
      persisted = ' · Penyimpanan permanen aktif';
    }
  } catch (_) { /* abaikan */ }
  const version = await appVersion();
  $('#storageInfo').textContent = `${state.tx.length} transaksi · ${nPhotos} foto struk tersimpan di perangkat ini${persisted}`
    + (version ? ` · Versi app ${version}` : '');
}

/* ---------- navigasi ---------- */
$('#btnSettings').addEventListener('click', () => openSettings());
dialog.querySelector('.menu').addEventListener('click', (e) => {
  const row = e.target.closest('[data-open]');
  if (row) showPage(row.dataset.open);
});
$('#settingsBack').addEventListener('click', () => showPage('menu'));

// Esc / tombol Back HP di sub-halaman: kembali ke menu dulu, bukan langsung menutup.
// keydown menangani Esc di keyboard; cancel menangani tombol Back HP
// (browser kadang tidak mengizinkan cancel dibatalkan, jadi keduanya dipasang).
dialog.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && current !== 'menu' && !e.defaultPrevented) {
    e.preventDefault();
    showPage('menu');
  }
});
dialog.addEventListener('cancel', (e) => {
  if (current !== 'menu') {
    e.preventDefault();
    showPage('menu');
  }
});
// dibuka lagi nanti: mulai dari menu
dialog.addEventListener('close', () => { current = 'menu'; });
