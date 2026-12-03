// Ukuran layar: di desktop lebar (>= 1320px) Transaksi & Statistik tampil berdampingan.
// Angka ini harus sama dengan breakpoint 3 kolom di css/layout.css.
const wideMq = window.matchMedia('(min-width: 1320px)');

export const isWide = () => wideMq.matches;

export function onLayoutChange(fn) {
  wideMq.addEventListener('change', fn);
}
