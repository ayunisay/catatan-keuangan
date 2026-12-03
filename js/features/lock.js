// Kunci aplikasi: PIN 6 angka, opsional sidik jari / Face ID (WebAuthn, autentikator bawaan HP).
//
// - Pengaturan disimpan per perangkat di localStorage 'catatan-keuangan:lock' (TIDAK ikut sinkron / backup):
//   { v, len, salt, hash, iter, after, bio, fails, until }. PIN tidak disimpan, hanya hash PBKDF2-nya.
// - Skrip kecil di <head> index.html menambahkan class 'app-locked' sebelum halaman digambar, supaya
//   isi app tidak sempat terlihat. css/lock.css menyembunyikan semua isi selama class itu ada.
// - App terkunci lagi kalau ditinggal (tersembunyi) lebih lama dari `after`.
// - Salah PIN 5x -> harus menunggu (30 dtk, lalu berlipat, maks 15 menit), tetap berlaku walau dimuat ulang.
// - Ini kunci tampilan: datanya sendiri tetap tersimpan biasa di perangkat (seperti app lain tanpa enkripsi lokal).
import { $, h } from '../core/dom.js';
import { toast } from '../core/toast.js';
import { save, freshState, replaceState } from '../core/store.js';
import { ui, saveUi } from '../core/ui-state.js';
import { render } from '../core/render.js';
import { photos } from '../core/photo-store.js';
import { registerPage, refreshSettings } from './settings.js';
import { sync, syncMeta, signOut, pendingCount } from './sync/engine.js';

const KEY = 'catatan-keuangan:lock';
const SEEN = 'ck-lastseen';
const ITER = 150000;
const PIN_LEN = 6; // PIN lama yang lebih pendek tetap bisa dipakai (cfg.len) sampai diganti
const FREE_TRIES = 5;
const DEFAULT_AFTER = 60000;
const RELOAD_GRACE = 15000;

const root = document.documentElement;
const dlg = $('#lockScreen');

/* ---------- penyimpanan ---------- */
function load() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY));
    return c && c.hash && c.salt ? c : null;
  } catch (_) {
    return null;
  }
}
let cfg = load();
function store() {
  if (cfg) localStorage.setItem(KEY, JSON.stringify(cfg));
  else localStorage.removeItem(KEY);
}
const afterMs = () => (cfg && Number.isFinite(cfg.after) ? cfg.after : DEFAULT_AFTER);

/* ---------- kripto kecil ---------- */
const te = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

async function hashPin(pin, salt, iter) {
  const base = await crypto.subtle.importKey('raw', te.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: iter }, base, 256);
  return b64(bits);
}
async function makePinConfig(pin) {
  const salt = b64(rand(16));
  return { len: pin.length, salt, iter: ITER, hash: await hashPin(pin, salt, ITER) };
}
async function pinMatches(pin) {
  const got = await hashPin(pin, cfg.salt, cfg.iter || ITER);
  // bandingkan tanpa berhenti di karakter pertama yang beda
  let diff = got.length ^ cfg.hash.length;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ cfg.hash.charCodeAt(i % cfg.hash.length);
  return diff === 0;
}

