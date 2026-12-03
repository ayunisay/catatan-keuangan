// Sinkron antar perangkat lewat Firebase (Firestore + login Google).
//
// Prinsip: app tetap offline-first. Data utama tetap di localStorage perangkat ini; Firestore hanya
// tempat bertukar perubahan. Setiap rekaman punya updatedAt, dan yang paling baru menang
// (hapus = "tombstone" { deleted: true, updatedAt }).
//
// Pakai Firestore LITE (request HTTP biasa), bukan koneksi real-time/streaming: streaming sering
// diblokir adblock, proxy kantor, atau antivirus dan membuat app "menghubungkan" selamanya.
// Perubahan dari cloud diambil saat app dibuka, saat kembali ke app, saat online lagi,
// dan tiap PULL_EVERY selama app terbuka. Perubahan lokal dikirim ~1 detik setelah disimpan.
//
// Struktur di Firestore (hanya bisa dibaca/ditulis pemilik akun, lihat firestore.rules):
//   users/{uid}/wallets/{walletId}   users/{uid}/tx/{txId}   users/{uid}/meta/cats
//
// Foto struk TIDAK ikut disinkron (tetap di perangkat tempat foto diambil).
//
// Enkripsi (opsional, lihat crypto.js): kalau users/{uid}/meta/crypto ada, isi setiap dokumen
// disimpan sebagai { e: { iv, ct }, updatedAt } dan hanya perangkat yang tahu kata sandi sinkron
// yang bisa membacanya. Tombstone ({ deleted: true }) tetap polos karena tidak berisi data.
import { firebaseConfig } from '../../firebase-config.js';
import { state, save, onLocalChange, cleanWallets, cleanTx, cleanCats, uid as newId } from '../../core/store.js';
import * as E2E from './crypto.js';
import { render } from '../../core/render.js';

const SDK = 'https://www.gstatic.com/firebasejs/12.12.0/';
const META_KEY = 'catatan-keuangan:sync';
const BATCH_MAX = 450;          // batas Firestore 500 operasi per batch
const PULL_EVERY = 30 * 1000;   // ambil perubahan dari cloud tiap 30 detik (selama app terlihat)
const OVERLAP = 10 * 60 * 1000; // ambil ulang 10 menit terakhir (jaga-jaga jam perangkat beda)
const TIMEOUT = 20 * 1000;      // anggap gagal kalau server tidak menjawab

/* ---------- status (dibaca halaman Pengaturan > Sinkron) ---------- */
// phase: off | loading | signing-in | connecting | syncing | synced | waiting | error
export const sync = { phase: 'off', error: '', user: null };
const statusHooks = new Set();
export const onSyncStatus = (fn) => statusHooks.add(fn);
function setPhase(phase, error = '') {
  sync.phase = phase;
  sync.error = error;
  for (const fn of statusHooks) fn();
}

export const isConfigured = () => !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);

/* ---------- catatan sinkron di perangkat ini ---------- */
// uid: akun yang sedang login; lastUid: akun terakhir (untuk deteksi ganti akun);
// synced: kunci -> updatedAt yang sudah pasti ada di server; lastSync: waktu sinkron terakhir.
const meta = (() => {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY)) || {};
    return {
      uid: m.uid || null, email: m.email || '', lastUid: m.lastUid || null,
      synced: m.synced || {}, cursor: m.cursor || {}, lastSync: m.lastSync || null, pendingRedirect: !!m.pendingRedirect,
      forceAll: !!m.forceAll,
    };
  } catch (_) {
    return { uid: null, email: '', lastUid: null, synced: {}, cursor: {}, lastSync: null, pendingRedirect: false, forceAll: false };
  }
})();
export const syncMeta = meta;
const saveMeta = () => {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (_) { /* abaikan */ }
};

