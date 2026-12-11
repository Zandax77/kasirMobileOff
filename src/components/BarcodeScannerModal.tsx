import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, Flashlight, Keyboard, QrCode, RefreshCw, X } from 'lucide-react';
import type { Product } from '../types/pos';
import { formatRupiah } from '../utils/format';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  mode: 'cashier' | 'input' | 'receipt';
  onClose: () => void;
  onDetected: (barcode: string) => void;
  barcodeProducts?: Product[];
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  mode,
  onClose,
  onDetected,
  barcodeProducts = [],
}) => {
  const scannerId = useId().replace(/:/g, '_');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const regionId = `qr_reader_${scannerId}`;

    const startScanner = async () => {
      setIsStarting(true);
      setCameraError(null);
      setTorchOn(false);
      setHasTorch(false);

      // Small delay so DOM element is mounted
      await new Promise((r) => setTimeout(r, 120));
      if (cancelled) return;

      try {
        const html5QrCode = new Html5Qrcode(regionId, {
          verbose: false,
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.QR_CODE,
          ],
        });
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 12,
            qrbox: { width: 250, height: 150 },
            aspectRatio: 1.333,
          },
          (decodedText) => {
            const now = Date.now();
            if (
              decodedText === lastScanRef.current.code &&
              now - lastScanRef.current.time < 1500
            ) {
              return;
            }
            lastScanRef.current = { code: decodedText, time: now };
            onDetected(decodedText.trim());
            if (mode === 'input' || mode === 'receipt') {
              onClose();
            }
          },
          () => {
            // Ignore frame decode misses
          }
        );

        if (!cancelled) {
          setIsStarting(false);
          try {
            const caps = html5QrCode.getRunningTrackCameraCapabilities();
            if (caps?.torchFeature?.()?.isSupported()) {
              setHasTorch(true);
            }
          } catch {
            // Torch not supported
          }
        }
      } catch (err) {
        if (!cancelled) {
          setIsStarting(false);
          const msg =
            err instanceof Error
              ? err.message
              : 'Kamera tidak dapat diakses pada perangkat ini.';
          setCameraError(
            msg.includes('Permission') || msg.includes('NotAllowed')
              ? 'Izin kamera ditolak. Aktifkan izin kamera di browser atau masukkan kode barcode secara manual di bawah.'
              : 'Kamera tidak tersedia atau sedang dipakai aplikasi lain. Gunakan input barcode manual di bawah.'
          );
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        instance
          .stop()
          .then(() => instance.clear())
          .catch(() => undefined);
      }
    };
  }, [isOpen, retryCount, scannerId, mode, onClose, onDetected]);

  const toggleTorch = async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      const next = !torchOn;
      await instance.applyVideoConstraints({
        advanced: [{ torch: next }] as unknown as MediaTrackConstraintSet[],
      });
      setTorchOn(next);
    } catch {
      // Ignore torch error
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    onDetected(trimmed);
    setManualCode('');
    if (mode === 'input' || mode === 'receipt') {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="no-print fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/70 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {mode === 'cashier'
                  ? 'Scan Barcode Penjualan'
                  : mode === 'receipt'
                  ? 'Scan Barcode Struk'
                  : 'Scan Barcode Produk'}
              </h3>
              <p className="text-xs text-slate-500">
                {mode === 'cashier'
                  ? 'Arahkan kamera ke barcode produk atau barcode struk (INV-...)'
                  : mode === 'receipt'
                  ? 'Arahkan kamera ke barcode pada lembar struk untuk lacak transaksi'
                  : 'Arahkan kamera ke barcode pada kemasan produk'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemindai"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          {/* Camera Viewport */}
          <div className="relative overflow-hidden rounded-2xl bg-slate-900">
            <div
              id={`qr_reader_${scannerId}`}
              className="min-h-[240px] w-full [&_video]:w-full [&_video]:object-cover"
            />

            {isStarting && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/90 text-white">
                <Camera className="h-8 w-8 text-teal-400" />
                <p className="text-sm font-medium">Menyiapkan kamera belakang...</p>
              </div>
            )}

            {cameraError && (
              <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 p-6 text-center text-white">
                <Camera className="h-9 w-9 text-slate-400" />
                <p className="text-sm text-slate-200">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => setRetryCount((c) => c + 1)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Coba Buka Kamera Lagi</span>
                </button>
              </div>
            )}

            {hasTorch && !cameraError && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`absolute right-3 bottom-3 flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold shadow ${
                  torchOn
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-900/80 text-white'
                }`}
              >
                <Flashlight className="h-4 w-4" />
                <span>{torchOn ? 'Lampu Nyala' : 'Lampu'}</span>
              </button>
            )}
          </div>

          {/* Manual Barcode Entry */}
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Keyboard className="h-3.5 w-3.5 text-slate-500" />
              <span>Atau ketik / tempel kode barcode manual</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode={mode === 'input' ? 'numeric' : 'text'}
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder={
                  mode === 'receipt'
                    ? 'Contoh: INV-0001'
                    : mode === 'cashier'
                    ? 'Barcode produk atau INV-0001'
                    : 'Contoh: 8992761139018'
                }
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                {mode === 'receipt' ? 'Lacak Struk' : 'Pakai Kode'}
              </button>
            </div>
          </form>

          {/* Quick Barcode Shortcuts for testing & packaged goods */}
          {mode === 'cashier' && barcodeProducts.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-semibold text-slate-500">
                Produk Barcode Terdaftar (Ketuk untuk tambah cepat)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {barcodeProducts.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onDetected(p.barcode)}
                    className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left transition hover:border-teal-600 hover:bg-teal-50/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {p.name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {p.barcode}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-teal-700 shrink-0">
                      {formatRupiah(p.price)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
