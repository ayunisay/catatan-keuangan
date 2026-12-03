// Sinkron antar perangkat lewat Firebase (Firestore + login Google).
//
// Prinsip: app tetap offline-first. Data utama tetap di localStorage perangkat ini; Firestore hanya
// tempat bertukar perubahan. Setiap rekaman punya updatedAt, dan yang paling baru menang
// (hapus = "tombstone" { deleted: true, updatedAt }).
//
// Struktur di Firestore (hanya bisa dibaca/ditulis pemilik akun, lihat firestore.rules):
//   users/{uid}/wallets/{walletId}   users/{uid}/tx/{txId}   users/{uid}/meta/cats
//
// Foto struk TIDAK ikut disinkron (tetap di perangkat tempat foto diambil).
import { firebaseConfig } from '../../firebase-config.js';
import { state, save, onLocalChange, cleanWallets, cleanTx, cleanCats } from '../../core/store.js';
import { render } from '../../core/render.js';

const SDK = 'https://www.gstatic.com/firebasejs/12.12.0/';
const META_KEY = 'catatan-keuangan:sync';
const BATCH_MAX = 450; // batas Firestore 500 operasi per batch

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
      synced: m.synced || {}, lastSync: m.lastSync || null, pendingRedirect: !!m.pendingRedirect,
    };
  } catch (_) {
    return { uid: null, email: '', lastUid: null, synced: {}, lastSync: null, pendingRedirect: false };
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
    import(SDK + 'firebase-firestore.js'),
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
  meta.uid = null;
  saveMeta();
  stop();
  if (fb) await fb.A.signOut(fb.auth);
}

/* ---------- mulai / berhenti dengarkan cloud ---------- */
let unsubs = [];
let ready = { wallets: false, tx: false, cats: false };
let cloudHadData = false;   // akun ini sudah punya data di cloud sebelum perangkat ini bergabung
const deferred = new Map(); // transaksi dari cloud yang dompetnya belum sampai

function start(user) {
  if (sync.user && sync.user.uid === user.uid) return;
  if (meta.lastUid && meta.lastUid !== user.uid) {
    const ok = confirm(`Perangkat ini sebelumnya tersinkron dengan akun ${meta.email || 'lain'}.\n`
      + `Gabungkan data di perangkat ini ke akun ${user.email}?`);
    if (!ok) { signOut(); return; }
  }
  if (meta.uid !== user.uid) meta.synced = {}; // akun baru / login ulang: cek ulang semua
  Object.assign(meta, { uid: user.uid, lastUid: user.uid, email: user.email || '', pendingRedirect: false });
  saveMeta();
  sync.user = { uid: user.uid, email: user.email || '', name: user.displayName || '' };
  ready = { wallets: false, tx: false, cats: false };
  cloudHadData = false;
  deferred.clear();
  setPhase('connecting');

  const { db, F } = fb;
  const base = ['users', user.uid];
  const opts = { includeMetadataChanges: true };
  const onErr = (err) => { console.error(err); setPhase('error', friendly(err)); };

  // dompet dulu, baru transaksi (transaksi butuh dompetnya sudah ada)
  unsubs.push(F.onSnapshot(F.collection(db, ...base, 'wallets'), opts, (snap) => {
    applySnapshot('wallets', snap);
    retryDeferred();
    if (!snap.metadata.fromCache && !ready.wallets) {
      ready.wallets = true;
      cloudHadData = snap.size > 0;
      unsubs.push(F.onSnapshot(F.collection(db, ...base, 'tx'), opts, (s) => {
        applySnapshot('tx', s);
        if (!s.metadata.fromCache) markReady('tx');
      }, onErr));
    }
  }, onErr));
  unsubs.push(F.onSnapshot(F.doc(db, ...base, 'meta', 'cats'), opts, (snap) => {
    if (snap.exists()) applyRemote('meta', 'cats', snap.data(), !snap.metadata.hasPendingWrites) && afterRemote();
    if (!snap.metadata.fromCache) markReady('cats');
  }, onErr));
}

function stop() {
  for (const u of unsubs) u();
  unsubs = [];
  sync.user = null;
  setPhase('off');
}

function markReady(part) {
  if (ready[part]) return;
  ready[part] = true;
  if (!(ready.wallets && ready.tx && ready.cats)) return;
  dropStaleDefaults();
  push();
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

function retryDeferred() {
  if (!deferred.size) return;
  let changed = false;
  for (const [id, data] of [...deferred]) {
    deferred.delete(id);
    if (applyRemote('tx', id, data, false)) changed = true;
  }
  if (changed) afterRemote();
}

/* ---------- terapkan data dari cloud ---------- */
function applySnapshot(kind, snap) {
  let changed = false;
  for (const ch of snap.docChanges()) {
    if (ch.type === 'removed') continue; // kita tidak pernah benar-benar menghapus dokumen
    const d = ch.doc;
    if (applyRemote(kind, d.id, d.data(), !d.metadata.hasPendingWrites)) changed = true;
  }
  if (changed) afterRemote();
}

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
let pushing = false;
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
  const newer = (k, ts) => ts > (meta.synced[k] ?? -1) && !(cloudHadData && ts === 0);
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

export const pendingCount = () => (sync.user ? pending().length : 0);

export async function push() {
  if (!sync.user || !(ready.wallets && ready.tx && ready.cats)) return;
  if (pushing) { again = true; return; }
  pushing = true;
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
          const data = JSON.parse(JSON.stringify(rec)); // buang undefined
          data.updatedAt = ts;
          batch.set(F.doc(db, 'users', sync.user.uid, kind, id), data);
        }
        await batch.commit(); // saat offline, menunggu sampai online lagi
        for (const [kind, id, , ts] of chunk) {
          const k = `${kind}:${id}`;
          meta.synced[k] = Math.max(meta.synced[k] ?? -1, ts);
        }
        saveMeta();
      }
    } while (again);
    meta.lastSync = Date.now();
    saveMeta();
    if (sync.user) setPhase('synced');
  } catch (err) {
    console.error(err);
    setPhase('error', friendly(err));
  } finally {
    pushing = false;
  }
}

/** Sinkron sekarang: kirim yang tertunda (data dari cloud sudah otomatis masuk). */
export async function syncNow() {
  if (!sync.user) return;
  if (!(ready.wallets && ready.tx && ready.cats)) { setPhase(navigator.onLine ? 'connecting' : 'waiting'); return; }
  await push();
  if (!pending().length) { meta.lastSync = Date.now(); saveMeta(); setPhase('synced'); }
}

window.addEventListener('online', () => { if (sync.user) push(); });
window.addEventListener('offline', () => { if (sync.user && sync.phase !== 'synced') setPhase('waiting'); });

function friendly(err) {
  const code = err && err.code ? String(err.code) : '';
  if (code.includes('permission-denied')) return 'Ditolak server: cek Firestore Rules sudah dipasang.';
  if (code.includes('unauthorized-domain')) return 'Domain app ini belum diizinkan di Firebase Authentication → Settings → Authorized domains.';
  if (code.includes('network') || code.includes('unavailable')) return 'Tidak ada koneksi. Akan dicoba lagi otomatis.';
  if (code.includes('popup-blocked')) return 'Popup login diblokir browser.';
  return (err && err.message) || 'Terjadi kesalahan.';
}
