// Data utama (transaksi, dompet, kategori): bentuk data, validasi, simpan & muat dari localStorage.
//
// Untuk sinkron antar perangkat, setiap dompet & transaksi punya `updatedAt` (ms), kategori punya
// `catsUpdatedAt`, dan yang dihapus dicatat di `tombstones` { 'tx:<id>' | 'wallets:<id>': waktu hapus }.
// Semua itu diisi OTOMATIS oleh save(): fitur lain cukup ubah state lalu panggil save() seperti biasa.
import { MAX_AMOUNT } from './format.js';
import { toast } from './toast.js';

export const STORE_KEY = 'catatan-keuangan:v1';

const mkCats = (list) => list.map(([name, icon]) => ({ name, icon }));
const DEFAULT_CATS = {
  out: mkCats([
    ['Makan & Minum', '🍜'], ['Transportasi', '🚗'], ['Belanja', '🛍️'], ['Tagihan', '🧾'],
    ['Hiburan', '🎮'], ['Kesehatan', '💊'], ['Pendidikan', '📚'], ['Lainnya', '📦'],
  ]),
  in: mkCats([
    ['Gaji', '💼'], ['Bonus', '🎉'], ['Usaha', '🏪'], ['Hadiah', '🎁'],
    ['Investasi', '📈'], ['Lainnya', '💰'],
  ]),
};
const DEFAULT_WALLETS = [
  { id: 'w-tunai', name: 'Tunai', icon: '💵', initial: 0 },
  { id: 'w-bank', name: 'Rekening Bank', icon: '🏦', initial: 0 },
  { id: 'w-ewallet', name: 'E-Wallet', icon: '📱', initial: 0 },
];
const TYPES = ['in', 'out', 'transfer'];

export const uid = () => (window.crypto && crypto.randomUUID)
  ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const clone = (x) => JSON.parse(JSON.stringify(x));

export const freshState = () => ({
  version: 2, wallets: clone(DEFAULT_WALLETS), tx: [], cats: clone(DEFAULT_CATS), lastBackup: null,
  catsUpdatedAt: 0, tombstones: {},
});

const stamp = (v, fallback = 0) => (Number.isFinite(+v) && +v > 0 ? +v : fallback);

/* ---------- validasi (dipakai saat load & import) ---------- */
export function cleanWallets(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  const out = [];
  for (const w of list) {
    if (!w || typeof w.name !== 'string' || !w.name.trim()) continue;
    const id = String(w.id || uid()).slice(0, 64);
    if (seen.has(id)) continue;
    seen.add(id);
    const init = Math.round(+w.initial);
    out.push({
      id,
      name: w.name.trim().slice(0, 30),
      icon: String(w.icon || '👛').slice(0, 8),
      initial: Number.isFinite(init) ? Math.max(0, Math.min(init, MAX_AMOUNT)) : 0,
      updatedAt: stamp(w.updatedAt),
    });
  }
  return out.length ? out : null;
}

export function cleanCats(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  const out = [];
  for (const c of list) {
    if (!c || typeof c.name !== 'string' || !c.name.trim()) continue;
    const name = c.name.trim().slice(0, 30);
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, icon: String(c.icon || '📦').slice(0, 8) });
  }
  return out.length ? out : null;
}

