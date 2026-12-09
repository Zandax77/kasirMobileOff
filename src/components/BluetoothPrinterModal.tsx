import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bluetooth,
  BluetoothSearching,
  Check,
  ExternalLink,
  Printer,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BluetoothPrinterDevice,
  StoreSettings,
  Transaction,
} from '../types/pos';
import {
  buildEscPosReceiptBytes,
  buildEscPosTestPrintBytes,
  isAndroidBluetoothBridgeAvailable,
  printViaAndroidBluetooth,
  printViaBluetoothEscPos,
} from '../utils/format';

interface BluetoothPrinterModalProps {
  isOpen: boolean;
  settings: StoreSettings;
  transaction?: Transaction | null;
  onSaveSettings: (next: StoreSettings) => Promise<void>;
  onClose: () => void;
  onPrintComplete?: (message: string) => void;
}

export const BluetoothPrinterModal: React.FC<BluetoothPrinterModalProps> = ({
  isOpen,
  settings,
  transaction = null,
  onSaveSettings,
  onClose,
  onPrintComplete,
}) => {
  const isNativeAndroid = isAndroidBluetoothBridgeAvailable();
  const [btSupported, setBtSupported] = useState(true);
  const [btEnabled, setBtEnabled] = useState(true);
  const [hasPermission, setHasPermission] = useState(true);
  const [devices, setDevices] = useState<BluetoothPrinterDevice[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadAndroidBluetoothState = useCallback(() => {
    const bridge = window.AndroidReceiptBridge;
    if (!bridge) return;

    const supported = bridge.isBluetoothSupported
      ? bridge.isBluetoothSupported()
      : true;
    setBtSupported(supported);
    if (!supported) return;

    const perm = bridge.hasBluetoothPermissions
      ? bridge.hasBluetoothPermissions()
      : true;
    setHasPermission(perm);

    const enabled = bridge.isBluetoothEnabled
      ? bridge.isBluetoothEnabled()
      : true;
    setBtEnabled(enabled);

    if (perm && enabled && bridge.getBondedBluetoothPrinters) {
      try {
        const raw = bridge.getBondedBluetoothPrinters();
        const parsed = JSON.parse(raw) as BluetoothPrinterDevice[];
        setDevices((prev) => {
          const byAddr = new Map<string, BluetoothPrinterDevice>();
          for (const d of parsed) {
            if (d?.address) byAddr.set(d.address, d);
          }
          for (const d of prev) {
            if (d?.address && !byAddr.has(d.address)) {
              byAddr.set(d.address, d);
            }
          }
          return Array.from(byAddr.values());
        });
      } catch {
        // Ignore JSON parse fallback
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !isNativeAndroid) return;
    setStatusMsg(null);
    loadAndroidBluetoothState();

    const onPermission = (event: Event) => {
      const granted = Boolean(
        (event as CustomEvent<{ granted?: boolean }>).detail?.granted
      );
      setHasPermission(granted);
      if (granted) {
        loadAndroidBluetoothState();
      } else {
        setStatusMsg(
          'Izin Bluetooth diperlukan agar LokaKasir dapat mendeteksi printer thermal.'
        );
      }
    };

    const onStateChanged = () => {
      loadAndroidBluetoothState();
    };

    const onDeviceFound = (event: Event) => {
      const found = (event as CustomEvent<BluetoothPrinterDevice>).detail;
      if (!found?.address) return;
      setDevices((prev) => {
        const idx = prev.findIndex((d) => d.address === found.address);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], ...found };
          return copy;
        }
        return [...prev, found];
      });
    };

    const onDiscoveryDone = () => {
      setIsScanning(false);
    };

    window.addEventListener('androidBluetoothPermissionResult', onPermission);
    window.addEventListener('androidBluetoothStateChanged', onStateChanged);
    window.addEventListener('androidBluetoothDeviceFound', onDeviceFound);
    window.addEventListener('androidBluetoothDiscoveryDone', onDiscoveryDone);

    const onFocus = () => loadAndroidBluetoothState();
    window.addEventListener('focus', onFocus);

    return () => {
      window.removeEventListener(
        'androidBluetoothPermissionResult',
        onPermission
      );
      window.removeEventListener('androidBluetoothStateChanged', onStateChanged);
      window.removeEventListener('androidBluetoothDeviceFound', onDeviceFound);
      window.removeEventListener(
        'androidBluetoothDiscoveryDone',
        onDiscoveryDone
      );
      window.removeEventListener('focus', onFocus);
      window.AndroidReceiptBridge?.stopBluetoothDiscovery?.();
      setIsScanning(false);
    };
  }, [isOpen, isNativeAndroid, loadAndroidBluetoothState]);

  const sortedDevices = useMemo(() => {
    return [...devices].sort((a, b) => {
      if (a.address === settings.btPrinterAddress) return -1;
      if (b.address === settings.btPrinterAddress) return 1;
      if (a.isLikelyPrinter !== b.isLikelyPrinter) {
        return a.isLikelyPrinter ? -1 : 1;
      }
      if (a.bonded !== b.bonded) return a.bonded ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [devices, settings.btPrinterAddress]);

  if (!isOpen) return null;

  const handleStartScan = () => {
    const bridge = window.AndroidReceiptBridge;
    if (!bridge) return;
    setStatusMsg(null);
    if (!bridge.hasBluetoothPermissions?.()) {
      bridge.requestBluetoothPermissions?.();
      return;
    }
    if (!bridge.isBluetoothEnabled?.()) {
      bridge.enableBluetooth?.();
      return;
    }
    loadAndroidBluetoothState();
    const started = bridge.startBluetoothDiscovery?.() ?? false;
    setIsScanning(started);
    if (!started) {
      setStatusMsg(
        'Tidak dapat memulai pemindaian. Pastikan Bluetooth aktif dan izin lokasi/Bluetooth diberikan.'
      );
    }
  };

  const handleStopScan = () => {
    window.AndroidReceiptBridge?.stopBluetoothDiscovery?.();
    setIsScanning(false);
  };

  const handleSelectDevice = async (device: BluetoothPrinterDevice) => {
    handleStopScan();
    setStatusMsg(null);
    const updated: StoreSettings = {
      ...settings,
      btPrinterName: device.name,
      btPrinterAddress: device.address,
    };
    await onSaveSettings(updated);

    if (transaction) {
      setIsPrinting(true);
      const res = await printViaAndroidBluetooth(
        device.address,
        buildEscPosReceiptBytes(transaction, updated)
      );
      setIsPrinting(false);
      setStatusMsg(res.message);
      if (res.ok) {
        onPrintComplete?.(res.message);
        onClose();
      }
    } else {
      setStatusMsg(
        `Printer "${device.name}" disimpan sebagai printer default.`
      );
    }
  };

  const handleTestPrint = async (address?: string) => {
    const targetAddress = address || settings.btPrinterAddress;
    if (!targetAddress) return;
    setIsPrinting(true);
    setStatusMsg(null);
    const res = await printViaAndroidBluetooth(
      targetAddress,
      buildEscPosTestPrintBytes(settings)
    );
    setIsPrinting(false);
    setStatusMsg(res.message);
  };

  const handleClearSavedPrinter = async () => {
    await onSaveSettings({
      ...settings,
      btPrinterName: '',
      btPrinterAddress: '',
    });
    setStatusMsg('Printer Bluetooth default dihapus.');
  };

  const handleWebBluetoothPrint = async () => {
    if (!transaction) {
      setStatusMsg(
        'Pada browser Web, pemilihan printer BLE dilakukan langsung saat menekan tombol Printer BT pada layar struk transaksi.'
      );
      return;
    }
    setIsPrinting(true);
    setStatusMsg(null);
    const res = await printViaBluetoothEscPos(transaction, settings);
    setIsPrinting(false);
    setStatusMsg(res.message);
    if (res.ok) {
      onPrintComplete?.(res.message);
      onClose();
    }
  };

  return (
    <div className="no-print fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
      <div className="ios-glass-strong flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Bluetooth className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Deteksi Printer Bluetooth
              </h3>
              <p className="text-xs text-slate-500">
                {isNativeAndroid
                  ? 'Mode Android SPP (Thermal 58mm / 80mm)'
                  : 'Mode Browser Web Bluetooth'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              handleStopScan();
              onClose();
            }}
            aria-label="Tutup dialog printer"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Active Saved Printer Card */}
          {settings.btPrinterAddress && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
                    Printer Terpilih
                  </p>
                  <p className="truncate text-sm font-bold text-slate-900">
                    {settings.btPrinterName || 'Printer Thermal'}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-slate-600">
                    {settings.btPrinterAddress}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClearSavedPrinter}
                  aria-label="Hapus printer tersimpan"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-rose-700"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              {isNativeAndroid && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isPrinting}
                    onClick={() => handleTestPrint(settings.btPrinterAddress)}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-teal-700/20 bg-white px-3 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60"
                  >
                    <Printer className="h-4 w-4" />
                    <span>{isPrinting ? 'Mengirim...' : 'Tes Cetak Struk'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {isNativeAndroid ? (
            <>
              {!btSupported ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
                  Perangkat Android ini tidak memiliki adapter Bluetooth.
                </div>
              ) : !hasPermission ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="h-5 w-5 shrink-0 text-amber-700" />
                    <div className="text-xs text-amber-900">
                      <p className="font-bold">Izin Bluetooth Diperlukan</p>
                      <p className="mt-1 text-amber-800">
                        Izinkan akses Bluetooth (dan Lokasi pada Android 11 ke bawah) agar aplikasi bisa mendeteksi dan mencetak ke printer thermal.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      window.AndroidReceiptBridge?.requestBluetoothPermissions?.()
                    }
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white hover:bg-teal-800"
                  >
                    <span>Berikan Izin Bluetooth</span>
                  </button>
                </div>
              ) : !btEnabled ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                  <div className="text-xs text-amber-900">
                    <p className="font-bold">Bluetooth Belum Aktif</p>
                    <p className="mt-1 text-amber-800">
                      Nyalakan Bluetooth terlebih dahulu untuk melihat daftar printer yang terpasang atau memindai printer baru.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      window.AndroidReceiptBridge?.enableBluetooth?.()
                    }
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white hover:bg-teal-800"
                  >
                    <Bluetooth className="h-4 w-4" />
                    <span>Nyalakan Bluetooth</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Discovery controls */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={isScanning ? handleStopScan : handleStartScan}
                      disabled={isPrinting}
                      className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition ${
                        isScanning
                          ? 'border border-slate-300 bg-slate-100 text-slate-800'
                          : 'bg-teal-700 text-white hover:bg-teal-800'
                      }`}
                    >
                      {isScanning ? (
                        <>
                          <RefreshCw className="h-4 w-4 animate-spin" />
                          <span>Memindai... (Ketuk untuk Stop)</span>
                        </>
                      ) : (
                        <>
                          <BluetoothSearching className="h-4 w-4" />
                          <span>Pindai Printer Sekitar</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        window.AndroidReceiptBridge?.openBluetoothSettings?.()
                      }
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      title="Buka Pengaturan Bluetooth Android untuk Pairing PIN"
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>Pairing HP</span>
                    </button>
                  </div>

                  {/* Device list */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-700">
                        Perangkat Ditemukan ({sortedDevices.length})
                      </h4>
                      <button
                        type="button"
                        onClick={loadAndroidBluetoothState}
                        className="text-xs font-semibold text-teal-700 hover:underline"
                      >
                        Muat Ulang
                      </button>
                    </div>

                    {sortedDevices.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                        Belum ada perangkat Bluetooth terdeteksi. Pastikan printer menyala lalu tekan{' '}
                        <span className="font-semibold text-slate-700">
                          Pindai Printer Sekitar
                        </span>{' '}
                        atau pasangkan dulu lewat{' '}
                        <span className="font-semibold text-slate-700">
                          Pairing HP
                        </span>{' '}
                        (PIN umum: 0000 / 1234).
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {sortedDevices.map((dev) => {
                          const isSelected =
                            dev.address === settings.btPrinterAddress;
                          return (
                            <button
                              key={dev.address}
                              type="button"
                              disabled={isPrinting}
                              onClick={() => handleSelectDevice(dev)}
                              className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                                isSelected
                                  ? 'border-teal-700 bg-teal-50/50'
                                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <div
                                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                                    dev.isLikelyPrinter
                                      ? 'bg-teal-50 text-teal-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {dev.isLikelyPrinter ? (
                                    <Printer className="h-5 w-5" />
                                  ) : (
                                    <Bluetooth className="h-5 w-5" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-bold text-slate-900">
                                    {dev.name}
                                  </p>
                                  <p className="font-mono text-[11px] tabular-nums text-slate-500">
                                    {dev.address} ·{' '}
                                    {dev.bonded ? 'Terpasang' : 'Baru Ditemukan'}
                                    {dev.isLikelyPrinter ? ' · Printer' : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="shrink-0">
                                {isSelected ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-teal-700">
                                    <Check className="h-4 w-4" />
                                    {transaction ? 'Cetak' : 'Aktif'}
                                  </span>
                                ) : (
                                  <span className="text-xs font-semibold text-slate-600">
                                    {transaction ? 'Pilih & Cetak' : 'Pilih'}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-800">
                Pemindaian daftar perangkat Bluetooth SPP berjalan otomatis di aplikasi Android APK.
              </p>
              <p className="text-xs text-slate-600">
                Di browser web (Chrome Android/Desktop), Anda tetap dapat menghubungkan printer BLE langsung melalui dialog Web Bluetooth browser.
              </p>
              <button
                type="button"
                disabled={isPrinting}
                onClick={handleWebBluetoothPrint}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white hover:bg-teal-800"
              >
                <Bluetooth className="h-4 w-4" />
                <span>
                  {transaction
                    ? 'Hubungkan & Cetak (Web Bluetooth)'
                    : 'Info Koneksi Web Bluetooth'}
                </span>
              </button>
            </div>
          )}

          {statusMsg && (
            <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center text-xs font-medium text-slate-700">
              {statusMsg}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
