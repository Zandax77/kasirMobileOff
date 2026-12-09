import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Banknote,
  BellRing,
  Camera,
  CheckCircle2,
  CreditCard,
  Fingerprint,
  PackageCheck,
  QrCode,
  ShieldCheck,
  Smartphone,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CartItem,
  PaymentMethod,
  StoreSettings,
  UserAccount,
  VerificationMethod,
} from '../types/pos';
import {
  buildDynamicQrisPayload,
  formatRupiah,
  playNonCashReceivedSound,
} from '../utils/format';
import {
  authenticateAndroidBiometric,
  getAndroidBiometricStatus,
  isAndroidBiometricBridgeAvailable,
  isWebAuthnPlatformSupported,
  registerWebAuthnBiometric,
  verifyWebAuthnBiometric,
} from '../utils/auth';
import { recordSecurityLog, updateUserBiometricEnrollment } from '../db/sqlite';
import { CameraSecurityVerifier } from './CameraSecurityVerifier';

interface CheckoutModalProps {
  isOpen: boolean;
  items: CartItem[];
  settings: StoreSettings;
  currentUser: UserAccount | null;
  onUserUpdated?: (user: UserAccount) => void;
  onClose: () => void;
  onConfirmPayment: (params: {
    paymentMethod: PaymentMethod;
    paidAmount: number;
    discount: number;
    customerName: string;
    note: string;
    requiresCall: boolean;
    nonCashPreConfirmed?: boolean;
  }) => Promise<void>;
}

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethod;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'tunai', label: 'Tunai', icon: Banknote },
  { id: 'qris', label: 'QRIS', icon: QrCode },
  { id: 'ewallet', label: 'E-Wallet', icon: Smartphone },
  { id: 'transfer', label: 'Transfer', icon: CreditCard },
];

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  items,
  settings,
  currentUser,
  onUserUpdated,
  onClose,
  onConfirmPayment,
}) => {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('tunai');
  const [discountInput, setDiscountInput] = useState('');
  const [paidInput, setPaidInput] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [note, setNote] = useState('');
  const [qrisDataUrl, setQrisDataUrl] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [verifyStep, setVerifyStep] = useState<'none' | 'choose' | 'camera'>('none');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [webAuthnSupported, setWebAuthnSupported] = useState(false);
  const [nonCashConfirmed, setNonCashConfirmed] = useState(false);
  const [requiresCall, setRequiresCall] = useState(true);

  const isNativeBiometric = isAndroidBiometricBridgeAvailable();
  const androidBioStatus = isNativeBiometric
    ? getAndroidBiometricStatus()
    : null;

  const requiresBiometricCheckout = Boolean(
    currentUser &&
      currentUser.role === 'kasir' &&
      currentUser.biometricEnabled &&
      settings.requireCashierBiometricOnCheckout
  );

  const cartHasPrepItem = useMemo(
    () => items.some((it) => it.product.requiresPreparation),
    [items]
  );

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + it.product.price * it.qty, 0),
    [items]
  );

  const discount = Math.min(
    subtotal,
    Math.max(0, Number(discountInput.replace(/\D/g, '')) || 0)
  );
  const total = Math.max(0, subtotal - discount);

  const paidAmount =
    paymentMethod === 'tunai'
      ? Number(paidInput.replace(/\D/g, '')) || 0
      : total;
  const changeAmount = Math.max(0, paidAmount - total);
  const canConfirmCash = paymentMethod !== 'tunai' || paidAmount >= total;

  useEffect(() => {
    if (isOpen) {
      setPaidInput(String(total));
      setDiscountInput('');
      setCustomerName('');
      setNote('');
      setPaymentMethod('tunai');
      setVerifyStep('none');
      setVerifyError(null);
      setNonCashConfirmed(false);
      setRequiresCall(items.some((it) => it.product.requiresPreparation));
      isWebAuthnPlatformSupported().then(setWebAuthnSupported);
    }
  }, [isOpen]);

  useEffect(() => {
    setNonCashConfirmed(false);
  }, [paymentMethod, total]);

  useEffect(() => {
    if (!isOpen) return;
    if (paymentMethod === 'tunai' && Number(paidInput) < total) {
      setPaidInput(String(total));
    }
  }, [total, isOpen, paymentMethod]);

  const qrisInfo = useMemo(
    () =>
      buildDynamicQrisPayload(
        settings.qrisPayload,
        total,
        settings.qrisMerchantName || settings.storeName,
        `TX-${Date.now().toString().slice(-6)}`
      ),
    [settings.qrisPayload, settings.qrisMerchantName, settings.storeName, total]
  );

  useEffect(() => {
    if (!isOpen || paymentMethod !== 'qris') return;
    QRCode.toDataURL(qrisInfo.payload, {
      width: 240,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => setQrisDataUrl(url))
      .catch(() => setQrisDataUrl(''));
  }, [isOpen, paymentMethod, qrisInfo.payload]);

  if (!isOpen) return null;

  const quickCashSuggestions = Array.from(
    new Set([total, 10000, 20000, 50000, 100000].filter((v) => v >= total))
  ).slice(0, 4);

  const finalizeTransaction = async (
    method?: VerificationMethod,
    photoData = ''
  ) => {
    setIsSubmitting(true);
    try {
      if (currentUser && method) {
        await recordSecurityLog({
          userId: currentUser.id,
          displayName: currentUser.displayName,
          role: currentUser.role,
          action: 'checkout',
          method,
          photoData,
        });
      }
      await onConfirmPayment({
        paymentMethod,
        paidAmount,
        discount,
        customerName,
        note,
        requiresCall,
        nonCashPreConfirmed: paymentMethod !== 'tunai' ? nonCashConfirmed : false,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMarkNonCashReceived = () => {
    setNonCashConfirmed(true);
    playNonCashReceivedSound(settings.soundEnabled, {
      method: paymentMethod,
      amount: total,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirmCash || isSubmitting || items.length === 0) return;

    if (requiresBiometricCheckout && verifyStep === 'none') {
      setVerifyError(null);
      setVerifyStep(
        settings.cashierSecurityMode === 'camera' ? 'camera' : 'choose'
      );
      return;
    }

    await finalizeTransaction();
  };

  const handleFingerprintCheckout = async () => {
    if (!currentUser) return;
    setVerifyError(null);
    setIsSubmitting(true);
    try {
      if (isNativeBiometric) {
        const res = await authenticateAndroidBiometric(
          'Otorisasi Transaksi Kasir',
          `Konfirmasi pembayaran ${formatRupiah(total)}`
        );
        if (res.ok) {
          await finalizeTransaction('fingerprint', '');
          return;
        }
        setVerifyError(res.message);
        return;
      }

      if (!currentUser.webauthnCredentialId) {
        const reg = await registerWebAuthnBiometric({
          id: currentUser.id,
          username: currentUser.username,
          displayName: currentUser.displayName,
        });
        if (!reg.ok || !reg.credentialId) {
          setVerifyError(reg.message);
          return;
        }
        const updated = await updateUserBiometricEnrollment(currentUser.id, {
          webauthnCredentialId: reg.credentialId,
        });
        if (updated) onUserUpdated?.(updated);
        await finalizeTransaction('fingerprint', '');
        return;
      }

      const authRes = await verifyWebAuthnBiometric(
        currentUser.webauthnCredentialId
      );
      if (authRes.ok) {
        await finalizeTransaction('fingerprint', '');
      } else {
        setVerifyError(authRes.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const allowFingerprint = settings.cashierSecurityMode !== 'camera';
  const allowCamera = settings.cashierSecurityMode !== 'fingerprint';

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="ios-glass-strong flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {verifyStep !== 'none'
                ? 'Verifikasi Pengaman Kasir'
                : 'Pembayaran & Cetak Struk'}
            </h3>
            <p className="text-xs text-slate-500">
              {items.reduce((s, i) => s + i.qty, 0)} item · Total tagihan{' '}
              <span className="font-mono font-semibold text-slate-900">
                {formatRupiah(total)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pembayaran"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {verifyStep !== 'none' ? (
          <div className="overflow-y-auto p-5 space-y-4">
            <button
              type="button"
              onClick={() => {
                setVerifyStep('none');
                setVerifyError(null);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali ke rincian pembayaran</span>
            </button>

            <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-teal-700" />
              <div className="text-xs text-teal-950">
                <p className="font-bold">
                  Konfirmasi Identitas Kasir ({currentUser?.displayName})
                </p>
                <p className="mt-0.5 text-teal-800">
                  Selesaikan verifikasi sidik jari atau kamera sebelum menyimpan transaksi {formatRupiah(total)}.
                </p>
              </div>
            </div>

            {verifyError && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                {verifyError}
              </p>
            )}

            {verifyStep === 'camera' ? (
              <div className="space-y-3">
                {allowFingerprint && (
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyError(null);
                      setVerifyStep('choose');
                    }}
                    className="text-xs font-semibold text-teal-700 hover:underline"
                  >
                    Gunakan Sensor Sidik Jari
                  </button>
                )}
                <CameraSecurityVerifier
                  mode="verify"
                  referencePhotoUrl={currentUser?.cameraRefPhoto || undefined}
                  actionLabel="Verifikasi & Selesaikan Transaksi"
                  onVerified={async ({ photoDataUrl }) => {
                    await finalizeTransaction('camera', photoDataUrl);
                  }}
                  onCancel={() => setVerifyStep('none')}
                />
              </div>
            ) : (
              <div className="space-y-3">
                {allowFingerprint && (
                  <button
                    type="button"
                    disabled={
                      isSubmitting ||
                      (isNativeBiometric && !androidBioStatus?.available)
                    }
                    onClick={handleFingerprintCheckout}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    <Fingerprint className="h-5 w-5" />
                    <span>
                      {isSubmitting
                        ? 'Memverifikasi...'
                        : isNativeBiometric
                        ? 'Verifikasi Sensor Sidik Jari'
                        : webAuthnSupported
                        ? 'Verifikasi Sidik Jari Perangkat'
                        : 'Sidik Jari Browser Tidak Tersedia'}
                    </span>
                  </button>
                )}

                {allowCamera && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      setVerifyError(null);
                      setVerifyStep('camera');
                    }}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-50"
                  >
                    <Camera className="h-5 w-5 text-teal-700" />
                    <span>Verifikasi Pakai Kamera Ponsel</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <>

        <div className="overflow-y-auto p-5 space-y-5">
          {/* Payment Method Segmented Selector */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-700">
              Pilih Metode Pembayaran
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PAYMENT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = paymentMethod === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaymentMethod(opt.id)}
                    className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="whitespace-nowrap">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payment Details Area */}
          {paymentMethod === 'tunai' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Uang Diterima (Rp)
                </label>
                <span className="font-mono text-xs text-slate-500">
                  Tagihan: {formatRupiah(total)}
                </span>
              </div>
              <input
                type="text"
                inputMode="numeric"
                value={paidInput}
                onChange={(e) => setPaidInput(e.target.value.replace(/\D/g, ''))}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-lg font-bold text-slate-900 focus:border-teal-700 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                {quickCashSuggestions.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setPaidInput(String(amt))}
                    className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-slate-800 hover:border-teal-700 hover:text-teal-700"
                  >
                    {amt === total ? `Uang Pas (${formatRupiah(amt)})` : formatRupiah(amt)}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-3">
                <span className="text-sm font-semibold text-slate-700">Kembalian</span>
                <span
                  className={`font-mono text-lg font-bold ${
                    canConfirmCash ? 'text-teal-700' : 'text-rose-700'
                  }`}
                >
                  {canConfirmCash
                    ? formatRupiah(changeAmount)
                    : `Kurang ${formatRupiah(total - paidAmount)}`}
                </span>
              </div>
            </div>
          )}

          {paymentMethod === 'qris' && (
            <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
              <p className="text-sm font-bold text-slate-900">
                {settings.qrisMerchantName || settings.storeName}
              </p>
              <p className="mt-0.5 font-mono text-xl font-bold text-teal-700">
                {formatRupiah(total)}
              </p>
              {qrisDataUrl ? (
                <div className="my-3 rounded-2xl border border-slate-200 bg-white p-3">
                  <img
                    src={qrisDataUrl}
                    alt="QRIS Pembayaran"
                    className="h-48 w-48 object-contain"
                  />
                </div>
              ) : (
                <div className="my-3 flex h-48 w-48 items-center justify-center rounded-2xl bg-white text-xs text-slate-500">
                  Menyiapkan QRIS...
                </div>
              )}
              <p className="max-w-xs text-xs text-slate-600">
                {qrisInfo.isConfiguredMerchant
                  ? 'Tunjukkan QRIS dinamis ini ke pelanggan untuk scan via GoPay, OVO, DANA, ShopeePay, atau Mobile Banking.'
                  : 'QR pembayaran nominal otomatis siap dipindai. Anda dapat memasukkan kode QRIS toko asli di menu Pengaturan.'}
              </p>

              <button
                type="button"
                onClick={handleMarkNonCashReceived}
                className={`mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition ${
                  nonCashConfirmed
                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border border-teal-200 bg-white text-teal-800 hover:bg-teal-50'
                }`}
              >
                {nonCashConfirmed ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    <span>Pembayaran QRIS Diterima</span>
                    <Volume2 className="h-4 w-4 text-emerald-700" />
                  </>
                ) : (
                  <>
                    <Volume2 className="h-4 w-4 text-teal-700" />
                    <span>Tandai Pembayaran QRIS Diterima</span>
                  </>
                )}
              </button>
            </div>
          )}

          {(paymentMethod === 'transfer' || paymentMethod === 'ewallet') && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-500">
                  {paymentMethod === 'transfer'
                    ? 'Tujuan Transfer Bank Toko'
                    : 'Tujuan E-Wallet Toko'}
                </p>
                <p className="font-mono text-sm font-bold text-slate-900">
                  {paymentMethod === 'transfer'
                    ? settings.bankAccountInfo || 'Belum diatur (atur di menu Pengaturan)'
                    : settings.ewalletInfo || 'Belum diatur (atur di menu Pengaturan)'}
                </p>
                <div className="flex items-center justify-between border-t border-slate-200 pt-2.5">
                  <span className="text-xs text-slate-600">Nominal Pembayaran</span>
                  <span className="font-mono text-base font-bold text-teal-700">
                    {formatRupiah(total)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleMarkNonCashReceived}
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition ${
                  nonCashConfirmed
                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border border-teal-200 bg-white text-teal-800 hover:bg-teal-50'
                }`}
              >
                {nonCashConfirmed ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    <span>
                      Pembayaran {paymentMethod === 'transfer' ? 'Transfer' : 'E-Wallet'} Diterima
                    </span>
                    <Volume2 className="h-4 w-4 text-emerald-700" />
                  </>
                ) : (
                  <>
                    <Volume2 className="h-4 w-4 text-teal-700" />
                    <span>
                      Tandai {paymentMethod === 'transfer' ? 'Transfer' : 'E-Wallet'} Diterima
                    </span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Optional Discount & Customer Info */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Diskon (Rp, Opsional)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={discountInput}
                onChange={(e) =>
                  setDiscountInput(e.target.value.replace(/\D/g, ''))
                }
                placeholder="0"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Pelanggan (Opsional)
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Umum / Meja 3"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Catatan Pesanan (Opsional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Pedas sedang, bungkus terpisah"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Order Processing / Call Button Rule */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Pengambilan & Tombol Panggil Struk
              </label>
              <span className="text-[11px] text-slate-500">
                {cartHasPrepItem
                  ? 'Otomatis: ada item diproses'
                  : 'Otomatis: semua siap bawa'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRequiresCall(true)}
                className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  requiresCall
                    ? 'border-teal-700 bg-teal-50 text-teal-900 ring-1 ring-teal-700'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <BellRing className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Perlu Diproses</span>
              </button>
              <button
                type="button"
                onClick={() => setRequiresCall(false)}
                className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  !requiresCall
                    ? 'border-teal-700 bg-teal-50 text-teal-900 ring-1 ring-teal-700'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <PackageCheck className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Langsung Dibawa</span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer Confirm */}
        <div className="border-t border-slate-200 bg-white p-4">
          <button
            type="submit"
            disabled={!canConfirmCash || isSubmitting}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {requiresBiometricCheckout ? (
              <ShieldCheck className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
            <span>
              {isSubmitting
                ? 'Menyimpan Transaksi...'
                : requiresBiometricCheckout
                ? `Verifikasi & Bayar · ${formatRupiah(total)}`
                : `Selesaikan & Cetak Struk · ${formatRupiah(total)}`}
            </span>
          </button>
        </div>
          </>
        )}
      </form>
    </div>
  );
};
