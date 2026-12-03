// Perkiraan akhir bulan per dompet, berdasarkan histori pemasukan & pengeluaran.
//
// Cara hitung (sengaja sederhana supaya bisa dijelaskan ke pengguna):
// - Histori  : rata-rata per bulan dari maksimal 3 bulan sebelumnya (sejak transaksi pertama dompet itu).
// - Pengeluaran bulan ini = yang sudah keluar + sisa hari × laju harian.
//     Laju harian = campuran "pola bulan ini" (sudah keluar / hari berjalan) dan "histori" (rata-rata / hari).
//     Makin jauh bulan berjalan, makin besar bobot pola bulan ini.
// - Pemasukan bulan ini   = max(yang sudah masuk, rata-rata histori)  -> gaji biasanya sekali sebulan.
// - Transfer rutin antar dompet (mis. tarik tunai Bank -> Tunai) diperlakukan seperti pemasukan:
//     max(yang sudah terjadi, rata-rata histori), masuk dan keluar dihitung terpisah.
// - "Semua dompet" = jumlah perkiraan tiap dompet (supaya total selalu cocok dengan rinciannya;
//     transfer antar dompet otomatis saling meniadakan).
// - Saldo akhir bulan     = saldo sekarang + sisa pemasukan & transfer masuk − sisa pengeluaran & transfer keluar.
import { $, h } from '../core/dom.js';
import { fmt, money, todayStr, shiftMonth } from '../core/format.js';
import { state, walletById } from '../core/store.js';
import { ui, saveUi } from '../core/ui-state.js';
import { render } from '../core/render.js';
import { showTip, moveTip, hideTip } from '../core/tooltip.js';
import { walletBalance, totalBalance } from './wallets.js';

const HISTORY_MONTHS = 3;

const daysInMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

/* ================= hitung ================= */

/**
 * Perkiraan untuk bulan berjalan.
 * @param {string} walletId  id dompet, atau 'all' untuk semua dompet
 */
export function forecast(walletId) {
  return walletId === 'all' ? forecastAll() : forecastWallet(walletId);
}

/** Semua dompet = jumlah perkiraan per dompet. */
function forecastAll() {
  const parts = state.wallets.map((w) => forecastWallet(w.id));
  const sum = (key) => parts.reduce((s, p) => s + p[key], 0);
  const remainingDays = parts.length ? parts[0].remainingDays : 0;
  const balanceNow = totalBalance();
  const comingIn = sum('comingIn');
  return {
    months: Math.max(0, ...parts.map((p) => p.months)),
    avgOut: sum('avgOut'), avgIn: sum('avgIn'),
    outSoFar: sum('outSoFar'), inSoFar: sum('inSoFar'),
    projOut: sum('projOut'), projIn: sum('projIn'),
    projTransferNet: 0,
    comingIn,
    balanceNow,
    projBalance: sum('projBalance'),
    safeDaily: remainingDays > 0 ? Math.max(0, Math.floor((balanceNow + comingIn) / remainingDays)) : 0,
    remainingDays,
    hasData: parts.some((p) => p.hasData),
  };
}

