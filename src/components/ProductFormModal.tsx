import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  FolderPlus,
  ImagePlus,
  PackageCheck,
  QrCode,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { Category, Product } from '../types/pos';
import { compressImageFile, generateEan13Barcode } from '../utils/format';

interface ProductFormModalProps {
  isOpen: boolean;
  editingProduct: Product | null;
  categories: Category[];
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    categoryId: string;
    price: number;
    costPrice: number;
    stock: number;
    minStock: number;
    wholesaleMinQty: number;
    wholesalePrice: number;
    barcode: string;
    unit: string;
    imageData: string;
    requiresPreparation: boolean;
  }) => Promise<void>;
  onCreateCategory: (name: string) => Promise<Category>;
  onOpenBarcodeScanner: (callback: (code: string) => void) => void;
}

const UNITS = ['porsi', 'gelas', 'pcs', 'botol', 'bungkus', 'kotak'];

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  isOpen,
  editingProduct,
  categories,
  onClose,
  onSave,
  onCreateCategory,
  onOpenBarcodeScanner,
}) => {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [stock, setStock] = useState('20');
  const [minStock, setMinStock] = useState('5');
  const [wholesaleMinQty, setWholesaleMinQty] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState('porsi');
  const [imageData, setImageData] = useState('');
  const [requiresPreparation, setRequiresPreparation] = useState(true);
  const [prepTouched, setPrepTouched] = useState(false);
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingProduct) {
      setName(editingProduct.name);
      setCategoryId(editingProduct.categoryId);
      setPrice(String(editingProduct.price));
      setCostPrice(editingProduct.costPrice ? String(editingProduct.costPrice) : '');
      setStock(String(editingProduct.stock));
      setMinStock(String(editingProduct.minStock ?? 5));
      setWholesaleMinQty(
        editingProduct.wholesaleMinQty > 1
          ? String(editingProduct.wholesaleMinQty)
          : ''
      );
      setWholesalePrice(
        editingProduct.wholesalePrice > 0
          ? String(editingProduct.wholesalePrice)
          : ''
      );
      setBarcode(editingProduct.barcode || '');
      setUnit(editingProduct.unit || 'porsi');
      setImageData(editingProduct.imageData || '');
      setRequiresPreparation(editingProduct.requiresPreparation ?? true);
    } else {
      const firstCat = categories[0];
      const isPackagedCat =
        firstCat?.id === 'cat_kemasan' || /kemasan/i.test(firstCat?.name || '');
      setName('');
      setCategoryId(firstCat?.id || '');
      setPrice('');
      setCostPrice('');
      setStock('25');
      setMinStock('5');
      setWholesaleMinQty('');
      setWholesalePrice('');
      setBarcode('');
      setUnit('porsi');
      setImageData('');
      setRequiresPreparation(!isPackagedCat);
    }
    setPrepTouched(false);
    setShowNewCat(!editingProduct && categories.length === 0);
    setNewCatName('');
    setError(null);
  }, [isOpen, editingProduct, categories]);

  if (!isOpen) return null;

  const handleImagePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressImageFile(file, 512, 0.78);
      setImageData(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddCategoryInline = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    const created = await onCreateCategory(trimmed);
    setCategoryId(created.id);
    setNewCatName('');
    setShowNewCat(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numPrice = Number(price.replace(/\D/g, ''));
    const numCost = Number(costPrice.replace(/\D/g, '')) || 0;
    const numStock = Math.max(0, Number(stock.replace(/\D/g, '')) || 0);
    const numMinStock = Math.max(0, Number(minStock.replace(/\D/g, '')) || 0);
    const numWholesaleQty = Math.max(
      0,
      Number(wholesaleMinQty.replace(/\D/g, '')) || 0
    );
    const numWholesalePrice = Math.max(
      0,
      Number(wholesalePrice.replace(/\D/g, '')) || 0
    );

    if (!name.trim()) {
      setError('Nama produk wajib diisi.');
      return;
    }
    if (!categoryId) {
      setError('Pilih kategori produk terlebih dahulu.');
      return;
    }
    if (!numPrice || numPrice <= 0) {
      setError('Harga jual harus lebih dari Rp 0.');
      return;
    }
    if (numWholesaleQty > 1 && numWholesalePrice <= 0) {
      setError('Masukkan harga grosir jika minimal qty grosir diisi.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        id: editingProduct?.id,
        name: name.trim(),
        categoryId,
        price: numPrice,
        costPrice: numCost,
        stock: numStock,
        minStock: numMinStock,
        wholesaleMinQty: numWholesaleQty > 1 ? numWholesaleQty : 0,
        wholesalePrice: numWholesaleQty > 1 ? numWholesalePrice : 0,
        barcode: barcode.trim(),
        unit,
        imageData,
        requiresPreparation,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan produk.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="ios-glass-strong flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
          <h3 className="text-base font-bold text-slate-900">
            {editingProduct ? 'Edit Data Produk' : 'Tambah Produk Baru'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Product Photo Capture / Upload */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Foto Menu / Produk (Cocok untuk makanan & minuman tanpa barcode)
            </label>
            <div className="flex items-center gap-3">
              <div className="relative h-24 w-28 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                {imageData ? (
                  <>
                    <img
                      src={imageData}
                      alt={name || 'Preview produk'}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setImageData('')}
                      aria-label="Hapus foto"
                      className="absolute top-1 right-1 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/75 text-white hover:bg-slate-900"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center text-slate-400">
                    <ImagePlus className="h-6 w-6" />
                    <span className="mt-1 text-[10px]">Belum ada foto</span>
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col gap-2">
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleImagePicked}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImagePicked}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-700 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                >
                  <Camera className="h-4 w-4" />
                  <span>Foto dengan Kamera</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>Pilih dari Galeri</span>
                </button>
              </div>
            </div>
          </div>

          {/* Product Name */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Produk / Menu *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Bakso Urat Spesial / Es Jeruk"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Category + Quick Add */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Kategori Menu *
              </label>
              <button
                type="button"
                onClick={() => setShowNewCat((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>{showNewCat ? 'Batal' : 'Tambah Kategori'}</span>
              </button>
            </div>
            {showNewCat ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Nama kategori baru..."
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddCategoryInline}
                  className="min-h-[44px] rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Simpan
                </button>
              </div>
            ) : (
              <select
                value={categoryId}
                onChange={(e) => {
                  const nextCatId = e.target.value;
                  setCategoryId(nextCatId);
                  if (!editingProduct && !prepTouched) {
                    const catObj = categories.find((c) => c.id === nextCatId);
                    const isPackagedCat =
                      catObj?.id === 'cat_kemasan' ||
                      /kemasan/i.test(catObj?.name || '');
                    setRequiresPreparation(!isPackagedCat);
                  }
                }}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Preparation vs Grab-and-Go Type (Prominent) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 space-y-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-900">
                Pengaturan Proses &amp; Tombol Panggil Struk *
              </label>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Menentukan apakah pembelian produk ini memunculkan tombol Panggil pada struk dan antrean kasir.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setRequiresPreparation(true);
                  setPrepTouched(true);
                }}
                className={`flex min-h-[64px] items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                  requiresPreparation
                    ? 'border-teal-700 bg-white text-teal-950 ring-2 ring-teal-700 shadow-sm'
                    : 'border-slate-200 bg-white/60 text-slate-700 hover:bg-white'
                }`}
              >
                <UtensilsCrossed
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    requiresPreparation ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-tight">
                    Harus Diproses
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                    Makanan / minuman racikan · Struk ada tombol Panggil
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRequiresPreparation(false);
                  setPrepTouched(true);
                }}
                className={`flex min-h-[64px] items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                  !requiresPreparation
                    ? 'border-teal-700 bg-white text-teal-950 ring-2 ring-teal-700 shadow-sm'
                    : 'border-slate-200 bg-white/60 text-slate-700 hover:bg-white'
                }`}
              >
                <PackageCheck
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    !requiresPreparation ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-tight">
                    Langsung Dibawa
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                    Air botol / kemasan / retail · Struk tanpa tombol Panggil
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Price & Cost Price */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Harga Jual (Rp) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))}
                placeholder="15000"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm font-semibold text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Modal / HPP (Rp)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value.replace(/\D/g, ''))}
                placeholder="8000"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Stock, Min Stock & Unit */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Stok Tersedia
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={stock}
                onChange={(e) => setStock(e.target.value.replace(/\D/g, ''))}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Stok Min.
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value.replace(/\D/g, ''))}
                placeholder="5"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Satuan
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Wholesale Tier (Opsional) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
            <div>
              <p className="text-xs font-bold text-slate-900">
                Harga Grosir Otomatis (Opsional)
              </p>
              <p className="text-[11px] text-slate-500">
                Berlaku otomatis jika pembeli membeli minimal sejumlah qty tertentu.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Minimal Beli (Qty)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={wholesaleMinQty}
                  onChange={(e) =>
                    setWholesaleMinQty(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Contoh: 12"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Harga Grosir / Unit (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={wholesalePrice}
                  onChange={(e) =>
                    setWholesalePrice(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Contoh: 4500"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Barcode with Camera Scan & Auto-Generate */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Kode Barcode (Opsional — kosongkan untuk menu tanpa barcode)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Scan atau ketik kode barcode..."
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onOpenBarcodeScanner((code) => setBarcode(code))}
                title="Scan Barcode dengan Kamera"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <QrCode className="h-4 w-4" />
                <span>Scan</span>
              </button>
              <button
                type="button"
                onClick={() => setBarcode(generateEan13Barcode())}
                title="Buat Barcode Otomatis"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
              >
                <Sparkles className="h-4 w-4 text-teal-700" />
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 bg-white p-4 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] flex-1 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[46px] flex-[2] rounded-xl bg-teal-700 text-sm font-bold text-white hover:bg-teal-800 disabled:bg-slate-300"
          >
            {isSaving ? 'Menyimpan...' : 'Simpan Produk'}
          </button>
        </div>
      </form>
    </div>
  );
};
