// Foto struk di form transaksi: ambil dari kamera/galeri, pratinjau, lihat ukuran penuh, simpan.
import { $ } from '../core/dom.js';
import { kb } from '../core/format.js';
import { uid } from '../core/store.js';
import { toast } from '../core/toast.js';
import { photos, compressImage, keepPhotos } from '../core/photo-store.js';

// orig: id foto yang tersimpan; blob: foto baru (belum disimpan); removed: foto lama dihapus
// file: file asli dari kamera/galeri (resolusi penuh, dipakai untuk scan struk)
const photo = { orig: null, blob: null, file: null, removed: false, url: null, token: 0 };

/* ---------- penghubung ke scan struk (features/ocr.js) ---------- */
let scanNext = false;
const pickedHooks = [];
/** Dipanggil setiap ada foto baru dipilih: fn({ auto }) — auto = dipilih lewat tombol "Scan struk". */
export const onPhotoPicked = (fn) => pickedHooks.push(fn);
/** Buka kamera, lalu langsung scan foto yang diambil. */
export function pickForScan() {
  scanNext = true;
  $('#rcCamera').click();
}
/** Foto yang akan di-scan: file asli kalau baru dipilih, kalau tidak foto yang tersimpan. */
export async function scanSource() {
  if (photo.file) return photo.file;
  if (photo.blob) return photo.blob;
  if (photo.orig && !photo.removed) return photos.get(photo.orig).catch(() => null);
  return null;
}

function setPreview(blob, info) {
  if (photo.url) URL.revokeObjectURL(photo.url);
  photo.url = blob ? URL.createObjectURL(blob) : null;
  $('#rcImg').src = photo.url || '';
  $('#rcInfo').textContent = info || '';
  $('#rcPreview').hidden = !blob;
  $('#rcActions').hidden = !!blob;
  $('#rcElsewhere').hidden = true;
}

/** Dipanggil saat form transaksi dibuka. */
export async function resetPhoto(receiptId) {
  const token = ++photo.token;
  Object.assign(photo, { orig: receiptId || null, blob: null, file: null, removed: false });
  scanNext = false;
  setPreview(null);
  if (!receiptId) return;
  $('#rcActions').hidden = true;
  try {
    const blob = await photos.get(receiptId);
    if (token !== photo.token) return; // form sudah dibuka untuk transaksi lain
    if (blob) setPreview(blob, `Foto struk · ${kb(blob.size)}`);
    else {
      // foto ada di perangkat lain (sinkron tidak membawa foto): referensinya tetap disimpan
      setPreview(null);
      $('#rcElsewhere').hidden = false;
    }
  } catch (err) {
    console.error(err);
    if (token === photo.token) setPreview(null);
  }
}

/** Simpan perubahan foto saat form disimpan. Return id foto yang dipakai transaksi (atau null). */
export async function commitPhoto() {
  if (photo.blob) {
    const id = uid();
    keepPhotos.add(id);
    await photos.put(id, photo.blob);
    if (photo.orig) photos.del(photo.orig).catch(() => {});
    return id;
  }
  if (photo.removed) {
    photos.del(photo.orig).catch(() => {});
    return null;
  }
  return photo.orig;
}

async function pickPhoto(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  $('#rcInfo').textContent = 'Memproses foto…';
  try {
    const blob = await compressImage(file);
    photo.blob = blob;
    photo.file = file;
    setPreview(blob, `Foto baru · ${kb(blob.size)}`);
    const auto = scanNext;
    scanNext = false;
    pickedHooks.forEach((fn) => fn({ auto }));
  } catch (err) {
    console.error(err);
    toast('Foto tidak bisa dibaca. Coba format JPG/PNG.');
  }
}

$('#rcCameraBtn').addEventListener('click', () => $('#rcCamera').click());
$('#rcGalleryBtn').addEventListener('click', () => $('#rcGallery').click());
$('#rcReplace').addEventListener('click', () => $('#rcGallery').click());
$('#rcCamera').addEventListener('change', (e) => pickPhoto(e.target));
$('#rcGallery').addEventListener('change', (e) => pickPhoto(e.target));
$('#rcRemove').addEventListener('click', () => {
  photo.blob = null;
  photo.file = null;
  if (photo.orig) photo.removed = true;
  setPreview(null);
});

/* ---------- lihat ukuran penuh ---------- */
$('#rcThumb').addEventListener('click', () => {
  if (!photo.url) return;
  $('#photoFull').src = photo.url;
  $('#photoDialog').showModal();
});
$('#photoDialog').addEventListener('click', (e) => { if (e.target.id === 'photoFull') $('#photoDialog').close(); });

$('#txDialog').addEventListener('close', () => {
  photo.token++;
  photo.file = null;
  if ($('#photoDialog').open) $('#photoDialog').close();
  setPreview(null);
});