/* ---------- muat SDK Firebase (hanya saat dibutuhkan) ---------- */
let fb = null;
async function firebase() {
  if (fb) return fb;
  const [appM, authM, fsM] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-firestore-lite.js'),
  ]);
  const app = appM.initializeApp(firebaseConfig);
  fb = { auth: authM.getAuth(app), db: fsM.getFirestore(app), A: authM, F: fsM };
  fb.A.onAuthStateChanged(fb.auth, (user) => {
    if (user) { start(user); return; }
    meta.uid = null; // sesi login sudah habis di perangkat ini
    meta.pendingRedirect = false;
    saveMeta();
    stop();
  });
  return fb;
}

/** Dipanggil sekali saat app dibuka: lanjutkan sinkron kalau sebelumnya sudah login. */
export async function initSync() {
  if (!isConfigured() || !(meta.uid || meta.pendingRedirect)) return;
  setPhase('loading');
  try {
    await firebase();
  } catch (err) {
    console.warn('SDK Firebase belum bisa dimuat (offline?)', err);
    setPhase('waiting');
    window.addEventListener('online', () => { if (!fb) initSync(); }, { once: true });
  }
}

/* ---------- login / logout ---------- */
export async function signIn() {
  if (!isConfigured()) throw new Error('Firebase belum disiapkan');
  setPhase('signing-in');
  try {
    const { A, auth } = await firebase();
    const provider = new A.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await A.signInWithPopup(auth, provider);
    } catch (err) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(err.code)) {
        meta.pendingRedirect = true; // hasil login dibaca setelah halaman dimuat ulang
        saveMeta();
        await A.signInWithRedirect(auth, provider);
        return;
      }
      throw err;
    }
  } catch (err) {
    setPhase(sync.user ? 'synced' : 'off', err.code === 'auth/popup-closed-by-user' ? '' : friendly(err));
    throw err;
  }
}

/** Logout: berhenti sinkron. Data di perangkat ini TETAP ada (dan di cloud juga tetap ada). */
export async function signOut() {
  const uid = meta.uid || (sync.user && sync.user.uid);
  meta.uid = null;
  saveMeta();
  stop();
  if (uid) await E2E.dropKey(uid); // perangkat ini lupa kunci enkripsi: login lagi = masukkan kata sandi lagi
  if (fb) await fb.A.signOut(fb.auth);
}

/* ---------- mulai / berhenti sinkron ---------- */
let ready = false;          // sudah pernah berhasil mengambil data cloud sejak login
let cloudHadData = false;   // akun ini sudah punya data di cloud sebelum perangkat ini bergabung
const deferred = new Map(); // transaksi dari cloud yang dompetnya belum sampai
let pollTimer = null;

/* ---------- enkripsi ---------- */
// cloud: isi meta/crypto (null = enkripsi mati, undefined = belum dicek); key: kunci di perangkat ini
const crypt = { cloud: undefined, key: null, keyId: null, loadedFor: null };
let writePlain = false; // sedang mematikan enkripsi: tulis polos
let undecryptable = 0;  // dokumen yang gagal dibuka pada pengambilan terakhir

/** 'unknown' | 'off' | 'on' | 'locked' (cloud terenkripsi, perangkat ini belum punya kuncinya) */
export function encryptionState() {
  if (crypt.cloud === undefined) return 'unknown';
  if (!crypt.cloud) return 'off';
  return crypt.key && crypt.keyId === crypt.cloud.keyId ? 'on' : 'locked';
}
const LOCKED = () => Object.assign(new Error('Masukkan kata sandi sinkron'), { code: 'locked' });

async function loadDeviceKey(uid) {
  if (crypt.loadedFor === uid) return;
  const rec = await E2E.loadKey(uid);
  Object.assign(crypt, { key: rec ? rec.key : null, keyId: rec ? rec.keyId : null, loadedFor: uid });
}
async function forgetDeviceKey(uid) {
  await E2E.dropKey(uid);
  Object.assign(crypt, { key: null, keyId: null });
}

/** Buka dokumen dari cloud (dekripsi kalau terenkripsi). null = tidak bisa dibuka. */
async function unseal(kind, id, raw) {
  if (!raw || !raw.e) return raw;
  if (!crypt.key) return null;
  try {
    const body = await E2E.open(crypt.key, raw.e, `${kind}:${id}`);
    return { ...body, updatedAt: raw.updatedAt };
  } catch (_) {
    return null;
  }
}

