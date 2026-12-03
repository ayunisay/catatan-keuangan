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

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW gagal', err));
}
