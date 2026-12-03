// Kartu ringkasan: saldo, pemasukan/pengeluaran bulan ini, navigasi bulan.
import { $ } from '../core/dom.js';
import { money, signed, monthLabel, shiftMonth, todayStr } from '../core/format.js';
import { walletById } from '../core/store.js';
import { ui, monthTx } from '../core/ui-state.js';
import { render } from '../core/render.js';
import { walletBalance, totalBalance } from './wallets.js';

export function renderSummary() {
  const w = ui.wallet === 'all' ? null : walletById(ui.wallet);
  const saldo = w ? walletBalance(w.id) : totalBalance();
  let inc = 0;
  let exp = 0;
  for (const t of monthTx()) {
    if (t.type === 'in') inc += t.amount;
    else if (t.type === 'out') exp += t.amount;
  }
  $('#saldoLabel').textContent = w ? `Saldo ${w.icon} ${w.name}` : 'Saldo semua dompet';
  const s = $('#saldo');
  s.textContent = money(saldo);
  s.classList.toggle('neg', saldo < 0);
  $('#monthLabel').textContent = monthLabel(ui.month);
  $('#mIn').textContent = money(inc);
  $('#mOut').textContent = money(exp);
  const net = $('#mNet');
  net.textContent = signed(inc - exp);
  net.className = inc - exp > 0 ? 'in' : inc - exp < 0 ? 'out' : '';
}

/* ---------- ganti bulan ---------- */
function goMonth(delta) {
  ui.month = shiftMonth(ui.month, delta);
  render();
}
$('#prevMonth').addEventListener('click', () => goMonth(-1));
$('#nextMonth').addEventListener('click', () => goMonth(1));
$('#monthLabel').addEventListener('click', () => { ui.month = todayStr().slice(0, 7); render(); });

// swipe kiri/kanan di kartu ringkasan
{
  let sx = null;
  let sy = null;
  const el = $('.summary');
  el.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) goMonth(dx < 0 ? 1 : -1);
  });
}
