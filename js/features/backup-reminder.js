// Pengingat backup: kartu kecil di halaman utama kalau sudah lama tidak export backup.
//
// Muncul kalau: pengingat aktif (Pengaturan > Backup), ada transaksi, sudah lewat N hari sejak
// backup terakhir (atau sejak transaksi pertama kalau belum pernah), DAN ada perubahan sejak backup itu.
// Tidak muncul kalau sinkron cloud berhasil dalam N hari terakhir (cloud sudah jadi cadangan).
// "Nanti" = tunda 3 hari. Pilihan & tunda disimpan per perangkat (ui-state).
import { $ } from '../core/dom.js';
import { state } from '../core/store.js';
import { ui, saveUi } from '../core/ui-state.js';
import { toast } from '../core/toast.js';
import { syncMeta } from './sync/engine.js';
import { refreshSettings } from './settings.js';

const DAY = 864e5;
const SNOOZE_DAYS = 3;
export const REMIND_TEXT = { 0: 'pengingat mati', 7: 'diingatkan tiap 7 hari', 14: 'diingatkan tiap 14 hari', 30: 'diingatkan tiap 30 hari' };

const cloudFresh = (days) => !!(syncMeta.uid && syncMeta.lastSync && Date.now() - syncMeta.lastSync < days * DAY);

/** null kalau tidak perlu diingatkan, selain itu { never, daysAgo, changed }. */
export function backupDue() {
  const days = ui.backupRemind;
  if (!days || !state.tx.length) return null;
  const now = Date.now();
  const last = state.lastBackup || 0;
  const ref = last || state.tx.reduce((m, t) => Math.min(m, t.createdAt || now), now);
  if (now - ref < days * DAY) return null;
  const changed = state.tx.filter((t) => (t.updatedAt || t.createdAt || 0) > last).length;
  if (last && !changed) return null;
  if (cloudFresh(days)) return null;
  return { never: !last, daysAgo: Math.floor((now - ref) / DAY), changed };
}

export function renderBackupNudge() {
  const due = backupDue();
  const el = $('#backupNudge');
  const show = !!due && Date.now() >= (ui.backupSnooze || 0);
  if (show && el.hidden) el.classList.add('enter');
  el.hidden = !show;
  if (!show) return;
  $('#bnTitle').textContent = due.never ? 'Belum pernah backup' : `Udah ${due.daysAgo} hari belum backup`;
  $('#bnSub').textContent = due.never
    ? `${state.tx.length} transaksi cuma tersimpan di HP ini. Simpan cadangannya, yuk.`
    : `${due.changed} transaksi baru / berubah sejak backup terakhir.`;
}

/** Bagian pengingat di Pengaturan > Backup & restore. */
export function renderRemindSettings() {
  $('#remindSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.days === ui.backupRemind));
  const days = ui.backupRemind;
  $('#remindInfo').textContent = !days
    ? 'Pengingat mati. Jangan lupa backup sendiri secara rutin ya.'
    : `Kartu pengingat muncul di halaman utama kalau sudah ${days} hari tidak backup dan ada transaksi baru.`
      + (syncMeta.uid ? ' Selama sinkron cloud lancar, pengingat tidak muncul (data juga aman di cloud).' : '');
}

$('#remindSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-days]');
  if (!b) return;
  ui.backupRemind = +b.dataset.days;
  ui.backupSnooze = 0;
  saveUi();
  renderBackupNudge();
  refreshSettings();
});

$('#bnNow').addEventListener('click', () => $('#btnExportJson').click());
$('#bnLater').addEventListener('click', () => {
  ui.backupSnooze = Date.now() + SNOOZE_DAYS * DAY;
  saveUi();
  renderBackupNudge();
  toast(`Oke, diingatkan lagi ${SNOOZE_DAYS} hari lagi`);
});
$('#backupNudge').addEventListener('animationend', (e) => e.currentTarget.classList.remove('enter'));
