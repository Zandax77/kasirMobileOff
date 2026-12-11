import React, { useState } from 'react';
import {
  BellRing,
  Bluetooth,
  CalendarClock,
  Check,
  Copy,
  Download,
  MessageCircle,
  Printer,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import type { StoreSettings, Transaction } from '../types/pos';
import {
  blobToBase64,
  buildDebtReminderText,
  buildReceiptPlainText,
  buildReceiptPrintHtml,
  buildWhatsAppDebtReminderUrl,
  formatDateTimeID,
  formatRupiah,
  formatShortDateID,
  generateReceiptImageBlob,
  getPaymentMethodLabel,
  isAndroidBluetoothBridgeAvailable,
  printViaBluetoothEscPos,
} from '../utils/format';
import { encodeCode128B } from '../utils/barcode';
import { BluetoothPrinterModal } from './BluetoothPrinterModal';

interface ReceiptModalProps {
  transaction: Transaction | null;
  settings: StoreSettings;
  isAdmin?: boolean;
  onSaveSettings: (next: StoreSettings) => Promise<void>;
  onCallOrderReady?: (tx: Transaction) => void;
  onRequestSettleDebt?: (tx: Transaction) => void;
  onRequestPartialReturn?: (tx: Transaction) => void;
  onClose: () => void;
}

function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  transaction,
  settings,
  isAdmin = false,
  onSaveSettings,
  onCallOrderReady,
  onRequestSettleDebt,
  onRequestPartialReturn,
  onClose,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [btModalOpen, setBtModalOpen] = useState(false);

  if (!transaction) return null;

  const isNativeAndroidBt = isAndroidBluetoothBridgeAvailable();
  const receiptBarcode = encodeCode128B(transaction.receiptNumber);
  const isUnpaid = transaction.paymentStatus === 'unpaid';
  const remainingDebt = Math.max(0, transaction.total - transaction.paidAmount);
  const waDebtUrl = isUnpaid
    ? buildWhatsAppDebtReminderUrl(transaction, settings.storeName)
    : null;
  const hasReturnableItems =
    transaction.status === 'completed' &&
    transaction.items.some((i) => Math.max(0, i.qty - (i.returnedQty || 0)) > 0);

  const handlePrint = () => {
    setFeedback(null);
    const bridge = window.AndroidReceiptBridge;
    if (bridge?.printHtml) {
      const html = buildReceiptPrintHtml(transaction, settings);
      bridge.printHtml(html, `Struk-${transaction.receiptNumber}`);
      setFeedback('Dialog cetak Android dibuka.');
      return;
    }
    window.print();
  };

  const handleBluetoothPrint = async () => {
    setFeedback(null);
    if (isNativeAndroidBt && !settings.btPrinterAddress) {
      setBtModalOpen(true);
      return;
    }
    setIsBusy(true);
    const res = await printViaBluetoothEscPos(transaction, settings);
    setFeedback(res.message);
    setIsBusy(false);
  };

  const handleSavePng = async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      const blob = await generateReceiptImageBlob(transaction, settings);
      if (!blob) {
        setFeedback('Gagal membuat gambar struk.');
        return;
      }

      const fileName = `Struk-${transaction.receiptNumber}.png`;
      const bridge = window.AndroidReceiptBridge;
      if (bridge?.savePngBase64) {
        const base64 = await blobToBase64(blob);
        const ok = bridge.savePngBase64(fileName, base64);
        setFeedback(
          ok
            ? `Struk tersimpan di folder Download (${fileName}).`
            : 'Gagal menyimpan gambar struk ke penyimpanan perangkat.'
        );
        return;
      }

      triggerBrowserDownload(blob, fileName);
      setFeedback(`Gambar struk ${fileName} berhasil diunduh.`);
    } catch {
      setFeedback('Gagal menyimpan gambar struk.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleShareReceipt = async () => {
    setIsBusy(true);
    setFeedback(null);
    const fileName = `Struk-${transaction.receiptNumber}.png`;
    const shareTitle = `Struk ${transaction.receiptNumber}`;
    const plainText = buildReceiptPlainText(transaction, settings);

    try {
      const blob = await generateReceiptImageBlob(transaction, settings);
      const bridge = window.AndroidReceiptBridge;

      if (blob && bridge?.sharePngBase64) {
        const base64 = await blobToBase64(blob);
        const ok = bridge.sharePngBase64(
          fileName,
          base64,
          shareTitle,
          plainText
        );
        if (ok) {
          setFeedback('Menu berbagi dibuka.');
          return;
        }
      }

      if (blob && typeof navigator.share === 'function') {
        const file = new File([blob], fileName, { type: 'image/png' });
        const canShareFile =
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [file] });

        if (canShareFile) {
          await navigator.share({
            title: shareTitle,
            text: `Struk pembelian dari ${settings.storeName}`,
            files: [file],
          });
          setFeedback('Struk gambar berhasil dibagikan.');
          return;
        }

        await navigator.share({
          title: shareTitle,
          text: plainText,
        });
        setFeedback('Struk teks berhasil dibagikan.');
        return;
      }

      // Fallback for desktop / iframe environments without navigator.share
      let copied = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(plainText);
          copied = true;
        } catch {
          copied = false;
        }
      }
      if (blob) {
        triggerBrowserDownload(blob, fileName);
      }
      setFeedback(
        copied
          ? 'Teks struk disalin ke clipboard & gambar PNG diunduh.'
          : 'Gambar PNG struk diunduh agar siap dibagikan.'
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setFeedback('Berbagi struk dibatalkan.');
      } else {
        // Fallback if Web Share throws NotAllowedError in embedded iframes
        try {
          await navigator.clipboard?.writeText(plainText);
          setFeedback('Teks struk disalin ke clipboard untuk ditempel ke WhatsApp.');
        } catch {
          setFeedback('Browser membatasi fitur Share langsung. Gunakan tombol Simpan PNG atau Salin Teks.');
        }
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyText = async () => {
    setFeedback(null);
    const plainText = buildReceiptPlainText(transaction, settings);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(plainText);
        setFeedback('Teks struk disalin. Siap ditempel ke WhatsApp pelanggan.');
        return;
      }
      const bridge = window.AndroidReceiptBridge;
      if (bridge?.shareText) {
        bridge.shareText(`Struk ${transaction.receiptNumber}`, plainText);
        return;
      }
      setFeedback('Clipboard tidak tersedia pada browser ini.');
    } catch {
      setFeedback('Gagal menyalin teks struk.');
    }
  };

  return (
    <div className="print-modal-root fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
      <div className="print-modal-card ios-glass-strong flex max-h-[94vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        {/* Modal Header (hidden on print) */}
        <div className="no-print flex items-center justify-between border-b border-slate-200/60 bg-white/60 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Check className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Struk Pelanggan · {transaction.receiptNumber}
              </h3>
              <p className="text-xs text-slate-500">
                {transaction.status === 'void'
                  ? 'Transaksi Dibatalkan'
                  : isUnpaid
                  ? `Terhutang · Tempo ${
                      transaction.dueDate
                        ? formatShortDateID(transaction.dueDate)
                        : '-'
                    }`
                  : transaction.requiresCall
                  ? 'Perlu diproses · Tersimpan di SQLite'
                  : 'Langsung dibawa · Tersimpan di SQLite'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup struk"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Thermal Receipt Preview */}
        <div className="print-modal-scroll overflow-y-auto p-4 sm:p-5">
          <div className="print-only-receipt mx-auto max-w-[320px] rounded-2xl border border-slate-200 bg-white p-5 font-mono text-xs text-slate-900 shadow-sm">
            <div className="text-center">
              <p className="font-sans text-base font-bold text-slate-900">
                {settings.storeName}
              </p>
              {settings.storeAddress && (
                <p className="mt-0.5 font-sans text-[11px] text-slate-600">
                  {settings.storeAddress}
                </p>
              )}
              {settings.storePhone && (
                <p className="font-sans text-[11px] text-slate-600">
                  Telp: {settings.storePhone}
                </p>
              )}
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>No. Struk</span>
                <span className="font-semibold">{transaction.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Waktu</span>
                <span>{formatDateTimeID(transaction.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Kasir</span>
                <span>{transaction.cashierName || settings.cashierName || 'Kasir'}</span>
              </div>
              {transaction.customerName && (
                <div className="flex justify-between">
                  <span>Pelanggan</span>
                  <span>{transaction.customerName}</span>
                </div>
              )}
              {isUnpaid && (
                <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 font-sans text-[11px] text-amber-900">
                  <p className="font-bold">STATUS: TERHUTANG (DITUNDA)</p>
                  {transaction.dueDate && (
                    <p className="mt-0.5">
                      Jatuh Tempo:{' '}
                      <span className="font-bold">
                        {formatShortDateID(transaction.dueDate)}
                      </span>
                    </p>
                  )}
                </div>
              )}
              {!isUnpaid && transaction.paymentMethod === 'hutang' && (
                <div className="flex justify-between font-semibold text-teal-800">
                  <span>Status Bayar</span>
                  <span>LUNAS (Eks Tempo)</span>
                </div>
              )}
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-2">
              {transaction.items.map((item) => (
                <div key={item.id}>
                  <p className="font-sans text-xs font-semibold text-slate-900">
                    {item.productName}
                    {item.isWholesale && (
                      <span className="ml-1 font-normal text-[10px] text-teal-700">
                        (Grosir)
                      </span>
                    )}
                  </p>
                  <div className="flex justify-between text-[11px] text-slate-600">
                    <span>
                      {item.qty} x {formatRupiah(item.price)}
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </div>
                  {item.itemDiscount > 0 && (
                    <div className="flex justify-between text-[10px] text-rose-700">
                      <span>Diskon item</span>
                      <span>-{formatRupiah(item.itemDiscount)}</span>
                    </div>
                  )}
                  {(item.returnedQty || 0) > 0 && (
                    <p className="text-[10px] font-semibold text-amber-700">
                      Retur: {item.returnedQty} item
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatRupiah(transaction.subtotal)}</span>
              </div>
              {transaction.discount > 0 && (
                <div className="flex justify-between text-rose-700">
                  <span>Diskon</span>
                  <span className="tabular-nums">-{formatRupiah(transaction.discount)}</span>
                </div>
              )}
              {transaction.serviceChargeAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Biaya Layanan</span>
                  <span className="tabular-nums">
                    {formatRupiah(transaction.serviceChargeAmount)}
                  </span>
                </div>
              )}
              {transaction.taxAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Pajak / PB1</span>
                  <span className="tabular-nums">{formatRupiah(transaction.taxAmount)}</span>
                </div>
              )}
              {transaction.returnedAmount > 0 && (
                <div className="flex justify-between text-amber-700">
                  <span>Retur Item</span>
                  <span className="tabular-nums">
                    -{formatRupiah(transaction.returnedAmount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-sm font-bold text-slate-900">
                <span>TOTAL</span>
                <span className="tabular-nums">{formatRupiah(transaction.total)}</span>
              </div>
              {transaction.paymentMethod === 'hutang' || isUnpaid ? (
                <>
                  <div className="flex justify-between pt-1 text-[11px] text-slate-600">
                    <span>Sudah Dibayar / DP</span>
                    <span>{formatRupiah(transaction.paidAmount)}</span>
                  </div>
                  {isUnpaid ? (
                    <div className="flex justify-between text-[11px] font-bold text-amber-800">
                      <span>Sisa Terhutang</span>
                      <span>{formatRupiah(remainingDebt)}</span>
                    </div>
                  ) : (
                    <div className="flex justify-between text-[11px] font-semibold text-teal-800">
                      <span>Status Pembayaran</span>
                      <span>LUNAS</span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex justify-between pt-1 text-[11px] text-slate-600">
                    <span>
                      Bayar ({getPaymentMethodLabel(transaction.paymentMethod)})
                    </span>
                    <span>{formatRupiah(transaction.paidAmount)}</span>
                  </div>
                  {transaction.paymentMethod === 'tunai' && (
                    <div className="flex justify-between text-[11px] font-semibold text-teal-800">
                      <span>Kembali</span>
                      <span>{formatRupiah(transaction.changeAmount)}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {transaction.note && (
              <p className="mt-2 rounded-lg bg-slate-50 p-2 font-sans text-[11px] text-slate-600">
                Catatan: {transaction.note}
              </p>
            )}

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="my-2 flex flex-col items-center bg-white px-2 py-1 text-center">
              <svg
                viewBox={`0 0 ${receiptBarcode.totalModules} 44`}
                className="h-11 w-full max-w-[240px] bg-white"
                preserveAspectRatio="none"
                shapeRendering="crispEdges"
                role="img"
                aria-label={`Barcode struk ${receiptBarcode.value}`}
              >
                {receiptBarcode.bars.map((bar, idx) => (
                  <rect
                    key={idx}
                    x={bar.x}
                    y={0}
                    width={bar.width}
                    height={44}
                    fill="#0F172A"
                  />
                ))}
              </svg>
              <p className="mt-1 font-mono text-[11px] font-bold tracking-wider text-slate-900">
                {receiptBarcode.value}
              </p>
              <p className="font-sans text-[10px] text-slate-500">
                Scan barcode untuk lacak struk
              </p>
            </div>

            <div className="mt-2 text-center font-sans text-[11px] text-slate-500">
              {settings.receiptFooter && <p>{settings.receiptFooter}</p>}
              <p className="mt-1 font-medium text-slate-700">
                Terima kasih telah berbelanja!
              </p>
            </div>
          </div>

          {feedback && (
            <p className="no-print mt-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-center text-xs font-medium text-slate-700">
              {feedback}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="no-print border-t border-slate-200 bg-white p-4 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              disabled={isBusy}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak Struk</span>
            </button>
            <button
              type="button"
              onClick={handleBluetoothPrint}
              disabled={isBusy}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Bluetooth className="h-4 w-4 text-teal-700" />
              <span>{isBusy ? 'Mencetak...' : 'Printer BT'}</span>
            </button>
          </div>
          {isNativeAndroidBt && (
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
              <span className="truncate">
                Printer BT:{' '}
                <strong className="text-slate-800">
                  {settings.btPrinterName || 'Belum dipilih'}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setBtModalOpen(true)}
                className="shrink-0 font-bold text-teal-700 hover:underline"
              >
                {settings.btPrinterAddress ? 'Ganti Printer' : 'Deteksi Printer'}
              </button>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleShareReceipt}
              disabled={isBusy}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Share2 className="h-4 w-4 shrink-0" />
              <span>Bagikan</span>
            </button>
            <button
              type="button"
              onClick={handleSavePng}
              disabled={isBusy}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>Simpan PNG</span>
            </button>
            <button
              type="button"
              onClick={handleCopyText}
              disabled={isBusy}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Copy className="h-4 w-4 shrink-0" />
              <span>Salin Teks</span>
            </button>
          </div>
          {transaction.status !== 'void' && isUnpaid && (
            <div className="flex flex-col gap-2 sm:flex-row">
              {onRequestSettleDebt && (
                <button
                  type="button"
                  onClick={() => onRequestSettleDebt(transaction)}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-xs font-bold text-white hover:bg-amber-700 whitespace-nowrap"
                >
                  <CalendarClock className="h-4 w-4 shrink-0" />
                  <span>Lunasi ({formatRupiah(remainingDebt)})</span>
                </button>
              )}
              {waDebtUrl ? (
                <a
                  href={waDebtUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>Tagih WA</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const text = buildDebtReminderText(transaction, settings.storeName);
                    try {
                      await navigator.clipboard?.writeText(text);
                      setFeedback('Pesan pengingat hutang disalin untuk WhatsApp.');
                    } catch {
                      setFeedback('Gagal menyalin pesan tagihan.');
                    }
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>Salin Tagih WA</span>
                </button>
              )}
            </div>
          )}
          {isAdmin && hasReturnableItems && onRequestPartialReturn && (
            <button
              type="button"
              onClick={() => onRequestPartialReturn(transaction)}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 text-xs font-bold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4 text-amber-700" />
              <span>Retur Sebagian Item</span>
            </button>
          )}
          {transaction.status !== 'void' &&
            transaction.requiresCall &&
            onCallOrderReady && (
              <button
                type="button"
                onClick={() => {
                  onCallOrderReady(transaction);
                  setFeedback(
                    transaction.customerName
                      ? `Memanggil ${transaction.customerName} (${transaction.receiptNumber}) via suara.`
                      : `Memanggil pesanan ${transaction.receiptNumber} via suara.`
                  );
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 text-xs font-bold text-teal-800 hover:bg-teal-100 whitespace-nowrap"
              >
                <BellRing className="h-4 w-4 text-teal-700" />
                <span>
                  {transaction.orderReadyAt
                    ? 'Panggil Lagi Pesanan Siap (Suara)'
                    : 'Panggil Pesanan Siap (Suara)'}
                </span>
              </button>
            )}
        </div>
      </div>

      <BluetoothPrinterModal
        isOpen={btModalOpen}
        settings={settings}
        transaction={transaction}
        onSaveSettings={onSaveSettings}
        onPrintComplete={(msg) => setFeedback(msg)}
        onClose={() => setBtModalOpen(false)}
      />
    </div>
  );
};
