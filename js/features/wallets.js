// Fitur dompet: saldo per dompet, strip pilihan dompet, form tambah/edit/hapus dompet,
// dan halaman Pengaturan > Dompet.
import { $, h, bindMoneyInput } from '../core/dom.js';
import { fmt, money, parseAmount } from '../core/format.js';
import { state, save, uid, walletById } from '../core/store.js';
import { ui, saveUi } from '../core/ui-state.js';
import { render } from '../core/render.js';
import { toast } from '../core/toast.js';
import { registerPage } from './settings.js';

/* ---------- saldo ---------- */
export function walletBalance(id) {
  const w = walletById(id);
  let b = w ? w.initial : 0;
  for (const t of state.tx) {
    if (t.walletId === id) b += t.type === 'in' ? t.amount : -t.amount;
    if (t.type === 'transfer' && t.toWalletId === id) b += t.amount;
  }
  return b;
}

export const totalBalance = () => state.wallets.reduce((s, w) => s + walletBalance(w.id), 0);

const txCountOfWallet = (id) => state.tx.filter((t) => t.walletId === id || t.toWalletId === id).length;

/* ---------- strip dompet di atas ---------- */
export function renderWallets() {
  const strip = $('#walletStrip');
  const card = (id, icon, name, bal) => h('button', {
    type: 'button', class: 'wcard', 'aria-pressed': String(ui.wallet === id),
    onclick: () => { ui.wallet = id; ui.cat = null; saveUi(); render(); },
  },
    h('span', { class: 'wn' }, `${icon} ${name}`),
    h('strong', { class: bal < 0 ? 'neg' : null }, money(bal)));

  strip.replaceChildren(
    card('all', '📊', 'Semua dompet', totalBalance()),
    ...state.wallets.map((w) => card(w.id, w.icon, w.name, walletBalance(w.id))),
    h('button', { type: 'button', class: 'wcard add', 'aria-label': 'Tambah dompet', onclick: () => openWalletForm(null) }, '+ Dompet'));

  const sel = strip.querySelector('[aria-pressed="true"]');
  if (sel && sel.scrollIntoView && strip.dataset.last !== ui.wallet) {
    strip.dataset.last = ui.wallet;
    sel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

/* ---------- halaman Pengaturan > Dompet ---------- */
function renderWalletPage() {
  $('#walletManage').replaceChildren(...state.wallets.map((w) => {
    const b = walletBalance(w.id);
    return h('li', null, h('button', { type: 'button', class: 'wrow', onclick: () => openWalletForm(w), 'aria-label': `Edit dompet ${w.name}` },
      h('span', { class: 'e', 'aria-hidden': 'true' }, w.icon),
      h('span', { class: 'n' }, w.name),
      h('span', { class: 'b' + (b < 0 ? ' neg' : '') }, money(b))));
  }));
}

registerPage('wallets', {
  title: 'Dompet',
  summary: () => `${state.wallets.length} dompet · total ${money(totalBalance())}`,
  render: renderWalletPage,
});
$('#btnAddWallet').addEventListener('click', () => openWalletForm(null));

/* ---------- form dompet ---------- */
const walletDialog = $('#walletDialog');
const wInitial = $('#wInitial');
bindMoneyInput(wInitial);

export function openWalletForm(w) {
  ui.editWalletId = w ? w.id : null;
  $('#walletTitle').textContent = w ? 'Edit dompet' : 'Tambah dompet';
  $('#wIcon').value = w ? w.icon : '👛';
  $('#wName').value = w ? w.name : '';
  wInitial.value = w && w.initial ? fmt.format(w.initial) : '';
  $('#wDelete').hidden = !w;
  renderIconPicks();
  walletDialog.showModal();
  if (!w) setTimeout(() => $('#wName').focus(), 60);
}

/* Pilihan emoji dompet (bisa juga ketik emoji sendiri di kotak ikon). */
const WALLET_ICONS = [
  '👛', '💵', '🏦', '💳', '📱', '🏧', '🐷', '💰', '🪙', '💼', '💴', '💶',
  '💷', '🧧', '🎯', '🏠', '🚗', '✈️', '🎓', '👶', '🎁', '🛡️', '🚨', '📈',
  '🏪', '🧑‍💻', '💍', '🕌', '🏖️', '❤️', '⭐', '🔒',
];

function renderIconPicks() {
  const cur = $('#wIcon').value.trim();
  $('#iconPicks').replaceChildren(...WALLET_ICONS.map((e) =>
    h('button', {
      type: 'button', 'aria-pressed': String(e === cur), 'aria-label': `Ikon ${e}`,
      onclick: () => { $('#wIcon').value = e; renderIconPicks(); },
    }, e)));
}
$('#wIcon').addEventListener('input', renderIconPicks);

$('#walletForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#wName').value.trim().slice(0, 30);
  if (!name) { $('#wName').focus(); toast('Isi nama dompet dulu'); return; }
  if (state.wallets.some((w) => w.id !== ui.editWalletId && w.name.toLowerCase() === name.toLowerCase())) {
    toast('Nama dompet itu sudah dipakai');
    return;
  }
  const data = { name, icon: $('#wIcon').value.trim().slice(0, 8) || '👛', initial: parseAmount(wInitial.value) };
  if (ui.editWalletId) {
    Object.assign(walletById(ui.editWalletId), data);
  } else {
    const w = { id: uid(), ...data };
    state.wallets.push(w);
    ui.wallet = w.id;
    saveUi();
  }
  save();
  walletDialog.close();
  render();
  toast(ui.editWalletId ? 'Dompet diperbarui' : 'Dompet ditambahkan');
});

$('#wDelete').addEventListener('click', () => {
  const w = walletById(ui.editWalletId);
  if (!w) return;
  if (state.wallets.length <= 1) { toast('Minimal harus ada 1 dompet'); return; }
  const n = txCountOfWallet(w.id);
  if (n) { toast(`Masih ada ${n} transaksi di ${w.name}. Hapus atau pindahkan dulu.`); return; }
  if (!confirm(`Hapus dompet "${w.name}"?`)) return;
  state.wallets = state.wallets.filter((x) => x.id !== w.id);
  if (ui.wallet === w.id) ui.wallet = 'all';
  if (ui.lastWallet === w.id) ui.lastWallet = null;
  saveUi();
  save();
  walletDialog.close();
  render();
  toast('Dompet dihapus');
});
