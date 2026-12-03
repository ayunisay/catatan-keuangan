// Halaman Pengaturan > Sinkron + ikon status sinkron di topbar.
import { $, h } from '../../core/dom.js';
import { toast } from '../../core/toast.js';
import { registerPage, refreshSettings, openSettings } from '../settings.js';
import { sync, syncMeta, isConfigured, onSyncStatus, signIn, signOut, syncNow, pendingCount, initSync, diagnose } from './engine.js';

const PHASE_TEXT = {
  off: 'Belum login',
  loading: 'Memuat…',
  'signing-in': 'Membuka login Google…',
  connecting: 'Menghubungkan ke cloud…',
  syncing: 'Menyinkronkan…',
  synced: 'Tersinkron',
  waiting: 'Offline: perubahan dikirim saat online',
  error: 'Gagal sinkron',
};

const timeText = (ms) => (ms
  ? new Date(ms).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
  : 'belum pernah');

function summary() {
  if (!isConfigured()) return 'Belum disiapkan';
  if (!sync.user) return syncMeta.uid ? PHASE_TEXT[sync.phase] : 'Belum login · data hanya di perangkat ini';
  return `${sync.user.email} · ${PHASE_TEXT[sync.phase]}`;
}

function renderPage() {
  const configured = isConfigured();
  const signedIn = !!sync.user;
  $('#syncSetup').hidden = configured;
  $('#syncMain').hidden = !configured;
  if (!configured) return;

  const status = $('#syncStatus');
  status.dataset.phase = sync.phase;
  status.textContent = PHASE_TEXT[sync.phase] || sync.phase;
  const n = pendingCount();
  $('#syncInfo').textContent = signedIn
    ? `Akun: ${sync.user.email}\nSinkron terakhir: ${timeText(syncMeta.lastSync)}`
      + (n ? `\n${n} perubahan menunggu dikirim` : '')
    : 'Login supaya data yang sama bisa dibuka di HP & laptop lain. Data yang sudah ada di perangkat ini ikut dikirim ke akun lu.';
  $('#syncError').textContent = sync.error;
  $('#syncError').hidden = !sync.error;
  $('#btnSyncLogin').hidden = signedIn;
  $('#btnSyncLogin').disabled = sync.phase === 'signing-in' || sync.phase === 'loading';
  $('#btnSyncNow').hidden = !signedIn;
  $('#btnSyncLogout').hidden = !signedIn;
}

registerPage('sync', { title: 'Sinkron', summary, render: renderPage });

/* ---------- ikon status di topbar ---------- */
function renderBadge() {
  const btn = $('#btnSync');
  const show = isConfigured() && (!!sync.user || !!syncMeta.uid);
  btn.hidden = !show;
  if (!show) return;
  const state = sync.phase === 'error' ? 'error'
    : ['synced'].includes(sync.phase) ? 'ok'
      : ['waiting', 'off'].includes(sync.phase) ? 'waiting' : 'busy';
  btn.dataset.state = state;
  const label = `Sinkron: ${PHASE_TEXT[sync.phase] || sync.phase}`;
  btn.setAttribute('aria-label', label);
  btn.title = label;
}

let wasSynced = false;
onSyncStatus(() => {
  renderBadge();
  refreshSettings();
  if (sync.phase === 'synced' && !wasSynced) toast('Data tersinkron ☁️');
  wasSynced = sync.phase === 'synced' || (wasSynced && sync.phase === 'syncing');
});

$('#btnSync').addEventListener('click', () => openSettings('sync'));

$('#btnSyncLogin').addEventListener('click', async () => {
  try {
    await signIn();
  } catch (err) {
    if (err && err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') {
      toast('Login gagal. Lihat keterangan di halaman Sinkron.');
    }
  }
});
$('#btnSyncNow').addEventListener('click', () => syncNow());

$('#btnSyncDiag').addEventListener('click', async () => {
  const btn = $('#btnSyncDiag');
  const box = $('#syncDiag');
  btn.disabled = true;
  box.hidden = false;
  box.replaceChildren(h('li', null, 'Mengecek…'));
  try {
    const res = await diagnose();
    box.replaceChildren(...res.map((r) => h('li', { class: r.ok ? 'ok' : 'bad' },
      h('b', null, `${r.ok ? '✅' : '❌'} ${r.name}`), h('span', null, r.detail))));
  } finally {
    btn.disabled = false;
  }
});
$('#btnSyncLogout').addEventListener('click', async () => {
  const n = pendingCount();
  const msg = n
    ? `${n} perubahan belum terkirim ke cloud dan hanya akan ada di perangkat ini. Tetap logout?`
    : 'Logout dari sinkron? Data tetap ada di perangkat ini dan di cloud.';
  if (!confirm(msg)) return;
  await signOut();
  toast('Sudah logout. Data tetap ada di perangkat ini.');
});

renderBadge();
initSync();
