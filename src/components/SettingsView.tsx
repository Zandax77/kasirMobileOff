import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  Camera,
  Check,
  Database,
  Download,
  FileText,
  Fingerprint,
  Image as ImageIcon,
  PackageCheck,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  Users,
  UtensilsCrossed,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CashierSecurityMode,
  Product,
  SecurityLogEntry,
  StoreSettings,
  UserAccount,
  UserRole,
} from '../types/pos';
import {
  clearDatabaseData,
  deleteUserAccount,
  exportSqliteFile,
  getRecentSecurityLogs,
  getSqliteSizeBytes,
  getUserAccounts,
  importSqliteFile,
  resetDatabaseToDemo,
  saveUserAccount,
  updateUserBiometricEnrollment,
  type DatabaseClearMode,
} from '../db/sqlite';
import {
  buildEscPosTestPrintBytes,
  formatDateTimeID,
  isAndroidBluetoothBridgeAvailable,
  playNonCashReceivedSound,
  playOrderReadyCall,
  playTransactionCompleteSound,
  printViaAndroidBluetooth,
  processBrandingImageFile,
} from '../utils/format';
import {
  isAndroidBiometricBridgeAvailable,
  isWebAuthnPlatformSupported,
  registerWebAuthnBiometric,
} from '../utils/auth';
import { BluetoothPrinterModal } from './BluetoothPrinterModal';
import { CameraSecurityVerifier } from './CameraSecurityVerifier';
import heroLokakasirImg from '../assets/images/hero_lokakasir_pos_1795738690725.jpg';