function forecastWallet(walletId) {
  const ym = todayStr().slice(0, 7);
  const relevant = state.tx.filter((t) => t.walletId === walletId || t.toWalletId === walletId);

  /** Jumlah per jenis dalam satu bulan. */
  const sums = (month) => {
    const r = { out: 0, inc: 0, trIn: 0, trOut: 0 };
    for (const t of relevant) {
      if (!t.date.startsWith(month)) continue;
      if (t.type === 'out') r.out += t.amount;
      else if (t.type === 'in') r.inc += t.amount;
      else if (t.toWalletId === walletId) r.trIn += t.amount;
      else r.trOut += t.amount;
    }
    return r;
  };

  // histori: bulan-bulan sebelum bulan ini, tapi tidak sebelum transaksi pertama dompet ini
  const firstDate = relevant.reduce((m, t) => (!m || t.date < m ? t.date : m), null);
  const hist = [];
  for (let k = 1; k <= HISTORY_MONTHS; k++) {
    const m = shiftMonth(ym, -k);
    if (!firstDate || m < firstDate.slice(0, 7)) break;
    hist.push(sums(m));
  }
  const months = hist.length;
  const avg = (key) => (months ? Math.round(hist.reduce((s, x) => s + x[key], 0) / months) : 0);
  const avgOut = avg('out');
  const avgIn = avg('inc');

  const days = daysInMonth(ym);
  const elapsed = new Date().getDate();
  const remainingDays = days - elapsed;
  const now = sums(ym);

  // pengeluaran: laju harian campuran pola bulan ini & histori
  const pace = now.out / elapsed;
  const histDaily = avgOut / days;
  let rate;
  if (!months) rate = pace;
  else {
    const w = elapsed / days; // bobot pola bulan ini
    rate = w * pace + (1 - w) * histDaily;
  }
  const projOut = Math.max(now.out, Math.round(now.out + rate * remainingDays));

  // pemasukan & transfer: biasanya sekali sebulan -> max(sudah terjadi, rata-rata)
  const projIn = Math.max(now.inc, avgIn);
  const projTrIn = Math.max(now.trIn, avg('trIn'));
  const projTrOut = Math.max(now.trOut, avg('trOut'));

  const balanceNow = walletBalance(walletId);
  const comingIn = (projIn - now.inc) + (projTrIn - now.trIn) - (projTrOut - now.trOut);
  const projBalance = balanceNow + comingIn - (projOut - now.out);
  // batas belanja per hari supaya saldo tidak minus di akhir bulan
  const safeDaily = remainingDays > 0 ? Math.max(0, Math.floor((balanceNow + comingIn) / remainingDays)) : 0;

  return {
    months, avgOut, avgIn,
    outSoFar: now.out, inSoFar: now.inc,
    projOut, projIn,
    projTransferNet: projTrIn - projTrOut,
    comingIn,
    balanceNow, projBalance, safeDaily, remainingDays,
    hasData: months > 0 || now.out > 0 || now.inc > 0 || now.trIn > 0 || now.trOut > 0,
  };
}

/* ================= tampilan ================= */

function basisText(f) {
  if (!f.hasData) return 'Belum ada transaksi untuk diperkirakan.';
  if (!f.months) return 'Belum ada histori bulan lalu: perkiraan dari pola bulan ini saja (masih kasar).';
  return `Berdasarkan rata-rata ${f.months} bulan terakhir + pola bulan ini.`;
}

function vsAvg(f) {
  if (!f.months || !f.avgOut) return null;
  return Math.round(((f.projOut - f.avgOut) / f.avgOut) * 100);
}

function tipFor(name, f) {
  const row = (k, v, cls) => h('div', { class: 'row' }, h('span', null, k), h('span', { class: cls || null }, v));
  return [
    h('b', null, name),
    row('Sudah keluar', money(f.outSoFar)),
    row('Perkiraan sisa', money(f.projOut - f.outSoFar)),
    row('Perkiraan total keluar', money(f.projOut)),
    f.months ? row(`Rata-rata ${f.months} bln`, money(f.avgOut)) : null,
    row('Perkiraan masuk', money(f.projIn)),
    f.projTransferNet ? row('Transfer bersih (perkiraan)', (f.projTransferNet > 0 ? '+' : '') + money(f.projTransferNet)) : null,
    row('Saldo sekarang', money(f.balanceNow)),
    row('Saldo akhir bulan', money(f.projBalance), f.projBalance < 0 ? 'out' : null),
    f.remainingDays > 0 ? row('Batas aman / hari', money(f.safeDaily)) : null,
  ];
}