/** Siapkan dokumen untuk dikirim (enkripsi kalau enkripsi aktif). */
async function sealDoc(kind, id, rec, ts) {
  if (rec.deleted) return { deleted: true, updatedAt: ts };
  const plain = JSON.parse(JSON.stringify(rec)); // buang undefined
  delete plain.updatedAt;
  if (crypt.cloud && !writePlain) {
    if (!crypt.key || crypt.keyId !== crypt.cloud.keyId) throw LOCKED();
    return { e: await E2E.seal(crypt.key, plain, `${kind}:${id}`), updatedAt: ts };
  }
  return { ...plain, updatedAt: ts };
}

function start(user) {
  if (sync.user && sync.user.uid === user.uid) return;
  if (meta.lastUid && meta.lastUid !== user.uid) {
    const ok = confirm(`Perangkat ini sebelumnya tersinkron dengan akun ${meta.email || 'lain'}.\n`
      + `Gabungkan data di perangkat ini ke akun ${user.email}?`);
    if (!ok) { signOut(); return; }
  }
  if (meta.uid !== user.uid) { meta.synced = {}; meta.cursor = {}; } // akun baru / login ulang: cek ulang semua
  Object.assign(meta, { uid: user.uid, lastUid: user.uid, email: user.email || '', pendingRedirect: false });
  saveMeta();
  sync.user = { uid: user.uid, email: user.email || '', name: user.displayName || '' };
  ready = false;
  cloudHadData = false;
  deferred.clear();
  Object.assign(crypt, { cloud: undefined, key: null, keyId: null, loadedFor: null });
  setPhase('connecting');
  cycle(true);
  clearInterval(pollTimer);
  pollTimer = setInterval(() => { if (document.visibilityState === 'visible') cycle(false); }, PULL_EVERY);
}

function stop() {
  clearInterval(pollTimer);
  pollTimer = null;
  ready = false;
  Object.assign(crypt, { cloud: undefined, key: null, keyId: null, loadedFor: null });
  sync.user = null;
  setPhase('off');
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, reject) => setTimeout(
  () => reject(Object.assign(new Error('Server tidak menjawab'), { code: 'timeout' })), ms))]);

/** Satu putaran sinkron: ambil perubahan dari cloud, lalu kirim perubahan lokal. */
let cycling = null;
function cycle(full) {
  if (!sync.user) return Promise.resolve();
  if (cycling) return cycling;
  cycling = (async () => {
    const uid = sync.user.uid;
    try {
      if (!ready) setPhase('connecting');
      await withTimeout(pull(uid, full || !ready), TIMEOUT);
      if (!sync.user || sync.user.uid !== uid) return;
      if (!ready) { ready = true; dropStaleDefaults(); }
      await push(true);
    } catch (err) {
      if (err && err.code === 'locked') { setPhase('locked'); return; }
      console.error('Sinkron gagal', err);
      if (navigator.onLine) setPhase('error', friendly(err)); else setPhase('waiting');
    } finally {
      cycling = null;
    }
  })();
  return cycling;
}

