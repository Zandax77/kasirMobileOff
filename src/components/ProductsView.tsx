import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  FileSpreadsheet,
  FolderCog,
  Minus,
  Package,
  PackageCheck,
  Plus,
  QrCode,
  Search,
  Trash2,
  Truck,
  UserCheck,
  UtensilsCrossed,
} from 'lucide-react';
import type { Category, Product } from '../types/pos';
import { formatRupiah } from '../utils/format';
import { ProductThumbnail } from './ProductThumbnail';

interface ProductsViewProps {
  products: Product[];
  categories: Category[];
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => Promise<void>;
  onAdjustStock: (productId: string, delta: number) => Promise<void>;
  onTogglePreparation: (
    productId: string,
    requiresPreparation: boolean
  ) => Promise<void>;
  onCreateCategory: (name: string) => Promise<Category>;
  onUpdateCategory: (id: string, name: string) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onOpenScannerLookup: () => void;
  onOpenOwnerWithdrawal?: (initialProduct?: Product) => void;
  onOpenStockPurchase?: () => void;
  onOpenCsvModal?: () => void;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  categories,
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  onAdjustStock,
  onTogglePreparation,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onOpenScannerLookup,
  onOpenOwnerWithdrawal,
  onOpenStockPurchase,
  onOpenCsvModal,
}) => {
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [filterPrep, setFilterPrep] = useState<'all' | 'prep' | 'direct' | 'low'>('all');
  const [showCatManager, setShowCatManager] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const prepCount = useMemo(
    () => products.filter((p) => p.requiresPreparation).length,
    [products]
  );
  const directCount = products.length - prepCount;
  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock <= (p.minStock ?? 5)).length,
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filterCat !== 'all' && p.categoryId !== filterCat) return false;
      if (filterPrep === 'prep' && !p.requiresPreparation) return false;
      if (filterPrep === 'direct' && p.requiresPreparation) return false;
      if (filterPrep === 'low' && p.stock > (p.minStock ?? 5)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.categoryName || '').toLowerCase().includes(q)
      );
    });
  }, [products, filterCat, filterPrep, search]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    await onCreateCategory(newCatName.trim());
    setNewCatName('');
  };

  const handleSaveEditCategory = async (id: string) => {
    if (!editingCatName.trim()) return;
    await onUpdateCategory(id, editingCatName.trim());
    setEditingCatId(null);
    setEditingCatName('');
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="ios-glass flex h-11 w-11 items-center justify-center rounded-2xl text-teal-700 shrink-0">
            <Package className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Produk</h1>
            <p className="font-mono text-xs tabular-nums text-slate-500">
              {products.length} item · {categories.length} kategori
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenStockPurchase && (
            <button
              type="button"
              onClick={onOpenStockPurchase}
              className="ios-glass-subtle inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-slate-800 hover:bg-white/90 whitespace-nowrap shrink-0"
            >
              <Truck className="h-4 w-4 text-teal-700" />
              <span>Kulakan</span>
            </button>
          )}
          {onOpenCsvModal && (
            <button
              type="button"
              onClick={onOpenCsvModal}
              className="ios-glass-subtle inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-slate-800 hover:bg-white/90 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-4 w-4 text-teal-700" />
              <span>CSV</span>
            </button>
          )}
          {onOpenOwnerWithdrawal && (
            <button
              type="button"
              onClick={() => onOpenOwnerWithdrawal()}
              className="ios-glass-subtle inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-slate-800 hover:bg-white/90 whitespace-nowrap shrink-0"
            >
              <UserCheck className="h-4 w-4 text-teal-700" />
              <span>Ambil Pribadi</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCatManager((v) => !v)}
            className="ios-glass-subtle inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-3.5 text-xs font-bold text-slate-800 hover:bg-white/90 whitespace-nowrap shrink-0"
          >
            <FolderCog className="h-4 w-4 text-teal-700" />
            <span>Kategori</span>
          </button>
          <button
            type="button"
            onClick={onAddProduct}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-teal-700 px-4 text-xs font-bold text-white shadow-sm hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah</span>
          </button>
        </div>
      </div>

      {/* Category Manager Panel */}
      {showCatManager && (
        <div className="ios-glass rounded-3xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Kategori</h2>
          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nama kategori baru (misal: Kopi, Paket Hemat)..."
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-teal-700 px-4 text-xs font-bold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              Tambah
            </button>
          </form>

          <div className="divide-y divide-slate-100">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 py-2"
              >
                {editingCatId === cat.id ? (
                  <div className="flex flex-1 gap-2">
                    <input
                      type="text"
                      value={editingCatName}
                      onChange={(e) => setEditingCatName(e.target.value)}
                      className="min-h-[40px] flex-1 rounded-xl border border-teal-700 px-3 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveEditCategory(cat.id)}
                      className="min-h-[40px] rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCatId(null)}
                      className="min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="text-sm font-medium text-slate-800">
                      {cat.name}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(cat.id);
                          setEditingCatName(cat.name);
                        }}
                        aria-label={`Ubah kategori ${cat.name}`}
                        className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      {categories.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteCategory(cat.id)}
                          aria-label={`Hapus kategori ${cat.name}`}
                          className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari produk atau barcode..."
              className="ios-glass min-h-[44px] w-full rounded-2xl pr-4 pl-10 text-sm text-slate-900 focus:border-teal-700 focus:bg-white/90 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onOpenScannerLookup}
            aria-label="Scan barcode produk"
            title="Scan barcode produk"
            className="ios-glass-subtle inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-slate-800 hover:bg-white/90 whitespace-nowrap shrink-0"
          >
            <QrCode className="h-4 w-4 text-teal-700" />
            <span className="hidden sm:inline">Scan</span>
          </button>
        </div>

        <select
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
          className="ios-glass min-h-[44px] rounded-2xl px-3.5 text-xs font-bold text-slate-800 focus:border-teal-700 focus:outline-none"
        >
          <option value="all">Semua Kategori</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Preparation Mode Filter Tabs & Clear Guidance */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setFilterPrep('all')}
            className={`min-h-[40px] rounded-2xl px-3.5 text-xs font-bold transition whitespace-nowrap shrink-0 ${
              filterPrep === 'all'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'ios-glass-subtle text-slate-700 hover:bg-white/90'
            }`}
          >
            Semua ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterPrep('prep')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold transition whitespace-nowrap shrink-0 ${
              filterPrep === 'prep'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'ios-glass-subtle text-slate-700 hover:bg-white/90'
            }`}
          >
            <UtensilsCrossed className="h-3.5 w-3.5" />
            <span>Harus Diproses ({prepCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterPrep('direct')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold transition whitespace-nowrap shrink-0 ${
              filterPrep === 'direct'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'ios-glass-subtle text-slate-700 hover:bg-white/90'
            }`}
          >
            <PackageCheck className="h-3.5 w-3.5" />
            <span>Langsung Dibawa ({directCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterPrep('low')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold transition whitespace-nowrap shrink-0 ${
              filterPrep === 'low'
                ? 'bg-amber-600 text-white shadow-sm'
                : lowStockCount > 0
                ? 'ios-glass-subtle text-amber-800 hover:bg-white/90'
                : 'ios-glass-subtle text-slate-700 hover:bg-white/90'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Stok Menipis ({lowStockCount})</span>
          </button>
        </div>
        <p className="text-xs text-slate-500">
          Pilih <strong>Harus Diproses</strong> agar struk dilengkapi tombol Panggil suara, atau <strong>Langsung Dibawa</strong> untuk produk siap ambil.
        </p>
      </div>

      {/* Product List */}
      {filtered.length === 0 ? (
        <div className="ios-glass rounded-3xl p-10 text-center">
          <Package className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            Produk tidak ditemukan
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((product) => (
            <div
              key={product.id}
              className="ios-glass flex flex-col justify-between rounded-3xl p-3.5"
            >
              <div className="flex gap-3">
                <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                  <ProductThumbnail
                    src={product.imageData}
                    alt={product.name}
                    hasBarcode={Boolean(product.barcode)}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold text-slate-900">
                    {product.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <span>{product.categoryName}</span>
                    <span aria-hidden="true"> · </span>
                    <span>per {product.unit}</span>
                  </p>
                  <p className="mt-1.5 font-mono text-sm font-bold tabular-nums text-teal-800">
                    {formatRupiah(product.price)}
                    {product.costPrice > 0 && (
                      <span className="ml-2 text-[11px] font-normal text-slate-400">
                        Modal {formatRupiah(product.costPrice)}
                      </span>
                    )}
                  </p>
                  {product.wholesaleMinQty > 1 && product.wholesalePrice > 0 && (
                    <p className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-teal-700">
                      Grosir ≥{product.wholesaleMinQty}: {formatRupiah(product.wholesalePrice)}
                    </p>
                  )}
                  <p className="mt-1 font-mono text-[11px] text-slate-500">
                    {product.barcode ? `Barcode: ${product.barcode}` : 'Menu visual tanpa barcode'}
                    {product.stock <= (product.minStock ?? 5) && (
                      <span className="ml-2 font-sans font-bold text-amber-700">
                        · Stok Menipis (Min {product.minStock ?? 5})
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* 1-Tap Preparation vs Direct Carry-Out Switch */}
              <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-900/5 p-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!product.requiresPreparation) {
                      onTogglePreparation(product.id, true);
                    }
                  }}
                  className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-bold transition whitespace-nowrap ${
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
                      onTogglePreparation(product.id, false);
                    }
                  }}
                  className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-bold transition whitespace-nowrap ${
                    !product.requiresPreparation
                      ? 'bg-white text-teal-800 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <PackageCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Langsung Dibawa</span>
                </button>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                <div className="flex items-center gap-1.5">
                  <span className="mr-1 text-xs font-medium text-slate-500">
                    Stok:
                  </span>
                  <button
                    type="button"
                    onClick={() => onAdjustStock(product.id, -1)}
                    aria-label={`Kurangi stok ${product.name}`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span
                    className={`min-w-[32px] text-center font-mono text-xs font-bold tabular-nums ${
                      product.stock <= (product.minStock ?? 5)
                        ? 'text-amber-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {product.stock}
                  </span>
                  <button
                    type="button"
                    onClick={() => onAdjustStock(product.id, 1)}
                    aria-label={`Tambah stok ${product.name}`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {confirmDeleteId === product.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteProduct(product.id);
                        setConfirmDeleteId(null);
                      }}
                      className="min-h-[40px] rounded-xl bg-rose-700 px-3 text-xs font-semibold text-white"
                    >
                      Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[40px] rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-600"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1">
                    {onOpenOwnerWithdrawal && (
                      <button
                        type="button"
                        disabled={product.stock <= 0}
                        onClick={() => onOpenOwnerWithdrawal(product)}
                        aria-label={`Ambil pribadi ${product.name}`}
                        title="Ambil untuk keperluan pribadi pemilik"
                        className="flex h-10 w-10 items-center justify-center rounded-xl text-teal-700 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <UserCheck className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditProduct(product)}
                      aria-label={`Edit ${product.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(product.id)}
                      aria-label={`Hapus ${product.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
