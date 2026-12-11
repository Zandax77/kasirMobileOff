import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import type { Transaction } from '../types/pos';
import { formatRupiah } from '../utils/format';

interface PartialReturnModalProps {
  transaction: Transaction | null;
  recordedBy: string;
  onClose: () => void;
  onConfirmReturn: (params: {
    transactionId: string;
    items: Array<{ transactionItemId: string; qty: number }>;
    reason: string;
    refundMethod: 'tunai' | 'potong_piutang';
    recordedBy: string;
  }) => Promise<void>;
}

export const PartialReturnModal: React.FC<PartialReturnModalProps> = ({
  transaction,
  recordedBy,
  onClose,
  onConfirmReturn,
}) => {
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('Barang cacat / tukar pelanggan');
  const [refundMethod, setRefundMethod] = useState<'tunai' | 'potong_piutang'>('tunai');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!transaction) return;
    setReturnQtyMap({});
    setReason('Barang cacat / tukar pelanggan');
    setRefundMethod(
      transaction.paymentStatus === 'unpaid' ? 'potong_piutang' : 'tunai'
    );
    setIsSaving(false);
    setError(null);
  }, [transaction]);

  const returnableItems = useMemo(() => {
    if (!transaction) return [];
    return transaction.items.filter(
      (it) => Math.max(0, it.qty - (it.returnedQty || 0)) > 0
    );
  }, [transaction]);

  const totalRefund = useMemo(() => {
    if (!transaction) return 0;
    let sum = 0;
    for (const item of returnableItems) {
      const qty = returnQtyMap[item.id] || 0;
      if (qty <= 0) continue;
      const returnable = Math.max(0, item.qty - (item.returnedQty || 0));
      const unitNet =
        item.qty > 0 ? Math.round(item.subtotal / item.qty) : item.price;
      const sub =
        qty === returnable && (item.returnedQty || 0) === 0
          ? item.subtotal
          : unitNet * qty;
      sum += sub;
    }
    return Math.min(transaction.total, Math.max(0, sum));
  }, [returnQtyMap, returnableItems, transaction]);

  if (!transaction) return null;

  const updateItemQty = (itemId: string, maxQty: number, next: number) => {
    const safe = Math.max(0, Math.min(maxQty, Math.round(next)));
    setError(null);
    setReturnQtyMap((prev) => ({ ...prev, [itemId]: safe }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const selected = returnableItems
      .map((it) => ({
        transactionItemId: it.id,
        qty: returnQtyMap[it.id] || 0,
      }))
      .filter((x) => x.qty > 0);

    if (selected.length === 0 || totalRefund <= 0) {
      setError('Pilih minimal 1 item dan jumlah yang ingin diretur.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await onConfirmReturn({
        transactionId: transaction.id,
        items: selected,
        reason: reason.trim() || 'Retur pelanggan',
        refundMethod,
        recordedBy,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memproses retur sebagian.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
      <div className="ios-glass-strong flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/70 bg-white/75 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-600 text-white shrink-0">
              <RotateCcw className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Retur Sebagian Item · {transaction.receiptNumber}
              </h2>
              <p className="text-xs text-slate-500">
                Stok barang dikembalikan & nilai struk disesuaikan otomatis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal retur"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                {error}
              </p>
            )}

            {returnableItems.length === 0 ? (
              <p className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
                Semua item pada transaksi ini sudah diretur sebelumnya.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                {returnableItems.map((item) => {
                  const maxReturnable = Math.max(0, item.qty - (item.returnedQty || 0));
                  const chosenQty = returnQtyMap[item.id] || 0;
                  const unitNet =
                    item.qty > 0 ? Math.round(item.subtotal / item.qty) : item.price;

                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {item.productName}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-slate-500">
                          Bisa diretur: {maxReturnable} · {formatRupiah(unitNet)}/item
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            updateItemQty(item.id, maxReturnable, chosenQty - 1)
                          }
                          disabled={chosenQty <= 0}
                          aria-label={`Kurangi retur ${item.productName}`}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[28px] text-center font-mono text-xs font-bold tabular-nums text-slate-900">
                          {chosenQty}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateItemQty(item.id, maxReturnable, chosenQty + 1)
                          }
                          disabled={chosenQty >= maxReturnable}
                          aria-label={`Tambah retur ${item.productName}`}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Metode Pengembalian Dana
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRefundMethod('tunai')}
                  className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold transition whitespace-nowrap ${
                    refundMethod === 'tunai'
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Refund Tunai (Laci)
                </button>
                <button
                  type="button"
                  disabled={transaction.paymentStatus !== 'unpaid'}
                  onClick={() => setRefundMethod('potong_piutang')}
                  className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold transition whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45 ${
                    refundMethod === 'potong_piutang'
                      ? 'border-amber-600 bg-amber-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Potong Sisa Hutang
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Alasan Retur
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Alasan pengembalian barang..."
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3">
              <span className="text-xs font-bold text-amber-900">
                Total Nilai Retur
              </span>
              <span className="font-mono text-base font-bold tabular-nums text-amber-900">
                {formatRupiah(totalRefund)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/70 bg-white/85 px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving || totalRefund <= 0}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-600 px-5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{isSaving ? 'Memproses...' : 'Simpan Retur'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
