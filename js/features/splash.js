// Animasi pembuka: tandai sudah tampil di sesi ini (muat ulang karena update tidak menampilkannya
// lagi), ketuk untuk lewati, dan buang elemennya setelah selesai. Animasinya sendiri di CSS.
const el = document.getElementById('splash');
if (el) {
  try { sessionStorage.setItem('ck-splashed', '1'); } catch (_) { /* abaikan */ }
  const done = () => {
    if (!el.isConnected) return;
    el.remove();
    document.dispatchEvent(new Event('splash-done'));
  };
  if (document.documentElement.classList.contains('no-splash')) {
    done();
  } else {
    el.addEventListener('click', () => { el.classList.add('hide'); setTimeout(done, 260); });
    // CSS menghilangkannya (memudar) di ~3,5 detik sejak halaman mulai dimuat
    setTimeout(done, Math.max(0, 3600 - performance.now()));
  }
}
