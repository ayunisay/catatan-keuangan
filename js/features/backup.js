// Halaman Pengaturan > Backup & restore: export JSON (+ foto struk), export CSV untuk Excel, import JSON.
import { $, download } from '../core/dom.js';
import { todayStr } from '../core/format.js';
import { state, save, normalize, walletById, walletName } from '../core/store.js';
import { render } from '../core/render.js';
import { ui } from '../core/ui-state.js';
import { toast } from '../core/toast.js';
import { photos, blobToDataUrl, cleanupPhotos } from '../core/photo-store.js';
import { registerPage } from './settings.js';
import { renderRemindSettings, REMIND_TEXT } from './backup-reminder.js';

const lastBackupText = () => (state.lastBackup
  ? new Date(state.lastBackup).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
  : 'belum pernah');

registerPage('backup', {
  title: 'Backup & restore',
  summary: () => `Backup terakhir: ${lastBackupText()} · ${REMIND_TEXT[ui.backupRemind]}`,
  render: () => {
    const nPhotos = state.tx.filter((t) => t.receipt).length;
    $('#backupInfo').textContent = `${state.tx.length} transaksi · ${nPhotos} foto struk · Backup terakhir: ${lastBackupText()}`;
    renderRemindSettings();
  },
});

$('#btnImport').addEventListener('click', () => $('#importFile').click());

/* ---------- export JSON ---------- */
$('#btnExportJson').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const payload = {
    app: 'catatan-keuangan', version: 3, exportedAt: new Date().toISOString(),
    wallets: state.wallets, tx: state.tx, cats: state.cats,
  };
  const withPhotos = $('#exportPhotos').checked;
  const ids = state.tx.map((t) => t.receipt).filter(Boolean);
  if (withPhotos && ids.length) {
    btn.disabled = true;
    btn.textContent = 'Menyiapkan foto…';
    payload.receipts = {};
    try {
      for (const id of ids) {
        const blob = await photos.get(id);
        if (blob) payload.receipts[id] = await blobToDataUrl(blob);
      }
    } catch (err) {
      console.error(err);
      toast('Sebagian foto gagal dibaca, backup tetap dibuat');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Export backup (JSON)';
    }
  }
  download(`hamcounting-backup-${todayStr()}.json`, JSON.stringify(payload), 'application/json');
  state.lastBackup = Date.now();
  save();
  render();
  toast('Backup diunduh');
});

/* ---------- export CSV ---------- */
$('#btnExportCsv').addEventListener('click', () => {
  const cell = (v) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // cegah formula injection di Excel
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const label = { in: 'Pemasukan', out: 'Pengeluaran', transfer: 'Transfer' };
  const rows = [['Tanggal', 'Jenis', 'Kategori', 'Dompet', 'Ke Dompet', 'Nominal', 'Catatan']];
  [...state.tx].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .forEach((t) => rows.push([
      t.date, label[t.type], t.type === 'transfer' ? '' : t.category,
      walletName(t.walletId), t.toWalletId ? walletName(t.toWalletId) : '', t.amount, t.note,
    ]));
  // pemisah titik koma supaya langsung rapi di Excel berbahasa Indonesia; BOM supaya UTF-8 terbaca
  const csv = '﻿' + rows.map((r) => r.map((v) => (typeof v === 'number' ? v : cell(v))).join(';')).join('\r\n');
  download(`hamcounting-${todayStr()}.csv`, csv, 'text/csv;charset=utf-8');
});

/* ---------- import JSON ---------- */
$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch (_) { toast('File bukan JSON yang valid'); return; }
  if (!data || !Array.isArray(data.tx)) { toast('Format backup tidak dikenali'); return; }

  const hasWallets = Array.isArray(data.wallets);
  const incoming = normalize(data);
  // backup lama tanpa dompet: masukkan ke dompet pertama yang sekarang
  if (!hasWallets) for (const t of incoming.tx) t.walletId = state.wallets[0].id;

  const newWallets = hasWallets ? incoming.wallets.filter((w) => !walletById(w.id)) : [];
  const ids = new Set(state.tx.map((t) => t.id));
  const dup = incoming.tx.filter((t) => ids.has(t.id)).length;
  const msg = `Import ${incoming.tx.length} transaksi dari backup?\n`
    + `• ${incoming.tx.length - dup} transaksi baru akan ditambahkan\n`
    + (dup ? `• ${dup} transaksi dengan ID sama akan ditimpa versi backup\n` : '')
    + (newWallets.length ? `• ${newWallets.length} dompet baru: ${newWallets.map((w) => w.name).join(', ')}\n` : '')
    + 'Data lain yang sudah ada tetap aman.';
  if (!confirm(msg)) return;

  const photoFail = await restorePhotos(incoming.tx, data.receipts);

  state.wallets.push(...newWallets);
  const byId = new Map(state.tx.map((t) => [t.id, t]));
  for (const t of incoming.tx) byId.set(t.id, t);
  state.tx = [...byId.values()];
  if (data.cats) {
    for (const type of ['in', 'out']) {
      const have = new Set(state.cats[type].map((c) => c.name.toLowerCase()));
      for (const c of incoming.cats[type]) if (!have.has(c.name.toLowerCase())) state.cats[type].push(c);
    }
  }
  save();
  render();
  toast(`${incoming.tx.length} transaksi diimport` + (photoFail ? ` (${photoFail} foto gagal)` : ''));
  cleanupPhotos();
});

/** Pulihkan foto struk dari backup ke IndexedDB. Return jumlah foto yang gagal. */
async function restorePhotos(txs, receipts) {
  const rc = receipts && typeof receipts === 'object' ? receipts : {};
  let fail = 0;
  for (const t of txs) {
    if (!t.receipt) continue;
    const src = rc[t.receipt];
    if (typeof src !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(src)) {
      // foto tidak ada di backup: pertahankan foto lokal kalau ada, kalau tidak lepas tautannya
      const local = await photos.get(t.receipt).catch(() => null);
      if (!local) delete t.receipt;
      continue;
    }
    try {
      await photos.put(t.receipt, await (await fetch(src)).blob());
    } catch (err) {
      console.error(err);
      fail++;
      delete t.receipt;
    }
  }
  return fail;
}
