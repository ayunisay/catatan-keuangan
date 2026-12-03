// PWA: tombol "Install ke perangkat" dan service worker untuk mode offline.
import { $ } from '../core/dom.js';
import { toast } from '../core/toast.js';

let installEvt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  $('#installGroup').hidden = false;
});

$('#btnInstall').addEventListener('click', async () => {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice.catch(() => {});
  installEvt = null;
  $('#installGroup').hidden = true;
});

window.addEventListener('appinstalled', () => {
  $('#installGroup').hidden = true;
  toast('Aplikasi terpasang');
});

/* ---------- service worker + update otomatis ---------- */
// App yang di-install di HP jarang benar-benar ditutup (cuma ke-minimize), jadi versi baru
// tidak pernah terpakai. Solusinya: cek update setiap kali app kembali dibuka, dan begitu versi
// baru aktif, muat ulang sendiri (menunggu dulu kalau sedang mengisi form).
if ('serviceWorker' in navigator && window.isSecureContext) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 60 * 60 * 1000);
  }).catch((err) => console.warn('SW gagal', err));

  let reloading = false;
  const reloadNow = () => {
    if (reloading) return;
    reloading = true;
    sessionStorage.setItem('ck-updated', '1');
    location.reload();
  };
  // layar kunci tidak dihitung: muat ulang saat terkunci aman (tetap terkunci) dan tidak bikin
  // app reload persis setelah PIN dimasukkan
  const busy = () => [...document.querySelectorAll('dialog')].some((d) => d.open && d.id !== 'lockScreen');
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // pertama kali dipasang: tidak perlu muat ulang
    if (!busy()) { reloadNow(); return; }
    // sedang mengisi form / membuka pengaturan: tunggu sampai dialog ditutup atau app disembunyikan
    document.addEventListener('close', () => { if (!busy()) reloadNow(); }, true);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') reloadNow(); });
  });
  if (sessionStorage.getItem('ck-updated')) {
    sessionStorage.removeItem('ck-updated');
    setTimeout(() => toast('App diperbarui ke versi terbaru ✨'), 600);
  }
}

/** Versi app yang sedang terpasang (dari nama cache service worker), mis. 'v19'. */
export async function appVersion() {
  try {
    const nums = (await caches.keys())
      .map((k) => /^catatan-keuangan-v([0-9]+)$/.exec(k)).filter(Boolean).map((m) => +m[1]);
    return nums.length ? 'v' + Math.max(...nums) : '';
  } catch (_) {
    return '';
  }
}
