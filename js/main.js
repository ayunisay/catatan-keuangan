// Titik masuk aplikasi: menyambungkan semua fitur dan menggambar layar.
//
// Struktur folder:
//   core/      fondasi yang dipakai bersama (data, format, DOM, toast, dsb.)
//   features/  satu file per fitur; tiap file memasang event listener-nya sendiri saat di-import
import { STORE_KEY, save, reloadState, walletById } from './core/store.js';
import { ui } from './core/ui-state.js';
import { setRenderer } from './core/render.js';
import { initDialogs } from './core/dialogs.js';
import { cleanupPhotos } from './core/photo-store.js';
import { isWide, onLayoutChange } from './core/layout.js';
import { hideTip } from './core/tooltip.js';

import { renderWallets } from './features/wallets.js';
import { renderSummary } from './features/summary.js';
import { renderList } from './features/transactions/list.js';
import { renderStats } from './features/stats.js';
import { refreshSettings } from './features/settings.js';
import { renderForecast } from './features/forecast.js';
import { renderBackupNudge } from './features/backup-reminder.js';
// fitur yang cukup di-import (memasang listener sendiri)
import './features/tabs.js';
import './features/transactions/form.js';
import './features/receipts.js';
import './features/categories.js';
import './features/backup.js';
import './features/reset.js';
import './features/theme.js';
import './features/privacy.js';
import './features/sync/page.js';
import './features/lock.js';
import './features/splash.js';
import './features/pwa.js';

function render() {
  if (ui.wallet !== 'all' && !walletById(ui.wallet)) ui.wallet = 'all';
  renderWallets();
  renderSummary();
  renderBackupNudge();
  const renderStatsPanel = () => { renderForecast(); renderStats(); };
  if (isWide()) {
    // desktop lebar: transaksi & statistik tampil bersamaan
    renderList();
    renderStatsPanel();
  } else if (ui.tab === 'list') renderList();
  else renderStatsPanel();
  refreshSettings();
}
setRenderer(render);
initDialogs();
onLayoutChange(() => { hideTip(); render(); });

// data diubah di tab/jendela lain -> ikut diperbarui
window.addEventListener('storage', (e) => {
  if (e.key === STORE_KEY) { reloadState(); render(); }
});

// app dibiarkan terbuka lewat tengah malam / ganti bulan
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

// scan struk dimuat terpisah: kalau gagal dimuat, sisa app tetap bisa dipakai
import('./features/ocr.js').catch((err) => {
  console.warn('Scan struk tidak tersedia', err);
  document.getElementById('rcScanBtn').hidden = true;
  document.getElementById('rcRead').hidden = true;
});

save(); // simpan hasil migrasi data lama (mis. transaksi sebelum ada dompet)
render();
// ditunda supaya tombol BATAL hapus transaksi di tab lain tetap aman
setTimeout(cleanupPhotos, 10000);
