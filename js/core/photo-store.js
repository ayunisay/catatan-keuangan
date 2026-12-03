// Penyimpanan foto struk di IndexedDB (localStorage terlalu kecil untuk gambar).
import { state } from './store.js';

export const photos = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('catatan-keuangan', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('receipts');
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('receipts', mode);
      const req = fn(t.objectStore('receipts'));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('aborted'));
    });
  };
  return {
    get: (k) => run('readonly', (s) => s.get(k)),
    put: (k, blob) => run('readwrite', (s) => s.put(blob, k)),
    del: (k) => run('readwrite', (s) => s.delete(k)),
    keys: () => run('readonly', (s) => s.getAllKeys()),
    clear: () => run('readwrite', (s) => s.clear()),
  };
})();

/** Perkecil foto (sisi terpanjang 1600px, JPEG) supaya hemat ruang tapi teks struk tetap terbaca. */
export async function compressImage(file) {
  let src;
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (_) {
    src = await new Promise((res, rej) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode')); };
      img.src = url;
    });
  }
  const w = src.width || src.naturalWidth;
  const hgt = src.height || src.naturalHeight;
  const scale = Math.min(1, 1600 / Math.max(w, hgt));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(hgt * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  if (src.close) src.close();
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.75));
  if (!blob) throw new Error('encode');
  return blob;
}

export const blobToDataUrl = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

/** Foto yang jangan disentuh pembersih otomatis (sedang disimpan / masih bisa di-BATAL). */
export const keepPhotos = new Set();

/** Hapus foto yatim (transaksinya sudah dihapus / fotonya sudah diganti). */
export async function cleanupPhotos() {
  try {
    const used = new Set(state.tx.map((t) => t.receipt).filter(Boolean));
    for (const k of await photos.keys()) {
      if (!used.has(k) && !keepPhotos.has(k)) await photos.del(k);
    }
  } catch (err) {
    console.warn('Bersih-bersih foto gagal', err);
  }
}
