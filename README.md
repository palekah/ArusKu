# ArusKu

Aplikasi Android pengelolaan keuangan pribadi. Berjalan offline, data tersimpan lokal di perangkat.

## Fitur

- Dashboard Ringkasan Keuangan (saldo, pemasukan, pengeluaran, selisih bulan ini)
- Kartu "Mulai dalam 3 langkah"
- Tambah transaksi pemasukan/pengeluaran (jumlah, kategori, dompet, tanggal, catatan)
- Scan struk dari kamera atau galeri lewat bottom sheet pilihan sumber, dengan OCR offline (ML Kit): nominal total, tanggal, dan nama toko terisi otomatis ke form pengeluaran untuk diperiksa sebelum disimpan
- Buat dompet langsung di dalam form transaksi bila belum ada dompet
- Daftar transaksi dan hapus transaksi
- Anggaran sederhana per kategori
- Laporan/rekap sederhana bulan ini
- Pengaturan dan Info aplikasi

## Build APK

### Lewat GitHub Actions (tanpa install apa pun)

Push proyek ini ke GitHub, lalu buka tab **Actions** dan jalankan workflow **Build APK** (atau push ke branch `main`). Setelah selesai, unduh artifact **arusku-debug-apk** yang berisi `app-debug.apk`.

### Lokal

Syarat: JDK 17, Android SDK (platform 34), Gradle 8.9.

```bash
gradle assembleDebug
```

APK debug hasil build ada di `app/build/outputs/apk/debug/app-debug.apk`.

## Catatan

- Package name: `com.dimas.arusku`
- Versi: 1.1.1
- UI berupa aset HTML/CSS/JS mandiri di `app/src/main/assets`, ditampilkan lewat WebView.
- Data pengguna disimpan di `localStorage` WebView pada perangkat.