/** Bersihkan satu transaksi. Return null kalau tidak valid. walletIds = Set id dompet yang ada. */
export function cleanTx(t, walletIds, fallbackWallet) {
  if (!t || !TYPES.includes(t.type)) return null;
  if (!Number.isFinite(+t.amount) || +t.amount <= 0) return null;
  if (typeof t.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return null;
  const walletId = walletIds.has(t.walletId) ? t.walletId : fallbackWallet;
  const tx = {
    id: String(t.id || uid()).slice(0, 64),
    type: t.type,
    amount: Math.min(Math.round(+t.amount), MAX_AMOUNT),
    category: t.type === 'transfer' ? 'Transfer' : String(t.category || 'Lainnya').slice(0, 40),
    note: String(t.note || '').slice(0, 200),
    date: t.date,
    walletId,
    createdAt: Number.isFinite(+t.createdAt) ? +t.createdAt : Date.now(),
  };
  if (t.type === 'transfer') {
    if (!walletIds.has(t.toWalletId) || t.toWalletId === walletId) return null;
    tx.toWalletId = t.toWalletId;
  }
  if (typeof t.receipt === 'string' && t.receipt) tx.receipt = t.receipt.slice(0, 64);
  tx.updatedAt = stamp(t.updatedAt, tx.createdAt);
  return tx;
}

/** Ubah data mentah (localStorage / file backup) jadi state yang valid. */
export function normalize(d) {
  const s = freshState();
  if (!d || typeof d !== 'object') return s;
  s.wallets = cleanWallets(d.wallets) || s.wallets;
  const ids = new Set(s.wallets.map((w) => w.id));
  // data lama (tanpa dompet) otomatis masuk ke dompet pertama
  if (Array.isArray(d.tx)) s.tx = d.tx.map((t) => cleanTx(t, ids, s.wallets[0].id)).filter(Boolean);
  if (d.cats) {
    s.cats.in = cleanCats(d.cats.in) || s.cats.in;
    s.cats.out = cleanCats(d.cats.out) || s.cats.out;
  }
  s.lastBackup = Number.isFinite(+d.lastBackup) && d.lastBackup ? +d.lastBackup : null;
  s.catsUpdatedAt = stamp(d.catsUpdatedAt);
  if (d.tombstones && typeof d.tombstones === 'object') {
    for (const [k, v] of Object.entries(d.tombstones)) {
      if (/^(tx|wallets):[^/]{1,64}$/.test(k) && stamp(v)) s.tombstones[k] = +v;
    }
  }
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { console.error('Gagal baca data', e); }
  return freshState();
}

/* ---------- state ---------- */
// Objeknya tetap sama sepanjang umur app; isinya saja yang diganti (lihat replaceState),
// supaya semua modul yang meng-import `state` selalu melihat data terbaru.
export const state = load();

/* ---------- pelacak perubahan (untuk sinkron) ---------- */
// known: kunci rekaman -> isi terakhir yang tersimpan (tanpa updatedAt)
let known = new Map();
const sig = (rec) => { const { updatedAt, ...rest } = rec; return JSON.stringify(rest); };
function rememberAll() {
  known = new Map();
  for (const w of state.wallets) known.set('wallets:' + w.id, sig(w));
  for (const t of state.tx) known.set('tx:' + t.id, sig(t));
  known.set('meta:cats', JSON.stringify(state.cats));
}
/** Beri stempel waktu ke rekaman yang berubah / baru, dan catat yang dihapus. */
function trackChanges() {
  const now = Date.now();
  const seen = new Set();
  const visit = (k, rec) => {
    seen.add(k);
    if (known.get(k) === sig(rec)) return;
    rec.updatedAt = Math.max(now, (rec.updatedAt || 0) + 1);
    delete state.tombstones[k];
  };
  for (const w of state.wallets) visit('wallets:' + w.id, w);
  for (const t of state.tx) visit('tx:' + t.id, t);
  if (known.get('meta:cats') !== JSON.stringify(state.cats)) {
    state.catsUpdatedAt = Math.max(now, (state.catsUpdatedAt || 0) + 1);
  }
  for (const k of known.keys()) {
    if (k !== 'meta:cats' && !seen.has(k)) state.tombstones[k] = now;
  }
}
rememberAll();

const changeHooks = new Set();
/** Dipanggil setelah ada perubahan lokal yang tersimpan (dipakai modul sinkron). */
export const onLocalChange = (fn) => changeHooks.add(fn);

export function replaceState(next) {
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, next);
}

/** Muat ulang dari localStorage (mis. data diubah di tab lain). */
export function reloadState() {
  replaceState(load());
  rememberAll();
}

let persistAsked = false;
/**
 * Simpan state ke localStorage.
 * @param {{track?: boolean}} [opts] track=false: jangan dianggap perubahan lokal
 *   (dipakai saat menerapkan data dari cloud, dan saat "hapus data di perangkat ini").
 */
export function save(opts = {}) {
  const track = opts.track !== false;
  if (track) trackChanges();
  rememberAll();
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch (e) {
    toast('Gagal menyimpan: penyimpanan penuh?');
    console.error(e);
    return;
  }
  // minta browser jangan menghapus data ini saat ruang penyimpanan menipis
  if (!persistAsked && navigator.storage && navigator.storage.persist) {
    persistAsked = true;
    navigator.storage.persist().catch(() => {});
  }
  if (track) for (const fn of changeHooks) fn();
}

/* ---------- lookup ---------- */
export function catIcon(type, name) {
  if (type === 'transfer') return '🔁';
  const c = state.cats[type].find((x) => x.name === name);
  return c ? c.icon : (type === 'in' ? '💰' : '📦');
}
export const walletById = (id) => state.wallets.find((w) => w.id === id);
export const walletName = (id) => (walletById(id) || { name: '?' }).name;
