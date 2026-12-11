import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Minus,
  Package,
  Plus,
  QrCode,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { CartItem, Category, Product } from '../types/pos';
import { formatRupiah } from '../utils/format';
import { ProductThumbnail } from './ProductThumbnail';

interface OwnerWithdrawalModalProps {
  isOpen: boolean;
  products: Product[];
  categories: Category[];
  defaultTakenBy?: string;
  initialItems?: CartItem[];
  onClose: () => void;
  onOpenBarcodeScanner?: (onDetected: (code: string) => void) => void;
  onConfirmWithdrawal: (params: {
    items: CartItem[];
    takenBy: string;
    note: string;
  }) => Promise<void>;
}

const NOTE_PRESETS = [
  'Keperluan rumah',
  'Konsumsi pribadi',
  'Keperluan keluarga',
  'Sampel / relasi',
];

export const OwnerWithdrawalModal: React.FC<OwnerWithdrawalModalProps> = ({
  isOpen,
  products,
  categories,
  defaultTakenBy = 'Pemilik Toko',
  initialItems = [],
  onClose,
  onOpenBarcodeScanner,
  onConfirmWithdrawal,
}) => {
  const [selectedItems, setSelectedItems] = useState<CartItem[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [takenBy, setTakenBy] = useState(defaultTakenBy);
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedItems(
      initialItems.filter((it) => it.qty > 0 && it.product.stock > 0)
    );
    setSearch('');
    setSelectedCategory('all');
    setTakenBy(defaultTakenBy.trim() || 'Pemilik Toko');
    setNote('');
    setErrorMsg(null);
    setIsSubmitting(false);
  }, [isOpen, initialItems, defaultTakenBy]);

  const selectedQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of selectedItems) {
      map.set(item.product.id, item.qty);
    }
    return map;
  }, [selectedItems]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.isActive) return false;
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.categoryName || '').toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, search]);

  const totalUnits = useMemo(
    () => selectedItems.reduce((sum, it) => sum + it.qty, 0),
    [selectedItems]
  );

  const totalCost = useMemo(
    () =>
      selectedItems.reduce(
        (sum, it) => sum + it.product.costPrice * it.qty,
        0
      ),
    [selectedItems]
  );

  const totalRetail = useMemo(
    () =>
      selectedItems.reduce((sum, it) => sum + it.product.price * it.qty, 0),
    [selectedItems]
  );

  if (!isOpen) return null;

  const handleAddProduct = (product: Product) => {
    setErrorMsg(null);
    if (product.stock <= 0) {
      setErrorMsg(`Stok ${product.name} sedang kosong.`);
      return;
    }
    setSelectedItems((prev) => {
      const existing = prev.find((it) => it.product.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) {
          setErrorMsg(
            `Stok ${product.name} hanya tersisa ${product.stock} ${product.unit}.`
          );
          return prev;
        }
        return prev.map((it) =>
          it.product.id === product.id ? { ...it, qty: it.qty + 1 } : it
        );
      }
      return [...prev, { product, qty: 1 }];
    });
  };

  const handleChangeQty = (productId: string, delta: number) => {
    setErrorMsg(null);
    setSelectedItems((prev) =>
      prev
        .map((it) => {
          if (it.product.id !== productId) return it;
          const nextQty = it.qty + delta;
          if (nextQty <= 0) return null;
          if (nextQty > it.product.stock) {
            setErrorMsg(
              `Maksimal stok tersedia untuk ${it.product.name} adalah ${it.product.stock}.`
            );
            return it;
          }
          return { ...it, qty: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const handleScanProduct = () => {
    if (!onOpenBarcodeScanner) return;
    onOpenBarcodeScanner((code) => {
      const clean = code.trim().toLowerCase();
      const match = products.find(
        (p) => p.isActive && p.barcode.trim().toLowerCase() === clean
      );
      if (match) {
        handleAddProduct(match);
      } else {
        setErrorMsg(`Produk dengan barcode "${code.trim()}" tidak ditemukan.`);
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (selectedItems.length === 0) {
      setErrorMsg('Pilih minimal 1 produk yang akan diambil.');
      return;
    }
    if (!takenBy.trim()) {
      setErrorMsg('Nama pengambil (pemilik / keluarga) wajib diisi.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onConfirmWithdrawal({
        items: selectedItems,
        takenBy: takenBy.trim(),
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mencatat pengambilan pribadi.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-[55] flex items-end justify-center bg-slate-950/55 backdrop-blur-md sm:items-center sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="ios-glass-strong flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-white shrink-0">
              <UserCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Ambil Produk untuk Keperluan Pribadi Pemilik
              </h2>
              <p className="text-xs text-slate-500">
                Stok berkurang otomatis sebagai prive barang, tidak masuk omzet penjualan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengambilan pribadi"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-white/70 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Product Picker */}
            <div className="space-y-3 lg:col-span-7">
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama produk atau barcode..."
                    className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-white pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                {onOpenBarcodeScanner && (
                  <button
                    type="button"
                    onClick={handleScanProduct}
                    aria-label="Scan barcode produk"
                    className="ios-glass-dark inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-white whitespace-nowrap shrink-0"
                  >
                    <QrCode className="h-4 w-4 text-teal-400" />
                    <span>Scan</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-bold transition whitespace-nowrap shrink-0 ${
                    selectedCategory === 'all'
                      ? 'bg-teal-700 text-white'
                      : 'border border-slate-200 bg-white/80 text-slate-700 hover:bg-white'
                  }`}
                >
                  Semua
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[38px] rounded-xl px-3 text-xs font-bold transition whitespace-nowrap shrink-0 ${
                      selectedCategory === cat.id
                        ? 'bg-teal-700 text-white'
                        : 'border border-slate-200 bg-white/80 text-slate-700 hover:bg-white'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>

              <div className="max-h-[260px] divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200/80 bg-white/85 lg:max-h-[340px]">
                {filteredProducts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Produk tidak ditemukan.
                  </div>
                ) : (
                  filteredProducts.map((product) => {
                    const pickedQty = selectedQtyMap.get(product.id) || 0;
                    const outOfStock = product.stock <= 0;
                    return (
                      <button
                        key={product.id}
                        type="button"
                        disabled={outOfStock}
                        onClick={() => handleAddProduct(product)}
                        className={`flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition ${
                          outOfStock
                            ? 'cursor-not-allowed opacity-50'
                            : 'hover:bg-teal-50/60'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                            <ProductThumbnail
                              src={product.imageData}
                              alt={product.name}
                              hasBarcode={Boolean(product.barcode)}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {product.name}
                            </p>
                            <p className="font-mono text-[11px] tabular-nums text-slate-500">
                              Stok: {product.stock} {product.unit} · Modal{' '}
                              {formatRupiah(product.costPrice)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {pickedQty > 0 ? (
                            <span className="font-mono text-xs font-bold tabular-nums text-teal-700">
                              {pickedQty} dipilih
                            </span>
                          ) : (
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                              <Plus className="h-4 w-4" />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Selected Items + Metadata */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800">
                    Daftar Barang Diambil ({totalUnits})
                  </h3>
                  {selectedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedItems([])}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Kosongkan</span>
                    </button>
                  )}
                </div>

                {selectedItems.length === 0 ? (
                  <div className="py-6 text-center">
                    <Package className="mx-auto h-6 w-6 text-slate-300" />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Ketuk produk di sebelah untuk menambahkan ke daftar.
                    </p>
                  </div>
                ) : (
                  <div className="max-h-[180px] divide-y divide-slate-100 overflow-y-auto">
                    {selectedItems.map((it) => (
                      <div
                        key={it.product.id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {it.product.name}
                          </p>
                          <p className="font-mono text-[11px] tabular-nums text-slate-500">
                            Modal {formatRupiah(it.product.costPrice * it.qty)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleChangeQty(it.product.id, -1)}
                            aria-label={`Kurangi ${it.product.name}`}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center font-mono text-xs font-bold tabular-nums text-slate-900">
                            {it.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleChangeQty(it.product.id, 1)}
                            aria-label={`Tambah ${it.product.name}`}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Diambil Oleh <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={takenBy}
                    onChange={(e) => setTakenBy(e.target.value)}
                    placeholder="Contoh: Pemilik Toko, Ibu, Pak Budi"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Keperluan / Catatan
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: Keperluan rumah, konsumsi pribadi..."
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {NOTE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setNote(preset)}
                        className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-semibold transition whitespace-nowrap ${
                          note === preset
                            ? 'bg-teal-700 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Total Nilai Modal (HPP)</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    {formatRupiah(totalCost)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Estimasi Nilai Jual</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-700">
                    {formatRupiah(totalRetail)}
                  </span>
                </div>
              </div>

              {errorMsg && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {errorMsg}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="border-t border-slate-200/70 bg-white/80 px-5 py-4">
          <button
            type="submit"
            disabled={selectedItems.length === 0 || !takenBy.trim() || isSubmitting}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>
              {isSubmitting
                ? 'Menyimpan...'
                : `Catat Pengambilan Pribadi (${totalUnits} item)`}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