/** Ambil dokumen dari cloud (semua, atau hanya yang berubah sejak pengambilan terakhir). */
async function pull(uid, full) {
  const { db, F } = fb;
  const ref = (kind) => {
    const col = F.collection(db, 'users', uid, kind);
    const since = full ? 0 : (meta.cursor[kind] || 0) - OVERLAP;
    return since > 0 ? F.query(col, F.where('updatedAt', '>', since)) : col;
  };
  // enkripsi: cek dulu, supaya perangkat yang belum punya kunci tidak membaca/menulis apa-apa
  await loadDeviceKey(uid);
  const cr = await F.getDoc(F.doc(db, 'users', uid, 'meta', 'crypto'));
  crypt.cloud = cr.exists() ? cr.data() : null;
  if (!crypt.cloud && crypt.key) await forgetDeviceKey(uid); // enkripsi dimatikan di perangkat lain
  if (encryptionState() === 'locked') throw LOCKED();

  const [ws, ts, cs] = await Promise.all([
    F.getDocs(ref('wallets')),
    F.getDocs(ref('tx')),
    F.getDoc(F.doc(db, 'users', uid, 'meta', 'cats')),
  ]);
  if (!ready) cloudHadData = ws.size > 0;
  let changed = false;
  let bad = 0;
  const take = async (kind, snap) => {
    for (const d of snap.docs) {
      const raw = d.data();
      meta.cursor[kind] = Math.max(meta.cursor[kind] || 0, +raw.updatedAt || 0);
      const data = await unseal(kind, d.id, raw);
      if (!data) { bad++; continue; }
      if (applyRemote(kind, d.id, data, true)) changed = true;
    }
  };
  await take('wallets', ws); // dompet dulu: transaksi butuh dompetnya sudah ada
  await take('tx', ts);
  if (cs.exists()) {
    const data = await unseal('meta', 'cats', cs.data());
    if (!data) bad++;
    else if (applyRemote('meta', 'cats', data, true)) changed = true;
  }
  if (full) undecryptable = bad; else undecryptable += bad;
  if (retryDeferred()) changed = true;
  if (changed) afterRemote(); else saveMeta();
}

/**
 * Perangkat baru yang bergabung ke akun yang sudah ada isinya: dompet bawaan yang belum pernah
 * diubah (updatedAt 0), tidak ada di cloud, dan tidak dipakai transaksi -> dibuang, supaya dompet
 * yang sudah dihapus di perangkat lain tidak "hidup lagi".
 */
function dropStaleDefaults() {
  if (!cloudHadData) return;
  const used = new Set(state.tx.flatMap((t) => [t.walletId, t.toWalletId]));
  const keep = state.wallets.filter((w) => w.updatedAt || ('wallets:' + w.id) in meta.synced || used.has(w.id));
  if (keep.length && keep.length !== state.wallets.length) {
    state.wallets = keep;
    afterRemote();
  }
}

/** Coba lagi transaksi yang tadinya menunggu dompetnya. Return true kalau ada yang masuk. */
function retryDeferred() {
  let changed = false;
  for (const [id, data] of [...deferred]) {
    deferred.delete(id);
    if (applyRemote('tx', id, data, false)) changed = true;
  }
  return changed;
}

/* ---------- terapkan data dari cloud ---------- */
/** Return true kalau data lokal berubah. confirmed = dokumen ini sudah pasti tersimpan di server. */
function applyRemote(kind, id, data, confirmed) {
  const k = `${kind}:${id}`;
  const ts = +data.updatedAt || 0;
  if (confirmed) meta.synced[k] = Math.max(meta.synced[k] ?? -1, ts);

  if (kind === 'meta') {
    if (id !== 'cats' || ts < (state.catsUpdatedAt || 0)) return false;
    const cats = { in: cleanCats(data.cats?.in), out: cleanCats(data.cats?.out) };
    if (!cats.in || !cats.out || JSON.stringify(cats) === JSON.stringify(state.cats)) {
      state.catsUpdatedAt = Math.max(state.catsUpdatedAt || 0, ts);
      return false;
    }
    state.cats = cats;
    state.catsUpdatedAt = ts;
    return true;
  }

  const list = kind === 'tx' ? state.tx : state.wallets;
  const i = list.findIndex((r) => r.id === id);
  const localTs = i >= 0 ? (list[i].updatedAt || 0) : (state.tombstones[k] ?? -1);
  if (ts < localTs) return false; // versi di perangkat ini lebih baru: nanti dikirim ke cloud

  if (data.deleted) {
    if (i < 0) { state.tombstones[k] = Math.max(state.tombstones[k] || 0, ts); return false; }
    if (kind === 'wallets' && (state.wallets.length <= 1
      || state.tx.some((t) => t.walletId === id || t.toWalletId === id))) {
      // dompet masih dipakai di perangkat ini: pertahankan & kirim ulang ke cloud
      list[i].updatedAt = Math.max(Date.now(), ts + 1);
      save({ track: false });
      return false;
    }
    list.splice(i, 1);
    state.tombstones[k] = ts;
    return true;
  }

  const rec = kind === 'tx'
    ? cleanTx({ ...data, id }, new Set(state.wallets.map((w) => w.id)), null)
    : (cleanWallets([{ ...data, id }]) || [])[0];
  if (!rec) return false;
  if (kind === 'tx' && !rec.walletId) { deferred.set(id, data); return false; } // tunggu dompetnya
  rec.updatedAt = ts;
  if (i >= 0 && JSON.stringify(list[i]) === JSON.stringify(rec)) return false;
  if (i >= 0) list[i] = rec; else list.push(rec);
  delete state.tombstones[k];
  return true;
}

