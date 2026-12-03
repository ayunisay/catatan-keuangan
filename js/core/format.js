// Format angka, uang, dan tanggal.

export const MAX_DIGITS = 13; // < Number.MAX_SAFE_INTEGER
export const MAX_AMOUNT = 10 ** MAX_DIGITS - 1;

export const fmt = new Intl.NumberFormat('id-ID');

/* Mode privasi: semua nominal yang tampil lewat money() jadi "Rp •••••".
   Diatur oleh features/privacy.js. Isi field form (saat mengetik) tidak ikut disamarkan. */
let masked = false;
export const setMasked = (v) => { masked = !!v; };
export const isMasked = () => masked;

/** Rp 25.000 / −Rp 25.000 (atau Rp ••••• saat mode privasi) */
export const money = (n) => (n < 0 ? '−' : '') + 'Rp ' + (masked ? '•••••' : fmt.format(Math.abs(n)));
/** +Rp 25.000 / −Rp 25.000 */
export const signed = (n) => (n > 0 ? '+' : '') + money(n);

export const pad = (n) => String(n).padStart(2, '0');
export const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => dateStr(new Date());

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** '2026-12' -> 'Desember 2026' */
export const monthLabel = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

/** Geser bulan 'YYYY-MM' sebanyak delta. */
export function shiftMonth(ym, delta) {
  let [y, m] = ym.split('-').map(Number);
  m += delta;
  while (m < 1) { m += 12; y--; }
  while (m > 12) { m -= 12; y++; }
  return `${y}-${pad(m)}`;
}

function parseDate(ds) {
  const [y, m, d] = ds.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** 'Hari ini' / 'Kemarin' / 'Senin, 1 Des' */
export function dayLabel(ds) {
  if (ds === todayStr()) return 'Hari ini';
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (ds === dateStr(y)) return 'Kemarin';
  return parseDate(ds).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });
}

/** Ambil digit saja dari input nominal ('25.000' -> '25000'). */
export const digits = (s) => String(s).replace(/\D/g, '').replace(/^0+/, '').slice(0, MAX_DIGITS);
export const parseAmount = (s) => +digits(s) || 0;

/** Ukuran file: '122 KB' / '1,5 MB' */
export const kb = (n) => (n >= 1048576
  ? `${fmt.format(Math.round(n / 104857.6) / 10)} MB`
  : `${Math.max(1, Math.round(n / 1024))} KB`);
