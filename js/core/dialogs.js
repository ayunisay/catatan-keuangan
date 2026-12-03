// Perilaku umum semua <dialog>: klik area gelap atau tombol [data-close] untuk menutup.

export function initDialogs() {
  document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => d.close()));
  });
}