let renderQueued = false;
function afterRemote() {
  save({ track: false });
  saveMeta();
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; render(); });
}

/* ---------- kirim perubahan lokal ke cloud ---------- */
let pushing = null; // Promise selama sedang mengirim
let again = false;
let timer = null;
onLocalChange(() => {
  clearTimeout(timer);
  timer = setTimeout(push, 800);
});

/** Kumpulkan rekaman yang lebih baru dari yang ada di server. */
function pending() {
  const ops = [];
  // ts 0 = bawaan yang belum pernah diubah: jangan timpa isi cloud yang sudah ada
  const newer = (k, ts) => ts > (meta.synced[k] ?? -1) && (meta.forceAll || !(cloudHadData && ts === 0));
  for (const w of state.wallets) if (newer('wallets:' + w.id, w.updatedAt || 0)) ops.push(['wallets', w.id, w, w.updatedAt || 0]);
  for (const t of state.tx) if (newer('tx:' + t.id, t.updatedAt || 0)) ops.push(['tx', t.id, t, t.updatedAt || 0]);
  if (newer('meta:cats', state.catsUpdatedAt || 0)) ops.push(['meta', 'cats', { cats: state.cats }, state.catsUpdatedAt || 0]);
  for (const [k, ts] of Object.entries(state.tombstones)) {
    if (!newer(k, ts)) continue;
    const [kind, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
    ops.push([kind, id, { deleted: true }, ts]);
  }
  return ops;
}

// sebelum data cloud pernah diambil (mis. masih terkunci), jumlahnya belum bermakna
export const pendingCount = () => (sync.user && ready ? pending().length : 0);

/** Kirim perubahan lokal. Kalau sedang mengirim, ikut menunggu putaran yang berjalan. */
export function push(fromCycle = false) {
  if (!sync.user || !ready) return Promise.resolve();
  if (pushing) { again = true; return pushing; }
  pushing = pushLoop(fromCycle).finally(() => { pushing = null; });
  return pushing;
}

async function pushLoop(fromCycle) {
  try {
    do {
      again = false;
      const ops = pending();
      if (!ops.length) break;
      setPhase(navigator.onLine ? 'syncing' : 'waiting');
      const { db, F } = fb;
      for (let i = 0; i < ops.length; i += BATCH_MAX) {
        const chunk = ops.slice(i, i + BATCH_MAX);
        const batch = F.writeBatch(db);
        for (const [kind, id, rec, ts] of chunk) {
          batch.set(F.doc(db, 'users', sync.user.uid, kind, id), await sealDoc(kind, id, rec, ts));
        }
        await batch.commit(); // saat offline, menunggu sampai online lagi
        for (const [kind, id, , ts] of chunk) {
          const k = `${kind}:${id}`;
          meta.synced[k] = Math.max(meta.synced[k] ?? -1, ts);
        }
        saveMeta();
      }
    } while (again);
    meta.forceAll = false;
    meta.lastSync = Date.now();
    saveMeta();
    if (sync.user && (fromCycle || sync.phase !== 'error')) setPhase('synced');
  } catch (err) {
    if (err && err.code === 'locked') { setPhase('locked'); return; }
    console.error(err);
    setPhase('error', friendly(err));
  }
}

/* ---------- atur enkripsi (dipanggil halaman Sinkron) ---------- */
function needReady() {
  if (!sync.user) throw new Error('Login dulu');
  if (!ready) throw new Error('Tunggu sampai tersinkron dulu');
}

/** Buat kunci baru dari kata sandi, umumkan ke cloud, lalu enkripsi ulang & kirim SEMUA data. */
async function installKey(password) {
  const uid = sync.user.uid;
  const { db, F } = fb;
  setPhase('syncing');
  const salt = E2E.randomSalt();
  const key = await E2E.deriveKey(password, salt);
  const keyId = newId();
  const cloud = {
    v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: E2E.ITER, salt, keyId,
    check: await E2E.makeCheck(key), updatedAt: Date.now(),
  };
  await E2E.storeKey(uid, { keyId, key });
  Object.assign(crypt, { key, keyId, loadedFor: uid });
  await F.setDoc(F.doc(db, 'users', uid, 'meta', 'crypto'), cloud);
  crypt.cloud = cloud;
  // kirim ulang semuanya (terenkripsi), menimpa versi lama di cloud
  meta.synced = {};
  meta.forceAll = true;
  saveMeta();
  await push(true);
  await F.setDoc(F.doc(db, 'users', uid, 'meta', 'ping'), { at: Date.now() });
  if (pending().length) throw new Error('Sebagian data belum terkirim; akan dicoba lagi otomatis.');
}

/** Nyalakan enkripsi, atau ganti kata sandi (perangkat lain akan diminta kata sandi baru). */
export async function setEncryptionPassword(password) {
  needReady();
  if (encryptionState() === 'locked') throw new Error('Buka kunci dulu dengan kata sandi lama');
  await cycle(false); // pastikan perubahan dari perangkat lain sudah masuk dulu
  await installKey(password);
}

/** Matikan enkripsi: kirim ulang semua data dalam bentuk biasa, lalu hapus meta/crypto. */
export async function disableEncryption() {
  needReady();
  if (encryptionState() !== 'on') throw new Error('Enkripsi tidak aktif di perangkat ini');
  await cycle(false);
  const uid = sync.user.uid;
  const { db, F } = fb;
  writePlain = true;
  try {
    meta.synced = {};
    meta.forceAll = true;
    saveMeta();
    await push(true);
    if (pending().length) throw new Error('Gagal mengirim ulang data. Coba lagi.');
    await F.deleteDoc(F.doc(db, 'users', uid, 'meta', 'crypto'));
    crypt.cloud = null;
    await forgetDeviceKey(uid);
  } finally {
    writePlain = false;
  }
  setPhase('synced');
}

/** Buka kunci di perangkat ini dengan kata sandi sinkron. */
export async function unlock(password) {
  if (!sync.user) throw new Error('Login dulu');
  const c = crypt.cloud;
  if (!c) return;
  const key = await E2E.deriveKey(password, c.salt, c.iter);
  if (!(await E2E.verifyCheck(key, c.check))) {
    throw Object.assign(new Error('Kata sandi salah'), { code: 'wrong-password' });
  }
  await E2E.storeKey(sync.user.uid, { keyId: c.keyId, key });
  Object.assign(crypt, { key, keyId: c.keyId, loadedFor: sync.user.uid });
  await cycle(true);
}

/**
 * Lupa kata sandi: TIMPA data cloud dengan data di perangkat ini, terenkripsi kata sandi baru.
 * Data yang hanya ada di cloud (tidak ada di perangkat ini) akan hilang.
 */
export async function resetEncryption(password) {
  if (!sync.user) throw new Error('Login dulu');
  const uid = sync.user.uid;
  const { db, F } = fb;
  const [ws, ts] = await Promise.all([
    F.getDocs(F.collection(db, 'users', uid, 'wallets')),
    F.getDocs(F.collection(db, 'users', uid, 'tx')),
  ]);
  const now = Date.now();
  const mark = (kind, snap, list) => {
    const have = new Set(list.map((r) => r.id));
    for (const d of snap.docs) {
      if (!have.has(d.id) && !d.data().deleted) state.tombstones[`${kind}:${d.id}`] = now;
    }
  };
  mark('wallets', ws, state.wallets);
  mark('tx', ts, state.tx);
  save({ track: false });
  ready = true;
  cloudHadData = true;
  await installKey(password);
  await cycle(true);
}

/** Sinkron sekarang: ambil ulang semua dari cloud + kirim yang tertunda. */
export const syncNow = () => cycle(true);

window.addEventListener('online', () => { if (sync.user) cycle(false); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && sync.user) cycle(false);
});
window.addEventListener('offline', () => { if (sync.user && sync.phase !== 'synced') setPhase('waiting'); });

