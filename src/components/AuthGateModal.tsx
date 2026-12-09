import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Fingerprint,
  Lock,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  StoreSettings,
  UserAccount,
  UserRole,
  VerificationMethod,
} from '../types/pos';
import {
  authenticateUserWithPin,
  bootstrapInitialAdmin,
  getUserAccounts,
  recordSecurityLog,
  updateUserBiometricEnrollment,
} from '../db/sqlite';
import {
  authenticateAndroidBiometric,
  getAndroidBiometricStatus,
  isAndroidBiometricBridgeAvailable,
  isWebAuthnPlatformSupported,
  registerWebAuthnBiometric,
  verifyWebAuthnBiometric,
} from '../utils/auth';
import { CameraSecurityVerifier } from './CameraSecurityVerifier';

interface AuthGateModalProps {
  isOpen: boolean;
  hasAdmin: boolean;
  hasCashier: boolean;
  initialRole: UserRole;
  settings: StoreSettings;
  onAuthenticated: (user: UserAccount) => Promise<void>;
  onAccountsInitialized: () => Promise<void>;
  onClose: () => void;
}

export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  isOpen,
  hasAdmin,
  hasCashier,
  initialRole,
  settings,
  onAuthenticated,
  onAccountsInitialized,
  onClose,
}) => {
  const [roleTab, setRoleTab] = useState<UserRole>(initialRole);
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [selectedUsername, setSelectedUsername] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Cashier Step 2 verification state
  const [pendingCashier, setPendingCashier] = useState<UserAccount | null>(null);
  const [cashierVerifyView, setCashierVerifyView] = useState<
    'choose' | 'camera'
  >('choose');
  const [webAuthnSupported, setWebAuthnSupported] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  // First-run Admin-only claim fields (when zero Admin exists yet)
  const [setupAdminName, setSetupAdminName] = useState('Admin Toko');
  const [setupAdminUser, setSetupAdminUser] = useState('admin');
  const [setupAdminPin, setSetupAdminPin] = useState('');

  useEffect(() => {
    setLogoFailed(false);
  }, [settings.appLogoData]);

  const isNativeBiometric = isAndroidBiometricBridgeAvailable();
  const androidBioStatus = isNativeBiometric
    ? getAndroidBiometricStatus()
    : null;

  useEffect(() => {
    if (!isOpen) return;
    setRoleTab(initialRole);
    setPendingCashier(null);
    setCashierVerifyView('choose');
    setPinInput('');
    setSetupAdminPin('');
    setErrorMsg(null);
    setInfoMsg(null);

    if (hasAdmin || hasCashier) {
      getUserAccounts().then((list) => {
        const activeList = list.filter((u) => u.isActive);
        setAccounts(activeList);
        const match = activeList.find((u) => u.role === initialRole);
        setSelectedUsername(match?.username || '');
      });
    } else {
      setAccounts([]);
      setSelectedUsername('');
    }

    isWebAuthnPlatformSupported().then(setWebAuthnSupported);
  }, [isOpen, hasAdmin, hasCashier, initialRole]);

  useEffect(() => {
    if (!isOpen) return;
    const match = accounts.find((u) => u.role === roleTab);
    setSelectedUsername(match?.username || '');
    setPinInput('');
    setPendingCashier(null);
    setCashierVerifyView('choose');
    setErrorMsg(null);
    setInfoMsg(null);
  }, [roleTab, accounts, isOpen]);

  if (!isOpen) return null;

  const roleAccounts = accounts.filter((a) => a.role === roleTab);

  const completeCashierLogin = async (
    cashier: UserAccount,
    method: VerificationMethod,
    photoData = ''
  ) => {
    await recordSecurityLog({
      userId: cashier.id,
      displayName: cashier.displayName,
      role: 'kasir',
      action: 'login',
      method,
      photoData,
    });
    await onAuthenticated(cashier);
  };

  const handleFirstAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (setupAdminPin.trim().length < 4) {
      setErrorMsg('PIN / Password Admin minimal 4 karakter.');
      return;
    }
    setIsSubmitting(true);
    try {
      const admin = await bootstrapInitialAdmin({
        adminName: setupAdminName,
        adminUsername: setupAdminUser,
        adminPin: setupAdminPin,
      });
      await onAccountsInitialized();
      await recordSecurityLog({
        userId: admin.id,
        displayName: admin.displayName,
        role: 'admin',
        action: 'login',
        method: 'pin',
        photoData: '',
      });
      await onAuthenticated(admin);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengaktifkan akun Admin.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePinStepSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!selectedUsername.trim() || !pinInput.trim()) {
      setErrorMsg('Pilih/isi username dan masukkan PIN.');
      return;
    }

    setIsSubmitting(true);
    try {
      const verified = await authenticateUserWithPin(
        selectedUsername,
        pinInput,
        roleTab
      );
      if (!verified) {
        setErrorMsg('Username atau PIN tidak sesuai.');
        setIsSubmitting(false);
        return;
      }

      if (verified.role === 'admin') {
        await recordSecurityLog({
          userId: verified.id,
          displayName: verified.displayName,
          role: 'admin',
          action: 'login',
          method: 'pin',
          photoData: '',
        });
        await onAuthenticated(verified);
      } else {
        if (!verified.biometricEnabled) {
          await completeCashierLogin(verified, 'pin', '');
          return;
        }
        setPendingCashier(verified);
        setCashierVerifyView(
          settings.cashierSecurityMode === 'camera' ? 'camera' : 'choose'
        );
      }
    } catch {
      setErrorMsg('Gagal memverifikasi akun.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFingerprintVerify = async () => {
    if (!pendingCashier) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setIsSubmitting(true);

    try {
      if (isNativeBiometric) {
        const res = await authenticateAndroidBiometric(
          'Verifikasi Sidik Jari Kasir',
          `Masuk sebagai ${pendingCashier.displayName}`
        );
        if (res.ok) {
          await completeCashierLogin(pendingCashier, 'fingerprint', '');
          return;
        }
        setErrorMsg(res.message);
        return;
      }

      if (!pendingCashier.webauthnCredentialId) {
        const reg = await registerWebAuthnBiometric({
          id: pendingCashier.id,
          username: pendingCashier.username,
          displayName: pendingCashier.displayName,
        });
        if (!reg.ok || !reg.credentialId) {
          setErrorMsg(reg.message);
          return;
        }
        const updated = await updateUserBiometricEnrollment(pendingCashier.id, {
          webauthnCredentialId: reg.credentialId,
        });
        const targetUser = updated || {
          ...pendingCashier,
          webauthnCredentialId: reg.credentialId,
        };
        await completeCashierLogin(targetUser, 'fingerprint', '');
        return;
      }

      const authRes = await verifyWebAuthnBiometric(
        pendingCashier.webauthnCredentialId
      );
      if (authRes.ok) {
        await completeCashierLogin(pendingCashier, 'fingerprint', '');
      } else {
        setErrorMsg(authRes.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const allowFingerprint = settings.cashierSecurityMode !== 'camera';
  const allowCamera = settings.cashierSecurityMode !== 'fingerprint';
  const isInitialAdminSetup = roleTab === 'admin' && !hasAdmin && !pendingCashier;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
      <div className="ios-glass-strong flex max-h-[94vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                !pendingCashier && settings.appLogoData && !logoFailed
                  ? 'border border-white/80 bg-white/80 p-1'
                  : 'bg-teal-700/10 text-teal-700'
              }`}
            >
              {pendingCashier ? (
                <ShieldCheck className="h-5 w-5" />
              ) : settings.appLogoData && !logoFailed ? (
                <img
                  src={settings.appLogoData}
                  alt="Logo Aplikasi"
                  onError={() => setLogoFailed(true)}
                  className="h-full w-full rounded-xl object-contain"
                />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {pendingCashier
                  ? 'Verifikasi Sensor Kasir'
                  : isInitialAdminSetup
                  ? 'Aktivasi Admin Pertama'
                  : 'Masuk'}
              </h2>
              <p className="text-xs text-slate-500">
                {pendingCashier
                  ? pendingCashier.displayName
                  : isInitialAdminSetup
                  ? 'Kredensial Admin untuk halaman pengaturan'
                  : 'Pilih Kasir atau Admin'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog login"
            className="flex h-10 w-10 items-center justify-center rounded-2xl text-slate-500 hover:bg-white/70"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs font-medium text-teal-900">
              {infoMsg}
            </div>
          )}

          {pendingCashier ? (
            /* Cashier Step 2: Biometric Fingerprint or Phone Camera Verification */
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-xs text-slate-500">Akun Kasir Terverifikasi PIN</p>
                  <p className="text-sm font-bold text-slate-900">
                    {pendingCashier.displayName} (@{pendingCashier.username})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingCashier(null);
                    setPinInput('');
                    setErrorMsg(null);
                  }}
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  Ganti Akun
                </button>
              </div>

              {cashierVerifyView === 'camera' ? (
                <div className="space-y-3">
                  {allowFingerprint && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setCashierVerifyView('choose');
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>Pilih metode verifikasi lain</span>
                    </button>
                  )}
                  <CameraSecurityVerifier
                    mode="verify"
                    referencePhotoUrl={pendingCashier.cameraRefPhoto || undefined}
                    actionLabel="Verifikasi & Buka Kasir"
                    onVerified={async ({ photoDataUrl }) => {
                      await completeCashierLogin(
                        pendingCashier,
                        'camera',
                        photoDataUrl
                      );
                    }}
                    onCancel={
                      allowFingerprint
                        ? () => setCashierVerifyView('choose')
                        : () => setPendingCashier(null)
                    }
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs leading-relaxed text-slate-600">
                    Lanjutkan verifikasi sidik jari ponsel atau kamera depan untuk membuka sesi kasir.
                  </p>

                  {allowFingerprint && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                          <Fingerprint className="h-6 w-6" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            Sensor Sidik Jari Ponsel
                          </p>
                          <p className="text-xs text-slate-500">
                            {isNativeBiometric
                              ? androidBioStatus?.message
                              : webAuthnSupported
                              ? pendingCashier.webauthnCredentialId
                                ? 'Sidik jari browser siap diverifikasi.'
                                : 'Ketuk tombol di bawah untuk mendaftarkan & verifikasi sidik jari perangkat.'
                              : 'Jika browser belum mendukung biometrik, gunakan Kamera Ponsel.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={
                          isSubmitting ||
                          (isNativeBiometric && !androidBioStatus?.available)
                        }
                        onClick={handleFingerprintVerify}
                        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        <Fingerprint className="h-5 w-5" />
                        <span>
                          {isSubmitting
                            ? 'Menunggu Sensor...'
                            : 'Verifikasi Sidik Jari'}
                        </span>
                      </button>
                    </div>
                  )}

                  {allowCamera && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                          <Camera className="h-6 w-6" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            Verifikasi Kamera Ponsel
                          </p>
                          <p className="text-xs text-slate-500">
                            {pendingCashier.cameraRefPhoto
                              ? 'Cocokkan wajah langsung dengan foto referensi kasir.'
                              : 'Ambil foto verifikasi langsung sebagai bukti buka shift.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setCashierVerifyView('camera');
                        }}
                        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-50"
                      >
                        <Camera className="h-5 w-5 text-teal-700" />
                        <span>Buka Kamera Verifikasi</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Role Login Gate */
            <div className="space-y-4">
              {/* Role Segmented Tabs */}
              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-900/5 p-1">
                <button
                  type="button"
                  onClick={() => setRoleTab('kasir')}
                  className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl text-xs font-bold transition ${
                    roleTab === 'kasir'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="h-4 w-4 text-teal-700" />
                  <span>Kasir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRoleTab('admin')}
                  className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl text-xs font-bold transition ${
                    roleTab === 'admin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Lock className="h-4 w-4 text-slate-700" />
                  <span>Admin</span>
                </button>
              </div>

              {roleTab === 'kasir' && !hasCashier ? (
                /* Cashier accounts can only be created/configured inside Admin panel */
                <div className="ios-glass-subtle space-y-4 rounded-2xl p-5 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900/10 text-slate-700">
                    <Lock className="h-6 w-6" />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-sm font-bold text-slate-900">
                      Akun Kasir Belum Tersedia
                    </p>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Pengaturan dan pembuatan akun Kasir hanya dapat dilakukan di halaman Admin.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRoleTab('admin')}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition hover:bg-slate-800"
                  >
                    <span>Masuk sebagai Admin</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              ) : isInitialAdminSetup ? (
                /* First-run Admin-only activation -> leads straight to Admin Settings panel */
                <form onSubmit={handleFirstAdminSubmit} className="space-y-3.5">
                  <p className="rounded-xl bg-slate-900/5 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
                    Aktifkan akun Admin pertama untuk membuka halaman Pengaturan Admin (produk, akun kasir, &amp; pengaman).
                  </p>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Nama Admin
                      </label>
                      <input
                        type="text"
                        required
                        value={setupAdminName}
                        onChange={(e) => setSetupAdminName(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Username Admin
                      </label>
                      <input
                        type="text"
                        required
                        value={setupAdminUser}
                        onChange={(e) => setSetupAdminUser(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      PIN / Password Admin (min. 4 karakter) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={setupAdminPin}
                      onChange={(e) => setSetupAdminPin(e.target.value)}
                      placeholder="Buat PIN Admin"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    <span>
                      {isSubmitting
                        ? 'Mengaktifkan Admin...'
                        : 'Aktifkan & Masuk Halaman Admin'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                /* Standard Login Form */
                <form onSubmit={handlePinStepSubmit} className="space-y-4">
                  {roleAccounts.length > 0 ? (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Pilih Akun {roleTab === 'admin' ? 'Admin' : 'Kasir'}
                      </label>
                      <select
                        value={selectedUsername}
                        onChange={(e) => setSelectedUsername(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                      >
                        {roleAccounts.map((acc) => (
                          <option key={acc.id} value={acc.username}>
                            {acc.displayName} (@{acc.username})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Username {roleTab === 'admin' ? 'Admin' : 'Kasir'}
                      </label>
                      <input
                        type="text"
                        required
                        value={selectedUsername}
                        onChange={(e) => setSelectedUsername(e.target.value)}
                        placeholder={roleTab === 'admin' ? 'admin' : 'kasir1'}
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      PIN / Password {roleTab === 'admin' ? 'Admin' : 'Kasir'}
                    </label>
                    <input
                      type="password"
                      required
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="Masukkan PIN atau kata sandi"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                    />
                  </div>

                  {roleTab === 'kasir' && (
                    <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                      Setelah PIN benar, Kasir wajib verifikasi{' '}
                      <span className="font-semibold text-slate-800">
                        {settings.cashierSecurityMode === 'fingerprint'
                          ? 'Sensor Sidik Jari'
                          : settings.cashierSecurityMode === 'camera'
                          ? 'Kamera Ponsel'
                          : 'Sidik Jari atau Kamera Ponsel'}
                      </span>
                      .
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`flex min-h-[48px] w-full items-center justify-center rounded-xl px-5 text-sm font-bold text-white disabled:opacity-60 ${
                      roleTab === 'admin'
                        ? 'bg-slate-900 hover:bg-slate-800'
                        : 'bg-teal-700 hover:bg-teal-800'
                    }`}
                  >
                    {isSubmitting
                      ? 'Memverifikasi...'
                      : roleTab === 'admin'
                      ? 'Masuk ke Panel Admin'
                      : 'Lanjut ke Verifikasi Sidik Jari / Kamera'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
