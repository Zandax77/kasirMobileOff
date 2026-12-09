import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="Pasang Aplikasi"
        title="Pasang Aplikasi"
        className="ios-glass-subtle inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl px-3 text-xs font-bold text-slate-800 transition hover:bg-white/90 whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4 text-teal-700" />
        <span className="hidden sm:inline">Pasang</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Pasang di iOS"
          title="Pasang di iOS"
          className="ios-glass-subtle inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl px-3 text-xs font-bold text-slate-800 transition hover:bg-white/90 whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4 text-teal-700" />
          <span className="hidden sm:inline">iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-4 backdrop-blur-md sm:items-center">
            <div className="ios-glass-strong w-full max-w-sm rounded-3xl p-6">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-bold text-slate-900">
                  Pasang di iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan"
                  className="flex h-10 w-10 items-center justify-center rounded-2xl text-slate-500 hover:bg-white/70"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                1. Ketuk tombol <Share className="mx-1 inline h-4 w-4 text-teal-700" />{' '}
                <strong>Bagikan</strong> di Safari.
                <br />
                2. Pilih <strong>Tambahkan ke Layar Utama</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[44px] w-full rounded-2xl bg-teal-700 py-2.5 text-sm font-bold text-white hover:bg-teal-800"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