function walletRow(w, f, scale) {
  const pct = vsAvg(f);
  const name = `${w.icon} ${w.name}`;
  const select = () => {
    hideTip();
    if (ui.wallet === w.id) return;
    ui.wallet = w.id;
    ui.cat = null;
    saveUi();
    render();
  };

  if (!f.hasData) {
    return h('div', { class: 'fc-row empty-row' },
      h('div', { class: 'fc-top' }, h('span', { class: 'fc-name' }, name), h('span', { class: 'muted small' }, 'Belum ada data')));
  }

  const label = `${w.name}: perkiraan keluar ${money(f.projOut)} bulan ini, sudah ${money(f.outSoFar)}`
    + (f.months ? `, rata-rata ${money(f.avgOut)}` : '')
    + `. Perkiraan saldo akhir bulan ${money(f.projBalance)}.`;

  return h('button', {
    type: 'button', class: 'fc-row', 'aria-label': label,
    onclick: select,
    onpointerenter: (e) => showTip(tipFor(name, f), e.clientX, e.clientY),
    onpointermove: (e) => moveTip(e.clientX, e.clientY),
    onpointerleave: hideTip,
    onfocus: (e) => { const b = e.currentTarget.getBoundingClientRect(); showTip(tipFor(name, f), b.left + b.width * 0.6, b.top); },
    onblur: hideTip,
  },
    h('div', { class: 'fc-top' },
      h('span', { class: 'fc-name' }, name),
      h('span', { class: 'fc-val' }, money(f.projOut))),
    h('div', { class: 'fc-track', 'aria-hidden': 'true' },
      h('span', { class: 'fc-proj', style: `--p:${f.projOut / scale}` }),
      h('span', { class: 'fc-spent', style: `--p:${f.outSoFar / scale}` }),
      f.months ? h('span', { class: 'fc-avg', style: `--p:${f.avgOut / scale}` }) : null),
    h('div', { class: 'fc-sub' },
      h('span', null,
        `Sudah ${money(f.outSoFar)}`,
        f.months ? '' : ' · belum ada histori, perkiraan kasar',
        pct == null ? '' : h('span', { class: pct > 10 ? 'out' : pct < -10 ? 'in' : null },
          ` · ${pct > 0 ? '+' : ''}${fmt.format(pct)}% dari biasanya`)),
      h('span', { class: f.projBalance < 0 ? 'out' : null },
        `${f.projBalance < 0 ? '⚠️ ' : ''}Akhir bulan ${money(f.projBalance)}`)));
}

export function renderForecast() {
  const cur = todayStr().slice(0, 7);
  const rows = $('#fcRows');
  const summary = $('#fcSummary');
  const legend = $('#fcLegend');

  // perkiraan hanya masuk akal untuk bulan berjalan
  if (ui.month !== cur) {
    $('#fcBasis').textContent = '';
    summary.hidden = true;
    legend.hidden = true;
    rows.replaceChildren(h('p', { class: 'muted small fc-note' },
      'Perkiraan hanya untuk bulan berjalan. ',
      h('button', { type: 'button', class: 'link-btn', onclick: () => { ui.month = cur; render(); } }, 'Lihat bulan ini')));
    return;
  }

  const total = forecast(ui.wallet);
  $('#fcBasis').textContent = basisText(total);
  summary.hidden = !total.hasData;
  legend.hidden = !total.hasData;

  const tile = (label, value, cls) => h('div', { class: 'fc-tile' },
    h('span', { class: 'label' }, label), h('strong', { class: cls || null }, value));
  summary.replaceChildren(
    tile('Perkiraan keluar', money(total.projOut)),
    tile('Perkiraan masuk', money(total.projIn)),
    tile('Saldo akhir bulan', money(total.projBalance), total.projBalance < 0 ? 'out' : null),
    total.remainingDays > 0 ? tile('Batas aman / hari', money(total.safeDaily)) : null,
  );

  const wallets = ui.wallet === 'all' ? state.wallets : [walletById(ui.wallet)].filter(Boolean);
  const list = wallets.map((w) => ({ w, f: forecast(w.id) }))
    .sort((a, b) => b.f.projOut - a.f.projOut);
  const scale = Math.max(1, ...list.map(({ f }) => Math.max(f.projOut, f.avgOut)));
  rows.replaceChildren(...list.map(({ w, f }) => walletRow(w, f, scale)));
}
