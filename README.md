# Hamcounting 🐹

Aplikasi pencatat pemasukan & pengeluaran pribadi. Bisa di-install di HP / laptop, **jalan offline**,
dan datanya bisa disinkronkan antar perangkat lewat akun Google.

**Buka app:** https://ayunisay.github.io/catatan-keuangan/

> Dibuat untuk **Android (Chrome)** dan **laptop (Chrome / Edge)**. iPhone / Safari tidak didukung.

---

## Daftar isi

- [Fitur](#fitur)
- [Cara install](#cara-install)
- [Cara pakai singkat](#cara-pakai-singkat)
- [Data & privasi](#data--privasi)
- [Backup & pindah HP](#backup--pindah-hp)
- [Sinkron antar perangkat](#sinkron-antar-perangkat)
- [Kalau ada masalah](#kalau-ada-masalah)
- [Untuk pengembang](#untuk-pengembang)

---

## Fitur

| Fitur | Keterangan |
|---|---|
| 💸 Catat transaksi | Pemasukan, pengeluaran, dan transfer antar dompet. Kategori dengan emoji, catatan, tanggal. |
| 👛 Banyak dompet | Tunai, rekening bank, e-wallet, dll. Saldo per dompet & total. |
| 🧾 Foto struk | Lampirkan foto struk dari kamera / galeri ke transaksi. |
| 🔍 Scan struk | Baca foto struk otomatis → isi **total, tanggal, dan nama toko**. Diproses di HP, foto tidak dikirim ke mana pun. |
| 📊 Statistik | Grafik per kategori & per bulan. |
| 🔮 Perkiraan akhir bulan | Perkiraan saldo akhir bulan per dompet, dari pola 3 bulan terakhir + kecepatan belanja bulan ini. |
| 👁 Sembunyikan nominal | Semua angka jadi `Rp •••••` (mis. saat dilihat orang lain). |
| 🔐 Kunci aplikasi | PIN 6 angka + sidik jari, terkunci otomatis kalau app ditinggal. |
| ☁️ Sinkron | Data sama di HP & laptop lewat login Google, opsional **dienkripsi** dengan kata sandi sendiri. |
| 💾 Backup | Export / import JSON (bisa termasuk foto struk) dan export CSV untuk Excel. Ada pengingat backup. |
| 🌓 Tema | Terang / gelap / ikut sistem. |
| ✨ Update otomatis | Versi baru terpasang sendiri saat app dibuka. |

---

## Cara install

**Android (Chrome)**
1. Buka https://ayunisay.github.io/catatan-keuangan/ di **Chrome**.
2. Menu **⋮ → Install app** (atau tombol **Install ke perangkat** di Pengaturan app).
3. Ikon hamster muncul di layar HP. Buka dari situ seperti app biasa.

> Pilih **Install app**, bukan "Tambahkan ke layar utama": yang kedua cuma pintasan
> (nama & ikonnya tidak ikut ter-update).

**Laptop (Chrome / Edge)**
1. Buka link yang sama.
2. Klik ikon **install** di ujung kanan kolom alamat (atau menu → *Install Hamcounting*).

Setelah di-install, app bisa dibuka **tanpa internet**. Internet hanya perlu untuk sinkron
dan untuk scan struk **pertama kali** (mengunduh mesin pembaca ±5 MB, sekali saja).

---

## Cara pakai singkat

1. **Tambah transaksi:** tombol **+** → pilih Pengeluaran / Pemasukan / Transfer → isi nominal,
   dompet, kategori → **Simpan**.
2. **Scan struk:** di form transaksi, **🔍 Scan struk & isi otomatis** → foto struknya →
   nominal, tanggal & catatan terisi sendiri. **Cek lagi sebelum Simpan** (hasil OCR bisa keliru,
   terutama kalau foto buram / miring / struk pudar).
3. **Ganti dompet / bulan:** ketuk kartu dompet di atas, panah ‹ › di kartu saldo.
4. **Statistik & perkiraan:** tab **Statistik**.
5. **Sembunyikan nominal:** ikon 👁 di samping saldo.
6. **Pengaturan:** ikon ⚙ di kanan atas — sinkron, kunci aplikasi, tampilan, dompet,
   kategori, backup, hapus data.

---

## Data & privasi

| Apa | Disimpan di mana | Keluar dari perangkat? |
|---|---|---|
| Transaksi, dompet, kategori | Browser di perangkat ini | Hanya kalau sinkron dinyalakan (ke Firebase, opsional terenkripsi) |
| Foto struk | Browser di perangkat ini | **Tidak** (tidak ikut sinkron) — ikut backup JSON kalau dicentang |
| PIN kunci aplikasi | Perangkat ini (hanya hash-nya) | Tidak |
| Sidik jari | Ditangani sistem HP | Tidak (app hanya menerima "berhasil / gagal") |
| Foto saat scan struk | Diproses di perangkat ini | Tidak |

- **Tanpa sinkron**, data cuma ada di HP itu. Hapus app / clear data browser = data hilang,
  jadi **rutin backup** (app akan mengingatkan).
- **Dengan sinkron**, data juga tersimpan di Firebase milik pemilik app. Nyalakan
  **🔒 Enkripsi** supaya isinya tidak bisa dibaca siapa pun tanpa kata sandi sinkron
  (termasuk pemilik project Firebase).
- Tiap akun Google punya data sendiri yang terpisah. Orang lain yang login dengan akunnya
  sendiri tidak bisa melihat data lu, dan sebaliknya.
- **Kunci aplikasi** menghalangi orang yang memegang HP lu membuka app. Ini kunci tampilan:
  data di perangkat sendiri tidak ikut dienkripsi oleh PIN.

---

## Backup & pindah HP

**Backup:** Pengaturan → **Backup & restore** → **Export backup (JSON)**.
Centang *Sertakan foto struk* kalau mau fotonya ikut. Simpan file-nya di tempat aman
(Google Drive, kirim ke diri sendiri, dll).

**Pengingat backup:** kartu kuning muncul di halaman utama kalau sudah lama tidak backup
dan ada transaksi baru. Atur intervalnya (Mati / 7 / 14 / 30 hari) di halaman Backup & restore.
Selama sinkron cloud lancar, pengingat tidak muncul.

**Pindah ke HP baru:**
- Pakai sinkron: install app di HP baru → Pengaturan → Sinkron → **Login dengan Google**
  (akun yang sama) → masukkan kata sandi sinkron kalau enkripsi aktif. Selesai.
- Tanpa sinkron: export JSON di HP lama → kirim file-nya ke HP baru → di HP baru
  **Import backup (JSON)**. Data yang sudah ada tidak terhapus (digabung).

**Export CSV** untuk dibuka di Excel / Google Sheets (pemisah titik koma).

---

## Sinkron antar perangkat

Pengaturan → **Sinkron antar perangkat** → **Login dengan Google**.

- Sinkron jalan otomatis saat app dibuka, saat online lagi, dan tiap 30 detik selama app terbuka.
  Saat offline, perubahan menunggu dan dikirim begitu online.
- Kalau ada yang mengubah transaksi yang sama di dua perangkat, **perubahan terakhir yang menang**.
- **🩺 Cek koneksi** menampilkan langkah mana yang gagal kalau sinkron bermasalah.

**Enkripsi (disarankan):** di halaman Sinkron → **🔒 Nyalakan enkripsi** → buat kata sandi
sinkron (min. 8 karakter).
- Data diacak di perangkat (AES-256) sebelum dikirim. Kata sandi tidak pernah dikirim ke mana pun.
- Perangkat lain diminta kata sandi ini **sekali**.
- ⚠️ **Catat kata sandinya.** Kalau lupa, data di cloud tidak bisa dibuka siapa pun.
  Data di perangkat yang masih terbuka tetap aman, dan bisa dipakai untuk menimpa cloud
  dengan kata sandi baru.

---

## Kalau ada masalah

**Versi baru belum muncul.** Buka app sekali (update terunduh di belakang layar), tutup penuh
dari daftar app terbuka, lalu buka lagi. Versi yang terpasang terlihat di bawah menu Pengaturan
(*Versi app vNN*).

**Nama / ikon di layar HP masih yang lama.** Chrome memperbaruinya sendiri dalam 1–3 hari.
Kalau mau langsung: backup dulu (atau pastikan sinkron jalan) → uninstall → install lagi dari link.

**Sinkron: "Ditolak server".** Firestore Rules belum dipasang. Lihat
[Menyiapkan Firebase](#menyiapkan-firebase-sinkron), langkah 4.

**Sinkron: "Menghubungkan…" terus.** Coba **🩺 Cek koneksi**. Biasanya karena internet,
VPN / adblock yang memblokir Google, atau login yang kedaluwarsa (logout lalu login lagi).

**Lupa PIN.** PIN tidak bisa dipulihkan. Di layar kunci → **Lupa PIN?** → menghapus semua data
di perangkat ini (perlu ketik `HAPUS`). Data kembali lewat login sinkron, atau import file backup.

**Lupa kata sandi sinkron.** Kalau masih ada perangkat yang terbuka: dari perangkat itu
**Ganti kata sandi**. Kalau tidak ada: di layar minta kata sandi → **Lupa kata sandi?** →
cloud ditimpa dengan data perangkat ini (data yang hanya ada di cloud hilang).

**Scan struk tidak terbaca.** Foto lebih dekat, lurus, terang, tidak terpotong. Scan pertama
butuh internet. Kalau tetap gagal, isi manual — fotonya tetap tersimpan.

---

## Untuk pengembang

HTML + CSS + JavaScript biasa (ES modules), **tanpa build step & tanpa npm**. Library luar hanya
dimuat dari CDN saat dibutuhkan: Firebase SDK (sinkron) dan Tesseract.js (scan struk).

### Struktur folder

```
index.html              semua markup (layar utama, form, pengaturan, layar kunci, animasi pembuka)
manifest.webmanifest    nama, ikon, warna untuk install
sw.js                   service worker: cache offline + update otomatis
firestore.rules         aturan keamanan Firestore (dipasang manual di Firebase console)
icons/                  ikon app (SVG + PNG 192/512 + maskable)
css/                    satu file per fitur; urutan <link> di index.html penting
js/main.js              titik masuk: import semua fitur, fungsi render()
js/firebase-config.js   konfigurasi Firebase (null = sinkron mati)
js/core/                fondasi bersama
  store.js                data (localStorage), save(), pelacakan perubahan untuk sinkron
  ui-state.js             status tampilan & pilihan per perangkat
  format.js               format angka/tanggal; money() untuk SEMUA nominal (mode sembunyi)
  photo-store.js          foto struk (IndexedDB) + kompres
  dom.js, dialogs.js, toast.js, render.js, layout.js, tooltip.js
js/features/            satu file per fitur, tiap file memasang listener-nya sendiri
  transactions/           form & daftar transaksi
  sync/                   engine.js (sinkron), crypto.js (enkripsi), page.js (halaman Sinkron)
  lock.js                 kunci PIN + sidik jari
  ocr.js, ocr-parse.js    scan struk (UI) & pembaca teks struk (fungsi murni)
  backup.js, backup-reminder.js, forecast.js, stats.js, wallets.js, categories.js,
  privacy.js, theme.js, settings.js, splash.js, pwa.js, reset.js, receipts.js, ...
```

### Menjalankan di komputer

Service worker hanya jalan di `https://` atau `http://localhost`. Jalankan server statis apa saja
dari folder ini, misalnya:

```bash
python -m http.server 8080
# lalu buka http://localhost:8080/
```

Untuk menghindari versi lama yang ter-cache saat mengembangkan: DevTools → Application →
Service Workers → centang **Update on reload**.

### Aturan wajib saat mengubah kode

1. **Naikkan `CACHE` di `sw.js`** (`catatan-keuangan-vNN` → `vNN+1`) setiap ada perubahan file,
   kalau tidak, pengguna tetap memakai versi lama.
2. **File baru wajib didaftarkan di `ASSETS`** (`sw.js`), kalau tidak app rusak saat offline.
3. **Satu fitur = satu file** di `js/features/` (+ `css/` sendiri kalau perlu). Jangan digabung
   ke file besar.
4. Semua nominal yang ditampilkan lewat **`money()`** supaya mode sembunyikan nominal berlaku.
5. Perubahan yang bukan dari pengguna (mis. data dari cloud) disimpan dengan
   **`save({ track: false })`** supaya tidak dikirim balik ke cloud.
6. **Jangan ganti nama kunci penyimpanan** di bawah ini atau awalan cache `catatan-keuangan-v`:
   data pengguna yang sudah ada tidak akan terbaca lagi.

| Kunci | Isi |
|---|---|
| `localStorage['catatan-keuangan:v1']` | data utama (dompet, transaksi, kategori) |
| `localStorage['catatan-keuangan:ui']` | pilihan tampilan per perangkat |
| `localStorage['catatan-keuangan:sync']` | status sinkron |
| `localStorage['catatan-keuangan:lock']` | pengaturan kunci (hash PIN) |
| IndexedDB `catatan-keuangan` | foto struk |
| IndexedDB `catatan-keuangan-keys` | kunci enkripsi sinkron (tidak bisa diekspor) |

### Deploy

App di-host gratis di **GitHub Pages** (branch `main`, folder root). Deploy = commit & push:

```bash
git add -A
git commit -m "pesan perubahan"
git push
```

Sekitar 1 menit kemudian versi baru online, dan app pengguna memperbarui diri saat dibuka.
Cek dengan membuka `https://ayunisay.github.io/catatan-keuangan/sw.js` → nilai `CACHE`.

### Menyiapkan Firebase (sinkron)

Hanya perlu kalau membuat salinan app sendiri. Paket gratis (Spark) sudah cukup.

1. [Firebase console](https://console.firebase.google.com/) → buat project → tambah **Web app** →
   salin config-nya ke `js/firebase-config.js`. (Nilai config memang aman ada di kode publik;
   yang menjaga data adalah Rules.)
2. **Authentication → Sign-in method → Google → Enable.**
3. **Authentication → Settings → Authorized domains** → tambahkan domain app
   (mis. `ayunisay.github.io`).
4. **Firestore Database → Create database**, lalu tab **Rules** → tempel isi `firestore.rules`
   → **Publish**. Tanpa langkah ini sinkron akan "Ditolak server".

Struktur data di Firestore: `users/{uid}/wallets/{id}`, `users/{uid}/tx/{id}`,
`users/{uid}/meta/cats`, `users/{uid}/meta/crypto` (kalau enkripsi aktif).