/* ---------- sidik jari / Face ID (WebAuthn) ---------- */
let bioAvailable = null; // null = belum dicek
async function checkBio() {
  if (bioAvailable !== null) return bioAvailable;
  try {
    bioAvailable = !!(window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable
      && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch (_) {
    bioAvailable = false;
  }
  return bioAvailable;
}
async function bioRegister() {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: rand(32),
      rp: { name: 'Hamcounting' },
      user: { id: rand(16), name: 'Hamcounting', displayName: 'Hamcounting' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
      attestation: 'none',
    },
  });
  return b64(cred.rawId);
}
async function bioVerify() {
  const a = await navigator.credentials.get({
    publicKey: {
      challenge: rand(32),
      allowCredentials: [{ type: 'public-key', id: unb64(cfg.bio), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60000,
    },
  });
  // byte ke-32 authenticatorData = flags; bit 2 (UV) = pengguna benar-benar terverifikasi (sidik jari / wajah / PIN HP)
  return !!(new Uint8Array(a.response.authenticatorData)[32] & 4);
}

/* ---------- papan PIN ---------- */
// pad = { mode: 'unlock'|'verify'|'new'|'confirm', title, len?, first?, msg, resolve? }
let pad = null;
let entry = '';
let busy = false;
let tick = null;

const FINGER = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6.5 5.8A8 8 0 0 1 20 11.5v1"/><path d="M4.2 9.5A8 8 0 0 0 4 11.5c0 2 .4 3.6 1 5"/><path d="M8 18.5c-.8-1.8-1.2-4-1.2-6.5a5.2 5.2 0 0 1 10.4 0c0 1.2 0 2.3-.2 3.3"/><path d="M12 11.5c0 3.5.6 6.4 2 9"/><path d="M9.6 12c0 3.2.6 5.9 1.9 8.4"/><path d="M14.5 12.2c0 1.7.2 3.3.6 4.8"/><path d="M16.7 18.8c.3.7.6 1.3 1 1.9"/></g></svg>';

const waitLeft = () => (cfg && cfg.until ? Math.max(0, cfg.until - Date.now()) : 0);

function renderPad() {
  if (!pad) return;
  const title = $('#lockTitle');
  if (title.textContent !== pad.title) {
    title.textContent = pad.title;
    replay(title, 'swap');
  }
  const n = pad.len || PIN_LEN;
  const dots = $('#lockDots');
  if (dots.children.length !== n) {
    dots.replaceChildren(...Array.from({ length: n }, (_, i) => h('span', { style: `--i:${i}` })));
  }
  [...dots.children].forEach((d, i) => d.classList.toggle('on', i < entry.length || !!pad.ok));
  dots.classList.toggle('ok', !!pad.ok);
  dots.classList.toggle('bad', pad.mood === 'sad');
  dlg.dataset.mood = pad.mood || '';
  // hamster menutup mata selama PIN diketik (biar nggak ngintip 🙈)
  dlg.classList.toggle('covering', entry.length > 0 && !pad.mood);

  const left = pad.mode === 'unlock' || pad.mode === 'verify' ? waitLeft() : 0;
  $('#lockMsg').textContent = left ? `Terlalu banyak salah. Coba lagi dalam ${Math.ceil(left / 1000)} detik.` : (pad.msg || '');
  $('#lockMsg').classList.toggle('bad', !!left || !!pad.bad);
  $('#lockPad').querySelectorAll('button').forEach((b) => { b.disabled = busy || !!left; });
  if (left && !tick) tick = setInterval(() => { if (!waitLeft()) { clearInterval(tick); tick = null; } renderPad(); }, 1000);

  // tombol kiri bawah: sidik jari saat membuka
  const alt = $('#lockAlt');
  if (pad.mode === 'unlock' && cfg && cfg.bio) {
    alt.innerHTML = FINGER; // SVG statis milik app
    alt.setAttribute('aria-label', 'Buka pakai sidik jari / Face ID');
    alt.disabled = busy;
    alt.style.visibility = '';
  } else {
    alt.textContent = '';
    alt.style.visibility = 'hidden';
  }
  $('#lockForgot').hidden = pad.mode !== 'unlock';
  $('#lockCancel').hidden = pad.mode === 'unlock';
}

/** Ulang animasi CSS: lepas class, paksa reflow, pasang lagi. */
function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const pause = (ms) => new Promise((r) => setTimeout(r, calm.matches ? Math.min(ms, 120) : ms));
let sadTimer = null;

/** PIN benar: hamster senang, titik jadi hijau. */
async function celebrate() {
  pad.mood = 'happy';
  pad.ok = true;
  pad.msg = '';
  pad.bad = false;
  renderPad();
  if (navigator.vibrate) navigator.vibrate(25);
  await pause(560);
}

function openPad(p, { modal = true } = {}) {
  clearTimeout(sadTimer);
  pad = { msg: '', bad: false, ...p, mood: '', ok: false };
  dlg.classList.remove('leaving');
  entry = '';
  renderPad();
  if (!dlg.open) {
    if (modal) dlg.showModal();
    else dlg.show(); // saat app baru dibuka: di bawah animasi pembuka (yang z-index-nya lebih tinggi)
  }
  dlg.focus(); // fokus ke layar kunci (bukan tombol "1"); ketikan keyboard tetap ditangkap
}
function closePad(result) {
  clearTimeout(sadTimer);
  const p = pad;
  pad = null;
  entry = '';
  if (dlg.open) dlg.close();
  if (p && p.resolve) p.resolve(result);
}

function shake(msg) {
  pad.msg = msg;
  pad.bad = true;
  pad.mood = 'sad';
  entry = '';
  renderPad();
  replay($('#lockDots'), 'shake');
  if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
  clearTimeout(sadTimer);
  sadTimer = setTimeout(() => {
    if (pad && pad.mood === 'sad') { pad.mood = ''; renderPad(); }
  }, 1100);
}

async function submit() {
  if (!pad || busy) return;
  if (pad.mode === 'new') {
    if (entry.length < PIN_LEN) return;
    openPad({ ...pad, mode: 'confirm', title: 'Ulangi PIN', len: entry.length, first: entry });
    return;
  }
  if (pad.mode === 'confirm') {
    if (entry === pad.first) {
      busy = true;
      try { await celebrate(); } finally { busy = false; }
      closePad(entry);
      return;
    }
    const { resolve } = pad;
    openPad({ mode: 'new', title: 'Buat PIN baru (6 angka)', len: PIN_LEN, resolve });
    shake('PIN tidak sama. Ulangi dari awal.');
    return;
  }
  // unlock / verify
  if (waitLeft()) return;
  busy = true;
  renderPad();
  let ok = false;
  try {
    ok = await pinMatches(entry);
  } finally {
    busy = false;
  }
  if (ok) busy = true; // kunci tombol selama animasi senang (dilepas di finishOk)
  if (!pad) return;
  if (ok) {
    cfg.fails = 0;
    cfg.until = 0;
    store();
    await finishOk();
    return;
  }
  cfg.fails = (cfg.fails || 0) + 1;
  if (cfg.fails >= FREE_TRIES) cfg.until = Date.now() + Math.min(15 * 60000, 30000 * 2 ** (cfg.fails - FREE_TRIES));
  store();
  shake(cfg.fails >= FREE_TRIES ? 'PIN salah.' : `PIN salah. Sisa ${FREE_TRIES - cfg.fails} percobaan sebelum harus menunggu.`);
}

function press(k) {
  if (!pad || busy || entry.length >= (pad.len || PIN_LEN)) return;
  if ((pad.mode === 'unlock' || pad.mode === 'verify') && waitLeft()) return;
  entry += k;
  pad.msg = '';
  pad.bad = false;
  if (pad.mood === 'sad') pad.mood = '';
  renderPad();
  replay($('#lockHam'), 'bump');
  if (pad.len && entry.length === pad.len) setTimeout(submit, 90); // biar titik terakhir sempat terlihat
}
function backspace() {
  if (!pad || busy) return;
  entry = entry.slice(0, -1);
  renderPad();
}

$('#lockPad').addEventListener('click', (e) => {
  const any = e.target.closest('button');
  if (any && !any.disabled) replay(any, 'tap'); // efek riak
  const b = e.target.closest('button[data-k]');
  if (b) press(b.dataset.k);
});
// urutan muncul tombol (animasi masuk bertahap)
$('#lockPad').querySelectorAll('button').forEach((b, i) => b.style.setProperty('--n', i));
$('#lockDel').addEventListener('click', backspace);
$('#lockAlt').addEventListener('click', () => {
  if (!pad) return;
  if (pad.mode === 'unlock') tryBio(true);
});
document.addEventListener('keydown', (e) => {
  if (!pad || !dlg.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[0-9]$/.test(e.key)) { press(e.key); e.preventDefault(); }
  else if (e.key === 'Backspace') { backspace(); e.preventDefault(); }
  else if (e.key === 'Enter') { submit(); e.preventDefault(); }
});
$('#lockCancel').addEventListener('click', () => closePad(null));
// Esc / tombol kembali Android: layar kunci tidak bisa ditutup, form PIN dari Pengaturan bisa
dlg.addEventListener('cancel', (e) => { if (pad && pad.mode === 'unlock') e.preventDefault(); });
dlg.addEventListener('close', () => {
  if (pad && pad.mode === 'unlock') { if (!dlg.open) dlg.showModal(); } // tetap terkunci walau dipaksa tertutup
  else if (pad) closePad(null);
});

/* ---------- kunci & buka ---------- */
const isLocked = () => root.classList.contains('app-locked');
let hiddenAt = 0;

function lock({ modal = true } = {}) {
  if (!cfg) return;
  root.classList.add('app-locked');
  try { sessionStorage.removeItem(SEEN); } catch (_) { /* abaikan */ }
  if (dlg.open && pad && pad.mode === 'unlock') return;
  if (dlg.open) closePad(null); // form PIN lain yang sedang terbuka dibatalkan
  openPad({ mode: 'unlock', title: 'Masukkan PIN', len: cfg.len }, { modal });
}

function unlock() {
  const wasLocked = isLocked();
  root.classList.remove('app-locked');
  hiddenAt = 0;
  rememberSeen(true);
  closePad(true);
  if (wasLocked && !calm.matches) {
    for (const el of document.body.children) {
      if (el !== dlg && el.tagName !== 'SCRIPT' && el.tagName !== 'DIALOG') {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
      }
    }
  }
}

/** Setelah PIN / sidik jari benar: rayakan, lalu buka (layar kunci) atau selesai (cek PIN dari Pengaturan). */
async function finishOk() {
  busy = true;
  try {
    await celebrate();
    if (pad && pad.mode === 'unlock') {
      dlg.classList.add('leaving');
      await pause(260);
    }
  } finally {
    busy = false;
  }
  if (!pad) return;
  if (pad.mode === 'unlock') unlock();
  else closePad(true);
}

let bioTried = false;
async function tryBio(fromTap) {
  if (!cfg || !cfg.bio || !pad || pad.mode !== 'unlock' || busy) return;
  if (!fromTap && bioTried) return;
  bioTried = true;
  try {
    if (await bioVerify()) {
      cfg.fails = 0;
      cfg.until = 0;
      store();
      if (pad && pad.mode === 'unlock') await finishOk();
    }
  } catch (err) {
    // dibatalkan / HP minta ketukan dulu (iOS): biarkan, tombol sidik jari tetap ada
    if (fromTap && err && err.name !== 'NotAllowedError' && err.name !== 'AbortError') {
      pad.msg = 'Sidik jari / Face ID tidak bisa dipakai. Pakai PIN.';
      renderPad();
    }
  }
}

/** Catat kapan app terakhir dipakai, untuk memutuskan perlu terkunci saat dimuat ulang. */
function rememberSeen(visible) {
  try {
    if (!cfg || isLocked()) sessionStorage.removeItem(SEEN);
    else sessionStorage.setItem(SEEN, JSON.stringify({ t: visible ? Date.now() : (hiddenAt || Date.now()), v: visible }));
  } catch (_) { /* abaikan */ }
}

document.addEventListener('visibilitychange', () => {
  if (!cfg) return;
  if (document.hidden) {
    if (!isLocked()) hiddenAt = Date.now();
    rememberSeen(false);
    if (afterMs() === 0) lock(); // langsung: kunci sekarang supaya cuplikan di daftar app pun tertutup
  } else {
    if (!isLocked() && hiddenAt && Date.now() - hiddenAt >= afterMs()) lock();
    hiddenAt = 0;
    bioTried = false;
    if (isLocked()) tryBio(false);
  }
});
window.addEventListener('pagehide', () => rememberSeen(!document.hidden));

// saat app dibuka
if (cfg && isLocked()) {
  lock({ modal: false });
  const splash = document.getElementById('splash');
  if (splash && splash.isConnected) document.addEventListener('splash-done', () => tryBio(false), { once: true });
  else tryBio(false);
} else {
  root.classList.remove('app-locked');
  if (cfg && document.hidden) {
    // dimuat ulang saat tersembunyi (mis. update otomatis): hitung waktu ditinggal dari catatan sebelumnya
    try { hiddenAt = (JSON.parse(sessionStorage.getItem(SEEN)) || {}).t || Date.now(); } catch (_) { hiddenAt = Date.now(); }
  }
}

/* ---------- lupa PIN ---------- */
$('#lockForgot').addEventListener('click', async () => {
  const signedIn = !!(sync.user || syncMeta.uid);
  const n = pendingCount();
  const cloud = signedIn
    ? `Sinkron aktif (${syncMeta.email || 'akun Google'}). Setelah dihapus, login lagi di Pengaturan → Sinkron untuk mengembalikan data dari cloud.`
      + (n ? ` PERHATIAN: ${n} perubahan terakhir belum terkirim ke cloud dan akan hilang.` : '')
    : 'Sinkron TIDAK aktif di perangkat ini: data hanya bisa kembali dari file backup yang pernah lu ekspor.';
  if (!confirm(`PIN tidak bisa dipulihkan.\n\nSatu-satunya cara: hapus SEMUA data Hamcounting di perangkat ini (transaksi, dompet, foto struk, dan PIN).\n\n${cloud}\n\nLanjut?`)) return;
  const typed = prompt('Ketik HAPUS untuk menghapus semua data di perangkat ini:');
  if ((typed || '').trim().toUpperCase() !== 'HAPUS') { toast('Dibatalkan'); return; }
  if (signedIn) {
    try { await signOut(); } catch (err) { console.error(err); }
  }
  replaceState(freshState());
  save({ track: false });
  photos.clear().catch((err) => console.error(err));
  ui.cat = null;
  ui.wallet = 'all';
  ui.lastWallet = null;
  saveUi();
  cfg = null;
  store();
  unlock();
  render();
  toast('Data di perangkat ini dihapus & kunci dimatikan');
});

/* ---------- Pengaturan > Kunci aplikasi ---------- */
const AFTER_TEXT = { 0: 'langsung terkunci', 30000: 'terkunci setelah 30 detik', 60000: 'terkunci setelah 1 menit', 300000: 'terkunci setelah 5 menit' };

registerPage('lock', {
  title: 'Kunci aplikasi',
  summary: () => (cfg ? `PIN aktif${cfg.bio ? ' + sidik jari' : ''} · ${AFTER_TEXT[afterMs()] || ''}` : 'Mati · siapa pun bisa membuka app ini'),
  render: renderPage,
});

function renderPage() {
  $('#lockOff').hidden = !!cfg;
  $('#lockOn').hidden = !cfg;
  if (!cfg) return;
  $('#lockAfterSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.after === afterMs()));
  $('#lockBioToggle').checked = !!cfg.bio;
  $('#lockShort').hidden = cfg.len >= PIN_LEN;
  checkBio().then((ok) => { $('#lockBioRow').hidden = !ok && !cfg?.bio; });
}

const askNewPin = () => new Promise((resolve) => openPad({ mode: 'new', title: 'Buat PIN baru (6 angka)', len: PIN_LEN, resolve }));
const askPin = (title) => new Promise((resolve) => openPad({ mode: 'verify', title, len: cfg.len, resolve }));

$('#btnLockSet').addEventListener('click', async () => {
  const pin = await askNewPin();
  if (!pin) return;
  cfg = { v: 1, ...(await makePinConfig(pin)), after: DEFAULT_AFTER, bio: null, fails: 0, until: 0 };
  store();
  rememberSeen(true);
  refreshSettings();
  toast('Kunci aktif 🔐 Jangan lupa PIN-nya ya');
});

$('#btnLockChange').addEventListener('click', async () => {
  if (!(await askPin('Masukkan PIN lama'))) return;
  const pin = await askNewPin();
  if (!pin || !cfg) return;
  Object.assign(cfg, await makePinConfig(pin));
  store();
  refreshSettings();
  toast('PIN diganti');
});

$('#btnLockOff').addEventListener('click', async () => {
  if (!(await askPin('Masukkan PIN untuk mematikan kunci'))) return;
  cfg = null;
  store();
  rememberSeen(true);
  refreshSettings();
  toast('Kunci dimatikan');
});

$('#btnLockNow').addEventListener('click', () => lock());

$('#lockAfterSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-after]');
  if (!b || !cfg) return;
  cfg.after = +b.dataset.after;
  store();
  refreshSettings();
});

$('#lockBioToggle').addEventListener('change', async (e) => {
  if (!cfg) return;
  if (!e.target.checked) {
    cfg.bio = null;
    store();
    refreshSettings();
    return;
  }
  try {
    cfg.bio = await bioRegister();
    store();
    toast('Sidik jari / Face ID aktif 👆');
  } catch (err) {
    console.warn(err);
    e.target.checked = false;
    toast('Sidik jari / Face ID tidak bisa dipasang di perangkat ini');
  }
  refreshSettings();
});
