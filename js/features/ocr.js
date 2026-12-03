// Scan struk (OCR): baca foto struk di perangkat -> isi nominal, tanggal, dan catatan di form transaksi.
//
// - Pakai Tesseract.js (OCR di dalam browser): foto TIDAK dikirim ke server mana pun.
// - Mesin OCR (~4 MB) + data bahasa Indonesia (~1 MB) diunduh sekali dari CDN saat pertama dipakai,
//   lalu disimpan service worker (cache 'ocr-…') sehingga berikutnya bisa offline.
// - Hasil hanya mengisi form; pengguna tetap mengecek & menekan Simpan.
import { $ } from '../core/dom.js';
import { fmt, digits, money } from '../core/format.js';
import { toast } from '../core/toast.js';
import { onPhotoPicked, pickForScan, scanSource } from './receipts.js';
import { parseReceipt } from './ocr-parse.js';

const CDN = 'https://cdn.jsdelivr.net/npm/';
const PATHS = {
  lib: CDN + 'tesseract.js@7.0.0/dist/tesseract.min.js',
  worker: CDN + 'tesseract.js@7.0.0/dist/worker.min.js',
  core: CDN + 'tesseract.js-core@7.0.0',
  lang: CDN + '@tesseract.js-data/ind@1.0.0/4.0.0_best_int',
};
const IDLE_MS = 90 * 1000; // lepas memori mesin OCR kalau lama tidak dipakai

let libPromise = null;
let workerPromise = null;
let idleTimer = null;
let progressCb = null;
let running = false;
let formSession = 0; // naik setiap form transaksi ditutup; hasil scan dari sesi lama dibuang

function loadLib() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!libPromise) {
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = PATHS.lib;
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => { libPromise = null; s.remove(); reject(new Error('lib')); };
      document.head.append(s);
    });
  }
  return libPromise;
}

function getWorker() {
  if (!workerPromise) {
    workerPromise = loadLib().then((T) => T.createWorker('ind', 1, {
      workerPath: PATHS.worker,
      corePath: PATHS.core,
      langPath: PATHS.lang,
      logger: (m) => progressCb && progressCb(m),
    })).catch((err) => { workerPromise = null; throw err; });
  }
  return workerPromise;
}

function scheduleIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    if (running || !workerPromise) return;
    const w = workerPromise;
    workerPromise = null;
    try { (await w).terminate(); } catch (_) { /* abaikan */ }
  }, IDLE_MS);
}

/** Siapkan gambar untuk OCR: ukuran pas (teks kecil diperbesar), abu-abu, kontras dinaikkan. */
async function prepare(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const long = Math.max(bmp.width, bmp.height);
  const short = Math.min(bmp.width, bmp.height);
  // struk itu sempit & panjang: patokannya sisi pendek ~1100px
  const scale = Math.max(0.3, Math.min(2.5, 1100 / short, 3200 / long));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  // abu-abu + rentangkan kontras (abaikan 2% piksel tergelap/terterang)
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0;
    d[i] = g;
    hist[g]++;
  }
  const n = d.length / 4;
  let lo = 0; let hi = 255; let acc = 0;
  while (lo < 254 && (acc += hist[lo]) < n * 0.02) lo++;
  acc = 0;
  while (hi > lo + 1 && (acc += hist[hi]) < n * 0.02) hi--;
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, (d[i] - lo) * k));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ---------- tampilan status di form ---------- */
const box = $('#rcScan');
function status(text, pct, state = 'busy') {
  box.hidden = false;
  box.dataset.state = state;
  $('#rcScanText').textContent = text;
  $('#rcScanFill').style.width = pct == null ? '0%' : `${Math.round(pct * 100)}%`;
  $('#rcScanBar').hidden = pct == null;
}
const STAGE = {
  'loading tesseract core': 'Mengunduh mesin pembaca struk (sekali saja)…',
  'initializing tesseract': 'Menyiapkan mesin pembaca…',
  'loading language traineddata': 'Mengunduh kamus bahasa Indonesia (sekali saja)…',
  'loading language traineddata (from cache)': 'Menyiapkan kamus…',
  'initializing api': 'Menyiapkan mesin pembaca…',
  'recognizing text': 'Membaca struk…',
};

