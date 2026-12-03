// Membaca teks hasil OCR struk -> { total, date, merchant }. Murni (tanpa DOM), supaya mudah dites.
//
// Teks OCR struk biasanya berantakan: huruf O terbaca 0, titik ribuan hilang/berspasi, dsb.
// Strategi total: cari baris berkata kunci (GRAND TOTAL > TOTAL BAYAR > TOTAL > JUMLAH ...),
// abaikan baris seperti SUBTOTAL/DISKON/PPN/KEMBALI; kalau tidak ada kata kunci, pakai angka terbesar.

const MONTHS = {
  jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7,
  agu: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12,
};

// [pola, skor] — skor tertinggi menang. Skor 0 = baris ini bukan total (abaikan angkanya).
const RULES = [
  [/kembali|kembalian|change|susuk/, 0],
  [/telp|phone|hp|wa|npwp|nik|no.?s*(trx|transaksi|struk|nota|ref|faktur|kartu|meja)|kasir|cashier|jam|pukul/, 0],
  [/total\s*(item|qty|jml|jumlah\s*item|barang|disc|diskon|potongan|hemat|ppn|pajak|tax)|jumlah\s*(item|barang|qty)|\bqty\b|\bitems?\b/, 0],
  [/diskon|discount|\bdisc\b|potongan|hemat|voucher|promo|poin|point/, 0],
  [/\bppn\b|pajak|\btax\b|service|layanan|admin|dpp/, 0],
  [/grand\s*total|total\s*akhir/, 100],
  [/total\s*(bayar|belanja|pembayaran|tagihan|harga|penjualan|transaksi)|jumlah\s*(bayar|tagihan|total|pembayaran)|harus\s*dibayar|total\s*rp/, 90],
  [/net+o|nett|\bnet\b/, 75],
  [/sub\s*-?\s*total/, 40],
  [/\btotal\b|\bttl\b/, 80],
  [/tagihan|jumlah|amount/, 60],
  [/tunai|cash|bayar|debit|kredit|credit|card|qris|ovo|gopay|dana|shopeepay|edc|transfer/, 30],
];

/** Angka-angka uang di satu baris -> [nilai]. */
export function amountsIn(line) {
  const s = line
    .replace(/(\d)[oO](?=\d|[.,]\d)/g, '$10').replace(/(\d[.,]?)[oO]/g, '$10') // 1O.0O0 -> 10.000
    .replace(/(\d)\s*([.,])\s+(?=\d{3}(?!\d))/g, '$1$2')                       // "45. 000" -> "45.000"
    .replace(/(\d)\s+(?=\d{3}(?![\d.,]*\d))/g, '$1');                          // "45 000" -> "45000"
  const out = [];
  const re = /(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+|\d{3,9})(?:[.,](\d{2}))?(?![\d.,]*\d)/g;
  let m;
  while ((m = re.exec(s))) {
    const v = +m[1].replace(/[.,]/g, '');
    if (v >= 100 && v < 1e9) out.push(v);
  }
  return out;
}

const fuzz = (line) => line.toLowerCase()
  .replace(/(?<=[a-z])0|0(?=[a-z])/g, 'o') // T0TAL -> total
  .replace(/(?<=[a-z])1|1(?=[a-z])/g, 'l')
  .replace(/(?<=[a-z])5(?=[a-z])/g, 's');

function scoreOf(line) {
  const f = fuzz(line);
  for (const [re, score] of RULES) if (re.test(f)) return score;
  return -1; // tanpa kata kunci
}

export function findTotal(lines) {
  const cands = [];
  let paid = null;
  let change = null;
  lines.forEach((line, i) => {
    const score = scoreOf(line);
    if (score < 0 && findDate(line)) return; // baris tanggal: angkanya bukan uang
    let vals = amountsIn(line);
    // kata kunci tanpa angka: angkanya sering ada di baris berikutnya
    if (!vals.length && score > 0 && lines[i + 1] && scoreOf(lines[i + 1]) < 0) vals = amountsIn(lines[i + 1]);
    if (!vals.length) return;
    const v = vals[vals.length - 1]; // angka paling kanan = nilai baris
    const f = fuzz(line);
    if (/kembali|kembalian|change/.test(f)) change = v;
    if (score === 30 && /tunai|cash/.test(f)) paid = v;
    cands.push({ v, score, i });
  });
  const keyed = cands.filter((c) => c.score > 0);
  if (keyed.length) {
    keyed.sort((a, b) => b.score - a.score || b.v - a.v);
    let best = keyed[0];
    // hanya ketemu "TUNAI" + "KEMBALI": total = tunai - kembali
    if (best.score === 30 && paid && change != null && paid > change) return paid - change;
    return best.v;
  }
  const loose = cands.filter((c) => c.score < 0).map((c) => c.v);
  return loose.length ? Math.max(...loose) : null;
}

const pad2 = (n) => String(n).padStart(2, '0');
function validDate(y, m, d, today) {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getMonth() !== m - 1) return null;
  const ahead = (dt - today) / 864e5;
  if (ahead > 1 || ahead < -3 * 366) return null; // tidak di masa depan, maks 3 tahun ke belakang
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function findDate(text, today = new Date()) {
  const t = text.replace(/[oO](?=\d)|(?<=\d)[oO]/g, '0');
  let m;
  const ymd = /(?<!\d)(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})(?!\d)/g;
  while ((m = ymd.exec(t))) {
    const r = validDate(+m[1], +m[2], +m[3], today);
    if (r) return r;
  }
  const dmy = /(?<!\d)(\d{1,2})\s?[/\-.]\s?(\d{1,2})\s?[/\-.]\s?(\d{4}|\d{2})(?!\d)/g;
  while ((m = dmy.exec(t))) {
    const r = validDate(+m[3], +m[2], +m[1], today) || validDate(+m[3], +m[1], +m[2], today); // dd/mm, lalu mm/dd
    if (r) return r;
  }
  const named = /(?<!\d)(\d{1,2})[\s\-.]*([a-z]{3})[a-z]*\.?[\s\-.,]*(\d{4}|\d{2})(?!\d)/gi;
  while ((m = named.exec(t))) {
    const mon = MONTHS[m[2].toLowerCase()];
    const r = mon && validDate(+m[3], mon, +m[1], today);
    if (r) return r;
  }
  return null;
}

/** Nama toko: baris awal yang sebagian besar huruf, bukan alamat / nomor. */
export function findMerchant(lines) {
  for (const line of lines.slice(0, 5)) {
    const clean = line.replace(/[^\p{L}\p{N}&'.\- ]/gu, '').replace(/\s+/g, ' ').trim();
    const letters = (clean.match(/\p{L}/gu) || []).length;
    if (letters < 3 || letters / clean.replace(/ /g, '').length < 0.4) continue;
    if (/^(jl|jln|jalan|telp|tel|phone|hp|npwp|no\b|kasir|struk|receipt|nota|tanggal|tgl|date)/i.test(clean)) continue;
    return clean.slice(0, 40);
  }
  return '';
}

export function parseReceipt(text, today = new Date()) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return { total: findTotal(lines), date: findDate(lines.join('\n'), today), merchant: findMerchant(lines) };
}
