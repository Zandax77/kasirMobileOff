# Panduan Instalasi & Build APK Android — LokaKasir

Aplikasi **LokaKasir** mendukung dua cara pemasangan di ponsel Android:

## Opsi 1: Pasang Langsung dari Browser (PWA Offline — Tanpa Build APK)
1. Buka aplikasi **LokaKasir** menggunakan **Google Chrome** di ponsel Android.
2. Ketuk tombol **Pasang Aplikasi** di bagian kanan atas (atau buka menu Chrome `⋮` → **Tambahkan ke layar utama / Install app**).
3. Ikon **LokaKasir** akan terpasang di layar utama dan berjalan layar penuh secara offline dengan database SQLite lokal.

---

## Opsi 2: Build File Installer `.apk` (Project Native Capacitor di `android/`)
Proyek Android native sudah disiapkan di folder `android/` (dengan konfigurasi `capacitor.config.ts`, `AndroidManifest.xml` berisi izin Kamera & Bluetooth, serta aset web `dist/` yang sudah disinkronkan).

### Cara A — Menggunakan Android Studio (Paling Mudah di PC/Laptop)
1. Unduh/ekspor proyek ini ke komputer Anda dan pastikan Android Studio & JDK 17 terpasang.
2. Jalankan perintah berikut bila Anda baru mengubah kode web:
   ```bash
   npm install
   npm run android:sync
   ```
3. Buka folder `android/` di **Android Studio**.
4. Pilih menu **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
5. File installer akan dihasilkan di:
   `android/app/build/outputs/apk/debug/app-debug.apk`
6. Salin file `.apk` tersebut ke ponsel Android lalu instal.

### Cara B — Build Otomatis via GitHub Actions (Tanpa Install Android Studio)
1. Unggah proyek ini ke repositori GitHub Anda.
2. Buka tab **Actions** → jalankan workflow **Build Android APK** (`.github/workflows/build-android-apk.yml`).
3. Setelah selesai, unduh file **LokaKasir-debug-apk** dari bagian **Artifacts**.