interface SettingsViewProps {
  settings: StoreSettings;
  currentUser: UserAccount;
  products: Product[];
  onSaveSettings: (next: StoreSettings) => Promise<void>;
  onToggleProductPreparation: (
    productId: string,
    requiresPreparation: boolean
  ) => Promise<void>;
  onOpenProductsTab?: () => void;
  onAccountsChanged?: () => Promise<void>;
  onDatabaseReloaded: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  currentUser,
  products,
  onSaveSettings,
  onToggleProductPreparation,
  onOpenProductsTab,
  onAccountsChanged,
  onDatabaseReloaded,
}) => {
  const [form, setForm] = useState<StoreSettings>(settings);
  const [prodSearch, setProdSearch] = useState('');
  const [dbSizeKb, setDbSizeKb] = useState<number>(0);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [clearDbModalOpen, setClearDbModalOpen] = useState(false);
  const [clearDbMode, setClearDbMode] = useState<DatabaseClearMode>('sales_only');
  const [clearDbPin, setClearDbPin] = useState('');
  const [clearDbError, setClearDbError] = useState<string | null>(null);
  const [clearDbBusy, setClearDbBusy] = useState(false);
  const [btModalOpen, setBtModalOpen] = useState(false);
  const [isTestingPrint, setIsTestingPrint] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);
  const isNativeAndroidBt = isAndroidBluetoothBridgeAvailable();
  const [brandingBusy, setBrandingBusy] = useState<'logo' | 'hero' | null>(null);
  const [brandingError, setBrandingError] = useState<string | null>(null);
  const [logoPreviewFailed, setLogoPreviewFailed] = useState(false);
  const [heroPreviewFailed, setHeroPreviewFailed] = useState(false);

  // Account & Security states
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [securityLogs, setSecurityLogs] = useState<SecurityLogEntry[]>([]);
  const [webAuthnSupported, setWebAuthnSupported] = useState(false);
  const [accountFormOpen, setAccountFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<UserAccount | null>(null);
  const [accDisplayName, setAccDisplayName] = useState('');
  const [accUsername, setAccUsername] = useState('');
  const [accRole, setAccRole] = useState<UserRole>('kasir');
  const [accPin, setAccPin] = useState('');
  const [accIsActive, setAccIsActive] = useState(true);
  const [accBiometricEnabled, setAccBiometricEnabled] = useState(true);
  const [accError, setAccError] = useState<string | null>(null);
  const [enrollCameraUser, setEnrollCameraUser] = useState<UserAccount | null>(
    null
  );

  const loadAccountSecurityData = async () => {
    const [accList, logs] = await Promise.all([
      getUserAccounts(),
      getRecentSecurityLogs(12),
    ]);
    setAccounts(accList);
    setSecurityLogs(logs);
  };

  useEffect(() => {
    setForm(settings);
    setLogoPreviewFailed(false);
    setHeroPreviewFailed(false);
  }, [settings]);

  useEffect(() => {
    getSqliteSizeBytes().then((bytes) =>
      setDbSizeKb(Math.round(bytes / 1024))
    );
    loadAccountSecurityData();
    isWebAuthnPlatformSupported().then(setWebAuthnSupported);
  }, [settings]);

  const openNewAccountForm = () => {
    setEditingAccount(null);
    setAccDisplayName('');
    setAccUsername('');
    setAccRole('kasir');
    setAccPin('');
    setAccIsActive(true);
    setAccBiometricEnabled(true);
    setAccError(null);
    setAccountFormOpen(true);
  };

  const openEditAccountForm = (acc: UserAccount) => {
    setEditingAccount(acc);
    setAccDisplayName(acc.displayName);
    setAccUsername(acc.username);
    setAccRole(acc.role);
    setAccPin('');
    setAccIsActive(acc.isActive);
    setAccBiometricEnabled(acc.biometricEnabled);
    setAccError(null);
    setAccountFormOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccError(null);
    try {
      await saveUserAccount({
        id: editingAccount?.id,
        username: accUsername,
        displayName: accDisplayName,
        role: accRole,
        pin: accPin || undefined,
        isActive: accIsActive,
        biometricEnabled: accBiometricEnabled,
      });
      setAccountFormOpen(false);
      await loadAccountSecurityData();
      await onAccountsChanged?.();
      setSavedNotice(
        editingAccount
          ? `Akun ${accDisplayName} diperbarui.`
          : `Akun baru ${accDisplayName} berhasil ditambahkan.`
      );
    } catch (err) {
      setAccError(
        err instanceof Error ? err.message : 'Gagal menyimpan akun.'
      );
    }
  };

  const handleDeleteAccount = async (acc: UserAccount) => {
    if (acc.id === currentUser.id) {
      setSavedNotice('Tidak dapat menghapus akun Admin yang sedang dipakai.');
      return;
    }
    try {
      await deleteUserAccount(acc.id);
      await loadAccountSecurityData();
      await onAccountsChanged?.();
      setSavedNotice(`Akun ${acc.displayName} dihapus.`);
    } catch (err) {
      setSavedNotice(
        err instanceof Error ? err.message : 'Gagal menghapus akun.'
      );
    }
  };

  const handleEnrollWebAuthn = async (acc: UserAccount) => {
    const res = await registerWebAuthnBiometric({
      id: acc.id,
      username: acc.username,
      displayName: acc.displayName,
    });
    if (!res.ok || !res.credentialId) {
      setSavedNotice(res.message);
      return;
    }
    await updateUserBiometricEnrollment(acc.id, {
      webauthnCredentialId: res.credentialId,
      biometricEnabled: true,
    });
    await loadAccountSecurityData();
    await onAccountsChanged?.();
    setSavedNotice(`Sidik jari browser terdaftar untuk ${acc.displayName}.`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(form);
    setSavedNotice('Pengaturan toko & pembayaran digital berhasil disimpan ke SQLite.');
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const handleUploadBrandingImage = async (
    target: 'logo' | 'hero',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBrandingError(null);
    setBrandingBusy(target);
    try {
      const processedDataUrl = await processBrandingImageFile(file, {
        maxSize: target === 'logo' ? 256 : 1280,
        outputMime: target === 'logo' ? 'image/png' : 'image/jpeg',
        quality: 0.84,
      });
      const nextSettings: StoreSettings =
        target === 'logo'
          ? { ...settings, appLogoData: processedDataUrl }
          : { ...settings, landingHeroImageData: processedDataUrl };
      await onSaveSettings(nextSettings);
      setSavedNotice(
        target === 'logo'
          ? 'Logo aplikasi berhasil diperbarui dan diterapkan.'
          : 'Gambar landing page berhasil diperbarui.'
      );
      setTimeout(() => setSavedNotice(null), 3500);
    } catch (err) {
      setBrandingError(
        err instanceof Error ? err.message : 'Gagal memproses file gambar.'
      );
    } finally {
      setBrandingBusy(null);
    }
  };

  const handleResetBrandingImage = async (target: 'logo' | 'hero') => {
    setBrandingError(null);
    setBrandingBusy(target);
    try {
      const nextSettings: StoreSettings =
        target === 'logo'
          ? { ...settings, appLogoData: '' }
          : { ...settings, landingHeroImageData: '' };
      await onSaveSettings(nextSettings);
      setSavedNotice(
        target === 'logo'
          ? 'Logo aplikasi dikembalikan ke tampilan default.'
          : 'Gambar landing page dikembalikan ke gambar default.'
      );
      setTimeout(() => setSavedNotice(null), 3500);
    } finally {
      setBrandingBusy(null);
    }
  };

  const handleExportDb = async () => {
    const { blob } = await exportSqliteFile();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LokaKasir-Backup-${new Date().toISOString().slice(0, 10)}.sqlite`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setSavedNotice('File backup database SQLite (.sqlite) berhasil diunduh.');
  };

  const handleImportDb = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await importSqliteFile(file);
      await onDatabaseReloaded();
      const bytes = await getSqliteSizeBytes();
      setDbSizeKb(Math.round(bytes / 1024));
      setSavedNotice('Database SQLite berhasil dipulihkan dari file backup.');
    } catch (err) {
      setSavedNotice(
        err instanceof Error ? err.message : 'Gagal membaca file backup SQLite.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleResetDemo = async () => {
    await resetDatabaseToDemo();
    await onDatabaseReloaded();
    const bytes = await getSqliteSizeBytes();
    setDbSizeKb(Math.round(bytes / 1024));
    setConfirmReset(false);
    setSavedNotice('Database berhasil direset ke data contoh UMKM.');
  };

  const openClearDbModal = (mode: DatabaseClearMode) => {
    setClearDbMode(mode);
    setClearDbPin('');
    setClearDbError(null);
    setClearDbModalOpen(true);
  };

  const handleConfirmClearDb = async (e: React.FormEvent) => {
    e.preventDefault();
    setClearDbError(null);
    setClearDbBusy(true);
    try {
      const result = await clearDatabaseData({
        mode: clearDbMode,
        adminUserId: currentUser.id,
        adminPin: clearDbPin,
      });
      await onDatabaseReloaded();
      await loadAccountSecurityData();
      const bytes = await getSqliteSizeBytes();
      setDbSizeKb(Math.round(bytes / 1024));
      setClearDbModalOpen(false);
      setClearDbPin('');
      setSavedNotice(
        clearDbMode === 'all_data'
          ? `Semua data database berhasil dihapus (${result.deletedTransactions} transaksi, ${result.deletedWithdrawals} pengambilan pribadi, ${result.deletedProducts} produk, ${result.deletedCategories} kategori).`
          : `Semua riwayat penjualan berhasil dikosongkan (${result.deletedTransactions} transaksi & ${result.deletedWithdrawals} pengambilan pribadi dihapus).`
      );
    } catch (err) {
      setClearDbError(
        err instanceof Error ? err.message : 'Gagal menghapus data database.'
      );
    } finally {
      setClearDbBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center gap-3">
        <span className="ios-glass flex h-11 w-11 items-center justify-center rounded-2xl text-teal-700 shrink-0">
          <Settings className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-lg font-bold text-slate-900">Pengaturan</h1>
          <p className="text-xs text-slate-500">
            Profil toko, tampilan, akun &amp; database
          </p>
        </div>
      </div>

      {savedNotice && (
        <div className="ios-glass-subtle flex items-center gap-2 rounded-2xl border-teal-300/70 bg-teal-50/80 px-4 py-3 text-xs font-semibold text-teal-900">
          <Check className="h-4 w-4 text-teal-700 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="ios-glass space-y-5 rounded-3xl p-5"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700">
            <Store className="h-4 w-4" />
          </span>
          <h2 className="text-sm font-bold text-slate-900">Profil Usaha</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Toko / Warung *
            </label>
            <input
              type="text"
              required
              value={form.storeName}
              onChange={(e) => setForm({ ...form, storeName: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nomor Telepon / WhatsApp
            </label>
            <input
              type="text"
              value={form.storePhone}
              onChange={(e) => setForm({ ...form, storePhone: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Alamat Toko
            </label>
            <input
              type="text"
              value={form.storeAddress}
              onChange={(e) => setForm({ ...form, storeAddress: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Kasir Default
            </label>
            <input
              type="text"
              value={form.cashierName}
              onChange={(e) => setForm({ ...form, cashierName: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Catatan Kaki Struk
            </label>
            <input
              type="text"
              value={form.receiptFooter}
              onChange={(e) =>
                setForm({ ...form, receiptFooter: e.target.value })
              }
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Pajak / PB1 Otomatis (%, Opsional)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step={0.5}
              value={form.taxRatePercent}
              onChange={(e) =>
                setForm({
                  ...form,
                  taxRatePercent: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                })
              }
              placeholder="0 (nonaktif)"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Biaya Layanan / Service (%, Opsional)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              step={0.5}
              value={form.serviceChargePercent}
              onChange={(e) =>
                setForm({
                  ...form,
                  serviceChargePercent: Math.max(
                    0,
                    Math.min(30, Number(e.target.value) || 0)
                  ),
                })
              }
              placeholder="0 (nonaktif)"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="border-t border-slate-200/60 pt-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900/10 text-slate-800">
              <QrCode className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-bold text-slate-900">Pembayaran Digital</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Merchant QRIS
              </label>
              <input
                type="text"
                value={form.qrisMerchantName}
                onChange={(e) =>
                  setForm({ ...form, qrisMerchantName: e.target.value })
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Info Rekening Transfer Bank
              </label>
              <input
                type="text"
                value={form.bankAccountInfo}
                onChange={(e) =>
                  setForm({ ...form, bankAccountInfo: e.target.value })
                }
                placeholder="Contoh: BCA 1234567890 a.n. Nama"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Info E-Wallet (GoPay / DANA / OVO / ShopeePay)
              </label>
              <input
                type="text"
                value={form.ewalletInfo}
                onChange={(e) =>
                  setForm({ ...form, ewalletInfo: e.target.value })
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                String Data QRIS Statis Toko (Opsional — untuk konversi QRIS Dinamis)
              </label>
              <textarea
                rows={2}
                value={form.qrisPayload}
                onChange={(e) =>
                  setForm({ ...form, qrisPayload: e.target.value })
                }
                placeholder="Tempel string payload QRIS 000201... jika memiliki QRIS statis resmi"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200/60 pt-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700">
              <Fingerprint className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-bold text-slate-900">Pengaman Kasir</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Metode Verifikasi Kasir
              </label>
              <select
                value={form.cashierSecurityMode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    cashierSecurityMode: e.target.value as CashierSecurityMode,
                  })
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              >
                <option value="either">
                  Sidik Jari atau Kamera Ponsel
                </option>
                <option value="fingerprint">Wajib Sensor Sidik Jari</option>
                <option value="camera">Wajib Kamera Ponsel</option>
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.requireCashierBiometricOnCheckout}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      requireCashierBiometricOnCheckout: e.target.checked,
                    })
                  }
                  className="h-5 w-5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>
                  Verifikasi sidik jari/kamera setiap kali transaksi checkout
                </span>
              </label>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/60 pt-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={form.soundEnabled}
                onChange={(e) =>
                  setForm({ ...form, soundEnabled: e.target.checked })
                }
                className="h-5 w-5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span>Suara POS (scan, non-tunai &amp; transaksi selesai)</span>
            </label>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  playNonCashReceivedSound(true, {
                    method: 'qris',
                    amount: 25000,
                  })
                }
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Volume2 className="h-3.5 w-3.5 text-teal-700" />
                <span>Tes Non-Tunai</span>
              </button>
              <button
                type="button"
                onClick={() => playTransactionCompleteSound(true)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Volume2 className="h-3.5 w-3.5 text-teal-700" />
                <span>Tes Selesai</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  playOrderReadyCall(
                    { receiptNumber: 'INV-0001', customerName: 'Budi, Meja 3' },
                    true
                  )
                }
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Volume2 className="h-3.5 w-3.5 text-teal-700" />
                <span>Tes Panggil</span>
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-teal-700 px-5 text-xs font-bold text-white shadow-sm hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Save className="h-4 w-4" />
            <span>Simpan</span>
          </button>
        </div>
      </form>

      {/* Pengaturan Produk Harus Diproses vs Langsung Dibawa */}
      <div className="ios-glass rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Produk Harus Diproses vs Langsung Dibawa
              </h2>
              <p className="text-xs text-slate-500">
                {products.filter((p) => p.requiresPreparation).length} perlu diproses (struk ada tombol Panggil) ·{' '}
                {products.filter((p) => !p.requiresPreparation).length} langsung dibawa
              </p>
            </div>
          </div>

          {onOpenProductsTab && (
            <button
              type="button"
              onClick={onOpenProductsTab}
              className="ios-glass-subtle inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-teal-800 hover:bg-white whitespace-nowrap shrink-0"
            >
              <span>Kelola Semua Produk</span>
            </button>
          )}
        </div>

        <p className="rounded-2xl border border-slate-200/80 bg-slate-50/90 px-3.5 py-2.5 text-xs text-slate-600">
          Jika keranjang berisi minimal 1 produk <strong>Harus Diproses</strong>, struk otomatis memiliki tombol <strong>Panggil</strong>. Jika semuanya <strong>Langsung Dibawa</strong>, tombol Panggil tidak ditampilkan.
        </p>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={prodSearch}
            onChange={(e) => setProdSearch(e.target.value)}
            placeholder="Cari nama produk untuk atur proses..."
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pr-3.5 pl-10 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200 bg-white/80">
          {products
            .filter((p) => {
              const q = prodSearch.trim().toLowerCase();
              if (!q) return true;
              return (
                p.name.toLowerCase().includes(q) ||
                (p.categoryName || '').toLowerCase().includes(q)
              );
            })
            .map((product) => (
              <div
                key={product.id}
                className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">
                    {product.name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {product.categoryName || 'Produk'} · per {product.unit}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-900/5 p-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!product.requiresPreparation) {
                        onToggleProductPreparation(product.id, true);
                      }
                    }}
                    className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition whitespace-nowrap ${
                      product.requiresPreparation
                        ? 'bg-white text-amber-800 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <UtensilsCrossed className="h-3.5 w-3.5 shrink-0" />
                    <span>Harus Diproses</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (product.requiresPreparation) {
                        onToggleProductPreparation(product.id, false);
                      }
                    }}
                    className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition whitespace-nowrap ${
                      !product.requiresPreparation
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <PackageCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>Langsung Dibawa</span>
                  </button>
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* Logo Aplikasi & Gambar Landing Page (Admin Only) */}
      <div className="ios-glass rounded-3xl p-5 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700">
            <ImageIcon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Logo &amp; Gambar Landing
            </h2>
            <p className="text-xs text-slate-500">
              Tersimpan lokal di SQLite
            </p>
          </div>
        </div>

        {brandingError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {brandingError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Logo Aplikasi */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div className="space-y-3">
              <div>
                <p className="text-xs font-bold text-slate-900">Logo Aplikasi</p>
                <p className="text-[11px] text-slate-500">
                  Format PNG/JPG/WEBP (mendukung PNG transparan, maks. 256px).
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-2">
                  {settings.appLogoData && !logoPreviewFailed ? (
                    <img
                      src={settings.appLogoData}
                      alt="Pratinjau logo aplikasi"
                      onError={() => setLogoPreviewFailed(true)}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <Store className="h-8 w-8 text-teal-700" />
                  )}
                </div>
                <div className="min-w-0 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">
                    {settings.appLogoData ? 'Logo kustom aktif' : 'Logo default aktif'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Ditampilkan di header aplikasi, landing page, dan layar masuk.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                ref={logoFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleUploadBrandingImage('logo', e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={brandingBusy !== null}
                onClick={() => logoFileInputRef.current?.click()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-3.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                <span>
                  {brandingBusy === 'logo'
                    ? 'Memproses...'
                    : settings.appLogoData
                    ? 'Ganti Logo'
                    : 'Unggah Logo'}
                </span>
              </button>
              {settings.appLogoData && (
                <button
                  type="button"
                  disabled={brandingBusy !== null}
                  onClick={() => handleResetBrandingImage('logo')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Default</span>
                </button>
              )}
            </div>
          </div>

          {/* Gambar Landing Page */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div className="space-y-3">
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Gambar Utama Landing Page
                </p>
                <p className="text-[11px] text-slate-500">
                  Foto promosi usaha di bagian utama landing page (rasio landscape 16:10).
                </p>
              </div>
              <div className="aspect-[16/10] w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
                <img
                  src={
                    settings.landingHeroImageData && !heroPreviewFailed
                      ? settings.landingHeroImageData
                      : heroLokakasirImg
                  }
                  alt="Pratinjau gambar landing page"
                  onError={() => {
                    if (settings.landingHeroImageData && !heroPreviewFailed) {
                      setHeroPreviewFailed(true);
                    }
                  }}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                ref={heroFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleUploadBrandingImage('hero', e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={brandingBusy !== null}
                onClick={() => heroFileInputRef.current?.click()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-3.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                <span>
                  {brandingBusy === 'hero'
                    ? 'Memproses...'
                    : settings.landingHeroImageData
                    ? 'Ganti Gambar'
                    : 'Unggah Gambar'}
                </span>
              </button>
              {settings.landingHeroImageData && (
                <button
                  type="button"
                  disabled={brandingBusy !== null}
                  onClick={() => handleResetBrandingImage('hero')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Default</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Manajemen Akun Admin & Kasir */}
      <div className="ios-glass rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900/10 text-slate-800">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Akun Admin &amp; Kasir
              </h2>
              <p className="text-xs text-slate-500">
                {accounts.length} akun terdaftar
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openNewAccountForm}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-teal-700 px-4 text-xs font-bold text-white shadow-sm hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah</span>
          </button>
        </div>

        {!accounts.some((a) => a.role === 'kasir' && a.isActive) && (
          <div className="ios-glass-subtle flex items-center justify-between gap-3 rounded-2xl border-amber-200/80 bg-amber-50/80 px-4 py-3 text-xs text-amber-950">
            <span>
              Belum ada akun Kasir aktif. Tambah akun Kasir di sini agar kasir dapat masuk dari landing page.
            </span>
          </div>
        )}

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-center gap-3 min-w-0">
                {acc.cameraRefPhoto ? (
                  <img
                    src={acc.cameraRefPhoto}
                    alt={acc.displayName}
                    className="h-11 w-11 shrink-0 rounded-xl object-cover border border-slate-200"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 font-bold text-sm">
                    {acc.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {acc.displayName}
                  </p>
                  <p className="text-xs text-slate-500">
                    @{acc.username} ·{' '}
                    <span className="font-semibold text-slate-700">
                      {acc.role === 'admin' ? 'Admin' : 'Kasir'}
                    </span>{' '}
                    · {acc.isActive ? 'Aktif' : 'Nonaktif'}
                    {acc.role === 'kasir' && acc.cameraRefPhoto
                      ? ' · Foto Kamera Terdaftar'
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {acc.role === 'kasir' && (
                  <button
                    type="button"
                    onClick={() => setEnrollCameraUser(acc)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Camera className="h-3.5 w-3.5 text-teal-700" />
                    <span>{acc.cameraRefPhoto ? 'Perbarui Wajah' : 'Foto Wajah'}</span>
                  </button>
                )}

                {acc.role === 'kasir' &&
                  !isAndroidBiometricBridgeAvailable() &&
                  webAuthnSupported && (
                    <button
                      type="button"
                      onClick={() => handleEnrollWebAuthn(acc)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Fingerprint className="h-3.5 w-3.5 text-teal-700" />
                      <span>
                        {acc.webauthnCredentialId
                          ? 'Perbarui Sidik Jari'
                          : 'Daftarkan Sidik Jari'}
                      </span>
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => openEditAccountForm(acc)}
                  className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Ubah / PIN
                </button>

                {acc.id !== currentUser.id && (
                  <button
                    type="button"
                    onClick={() => handleDeleteAccount(acc)}
                    aria-label={`Hapus ${acc.displayName}`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Recent Security Verification Logs */}
        {securityLogs.length > 0 && (
          <div className="pt-2 space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              <span>Riwayat Verifikasi Sensor &amp; Login Terbaru</span>
            </h3>
            <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {securityLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {log.photoData ? (
                      <img
                        src={log.photoData}
                        alt={log.displayName}
                        className="h-8 w-8 shrink-0 rounded-lg object-cover border border-slate-200"
                      />
                    ) : (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                        <Fingerprint className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800">
                        {log.displayName} ·{' '}
                        {log.action === 'checkout'
                          ? 'Otorisasi Bayar'
                          : 'Masuk Sesi'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Metode:{' '}
                        {log.method === 'fingerprint'
                          ? 'Sidik Jari'
                          : log.method === 'camera'
                          ? 'Kamera Ponsel'
                          : 'PIN'}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                    {formatDateTimeID(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Printer Thermal Bluetooth */}
      <div className="ios-glass rounded-3xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700">
              <Bluetooth className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Printer Bluetooth
              </h2>
              <p className="text-xs text-slate-500">
                {settings.btPrinterAddress ? (
                  <>
                    <span className="font-semibold text-slate-800">
                      {settings.btPrinterName || 'Printer Bluetooth'}
                    </span>{' '}
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      ({settings.btPrinterAddress})
                    </span>
                  </>
                ) : (
                  'Belum terhubung'
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setBtModalOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white hover:bg-teal-800"
          >
            <Bluetooth className="h-4 w-4" />
            <span>
              {settings.btPrinterAddress
                ? 'Deteksi / Ganti Printer'
                : 'Deteksi Printer Bluetooth'}
            </span>
          </button>

          {isNativeAndroidBt && settings.btPrinterAddress && (
            <button
              type="button"
              disabled={isTestingPrint}
              onClick={async () => {
                setIsTestingPrint(true);
                const res = await printViaAndroidBluetooth(
                  settings.btPrinterAddress,
                  buildEscPosTestPrintBytes(settings)
                );
                setIsTestingPrint(false);
                setSavedNotice(res.message);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              <Printer className="h-4 w-4 text-teal-700" />
              <span>{isTestingPrint ? 'Mencetak...' : 'Tes Cetak Struk'}</span>
            </button>
          )}
        </div>
      </div>

      {/* SQLite Backup & Restore */}
      <div className="ios-glass rounded-3xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900/10 text-slate-800">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Database SQLite
              </h2>
              <p className="font-mono text-xs tabular-nums text-slate-500">
                {dbSizeKb} KB · Offline
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportDb}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-teal-700" />
            <span>Unduh Backup (.sqlite)</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".sqlite,.db,application/x-sqlite3"
            onChange={handleImportDb}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Upload className="h-4 w-4 text-teal-700" />
            <span>Pulihkan dari File (.sqlite)</span>
          </button>

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetDemo}
                className="min-h-[44px] rounded-xl bg-amber-700 px-4 text-xs font-semibold text-white hover:bg-amber-800"
              >
                Ya, Isi Data Demo
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-4 w-4 text-slate-600" />
              <span>Reset Data Demo</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openClearDbModal('sales_only')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-bold text-rose-800 hover:bg-rose-100 whitespace-nowrap"
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            <span>Hapus Semua Data / Riwayat</span>
          </button>
        </div>
      </div>

      {/* Panduan Penggunaan Aplikasi (PDF) */}
      <div className="ios-glass rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Panduan Penggunaan Aplikasi
              </h2>
              <p className="text-xs text-slate-500">
                Buku panduan PDF lengkap dengan gambar tampilan layar
              </p>
            </div>
          </div>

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
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white shadow-sm hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Unduh Panduan PDF</span>
          </button>
        </div>
      </div>

      <BluetoothPrinterModal
        isOpen={btModalOpen}
        settings={settings}
        onSaveSettings={onSaveSettings}
        onClose={() => setBtModalOpen(false)}
      />

      {/* Modal Tambah / Edit Akun */}
      {accountFormOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
          <form
            onSubmit={handleSaveAccount}
            className="ios-glass-strong w-full max-w-md rounded-t-3xl p-5 sm:rounded-3xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {editingAccount ? 'Ubah Akun Pengguna' : 'Tambah Akun Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setAccountFormOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {accError && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {accError}
              </p>
            )}

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  value={accDisplayName}
                  onChange={(e) => setAccDisplayName(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={accUsername}
                    onChange={(e) => setAccUsername(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Peran Akun
                  </label>
                  <select
                    value={accRole}
                    onChange={(e) => setAccRole(e.target.value as UserRole)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm"
                  >
                    <option value="kasir">Kasir</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {editingAccount
                    ? 'PIN / Password Baru (kosongkan jika tidak diubah)'
                    : 'PIN / Password * (min. 4 karakter)'}
                </label>
                <input
                  type="password"
                  required={!editingAccount}
                  minLength={editingAccount ? undefined : 4}
                  value={accPin}
                  onChange={(e) => setAccPin(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={accIsActive}
                  onChange={(e) => setAccIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700"
                />
                <span>Akun aktif</span>
              </label>

              {accRole === 'kasir' && (
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={accBiometricEnabled}
                    onChange={(e) => setAccBiometricEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700"
                  />
                  <span>Wajibkan pengaman sidik jari / kamera untuk kasir ini</span>
                </label>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAccountFormOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[44px] flex-1 rounded-xl bg-teal-700 text-xs font-bold text-white hover:bg-teal-800"
              >
                Simpan Akun
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Daftarkan Foto Wajah Referensi Kamera Kasir */}
      {enrollCameraUser && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
          <div className="ios-glass-strong w-full max-w-md rounded-t-3xl p-5 sm:rounded-3xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Foto Referensi Wajah · {enrollCameraUser.displayName}
                </h3>
                <p className="text-xs text-slate-500">
                  Digunakan untuk mencocokkan verifikasi kamera kasir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnrollCameraUser(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <CameraSecurityVerifier
              mode="enroll"
              actionLabel="Simpan Foto Referensi Kasir"
              onVerified={async ({ photoDataUrl }) => {
                await updateUserBiometricEnrollment(enrollCameraUser.id, {
                  cameraRefPhoto: photoDataUrl,
                  biometricEnabled: true,
                });
                setEnrollCameraUser(null);
                await loadAccountSecurityData();
                await onAccountsChanged?.();
                setSavedNotice(
                  `Foto referensi wajah kamera untuk ${enrollCameraUser.displayName} berhasil disimpan.`
                );
              }}
              onCancel={() => setEnrollCameraUser(null)}
            />
          </div>
        </div>
      )}
      {/* Modal Konfirmasi Hapus Data Database (Admin Only) */}
      {clearDbModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
          <form
            onSubmit={handleConfirmClearDb}
            className="ios-glass-strong w-full max-w-lg rounded-t-3xl p-5 sm:rounded-3xl space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Hapus Data Database
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Tindakan permanen · khusus Admin
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClearDbModalOpen(false)}
                aria-label="Tutup dialog hapus data"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-bold text-slate-800">
                Pilih cakupan penghapusan:
              </p>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
                  clearDbMode === 'sales_only'
                    ? 'border-rose-300 bg-rose-50/70'
                    : 'border-slate-200 bg-white/80 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="clearDbMode"
                  checked={clearDbMode === 'sales_only'}
                  onChange={() => setClearDbMode('sales_only')}
                  className="mt-0.5 h-4 w-4 text-rose-700 focus:ring-rose-700"
                />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900">
                    Kosongkan Semua Riwayat Penjualan &amp; Prive
                  </p>
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    Menghapus seluruh transaksi penjualan, item struk, piutang/hutang, pengambilan pribadi pemilik, dan log verifikasi. Daftar produk, kategori, akun, dan pengaturan toko tetap disimpan.
                  </p>
                </div>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
                  clearDbMode === 'all_data'
                    ? 'border-rose-400 bg-rose-50/90'
                    : 'border-slate-200 bg-white/80 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="clearDbMode"
                  checked={clearDbMode === 'all_data'}
                  onChange={() => setClearDbMode('all_data')}
                  className="mt-0.5 h-4 w-4 text-rose-700 focus:ring-rose-700"
                />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-rose-900">
                    Hapus Semua Data Database (Kosong Total)
                  </p>
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    Menghapus seluruh riwayat penjualan, piutang, pengambilan pribadi, log verifikasi, ditambah seluruh produk, kategori, dan akun kasir. Hanya akun Admin aktif dan profil dasar toko yang dipertahankan agar Anda tetap bisa masuk.
                  </p>
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-amber-950">
                Disarankan unduh cadangan database sebelum menghapus data.
              </p>
              <button
                type="button"
                onClick={handleExportDb}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 text-[11px] font-bold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Backup (.sqlite)</span>
              </button>
            </div>

            {clearDbError && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {clearDbError}
              </p>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Konfirmasi PIN / Password Admin ({currentUser.displayName}) *
              </label>
              <input
                type="password"
                required
                autoFocus
                value={clearDbPin}
                onChange={(e) => setClearDbPin(e.target.value)}
                placeholder="Masukkan PIN / Password Admin saat ini"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-rose-700 focus:outline-none"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={clearDbBusy}
                onClick={() => setClearDbModalOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={clearDbBusy}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                <span>
                  {clearDbBusy
                    ? 'Menghapus...'
                    : clearDbMode === 'all_data'
                    ? 'Hapus Semua Data'
                    : 'Kosongkan Riwayat'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
