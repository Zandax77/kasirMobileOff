import React, { useEffect, useMemo, useState } from 'react';
import {
  History,
  Minus,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { Product, StockPurchase } from '../types/pos';
import { getStockPurchases } from '../db/sqlite';
import { formatDateTimeID, formatRupiah } from '../utils/format';

interface StockPurchaseLine {
  product: Product;
  qty: number;
  unitCost: number;
}

interface StockPurchaseModalProps {
  isOpen: boolean;
  products: Product[];
  currentUserName: string;
  onClose: () => void;
  onConfirmPurchase: (params: {
    supplierName: string;
    note: string;
    recordAsExpense: boolean;
    items: Array<{
      productId: string;
      productName: string;
      unit: string;
      qty: number;
      unitCost: number;
    }>;
  }) => Promise<void>;
}

export const StockPurchaseModal: React.FC<StockPurchaseModalProps> = ({
  isOpen,
  products,
  currentUserName,
  onClose,
  onConfirmPurchase,
}) => {
  const [tab, setTab] = useState<'form' | 'history'>('form');
  const [supplierName, setSupplierName] = useState('');
  const [note, setNote] = useState('');
  const [recordAsExpense, setRecordAsExpense] = useState(true);
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<StockPurchaseLine[]>([]);
  const [history, setHistory] = useState<StockPurchase[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab('form');
    setSupplierName('');
    setNote('');
    setRecordAsExpense(true);
    setSearch('');
    setLines([]);
    setError(null);
    getStockPurchases(20)
      .then(setHistory)
      .catch(() => setHistory([]));
  }, [isOpen]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.barcode.toLowerCase().includes(q) ||
            (p.categoryName || '').toLowerCase().includes(q)
        )
      : [...products].sort((a, b) => a.stock - b.stock);
    return list.slice(0, 24);
  }, [products, search]);

  const totalItems = useMemo(
    () => lines.reduce((sum, l) => sum + l.qty, 0),
    [lines]
  );
  const totalCost = useMemo(
    () => lines.reduce((sum, l) => sum + l.qty * l.unitCost, 0),
    [lines]
  );

  if (!isOpen) return null;

  const addProductLine = (product: Product) => {
    setError(null);
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product.id === product.id);
      if (idx >= 0) {
        return prev.map((l, i) =>
          i === idx ? { ...l, qty: l.qty + 1 } : l
        );
      }
      return [
        ...prev,
        {
          product,
          qty: 10,
          unitCost: product.costPrice > 0 ? product.costPrice : 0,
        },
      ];
    });
  };

  const updateLineQty = (productId: string, nextQty: number) => {
    const safe = Math.max(0, Math.round(nextQty));
    setLines((prev) =>
      prev
        .map((l) => (l.product.id === productId ? { ...l, qty: safe } : l))
        .filter((l) => l.qty > 0)
    );
  };

  const updateLineCost = (productId: string, nextCost: number) => {
    const safe = Math.max(0, Math.round(nextCost));
    setLines((prev) =>
      prev.map((l) =>
        l.product.id === productId ? { ...l, unitCost: safe } : l
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      setError('Tambahkan minimal 1 produk untuk kulakan / restok.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onConfirmPurchase({
        supplierName: supplierName.trim() || 'Supplier Umum',
        note: note.trim(),
        recordAsExpense,
        items: lines.map((l) => ({
          productId: l.product.id,
          productName: l.product.name,
          unit: l.product.unit || 'pcs',
          qty: l.qty,
          unitCost: l.unitCost,
        })),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kulakan stok.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
      <div className="ios-glass-strong flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/70 bg-white/75 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-700 text-white shrink-0">
              <Truck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Stok Masuk / Kulakan Supplier
              </h2>
              <p className="text-xs text-slate-500">
                Tambah stok sekaligus perbarui HPP modal · Dicatat {currentUserName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal kulakan"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="border-b border-slate-200/60 bg-slate-50/70 px-5 py-2.5">
          <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setTab('form')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition whitespace-nowrap shrink-0 ${
                tab === 'form'
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PackagePlus className="h-3.5 w-3.5" />
              <span>Input Kulakan</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition whitespace-nowrap shrink-0 ${
                tab === 'history'
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>Riwayat PO ({history.length})</span>
            </button>
          </div>
        </div>

        {tab === 'form' ? (
          <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {error && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {error}
                </p>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Supplier / Agen
                  </label>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="Contoh: Toko Grosir Jaya / Pasar Induk"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Catatan Faktur (Opsional)
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Misal: No. Nota / Pengiriman pagi"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              {/* Product Picker */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Pilih Produk untuk Ditambah Stoknya
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama produk atau barcode..."
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/70 p-2 sm:grid-cols-2">
                  {filteredProducts.map((p) => {
                    const isLow = p.stock <= (p.minStock ?? 5);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addProductLine(p)}
                        className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left transition hover:border-teal-600 hover:bg-teal-50/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {p.name}
                          </p>
                          <p
                            className={`font-mono text-[11px] tabular-nums ${
                              isLow ? 'font-semibold text-amber-700' : 'text-slate-500'
                            }`}
                          >
                            Stok: {p.stock} {p.unit}
                            {isLow ? ' · Menipis' : ''}
                          </p>
                        </div>
                        <Plus className="h-4 w-4 shrink-0 text-teal-700" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Lines */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800">
                    Daftar Barang Masuk ({lines.length} produk)
                  </h3>
                  {lines.length > 0 && (
                    <span className="font-mono text-xs font-bold tabular-nums text-teal-800">
                      {totalItems} unit · Total {formatRupiah(totalCost)}
                    </span>
                  )}
                </div>

                {lines.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                    Ketuk salah satu produk di atas untuk memasukkan stok masuk.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                    {lines.map((line) => (
                      <div
                        key={line.product.id}
                        className="flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {line.product.name}
                          </p>
                          <p className="font-mono text-[11px] tabular-nums text-slate-500">
                            Stok saat ini: {line.product.stock} →{' '}
                            {line.product.stock + line.qty} {line.product.unit}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateLineQty(line.product.id, line.qty - 1)
                              }
                              aria-label="Kurangi jumlah"
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={line.qty}
                              onChange={(e) =>
                                updateLineQty(
                                  line.product.id,
                                  Number(e.target.value) || 0
                                )
                              }
                              aria-label={`Jumlah kulakan ${line.product.name}`}
                              className="h-10 w-16 rounded-xl border border-slate-200 px-2 text-center font-mono text-xs font-bold tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateLineQty(line.product.id, line.qty + 1)
                              }
                              aria-label="Tambah jumlah"
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-500">HPP:</span>
                            <input
                              type="number"
                              min="0"
                              value={line.unitCost}
                              onChange={(e) =>
                                updateLineCost(
                                  line.product.id,
                                  Number(e.target.value) || 0
                                )
                              }
                              aria-label={`Harga modal per unit ${line.product.name}`}
                              className="h-10 w-24 rounded-xl border border-slate-200 px-2.5 text-right font-mono text-xs font-bold tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => updateLineQty(line.product.id, 0)}
                            aria-label={`Hapus ${line.product.name}`}
                            className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                <input
                  type="checkbox"
                  checked={recordAsExpense}
                  onChange={(e) => setRecordAsExpense(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span className="text-xs font-medium text-slate-700">
                  Catat total kulakan ({formatRupiah(totalCost)}) sebagai pengeluaran toko
                </span>
              </label>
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
                disabled={isSaving || lines.length === 0}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Truck className="h-4 w-4" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Stok Masuk'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto p-5">
            {history.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
                <Truck className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-600">
                  Belum ada riwayat pembelian stok / kulakan supplier.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                {history.map((po) => (
                  <div key={po.id} className="space-y-1.5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {po.purchaseNumber}
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-xs font-semibold text-slate-800">
                          {po.supplierName}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold tabular-nums text-teal-800">
                        {formatRupiah(po.totalCost)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {formatDateTimeID(po.createdAt)} · {po.totalItems} unit
                      {po.recordedBy ? ` · Oleh ${po.recordedBy}` : ''}
                      {po.note ? ` · ${po.note}` : ''}
                    </p>
                    <p className="text-xs text-slate-600">
                      {po.items
                        .map((i) => `${i.productName} (+${i.qty} ${i.unit})`)
                        .join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
