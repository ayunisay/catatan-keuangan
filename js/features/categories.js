// Halaman Pengaturan > Kategori: tambah & hapus kategori pemasukan/pengeluaran.
import { $, h } from '../core/dom.js';
import { state, save } from '../core/store.js';
import { ui } from '../core/ui-state.js';
import { render } from '../core/render.js';
import { toast } from '../core/toast.js';
import { registerPage } from './settings.js';

/* Pilihan emoji siap klik, beda untuk pengeluaran & pemasukan. */
const PICKS = {
  out: ['🍜', '☕', '🛒', '🛍️', '🚗', '⛽', '🚌', '🏍️', '🏠', '💡', '💧', '📱', '🌐', '🧾', '💊', '🏥',
    '🎓', '📚', '🎮', '🎬', '🎵', '👕', '💇', '🏋️', '🎁', '✈️', '🐱', '🍼', '🔧', '🙏', '💸', '📦'],
  in: ['💼', '💰', '💵', '🪙', '🏦', '📈', '🏪', '🧑‍💻', '🎁', '🏆', '🤝', '🧧', '↩️', '🏠', '🚗', '📦'],
};
const DEFAULT_ICON = { out: '📦', in: '💰' };

function renderPicks() {
  const cur = $('#catIcon').value.trim();
  $('#catPicks').replaceChildren(...PICKS[ui.manageType].map((e) =>
    h('button', {
      type: 'button', 'aria-pressed': String(e === cur), 'aria-label': `Ikon ${e}`,
      onclick: () => { $('#catIcon').value = e; renderPicks(); $('#catName').focus(); },
    }, e)));
}
$('#catIcon').addEventListener('input', renderPicks);

function renderCatManage() {
  renderPicks();
  const type = ui.manageType;
  $('#catTypeSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.type === type));
  $('#catManage').replaceChildren(...state.cats[type].map((c, i) =>
    h('li', null,
      h('span', { class: 'e', 'aria-hidden': 'true' }, c.icon),
      h('span', { class: 'n' }, c.name),
      h('button', {
        type: 'button', 'aria-label': `Hapus kategori ${c.name}`,
        onclick: () => removeCategory(type, i),
      }, '✕'))));
}

registerPage('categories', {
  title: 'Kategori',
  summary: () => `${state.cats.out.length} pengeluaran · ${state.cats.in.length} pemasukan`,
  render: renderCatManage,
});

function removeCategory(type, i) {
  const c = state.cats[type][i];
  if (state.cats[type].length <= 1) { toast('Minimal harus ada 1 kategori'); return; }
  const used = state.tx.filter((t) => t.type === type && t.category === c.name).length;
  if (used && !confirm(`Kategori "${c.name}" dipakai ${used} transaksi. Transaksinya tetap ada, hanya kategorinya hilang dari pilihan. Lanjut?`)) return;
  state.cats[type].splice(i, 1);
  save();
  render();
}

$('#catTypeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-type]');
  if (b) { ui.manageType = b.dataset.type; renderCatManage(); }
});

$('#catAddForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#catName').value.trim().slice(0, 30);
  const icon = $('#catIcon').value.trim().slice(0, 8) || DEFAULT_ICON[ui.manageType];
  if (!name) { $('#catName').focus(); return; }
  const list = state.cats[ui.manageType];
  if (list.some((c) => c.name.toLowerCase() === name.toLowerCase())) { toast('Kategori itu sudah ada'); return; }
  list.push({ name, icon });
  save();
  $('#catName').value = '';
  $('#catIcon').value = '';
  renderPicks();
  render();
  toast('Kategori ditambahkan');
});
