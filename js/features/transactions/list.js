// Daftar transaksi: filter Masuk/Keluar, pencarian, dikelompokkan per hari.
import { $, h } from '../../core/dom.js';
import { money, signed, monthLabel, dayLabel } from '../../core/format.js';
import { state, catIcon, walletById, walletName } from '../../core/store.js';
import { ui, monthTx, delta } from '../../core/ui-state.js';
import { render } from '../../core/render.js';
import { openForm } from './form.js';

export function setFilter(f) {
  ui.filter = f;
  $('#typeFilter').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.f === f));
}

$('#typeFilter').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-f]');
  if (!b) return;
  setFilter(b.dataset.f);
  render();
});
$('#search').addEventListener('input', (e) => { ui.query = e.target.value; render(); });

export function renderList() {
  const q = ui.query.trim().toLowerCase();
  const qNum = q.replace(/\D/g, '');
  const matches = (t) => !q
    || t.note.toLowerCase().includes(q)
    || t.category.toLowerCase().includes(q)
    || walletName(t.walletId).toLowerCase().includes(q)
    || (t.toWalletId && walletName(t.toWalletId).toLowerCase().includes(q))
    || (qNum && String(t.amount).includes(qNum));
  const list = monthTx().filter((t) =>
    (ui.filter === 'all' || t.type === ui.filter)
    && (!ui.cat || (t.type === ui.cat.type && t.category === ui.cat.name))
    && matches(t)
  ).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  renderCatFilterChip();

  const box = $('#txList');
  box.replaceChildren();
  if (!list.length) {
    const anyFilter = ui.filter !== 'all' || ui.cat || q;
    const where = ui.wallet === 'all' ? '' : ` di ${walletName(ui.wallet)}`;
    box.append(h('div', { class: 'empty' },
      h('span', { class: 'big' }, anyFilter ? '🔍' : '📝'),
      anyFilter ? 'Tidak ada transaksi yang cocok.' : `Belum ada transaksi${where} pada ${monthLabel(ui.month)}.`,
      h('br'),
      anyFilter ? '' : 'Tekan tombol + untuk mulai mencatat.'));
    return;
  }

  const groups = new Map();
  for (const t of list) {
    if (!groups.has(t.date)) groups.set(t.date, []);
    groups.get(t.date).push(t);
  }
  for (const [date, items] of groups) {
    const net = items.reduce((s, t) => s + delta(t), 0);
    box.append(h('div', { class: 'day' },
      h('div', { class: 'day-head' }, h('span', null, dayLabel(date)), h('span', null, signed(net))),
      h('div', { class: 'card day-items' }, items.map(txItem))));
  }
}

/** Chip "filter kategori" yang muncul setelah mengetuk batang di Statistik. */
function renderCatFilterChip() {
  const cf = $('#catFilter');
  cf.replaceChildren();
  cf.hidden = !ui.cat;
  if (!ui.cat) return;
  cf.append(h('span', { class: 'chip' },
    `${catIcon(ui.cat.type, ui.cat.name)} ${ui.cat.name}`,
    h('button', { type: 'button', 'aria-label': 'Hapus filter kategori', onclick: () => { ui.cat = null; render(); } }, '✕')));
}

function txItem(t) {
  const showWallet = ui.wallet === 'all' && state.wallets.length > 1;
  let title;
  let sub;
  let amtText;
  let amtClass;
  if (t.type === 'transfer') {
    title = 'Transfer';
    sub = [`${walletName(t.walletId)} → ${walletName(t.toWalletId)}`, t.note].filter(Boolean).join(' · ');
    const d = delta(t);
    amtText = d === 0 ? money(t.amount) : signed(d);
    amtClass = 'tr';
  } else {
    title = t.category;
    const walletTag = showWallet ? `${(walletById(t.walletId) || {}).icon || ''} ${walletName(t.walletId)}`.trim() : '';
    sub = [t.note, walletTag].filter(Boolean).join(' · ');
    amtText = (t.type === 'in' ? '+' : '−') + money(t.amount);
    amtClass = t.type;
  }
  return h('button', { type: 'button', class: 'tx-item', onclick: () => openForm(t) },
    h('span', { class: 'tx-icon', 'aria-hidden': 'true' }, catIcon(t.type, t.category)),
    h('span', { class: 'tx-main' },
      h('span', { class: 'tx-cat' }, title,
        t.receipt ? h('span', { class: 'tx-clip', title: 'Ada foto struk', 'aria-label': 'ada foto struk' }, '📎') : null),
      sub ? h('span', { class: 'tx-note' }, sub) : null),
    h('span', { class: 'tx-amt ' + amtClass }, amtText));
}
