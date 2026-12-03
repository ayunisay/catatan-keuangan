// Animasi pembuka: tandai sudah tampil di sesi ini (muat ulang karena update tidak menampilkannya
// lagi), ketuk untuk lewati, dan buang elemennya setelah selesai. Animasinya sendiri di CSS.
const el = document.getElementById('splash');
if (el) {
  try { sessionStorage.setItem('ck-splashed', '1'); } catch (_) { /* abaikan */ }
  const done = () => el.remove();
  if (document.documentElement.classList.contains('no-splash')) {
    done();
  } else {
    el.addEventListener('click', () => { el.classList.add('hide'); setTimeout(done, 260); });
    // CSS menghilangkannya di ~2,95 detik sejak halaman mulai dimuat
    setTimeout(done, Math.max(0, 3050 - performance.now()));
  }
}
