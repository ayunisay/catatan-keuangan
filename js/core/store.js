// Data utama (transaksi, dompet, kategori): bentuk data, validasi, simpan & muat dari localStorage.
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
});

/* ---------- validasi (dipakai saat load & import) ---------- */
function cleanWallets(list) {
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
    });
  }
  return out.length ? out : null;
}

function cleanCats(list) {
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
function cleanTx(t, walletIds, fallbackWallet) {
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

export function replaceState(next) {
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, next);
}

/** Muat ulang dari localStorage (mis. data diubah di tab lain). */
export function reloadState() {
  replaceState(load());
}

let persistAsked = false;
export function save() {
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
}

/* ---------- lookup ---------- */
export function catIcon(type, name) {
  if (type === 'transfer') return '🔁';
  const c = state.cats[type].find((x) => x.name === name);
  return c ? c.icon : (type === 'in' ? '💰' : '📦');
}
export const walletById = (id) => state.wallets.find((w) => w.id === id);
export const walletName = (id) => (walletById(id) || { name: '?' }).name;
