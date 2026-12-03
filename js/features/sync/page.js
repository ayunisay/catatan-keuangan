// Halaman Pengaturan > Sinkron + ikon status sinkron di topbar.
import { $, h } from '../../core/dom.js';
import { toast } from '../../core/toast.js';
import { registerPage, refreshSettings, openSettings } from '../settings.js';
import {
  sync, syncMeta, isConfigured, onSyncStatus, signIn, signOut, syncNow, pendingCount, initSync, diagnose,
  encryptionState, setEncryptionPassword, disableEncryption, unlock, resetEncryption,
} from './engine.js';

const PHASE_TEXT = {
  off: 'Belum login',
  loading: 'Memuat…',
  'signing-in': 'Membuka login Google…',
  connecting: 'Menghubungkan ke cloud…',
  syncing: 'Menyinkronkan…',
  synced: 'Tersinkron',
  waiting: 'Offline: perubahan dikirim saat online',
  locked: 'Terkunci: masukkan kata sandi sinkron',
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
  renderEncryption(signedIn);
  $('#btnSyncLogin').hidden = signedIn;
  $('#btnSyncLogin').disabled = sync.phase === 'signing-in' || sync.phase === 'loading';
  $('#btnSyncNow').hidden = !signedIn;
  $('#btnSyncLogout').hidden = !signedIn;
}

registerPage('sync', { title: 'Sinkron', summary, render: renderPage });

/* ---------- enkripsi ---------- */
const ENC_TEXT = {
  off: 'Mati. Data di cloud tersimpan apa adanya (bisa dibaca lewat Firebase console).',
  on: 'Aktif 🔒 Data di cloud teracak (AES-256). Tanpa kata sandi sinkron, isinya tidak bisa dibaca siapa pun, termasuk Google.',
  locked: 'Data di cloud terenkripsi. Masukkan kata sandi sinkron untuk membukanya di perangkat ini.',
  unknown: 'Mengecek…',
};
// mode form: enable | change | unlock | reset | null
let encMode = null;
let encBusy = false;

function renderEncryption(signedIn) {
  const box = $('#encBox');
  const st = encryptionState();
  box.hidden = !signedIn;
  if (!signedIn) { encMode = null; return; }
  if (st === 'locked' && encMode !== 'reset') encMode = 'unlock';
  if (st !== 'locked' && (encMode === 'unlock' || encMode === 'reset')) encMode = null;
  $('#encStatus').textContent = ENC_TEXT[st];
  $('#encStatus').dataset.state = st;

  const btn = (label, fn, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, disabled: encBusy, onclick: fn }, label);
  const acts = [];
  if (!encMode) {
    if (st === 'off') acts.push(btn('🔒 Nyalakan enkripsi', () => openForm('enable'), 'primary'));
    if (st === 'on') {
      acts.push(btn('Ganti kata sandi', () => openForm('change')));
      acts.push(btn('Matikan enkripsi', onDisable, 'danger'));
    }
  }
  if (encMode === 'unlock') {
    acts.push(h('button', { type: 'button', class: 'link-btn enc-forgot', onclick: () => openForm('reset') }, 'Lupa kata sandi?'));
  }
  $('#encActions').replaceChildren(...acts);

  const form = $('#encForm');
  form.hidden = !encMode;
  if (!encMode) return;
  const confirmNeeded = encMode !== 'unlock';
  $('#encPass2Field').hidden = !confirmNeeded;
  $('#encPass2').required = confirmNeeded;
  $('#encPass').autocomplete = encMode === 'unlock' ? 'current-password' : 'new-password';
  $('#encLabel1').textContent = { enable: 'Kata sandi sinkron (min. 8 karakter)', change: 'Kata sandi BARU', unlock: 'Kata sandi sinkron', reset: 'Kata sandi BARU' }[encMode];
  $('#encSubmit').textContent = { enable: 'Nyalakan enkripsi', change: 'Simpan kata sandi baru', unlock: 'Buka', reset: 'Timpa cloud dengan data perangkat ini' }[encMode];
  $('#encSubmit').className = 'btn ' + (encMode === 'reset' ? 'danger' : 'primary');
  $('#encSubmit').disabled = encBusy;
  $('#encCancel').hidden = encMode === 'unlock';
  $('#encHint').textContent = {
    enable: 'PENTING: catat kata sandi ini di tempat aman. Kalau lupa, data di cloud tidak bisa dibuka siapa pun (data di perangkat yang sudah terbuka tetap aman). Perangkat lain akan diminta kata sandi ini sekali.',
    change: 'Semua data dienkripsi ulang dengan kata sandi baru. Perangkat lain akan diminta kata sandi baru.',
    unlock: 'Cukup sekali di perangkat ini.',
    reset: 'Pakai ini hanya kalau tidak ada perangkat lain yang masih terbuka. Data cloud DIGANTI dengan data di perangkat ini; data yang hanya ada di cloud akan hilang. Kalau ada perangkat lain yang masih terbuka, ganti kata sandi dari sana saja.',
  }[encMode];
}

function openForm(mode) {
  encMode = mode;
  $('#encPass').value = '';
  $('#encPass2').value = '';
  renderPage();
  setTimeout(() => $('#encPass').focus(), 30);
}

async function runEnc(fn, okMsg) {
  encBusy = true;
  renderPage();
  try {
    await fn();
    encMode = null;
    $('#encPass').value = '';
    $('#encPass2').value = '';
    if (okMsg) toast(okMsg);
  } catch (err) {
    console.error(err);
    toast(err && err.message ? err.message : 'Gagal');
  } finally {
    encBusy = false;
    renderPage();
  }
}

async function onDisable() {
  if (!confirm('Matikan enkripsi? Semua data akan dikirim ulang ke cloud dalam bentuk biasa (bisa dibaca lewat Firebase console).')) return;
  await runEnc(disableEncryption, 'Enkripsi dimatikan');
}

$('#encCancel').addEventListener('click', () => { encMode = null; renderPage(); });
$('#encForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (encBusy) return;
  const p1 = $('#encPass').value;
  const p2 = $('#encPass2').value;
  if (encMode !== 'unlock') {
    if (p1.length < 8) { toast('Kata sandi minimal 8 karakter'); return; }
    if (p1 !== p2) { toast('Kedua kata sandi tidak sama'); return; }
  }
  if (encMode === 'enable') await runEnc(() => setEncryptionPassword(p1), 'Enkripsi aktif 🔒');
  else if (encMode === 'change') await runEnc(() => setEncryptionPassword(p1), 'Kata sandi diganti');
  else if (encMode === 'unlock') await runEnc(() => unlock(p1), 'Data terbuka 🔓');
  else if (encMode === 'reset') {
    if (!confirm('Yakin? Data di cloud akan DIGANTI dengan data di perangkat ini, terenkripsi kata sandi baru.')) return;
    await runEnc(() => resetEncryption(p1), 'Cloud ditimpa & dienkripsi dengan kata sandi baru');
  }
});

/* ---------- ikon status di topbar ---------- */
function renderBadge() {
  const btn = $('#btnSync');
  const show = isConfigured() && (!!sync.user || !!syncMeta.uid);
  btn.hidden = !show;
  if (!show) return;
  const state = sync.phase === 'error' ? 'error'
    : ['synced'].includes(sync.phase) ? 'ok'
      : ['waiting', 'off', 'locked'].includes(sync.phase) ? 'waiting' : 'busy';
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
