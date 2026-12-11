# Panduan Instalasi & Build APK Android — LokaKasir

Aplikasi **LokaKasir** mendukung dua cara pemasangan di ponsel Android:

## Opsi 1: Pasang Langsung dari Browser (PWA Offline — Tanpa Build APK)
1. Buka aplikasi **LokaKasir** menggunakan **Google Chrome** di ponsel Android.
2. Ketuk tombol **Pasang Aplikasi** di bagian kanan atas (atau buka menu Chrome `⋮` → **Tambahkan ke layar utama / Install app**).
3. Ikon **LokaKasir** akan terpasang di layar utama dan berjalan layar penuh secara offline dengan database SQLite lokal.

---

## Opsi 2: Build File Installer `.apk` (Project Native Capacitor di `android/`)
Proyek Android native sudah disiapkan di folder `android/` (dengan `capacitor.config.json`, `AndroidManifest.xml` berisi izin Kamera, Biometrik, & Bluetooth, `values/colors.xml`, modul lokal `android/capacitor-android`, serta aset web `dist/` yang tersinkron ke `android/app/src/main/assets/public/`).

### Cara A — Menggunakan Android Studio (PC/Laptop)
1. Unduh/ekspor proyek ini ke komputer Anda dan pastikan **Android Studio** & **JDK 17** terpasang.
2. Jika Anda mengubah kode web di `src/`, perbarui aset Android dengan:
   ```bash
   npm install
   npm run android:sync
   ```
   *(Atau langsung buka folder `android/` di Android Studio jika tidak ada perubahan kode web.)*
3. Buka folder `android/` di **Android Studio**.
4. Pilih menu **Build → Build Bundle(s) / APK(s) → Build APK(s)** (atau **Build → Generate Signed Bundle / APK...** untuk versi rilis Play Store).
5. File installer akan dihasilkan di:
   `android/app/build/outputs/apk/debug/app-debug.apk`
6. Salin file `.apk` tersebut ke ponsel Android lalu instal.

### Cara B — Build via Terminal (Gradle CLI)
Dari folder proyek root (membutuhkan JDK 17 & Android SDK):
```bash
npm install
npm run android:sync
cd android
chmod +x gradlew
./gradlew assembleDebug
```
Hasil APK tersedia di `android/app/build/outputs/apk/debug/app-debug.apk`.

### Cara C — Build Otomatis via GitHub Actions (Tanpa Install Android Studio)
1. Unggah proyek ini ke repositori GitHub Anda.
2. Buka tab **Actions** → jalankan workflow **Build Android APK** (`.github/workflows/build-android-apk.yml`).
3. Setelah selesai, unduh file **LokaKasir-debug-apk** dari bagian **Artifacts**.