/* ---------- isi form ---------- */
function fillForm(r) {
  const filled = [];
  const amountEl = $('#txAmount');
  if (r.total) {
    const cur = +digits(amountEl.value);
    if (!cur || cur === r.total || confirm(`Ganti nominal Rp ${fmt.format(cur)} dengan hasil scan Rp ${fmt.format(r.total)}?`)) {
      amountEl.value = fmt.format(r.total);
      amountEl.dispatchEvent(new Event('input', { bubbles: true }));
      filled.push(`total ${money(r.total)}`);
    }
  }
  if (r.date) {
    const dateEl = $('#txDate');
    if (dateEl.value !== r.date) {
      dateEl.value = r.date;
      dateEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    filled.push(`tanggal ${new Date(r.date + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`);
  }
  const noteEl = $('#txNote');
  if (r.merchant && !noteEl.value.trim()) {
    noteEl.value = r.merchant;
    noteEl.dispatchEvent(new Event('input', { bubbles: true }));
    filled.push(`catatan "${r.merchant}"`);
  }
  return filled;
}

async function scan() {
  if (running) return;
  const src = await scanSource();
  if (!src) { toast('Belum ada foto struk'); return; }
  if (!navigator.onLine && !(await ocrCached())) {
    status('Scan butuh internet untuk pertama kali (unduh mesin pembaca ±5 MB). Setelah itu bisa offline.', null, 'bad');
    return;
  }
  running = true;
  const session = formSession;
  $('#rcRead').disabled = true;
  clearTimeout(idleTimer);
  status('Menyiapkan…', 0);
  progressCb = (m) => {
    if (session !== formSession) return; // form sudah ditutup: jangan tampilkan progres di form lain
    const text = STAGE[m.status];
    if (text) status(text + (m.status === 'recognizing text' ? ` ${Math.round(m.progress * 100)}%` : ''), m.progress);
  };
  try {
    const [worker, canvas] = await Promise.all([getWorker(), prepare(src)]);
    if (session === formSession) status('Membaca struk…', 0);
    const { data } = await worker.recognize(canvas);
    const r = parseReceipt(data.text);
    if (session !== formSession || !$('#txDialog').open) return; // form sudah ditutup / ganti transaksi
    const filled = fillForm(r);
    if (filled.length) {
      status(`✅ Terisi: ${filled.join(' · ')}. Cek lagi sebelum disimpan ya.`, null, 'ok');
      toast('Struk terbaca 🧾 Cek lagi sebelum simpan');
    } else {
      status('Total tidak terbaca. Coba foto lebih dekat, lurus, dan terang — atau isi manual.', null, 'bad');
    }
  } catch (err) {
    console.error('OCR gagal', err);
    if (session !== formSession) return;
    status(navigator.onLine
      ? 'Gagal membaca struk. Coba lagi, atau isi manual.'
      : 'Gagal: mesin pembaca belum terunduh. Sambungkan internet sekali untuk scan pertama.', null, 'bad');
  } finally {
    running = false;
    progressCb = null;
    $('#rcRead').disabled = false;
    scheduleIdle();
  }
}

/** Mesin OCR sudah pernah diunduh (ada di cache service worker)? */
async function ocrCached() {
  try {
    return !!(await caches.match(PATHS.lib)) && !!(await caches.match(PATHS.worker));
  } catch (_) {
    return false;
  }
}

$('#rcScanBtn').addEventListener('click', () => pickForScan());
$('#rcRead').addEventListener('click', () => scan());
onPhotoPicked(({ auto }) => {
  box.hidden = true;
  if (auto) scan();
});
$('#txDialog').addEventListener('close', () => { box.hidden = true; formSession++; });
