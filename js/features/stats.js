// Tab Statistik: rata-rata harian, pengeluaran terbesar, grafik batang per kategori.
import { $, h } from '../core/dom.js';
import { fmt, money, todayStr } from '../core/format.js';
import { catIcon } from '../core/store.js';
import { ui, monthTx } from '../core/ui-state.js';
import { showTip, moveTip, hideTip } from '../core/tooltip.js';
import { setTab } from './tabs.js';
import { setFilter } from './transactions/list.js';

export function renderStats() {
  const mt = monthTx();
  const outs = mt.filter((t) => t.type === 'out');
  const totalOut = outs.reduce((s, t) => s + t.amount, 0);

  // rata-rata per hari: bulan berjalan dihitung sampai hari ini
  const cur = todayStr().slice(0, 7);
  const [y, m] = ui.month.split('-').map(Number);
  let days = new Date(y, m, 0).getDate();
  if (ui.month === cur) days = new Date().getDate();
  else if (ui.month > cur) days = 0;
  $('#avgDay').textContent = days && totalOut ? money(Math.round(totalOut / days)) : '–';

  const max = outs.reduce((a, t) => (!a || t.amount > a.amount ? t : a), null);
  $('#maxOut').textContent = max ? money(max.amount) : '–';
  $('#maxOutNote').textContent = max ? `${max.category}${max.note ? ' · ' + max.note : ''}` : '';

  renderBars($('#chartOut'), 'out', outs);
  renderBars($('#chartIn'), 'in', mt.filter((t) => t.type === 'in'));
}

function renderBars(box, type, txs) {
  const map = new Map();
  for (const t of txs) {
    const e = map.get(t.category) || { name: t.category, total: 0, count: 0 };
    e.total += t.amount;
    e.count++;
    map.set(t.category, e);
  }
  const rows = [...map.values()].sort((a, b) => b.total - a.total);
  box.replaceChildren();
  if (!rows.length) {
    box.append(h('p', { class: 'muted small', style: 'margin:4px' }, 'Belum ada data bulan ini.'));
    return;
  }
  const sum = rows.reduce((s, r) => s + r.total, 0);
  const max = rows[0].total;
  for (const r of rows) {
    const pct = Math.round((r.total / sum) * 1000) / 10;
    const tipContent = () => [
      h('b', null, `${catIcon(type, r.name)} ${r.name}`),
      h('div', { class: 'row' }, h('span', null, 'Total'), h('span', null, money(r.total))),
      h('div', { class: 'row' }, h('span', null, 'Porsi'), h('span', null, `${fmt.format(pct)}%`)),
      h('div', { class: 'row' }, h('span', null, 'Transaksi'), h('span', null, String(r.count))),
    ];
    box.append(h('button', {
      type: 'button', class: 'bar-row',
      'aria-label': `${r.name}: ${money(r.total)}, ${fmt.format(pct)} persen, ${r.count} transaksi. Ketuk untuk lihat transaksinya.`,
      onpointerenter: (e) => showTip(tipContent(), e.clientX, e.clientY),
      onpointermove: (e) => moveTip(e.clientX, e.clientY),
      onpointerleave: hideTip,
      onfocus: (e) => { const b = e.currentTarget.getBoundingClientRect(); showTip(tipContent(), b.left + b.width * 0.6, b.top); },
      onblur: hideTip,
      // ketuk batang -> lihat transaksi kategori itu
      onclick: () => { hideTip(); ui.cat = { type, name: r.name }; setFilter('all'); setTab('list'); },
    },
      h('span', { class: 'bar-label' }, `${catIcon(type, r.name)} ${r.name}`),
      h('span', { class: 'bar-track' },
        h('span', { class: 'bar', style: `--p:${r.total / max}` }),
        h('span', { class: 'bar-val' }, money(r.total)))));
  }
  box.append(h('p', { class: 'chart-total' }, `Total ${money(sum)} · ${txs.length} transaksi`));
}
