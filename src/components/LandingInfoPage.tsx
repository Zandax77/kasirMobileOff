import React, { useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bluetooth,
  Camera,
  Database,
  FileDown,
  Fingerprint,
  Lock,
  QrCode,
  ShieldCheck,
  Store,
  UserCheck,
} from 'lucide-react';
import type { UserRole } from '../types/pos';

interface LandingInfoPageProps {
  storeName: string;
  appLogoData?: string;
  onBack: () => void;
  onOpenAuth: (role: UserRole) => void;
}

export const LandingInfoPage: React.FC<LandingInfoPageProps> = ({
  storeName,
  appLogoData = '',
  onBack,
  onOpenAuth,
}) => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="ios-ambient-bg min-h-screen text-slate-900">
      {/* Frosted iOS Top Bar */}
      <header className="ios-glass-strong sticky top-0 z-30 border-b border-white/70">
        <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between gap-4 px-4 sm:h-16 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            className="ios-glass-subtle inline-flex min-h-[42px] items-center gap-2 rounded-2xl px-3.5 text-xs font-bold text-slate-800 transition hover:bg-white/80 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4 text-teal-700" />
            <span>Kembali</span>
          </button>

          <div className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
            {appLogoData ? (
              <img
                src={appLogoData}
                alt={`Logo ${storeName || 'LokaKasir'}`}
                className="h-7 w-7 rounded-lg object-contain shrink-0"
              />
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-700 text-white">
                <Store className="h-4 w-4" />
              </div>
            )}
            <span className="text-base font-bold tracking-tight text-slate-900">
              LokaKasir
            </span>
          </div>

          <button
            type="button"
            onClick={() => onOpenAuth('kasir')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl bg-teal-700 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <span>Masuk</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1160px] space-y-10 px-4 py-8 sm:px-6 sm:py-12">
        {/* Intro Header */}
        <section className="ios-glass rounded-[28px] p-6 sm:p-8">
          <p className="text-xs font-semibold text-teal-700">
            {storeName || 'LokaKasir POS'} · Panduan &amp; Kemampuan Sistem
          </p>
          <h1
            className="mt-2 font-bold tracking-tight text-slate-900"
            style={{
              fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)',
              lineHeight: 1.15,
              textWrap: 'balance',
            }}
          >
            Cara kerja aplikasi kasir offline untuk usaha Anda
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            Seluruh transaksi, katalog barang, dan data akun tersimpan lokal di SQLite perangkat tanpa ketergantungan koneksi internet, dilengkapi pemisahan peran Admin &amp; Kasir.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await fetch('/Panduan-Penggunaan-LokaKasir.pdf');
                  if (!res.ok) throw new Error('PDF tidak ditemukan');
                  const blob = await res.blob();
                  const url = window.URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'Panduan-Penggunaan-LokaKasir.pdf';
                  document.body.appendChild(a);
                  a.click();
                  setTimeout(() => {
                    document.body.removeChild(a);
                    window.URL.revokeObjectURL(url);
                  }, 100);
                } catch {
                  window.open('/Panduan-Penggunaan-LokaKasir.pdf', '_blank');
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-teal-700 px-5 text-xs font-bold text-white shadow-sm transition hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileDown className="h-4 w-4 shrink-0" />
              <span>Unduh Buku Panduan PDF</span>
            </button>
          </div>
        </section>

        {/* Core Capabilities Bento */}
        <section className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="ios-glass rounded-[26px] p-6 lg:col-span-2">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-teal-700">
                    01. Kontrol Akun Admin &amp; Data Produk
                  </p>
                  <h2 className="mt-1.5 text-lg font-bold text-slate-900">
                    Pengaturan usaha, harga modal, stok, dan tampilan dijaga oleh Admin
                  </h2>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700">
                  <Lock className="h-6 w-6" />
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Admin mengelola daftar produk, harga jual, harga modal, kategori, stok, konfigurasi QRIS statis/dinamis, logo &amp; foto landing page, backup database SQLite, hingga menambah atau menonaktifkan akun kasir.
              </p>
            </div>

            <div className="ios-glass rounded-[26px] p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-teal-700">
                    02. Pengaman Biometrik Kasir
                  </p>
                  <h2 className="mt-1.5 text-lg font-bold text-slate-900">
                    Sidik jari atau kamera ponsel
                  </h2>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900/10 text-slate-800">
                  <Fingerprint className="h-6 w-6" />
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Setiap sesi kasir dan otorisasi pembayaran dapat dikunci dengan sensor sidik jari Android atau tangkapan kamera wajah disertai log riwayat waktu.
              </p>
            </div>

            <div className="ios-glass rounded-[26px] p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-teal-700">
                    03. QRIS Dinamis Otomatis
                  </p>
                  <h2 className="mt-1.5 text-lg font-bold text-slate-900">
                    Nominal langsung masuk QR
                  </h2>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900/10 text-slate-800">
                  <QrCode className="h-6 w-6" />
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Payload QRIS statis toko otomatis disisipkan Tag 54 (nominal transaksi) dan CRC-16 baru sehingga pembeli tinggal scan tanpa mengetik nominal.
              </p>
            </div>

            <div className="ios-glass rounded-[26px] p-6 lg:col-span-2">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-teal-700">
                    04. Printer Thermal Bluetooth &amp; SQLite Lokal
                  </p>
                  <h2 className="mt-1.5 text-lg font-bold text-slate-900">
                    Pindai printer 58mm/80mm dan ekspor struk atau backup database
                  </h2>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700">
                  <Bluetooth className="h-6 w-6" />
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Aplikasi Android mendukung pemindaian Bluetooth SPP untuk cetak struk ESC/POS, unduh/bagikan struk PNG ke WhatsApp, serta ekspor-impor file `.sqlite` satu klik.
              </p>
            </div>
          </div>
        </section>

        {/* Dual Role Comparison */}
        <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="ios-glass flex flex-col justify-between rounded-[28px] p-6 space-y-6">
            <div className="space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-sm">
                  <UserCheck className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Akun Kasir (Transaksi Harian)
                  </h3>
                  <p className="text-xs text-slate-500">
                    PIN + Sensor Sidik Jari / Kamera Ponsel
                  </p>
                </div>
              </div>

              <ul className="space-y-2.5 text-sm text-slate-700">
                <li className="flex items-center gap-2.5">
                  <Fingerprint className="h-4 w-4 shrink-0 text-teal-700" />
                  <span>Verifikasi sensor sidik jari atau kamera saat buka shift</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Camera className="h-4 w-4 shrink-0 text-teal-700" />
                  <span>Otorisasi biometrik opsional di setiap konfirmasi bayar</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-teal-700" />
                  <span>Akses fokus pada keranjang, scan barcode, QRIS, dan cetak struk</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onOpenAuth('kasir')}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 px-5 text-sm font-bold text-white transition hover:bg-teal-800"
            >
              <span>Masuk sebagai Kasir</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="ios-glass flex flex-col justify-between rounded-[28px] p-6 space-y-6">
            <div className="space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm">
                  <Database className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Akun Admin (Pengaturan &amp; Produk)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Akses penuh katalog, laporan omzet, akun, &amp; branding
                  </p>
                </div>
              </div>

              <ul className="space-y-2.5 text-sm text-slate-700">
                <li className="flex items-center gap-2.5">
                  <Store className="h-4 w-4 shrink-0 text-slate-700" />
                  <span>Tambah/ubah produk, harga modal, stok, serta logo &amp; foto toko</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Lock className="h-4 w-4 shrink-0 text-slate-700" />
                  <span>Kelola akun kasir, foto referensi wajah, dan log keamanan</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Database className="h-4 w-4 shrink-0 text-slate-700" />
                  <span>Grafik penjualan harian, printer Bluetooth, &amp; backup SQLite</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onOpenAuth('admin')}
              className="ios-glass-subtle inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold text-slate-900 transition hover:bg-white/90"
            >
              <span>Masuk sebagai Admin</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
