import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, ShieldCheck, SwitchCamera } from 'lucide-react';
import { verifyCameraSnapshot } from '../utils/auth';

interface CameraSecurityVerifierProps {
  mode: 'verify' | 'enroll';
  referencePhotoUrl?: string;
  actionLabel?: string;
  onVerified: (result: {
    photoDataUrl: string;
    similarityScore: number | null;
    message: string;
  }) => void;
  onCancel?: () => void;
}

export const CameraSecurityVerifier: React.FC<CameraSecurityVerifierProps> = ({
  mode,
  referencePhotoUrl,
  actionLabel,
  onVerified,
  onCancel,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isReady, setIsReady] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    setErrorMsg(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        'Kamera tidak dapat diakses di browser ini. Pastikan izin kamera aktif atau gunakan HTTPS/APK Android.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode,
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setIsReady(true);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Gagal membuka kamera: ${err.message}. Pastikan izin kamera diaktifkan.`
          : 'Izin kamera ditolak atau kamera sedang dipakai aplikasi lain.'
      );
    }
  }, [facingMode, stopStream]);

  useEffect(() => {
    startCamera();
    return () => stopStream();
  }, [startCamera, stopStream]);

  const handleCapture = async () => {
    if (!videoRef.current || !isReady) return;
    setIsChecking(true);
    setErrorMsg(null);
    try {
      const res = await verifyCameraSnapshot(
        videoRef.current,
        mode === 'verify' ? referencePhotoUrl : undefined
      );
      if (!res.ok) {
        setErrorMsg(res.reason);
        setIsChecking(false);
        return;
      }
      stopStream();
      onVerified({
        photoDataUrl: res.photoDataUrl,
        similarityScore: res.similarityScore,
        message: res.reason,
      });
    } catch {
      setErrorMsg('Gagal memverifikasi gambar dari kamera.');
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative mx-auto aspect-[4/3] w-full max-w-[340px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full object-cover ${
            facingMode === 'user' ? 'scale-x-[-1]' : ''
          }`}
        />

        {/* Oval Face Alignment Guide */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[72%] w-[48%] rounded-full border-2 border-dashed border-white/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.38)]" />
        </div>

        {/* Switch Front / Rear Camera Button */}
        <button
          type="button"
          onClick={() =>
            setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))
          }
          aria-label="Ganti kamera depan atau belakang"
          className="absolute top-3 right-3 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900/80 text-white backdrop-blur-sm hover:bg-slate-900"
        >
          <SwitchCamera className="h-5 w-5" />
        </button>

        {!isReady && !errorMsg && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/25 border-t-white" />
            <p className="mt-2.5 text-xs font-medium">Menyiapkan kamera ponsel...</p>
          </div>
        )}
      </div>

      <p className="text-center text-xs text-slate-500">
        {mode === 'enroll'
          ? 'Posisikan wajah kasir di tengah bingkai oval untuk foto referensi.'
          : referencePhotoUrl
          ? 'Posisikan wajah di tengah bingkai untuk dicocokkan dengan foto referensi.'
          : 'Arahkan wajah ke bingkai kamera sebagai bukti verifikasi kasir.'}
      </p>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
          <p>{errorMsg}</p>
          <button
            type="button"
            onClick={startCamera}
            className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 font-bold text-rose-900 underline"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Coba Buka Kamera Lagi</span>
          </button>
        </div>
      )}

      <div className="flex gap-2.5">
        {onCancel && (
          <button
            type="button"
            onClick={() => {
              stopStream();
              onCancel();
            }}
            className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
        )}
        <button
          type="button"
          disabled={!isReady || isChecking}
          onClick={handleCapture}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {mode === 'enroll' ? (
            <Camera className="h-4 w-4" />
          ) : (
            <ShieldCheck className="h-4 w-4" />
          )}
          <span>
            {isChecking
              ? 'Memeriksa...'
              : actionLabel ||
                (mode === 'enroll'
                  ? 'Simpan Foto Referensi'
                  : 'Ambil Foto & Verifikasi')}
          </span>
        </button>
      </div>
    </div>
  );
};
