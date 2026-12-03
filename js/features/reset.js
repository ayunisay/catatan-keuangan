// Halaman Pengaturan > Hapus data: hapus semua transaksi, dompet, kategori, dan foto struk.
import { $ } from '../core/dom.js';
import { state, save, freshState, replaceState } from '../core/store.js';
import { ui, saveUi } from '../core/ui-state.js';
import { render } from '../core/render.js';
import { toast } from '../core/toast.js';
import { photos } from '../core/photo-store.js';
import { registerPage, showPage } from './settings.js';

registerPage('reset', {
  title: 'Hapus data',
  summary: () => 'Hapus semua data & mulai dari awal',
  render: () => {
    const nPhotos = state.tx.filter((t) => t.receipt).length;
    $('#resetInfo').textContent = state.tx.length
      ? `Ini akan menghapus ${state.tx.length} transaksi, ${nPhotos} foto struk, serta mengembalikan dompet dan kategori ke bawaan.`
      : 'Belum ada transaksi. Tombol di bawah akan mengembalikan dompet dan kategori ke bawaan.';
  },
});

$('#btnGoBackup').addEventListener('click', () => showPage('backup'));

$('#btnWipe').addEventListener('click', () => {
  if (!state.tx.length && !confirm('Reset dompet dan kategori ke bawaan?')) return;
  if (state.tx.length) {
    if (!confirm(`Hapus SEMUA ${state.tx.length} transaksi, dompet, dan kategori? Ini tidak bisa dibatalkan.`)) return;
    if (!confirm('Yakin? Sudah export backup?')) return;
  }
  replaceState(freshState());
  save();
  photos.clear().catch((err) => console.error(err));
  ui.cat = null;
  ui.wallet = 'all';
  ui.lastWallet = null;
  saveUi();
  showPage('menu');
  render();
  toast('Semua data dihapus');
});
