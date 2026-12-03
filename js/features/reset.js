// Halaman Pengaturan > Hapus data: hapus semua transaksi, dompet, kategori, dan foto struk.
import { $ } from '../core/dom.js';
import { state, save, freshState, replaceState } from '../core/store.js';
import { ui, saveUi } from '../core/ui-state.js';
import { render } from '../core/render.js';
import { toast } from '../core/toast.js';
import { photos } from '../core/photo-store.js';
import { registerPage, showPage } from './settings.js';
import { sync, signOut } from './sync/engine.js';

registerPage('reset', {
  title: 'Hapus data',
  summary: () => 'Hapus semua data & mulai dari awal',
  render: () => {
    const nPhotos = state.tx.filter((t) => t.receipt).length;
    $('#resetInfo').textContent = state.tx.length
      ? `Ini akan menghapus ${state.tx.length} transaksi, ${nPhotos} foto struk, serta mengembalikan dompet dan kategori ke bawaan.`
      : 'Belum ada transaksi. Tombol di bawah akan mengembalikan dompet dan kategori ke bawaan.';
    if (sync.user) $('#resetInfo').textContent += ' Hanya data di perangkat ini yang dihapus: lu akan di-logout dari sinkron, data di cloud tetap aman.';
  },
});

$('#btnGoBackup').addEventListener('click', () => showPage('backup'));

$('#btnWipe').addEventListener('click', async () => {
  if (!state.tx.length && !confirm('Reset dompet dan kategori ke bawaan?')) return;
  if (state.tx.length) {
    if (!confirm(`Hapus SEMUA ${state.tx.length} transaksi, dompet, dan kategori? Ini tidak bisa dibatalkan.`)) return;
    if (!confirm('Yakin? Sudah export backup?')) return;
  }
  // sinkron aktif: logout dulu, supaya yang terhapus hanya data di perangkat ini (cloud tetap aman)
  if (sync.user) await signOut();
  replaceState(freshState());
  save({ track: false });
  photos.clear().catch((err) => console.error(err));
  ui.cat = null;
  ui.wallet = 'all';
  ui.lastWallet = null;
  saveUi();
  showPage('menu');
  render();
  toast('Semua data dihapus');
});
