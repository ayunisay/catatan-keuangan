// Form tambah / edit / hapus transaksi (pengeluaran, pemasukan, transfer).
import { $, h, bindMoneyInput } from '../../core/dom.js';
import { fmt, parseAmount, todayStr, MAX_AMOUNT } from '../../core/format.js';
import { state, save, uid, catIcon, walletById } from '../../core/store.js';
import { ui, saveUi } from '../../core/ui-state.js';
import { render } from '../../core/render.js';
import { toast } from '../../core/toast.js';
import { keepPhotos } from '../../core/photo-store.js';
import { resetPhoto, commitPhoto } from '../receipts.js';

const txDialog = $('#txDialog');
const amtInput = $('#txAmount');
const selFrom = $('#txWallet');
const selTo = $('#txToWallet');

/* ---------- pilihan dompet ---------- */
function fillWalletSelect(sel, value, excludeId) {
  sel.replaceChildren(...state.wallets
    .filter((w) => w.id !== excludeId)
    .map((w) => h('option', { value: w.id }, `${w.icon} ${w.name}`)));
  if (value && [...sel.options].some((o) => o.value === value)) sel.value = value;
}

function syncToWallet(preferred) {
  fillWalletSelect(selTo, preferred || selTo.value, selFrom.value);
}

function defaultWallet() {
  if (ui.wallet !== 'all') return ui.wallet;
  if (ui.lastWallet && walletById(ui.lastWallet)) return ui.lastWallet;
  return state.wallets[0].id;
}

/* ---------- buka form ---------- */
export function openForm(tx) {
  ui.editId = tx ? tx.id : null;
  $('#txTitle').textContent = tx ? 'Edit transaksi' : 'Tambah transaksi';
  fillWalletSelect(selFrom, tx ? tx.walletId : defaultWallet());
  syncToWallet(tx && tx.toWalletId);
  setFormType(tx ? tx.type : ui.lastType, tx ? tx.category : null);
  amtInput.value = tx ? fmt.format(tx.amount) : '';
  $('.amount').classList.remove('err');
  $('#txDate').value = tx ? tx.date : (ui.month === todayStr().slice(0, 7) ? todayStr() : ui.month + '-01');
  $('#txNote').value = tx ? tx.note : '';
  $('#txDelete').hidden = !tx;
  resetPhoto(tx ? tx.receipt : null);
  txDialog.showModal();
  if (!tx) setTimeout(() => amtInput.focus(), 60);
}

/* ---------- jenis transaksi & kategori ---------- */
function setFormType(type, cat) {
  if (type === 'transfer' && state.wallets.length < 2) type = 'out';
  ui.formType = type;
  $('#txType').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.type === type));
  const isTr = type === 'transfer';
  $('#catSection').hidden = isTr;
  $('#toWalletField').hidden = !isTr;
  $('#walletLabel').textContent = isTr ? 'Dari dompet' : 'Dompet';
  if (isTr) { ui.formCat = 'Transfer'; return; }
  const names = state.cats[type].map((c) => c.name);
  ui.formCat = cat && (names.includes(cat) || ui.editId) ? cat : names[0] || null;
  renderCatGrid();
}

function renderCatGrid() {
  const type = ui.formType;
  const cats = [...state.cats[type]];
  // kategori lama yang sudah dihapus tetap tampil saat mengedit transaksinya
  if (ui.formCat && !cats.some((c) => c.name === ui.formCat)) cats.push({ name: ui.formCat, icon: catIcon(type, ui.formCat) });
  $('#catGrid').replaceChildren(...cats.map((c) =>
    h('button', {
      type: 'button', 'aria-pressed': String(c.name === ui.formCat),
      onclick: () => { ui.formCat = c.name; renderCatGrid(); },
    }, h('span', { class: 'e', 'aria-hidden': 'true' }, c.icon), c.name)));
}

$('#txType').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-type]');
  if (!b || b.dataset.type === ui.formType) return;
  if (b.dataset.type === 'transfer' && state.wallets.length < 2) {
    toast('Tambah dompet kedua dulu di Pengaturan');
    return;
  }
  setFormType(b.dataset.type, null);
});
selFrom.addEventListener('change', () => syncToWallet());

/* ---------- nominal ---------- */
bindMoneyInput(amtInput);
amtInput.addEventListener('input', () => $('.amount').classList.remove('err'));
$('#quickAmt').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-add]');
  if (!b) return;
  const add = +b.dataset.add;
  const v = add ? Math.min(parseAmount(amtInput.value) + add, MAX_AMOUNT) : 0;
  amtInput.value = v ? fmt.format(v) : '';
  $('.amount').classList.remove('err');
});

/* ---------- simpan ---------- */
let saving = false;
$('#txForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (saving) return;
  const amount = parseAmount(amtInput.value);
  if (!amount) {
    $('.amount').classList.add('err');
    amtInput.focus();
    toast('Isi nominalnya dulu');
    return;
  }
  const type = ui.formType;
  const walletId = selFrom.value;
  if (!walletById(walletId)) { toast('Pilih dompet dulu'); return; }
  if (type !== 'transfer' && !ui.formCat) { toast('Pilih kategori dulu'); return; }
  if (type === 'transfer' && (!walletById(selTo.value) || selTo.value === walletId)) { toast('Pilih dompet tujuan yang berbeda'); return; }

  const date = $('#txDate').value || todayStr();
  const data = {
    type, amount, walletId, date,
    category: type === 'transfer' ? 'Transfer' : ui.formCat,
    note: $('#txNote').value.trim().slice(0, 200),
  };
  if (type === 'transfer') data.toWalletId = selTo.value;

  saving = true;
  const submitBtn = $('#txForm [type=submit]');
  submitBtn.disabled = true;
  try {
    const receipt = await commitPhoto();
    if (receipt) data.receipt = receipt;
  } catch (err) {
    console.error(err);
    toast('Foto struk gagal disimpan. Coba lagi atau hapus fotonya.');
    return;
  } finally {
    saving = false;
    submitBtn.disabled = false;
  }

  const wasEdit = !!ui.editId;
  if (wasEdit) {
    const i = state.tx.findIndex((x) => x.id === ui.editId);
    if (i >= 0) {
      const { toWalletId, receipt, ...rest } = state.tx[i];
      state.tx[i] = { ...rest, ...data };
    }
  } else {
    state.tx.push({ id: uid(), ...data, createdAt: Date.now() });
  }
  ui.lastType = type;
  ui.lastWallet = walletId;
  saveUi();
  save();
  txDialog.close();
  ui.month = date.slice(0, 7); // lompat ke bulan transaksi supaya kelihatan
  render();
  toast(wasEdit ? 'Perubahan disimpan' : (type === 'transfer' ? 'Transfer dicatat' : 'Transaksi dicatat'));
});

/* ---------- hapus (bisa dibatalkan) ---------- */
$('#txDelete').addEventListener('click', () => {
  const idx = state.tx.findIndex((x) => x.id === ui.editId);
  if (idx < 0) return;
  const [removed] = state.tx.splice(idx, 1);
  if (removed.receipt) keepPhotos.add(removed.receipt);
  save();
  txDialog.close();
  render();
  toast('Transaksi dihapus', { label: 'BATAL', fn: () => { state.tx.push(removed); save(); render(); } });
});

$('#fab').addEventListener('click', () => openForm(null));      // HP
$('#btnAddTop').addEventListener('click', () => openForm(null)); // desktop
