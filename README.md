# Catatan Keuangan

Pencatat pemasukan & pengeluaran pribadi: PWA offline (HTML/CSS/JS tanpa build step).

- Data tersimpan **di perangkat masing-masing** (localStorage + IndexedDB), tidak dikirim ke server mana pun.
- Pindah perangkat: Pengaturan → Backup → Ekspor JSON, lalu Impor di perangkat baru.
- Setiap mengubah file: naikkan `CACHE` di `sw.js` (dan daftarkan file baru di `ASSETS`).
