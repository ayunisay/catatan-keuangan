// Status tampilan (bulan, dompet aktif, tab, filter, tema) + helper "transaksi yang sedang tampil".
import { state, walletById } from './store.js';
import { todayStr } from './format.js';

const UI_KEY = 'catatan-keuangan:ui';

const saved = (() => {
  try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch (_) { return {}; }
})();

export const ui = {
  month: todayStr().slice(0, 7),
  wallet: saved.wallet && walletById(saved.wallet) ? saved.wallet : 'all',
  tab: 'list',
  filter: 'all',
  query: '',
  cat: null,          // { type, name } filter dari statistik
  editId: null,       // transaksi yang sedang diedit
  formType: 'out',
  formCat: null,
  lastType: 'out',
  lastWallet: saved.lastWallet || null,
  manageType: 'out',  // tab kategori di Pengaturan
  editWalletId: null,
  theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : 'auto',
  hideAmounts: saved.hideAmounts === true, // mode privasi
  backupRemind: [0, 7, 14, 30].includes(saved.backupRemind) ? saved.backupRemind : 14, // hari; 0 = mati
  backupSnooze: Number.isFinite(saved.backupSnooze) ? saved.backupSnooze : 0,           // "Nanti" sampai kapan
};

/** Simpan pilihan yang perlu diingat antar sesi. */
export function saveUi() {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify({
      wallet: ui.wallet, lastWallet: ui.lastWallet, theme: ui.theme, hideAmounts: ui.hideAmounts,
      backupRemind: ui.backupRemind, backupSnooze: ui.backupSnooze,
    }));
  } catch (_) { /* abaikan */ }
}

/** Transaksi yang relevan untuk dompet aktif. */
export const inScope = (t) => ui.wallet === 'all' || t.walletId === ui.wallet || t.toWalletId === ui.wallet;

/** Pengaruh transaksi ke saldo pada tampilan saat ini. */
export function delta(t) {
  if (t.type === 'in') return t.amount;
  if (t.type === 'out') return -t.amount;
  if (ui.wallet === 'all') return 0; // transfer antar dompet tidak mengubah total
  return t.walletId === ui.wallet ? -t.amount : t.amount;
}

/** Transaksi bulan yang sedang dilihat, di dompet aktif. */
export const monthTx = () => state.tx.filter((t) => t.date.startsWith(ui.month) && inScope(t));