/**
 * Cek koneksi langkah demi langkah (tombol "Cek koneksi"): supaya kelihatan persis tahap mana
 * yang gagal, lengkap dengan kode error aslinya.
 */
export async function diagnose() {
  const out = [];
  const step = async (name, fn) => {
    try {
      const detail = await withTimeout(Promise.resolve().then(fn), 15000);
      out.push({ name, ok: true, detail: detail || '' });
      return true;
    } catch (err) {
      out.push({ name, ok: false, detail: friendly(err) });
      return false;
    }
  };
  if (!(await step('Config Firebase', () => {
    if (!isConfigured()) throw new Error('firebase-config.js masih kosong');
    return firebaseConfig.projectId;
  }))) return out;
  await step('Internet', () => { if (!navigator.onLine) throw new Error('Perangkat sedang offline'); return 'online'; });
  if (!(await step('SDK Firebase', async () => { await firebase(); return 'termuat'; }))) return out;
  const { auth, db, F } = fb;
  const user = auth.currentUser;
  if (!(await step('Login Google', () => {
    if (!user) throw new Error('Belum login (tekan "Login dengan Google")');
    return user.email || user.uid;
  }))) return out;
  await step('Baca dari cloud', async () => {
    const [w, t] = await Promise.all([
      F.getDocs(F.collection(db, 'users', user.uid, 'wallets')),
      F.getDocs(F.collection(db, 'users', user.uid, 'tx')),
    ]);
    return `${w.size} dompet, ${t.size} transaksi di cloud`;
  });
  await step('Tulis ke cloud', async () => {
    await F.setDoc(F.doc(db, 'users', user.uid, 'meta', 'ping'), { at: Date.now() });
    return 'berhasil';
  });
  const enc = encryptionState();
  out.push({
    name: 'Enkripsi', ok: enc !== 'locked' && !undecryptable,
    detail: { on: 'Aktif: data di cloud teracak', off: 'Mati: data di cloud bisa dibaca lewat Firebase console',
      locked: 'Terkunci: masukkan kata sandi sinkron', unknown: 'Belum dicek' }[enc]
      + (undecryptable ? ` · ${undecryptable} dokumen tidak bisa dibuka (kata sandi beda?)` : ''),
  });
  out.push({
    name: 'Di perangkat ini', ok: true,
    detail: `${state.wallets.length} dompet, ${state.tx.length} transaksi · ${pending().length} perubahan belum terkirim`
      + ` · status: ${sync.phase}${sync.error ? ' (' + sync.error + ')' : ''}`,
  });
  return out;
}

function friendly(err) {
  const code = err && err.code ? String(err.code) : '';
  const msg = friendlyText(err, code);
  return code && !msg.includes(code) ? `${msg} [${code}]` : msg;
}

function friendlyText(err, code) {
  if (code.includes('permission-denied')) return 'Ditolak server: cek Firestore Rules sudah dipasang.';
  if (code.includes('unauthorized-domain')) return 'Domain app ini belum diizinkan di Firebase Authentication → Settings → Authorized domains.';
  if (code.includes('network') || code.includes('unavailable')) return 'Tidak ada koneksi. Akan dicoba lagi otomatis.';
  if (code.includes('popup-blocked')) return 'Popup login diblokir browser.';
  if (code === 'locked') return 'Masukkan kata sandi sinkron untuk membuka data.';
  if (code === 'wrong-password') return 'Kata sandi salah.';
  if (code === 'timeout') return 'Server tidak menjawab. Kalau pakai adblock/VPN/jaringan kantor, coba matikan atau ganti jaringan (mis. data seluler).';
  return (err && err.message) || 'Terjadi kesalahan.';
}
