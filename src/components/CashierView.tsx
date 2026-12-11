import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Clock,
  CreditCard,
  Layers,
  Minus,
  Package,
  PauseCircle,
  Play,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CartItem,
  CashierShift,
  Category,
  HeldOrder,
  Product,
  Transaction,
} from '../types/pos';
import {
  calculateCartTotals,
  formatRupiah,
  formatTimeOnlyID,
  getEffectiveCartItemPricing,
} from '../utils/format';
import { ProductThumbnail } from './ProductThumbnail';

interface CashierViewProps {
  products: Product[];
  categories: Category[];
  cart: CartItem[];
  todayTransactions?: Transaction[];
  activeShift?: CashierShift | null;
  heldOrders?: HeldOrder[];
  onAddToCart: (product: Product) => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onUpdateItemDiscount?: (productId: string, discount: number) => void;
  onClearCart: () => void;
  onOpenScanner: () => void;
  onBarcodeScanned: (code: string) => void;
  onOpenCheckout: () => void;
  onOpenShiftModal?: (tab?: 'shift' | 'expense') => void;
  onHoldCart?: (label: string, note: string) => Promise<void>;
  onResumeHeldOrder?: (order: HeldOrder) => Promise<void>;
  onDeleteHeldOrder?: (orderId: string) => Promise<void>;
  onCallOrderReady?: (tx: Transaction) => void;
  onCallCustomName?: (label: string) => void;
  onOpenOwnerWithdrawal?: (fromCart: boolean) => void;
}

export const CashierView: React.FC<CashierViewProps> = ({
  products,
  categories,
  cart,
  todayTransactions = [],
  activeShift = null,
  heldOrders = [],
  onAddToCart,
  onUpdateQty,
  onUpdateItemDiscount,
  onClearCart,
  onOpenScanner,
  onBarcodeScanned,
  onOpenCheckout,
  onOpenShiftModal,
  onHoldCart,
  onResumeHeldOrder,
  onDeleteHeldOrder,
  onCallOrderReady,
  onCallCustomName,
  onOpenOwnerWithdrawal,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [callModalOpen, setCallModalOpen] = useState(false);
  const [customCallInput, setCustomCallInput] = useState('');
  const [callingId, setCallingId] = useState<string | null>(null);
  const [editingDiscountId, setEditingDiscountId] = useState<string | null>(null);
  const [holdFormOpen, setHoldFormOpen] = useState(false);
  const [holdLabelInput, setHoldLabelInput] = useState('');
  const [holdNoteInput, setHoldNoteInput] = useState('');
  const [heldListOpen, setHeldListOpen] = useState(false);

  // Support external hardware USB/Bluetooth barcode scanners (keyboard wedge)
  const scanBufferRef = useRef<{ buffer: string; lastKeyTime: number }>({
    buffer: '',
    lastKeyTime: 0,
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      const now = Date.now();
      if (now - scanBufferRef.current.lastKeyTime > 80) {
        scanBufferRef.current.buffer = '';
      }
      scanBufferRef.current.lastKeyTime = now;

      if (e.key === 'Enter' && scanBufferRef.current.buffer.length >= 4) {
        const code = scanBufferRef.current.buffer;
        scanBufferRef.current.buffer = '';
        onBarcodeScanned(code);
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        scanBufferRef.current.buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBarcodeScanned]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.product.id, item.qty);
    }
    return map;
  }, [cart]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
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

  const totalItems = useMemo(
    () => cart.reduce((sum, item) => sum + item.qty, 0),
    [cart]
  );

  const subtotal = useMemo(
    () => calculateCartTotals(cart).subtotal,
    [cart]
  );

  const completedToday = useMemo(
    () => todayTransactions.filter((t) => t.status === 'completed'),
    [todayTransactions]
  );

  const callableToday = useMemo(
    () => completedToday.filter((t) => t.requiresCall),
    [completedToday]
  );

  const directTakenCount = completedToday.length - callableToday.length;

  const waitingCallCount = useMemo(
    () => callableToday.filter((t) => !t.orderReadyAt).length,
    [callableToday]
  );

  const renderCartContent = (isSheet = false) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700">
            <ShoppingBag className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Keranjang</h2>
            <p className="font-mono text-[11px] tabular-nums text-slate-500">
              {totalItems} item
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {cart.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              aria-label="Kosongkan keranjang"
              title="Kosongkan keranjang"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 transition hover:bg-rose-500/10"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {isSheet && (
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              aria-label="Tutup keranjang"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-900/5"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {cart.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="ios-glass-subtle flex h-14 w-14 items-center justify-center rounded-2xl text-slate-400">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-700">
            Keranjang Kosong
          </p>
          {onOpenOwnerWithdrawal && (
            <button
              type="button"
              onClick={() => onOpenOwnerWithdrawal(false)}
              className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-white/80 px-4 text-xs font-bold text-slate-700 transition hover:bg-white whitespace-nowrap shrink-0"
            >
              <UserCheck className="h-4 w-4 text-teal-700" />
              <span>Ambil Pribadi Pemilik</span>
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex-1 divide-y divide-slate-200/50 overflow-y-auto px-5 py-2">
            {cart.map((item) => {
              const pricing = getEffectiveCartItemPricing(item);
              const isEditingDisc = editingDiscountId === item.product.id;
              return (
                <div key={item.product.id} className="py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {item.product.name}
                        </p>
                        {pricing.isWholesale && (
                          <span className="shrink-0 rounded-md bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                            Grosir
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                        {formatRupiah(pricing.unitPrice)}
                        {pricing.isWholesale && (
                          <span className="ml-1 text-[10px] line-through text-slate-400">
                            {formatRupiah(item.product.price)}
                          </span>
                        )}
                        <span className="font-sans text-[11px] text-slate-400">
                          {' · '}
                          {item.product.requiresPreparation ? 'Diproses' : 'Langsung'}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.product.id, -1)}
                        aria-label={`Kurangi ${item.product.name}`}
                        className="ios-glass-subtle flex h-9 w-9 items-center justify-center rounded-xl text-slate-700 hover:bg-white active:scale-95"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono text-sm font-bold tabular-nums text-slate-900">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.product.id, 1)}
                        aria-label={`Tambah ${item.product.name}`}
                        className="ios-glass-subtle flex h-9 w-9 items-center justify-center rounded-xl text-slate-700 hover:bg-white active:scale-95"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="w-20 text-right shrink-0">
                      <p className="font-mono text-xs font-bold tabular-nums text-slate-900">
                        {formatRupiah(pricing.lineNet)}
                      </p>
                      {pricing.lineDiscount > 0 && (
                        <p className="font-mono text-[10px] text-rose-600">
                          -{formatRupiah(pricing.lineDiscount)}
                        </p>
                      )}
                    </div>
                  </div>

                  {onUpdateItemDiscount && (
                    <div className="flex items-center justify-between gap-2">
                      {isEditingDisc ? (
                        <div className="flex w-full items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Diskon item (Rp):
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={item.itemDiscount ? String(item.itemDiscount) : ''}
                            onChange={(e) =>
                              onUpdateItemDiscount(
                                item.product.id,
                                Number(e.target.value.replace(/\D/g, '')) || 0
                              )
                            }
                            placeholder="0"
                            className="min-h-[34px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setEditingDiscountId(null)}
                            className="min-h-[34px] rounded-lg bg-teal-700 px-2.5 text-[11px] font-bold text-white"
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingDiscountId(item.product.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                        >
                          <Tag className="h-3 w-3" />
                          <span>
                            {pricing.lineDiscount > 0
                              ? `Ubah diskon (-${formatRupiah(pricing.lineDiscount)})`
                              : 'Beri diskon item'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="border-t border-slate-200/60 bg-white/45 p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">
                Total
              </span>
              <span className="font-mono text-xl font-bold tabular-nums text-slate-900">
                {formatRupiah(subtotal)}
              </span>
            </div>
            <div className="flex gap-2">
              {onHoldCart && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileCartOpen(false);
                    setHoldLabelInput('');
                    setHoldNoteInput('');
                    setHoldFormOpen(true);
                  }}
                  title="Tahan sementara pesanan ini untuk dilayani nanti"
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <PauseCircle className="h-4 w-4 text-amber-600" />
                  <span>Tahan</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileCartOpen(false);
                  onOpenCheckout();
                }}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-700 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-800 active:scale-[0.99]"
              >
                <CreditCard className="h-4 w-4" />
                <span>Bayar</span>
              </button>
            </div>
            {onOpenOwnerWithdrawal && (
              <button
                type="button"
                onClick={() => {
                  setMobileCartOpen(false);
                  onOpenOwnerWithdrawal(true);
                }}
                className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white/80 px-4 text-xs font-bold text-slate-700 transition hover:bg-white whitespace-nowrap"
              >
                <UserCheck className="h-4 w-4 text-teal-700" />
                <span>Catat Ambil Pribadi Pemilik (Tanpa Omzet)</span>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Catalog & Controls */}
      <div className="space-y-4 lg:col-span-7 xl:col-span-8">
        {/* Search + Shift + Held + Call + Scan Bar */}
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari produk atau barcode..."
              className="ios-glass min-h-[46px] w-full rounded-2xl pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white/90 focus:outline-none"
            />
          </div>
          {onOpenShiftModal && (
            <button
              type="button"
              onClick={() => onOpenShiftModal('shift')}
              aria-label="Shift Kasir dan Pengeluaran"
              title="Buka/Tutup Shift Kasir & Catat Pengeluaran"
              className={`inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl px-3 text-xs font-bold transition active:scale-[0.98] whitespace-nowrap shrink-0 ${
                activeShift
                  ? 'border border-teal-300 bg-teal-50/90 text-teal-900 hover:bg-teal-100'
                  : 'ios-glass-subtle text-slate-800 hover:bg-white'
              }`}
            >
              <Clock className="h-4 w-4 text-teal-700" />
              <span className="hidden sm:inline">
                {activeShift ? 'Shift Aktif' : 'Shift'}
              </span>
            </button>
          )}
          {onResumeHeldOrder && (
            <button
              type="button"
              onClick={() => setHeldListOpen(true)}
              aria-label="Pesanan Tertahan"
              title="Daftar Pesanan Tertahan / Open Bill"
              className="ios-glass-subtle relative inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl px-3 text-xs font-bold text-slate-800 transition hover:bg-white active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <Layers className="h-4 w-4 text-amber-600" />
              <span className="hidden md:inline">Antrean</span>
              {heldOrders.length > 0 && (
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-md bg-amber-600 px-1 font-mono text-[10px] font-bold text-white">
                  {heldOrders.length}
                </span>
              )}
            </button>
          )}
          {onCallOrderReady && (
            <button
              type="button"
              onClick={() => setCallModalOpen(true)}
              aria-label="Panggil Pesanan Siap"
              title="Panggil Pembeli / Pesanan Siap (Suara)"
              className="ios-glass-strong relative inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl px-3 text-xs font-bold text-slate-900 transition hover:bg-white active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <BellRing className="h-4 w-4 text-teal-700" />
              <span>Panggil</span>
              {waitingCallCount > 0 && (
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-teal-700 px-1.5 font-mono text-[10px] font-bold text-white">
                  {waitingCallCount}
                </span>
              )}
            </button>
          )}
          {onOpenOwnerWithdrawal && (
            <button
              type="button"
              onClick={() => onOpenOwnerWithdrawal(cart.length > 0)}
              aria-label="Catat pengambilan pribadi pemilik"
              title="Catat pengambilan produk untuk keperluan pribadi pemilik toko"
              className="ios-glass-subtle inline-flex min-h-[46px] min-w-[46px] items-center justify-center gap-1.5 rounded-2xl px-3 text-xs font-bold text-slate-800 transition hover:bg-white active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <UserCheck className="h-4 w-4 text-teal-700" />
              <span className="hidden xl:inline">Ambil Pribadi</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenScanner}
            aria-label="Scan Barcode"
            title="Scan Barcode"
            className="ios-glass-dark inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl px-3.5 text-xs font-bold text-white transition hover:opacity-95 active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            <QrCode className="h-5 w-5 text-teal-400" />
            <span className="hidden sm:inline">Scan</span>
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[42px] rounded-2xl px-4 py-2 text-xs font-bold transition whitespace-nowrap shrink-0 ${
              selectedCategory === 'all'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'ios-glass-subtle text-slate-700 hover:bg-white/90'
            }`}
          >
            Semua
          </button>
          {categories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[42px] rounded-2xl px-4 py-2 text-xs font-bold transition whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'ios-glass-subtle text-slate-700 hover:bg-white/90'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>

        {/* Product Visual Photo Grid */}
        {filteredProducts.length === 0 ? (
          <div className="ios-glass rounded-3xl p-10 text-center">
            <Package className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              Produk tidak ditemukan
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {filteredProducts.map((product) => {
              const qtyInCart = cartQtyMap.get(product.id) || 0;
              const outOfStock = product.stock <= 0;

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => onAddToCart(product)}
                  className={`ios-glass group relative flex flex-col overflow-hidden rounded-[22px] text-left transition active:scale-[0.98] ${
                    qtyInCart > 0
                      ? 'ring-2 ring-teal-700'
                      : 'hover:bg-white/85'
                  } ${outOfStock ? 'cursor-not-allowed opacity-60' : ''}`}
                >
                  {/* 4:3 Product Photo */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-200/60">
                    <ProductThumbnail
                      src={product.imageData}
                      alt={product.name}
                      hasBarcode={Boolean(product.barcode)}
                      className="transition duration-200 group-hover:scale-[1.03]"
                    />
                    {qtyInCart > 0 && (
                      <div className="absolute top-2 right-2 flex h-7 min-w-[28px] items-center justify-center rounded-xl bg-teal-700 px-2 font-mono text-xs font-bold tabular-nums text-white shadow">
                        {qtyInCart}
                      </div>
                    )}
                    {outOfStock && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px]">
                        <span className="rounded-xl bg-white/90 px-2.5 py-1 text-xs font-bold text-slate-900">
                          Habis
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Minimalist Product Details */}
                  <div className="flex flex-1 flex-col justify-between p-3">
                    <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">
                      {product.name}
                    </h3>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold tabular-nums text-teal-800">
                        {formatRupiah(product.price)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[11px] tabular-nums ${
                          product.stock <= 5 && product.stock > 0
                            ? 'font-bold text-amber-700'
                            : 'text-slate-500'
                        }`}
                      >
                        <Package className="h-3 w-3" />
                        {product.stock}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Desktop Persistent Glass Cart Panel */}
      <aside className="hidden lg:col-span-5 lg:block xl:col-span-4">
        <div className="ios-glass-strong sticky top-20 flex h-[calc(100vh-6.5rem)] flex-col overflow-hidden rounded-3xl">
          {renderCartContent(false)}
        </div>
      </aside>

      {/* Mobile Floating Frosted Cart Summary Bar */}
      {cart.length > 0 && (
        <div className="no-print fixed right-3 bottom-[72px] left-3 z-30 lg:hidden">
          <div className="ios-glass-dark flex items-center gap-2 rounded-2xl p-2 pl-3.5 text-white">
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="flex min-h-[44px] flex-1 items-center gap-3 text-left"
            >
              <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 shrink-0">
                <ShoppingBag className="h-5 w-5 text-teal-300" />
                <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-teal-500 px-1 font-mono text-[10px] font-bold text-white">
                  {totalItems}
                </span>
              </span>
              <div className="min-w-0">
                <p className="font-mono text-base font-bold tabular-nums text-white">
                  {formatRupiah(subtotal)}
                </p>
                <p className="text-[11px] text-slate-300">Ketuk detail</p>
              </div>
            </button>
            <button
              type="button"
              onClick={onOpenCheckout}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-600 px-4 text-xs font-bold text-white hover:bg-teal-500 whitespace-nowrap shrink-0"
            >
              <CreditCard className="h-4 w-4" />
              <span>Bayar</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Cart Bottom Sheet */}
      {mobileCartOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-end bg-slate-950/45 backdrop-blur-md lg:hidden">
          <div className="ios-glass-strong flex max-h-[85vh] w-full flex-col overflow-hidden rounded-t-3xl">
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-400/50" />
            {renderCartContent(true)}
          </div>
        </div>
      )}

      {/* Panggil Pesanan Siap Modal (accessible directly from Cashier screen) */}
      {callModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
          <div className="ios-glass-strong flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700">
                  <BellRing className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Panggil Pesanan Siap
                  </h2>
                  <p className="text-xs text-slate-500">
                    Umumkan pesanan ke pembeli lewat speaker suara
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCallModalOpen(false)}
                aria-label="Tutup panggilan pesanan"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-white/70"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {onCallCustomName && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!customCallInput.trim()) return;
                    onCallCustomName(customCallInput.trim());
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={customCallInput}
                    onChange={(e) => setCustomCallInput(e.target.value)}
                    placeholder="Panggil nama / meja (mis: Budi, Meja 3)"
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!customCallInput.trim()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="h-4 w-4" />
                    <span>Panggil</span>
                  </button>
                </form>
              )}

              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700">
                  Pesanan Perlu Dipanggil ({callableToday.length})
                </p>

                {callableToday.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white/70 p-6 text-center text-xs text-slate-500">
                    Belum ada pesanan yang perlu diproses hari ini. Produk langsung dibawa tidak masuk antrean panggilan.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200/60 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/80">
                    {callableToday.map((tx) => {
                      const isReady = Boolean(tx.orderReadyAt);
                      const isCalling = callingId === tx.id;
                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-slate-900">
                                {tx.receiptNumber}
                              </span>
                              <span className="text-xs font-semibold text-slate-700">
                                {tx.customerName
                                  ? `· ${tx.customerName}`
                                  : '· Pelanggan'}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                · {formatTimeOnlyID(tx.createdAt)}
                              </span>
                              {isReady && tx.orderReadyAt && (
                                <span className="text-[11px] font-semibold text-teal-700">
                                  · Siap {formatTimeOnlyID(tx.orderReadyAt)}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {tx.items
                                .map((i) => `${i.productName} (${i.qty}x)`)
                                .join(', ')}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setCallingId(tx.id);
                              onCallOrderReady?.(tx);
                              window.setTimeout(() => {
                                setCallingId((prev) =>
                                  prev === tx.id ? null : prev
                                );
                              }, 2400);
                            }}
                            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition whitespace-nowrap shrink-0 ${
                              isCalling
                                ? 'bg-amber-500 text-white'
                                : isReady
                                ? 'border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100'
                                : 'bg-teal-700 text-white hover:bg-teal-800'
                            }`}
                          >
                            <BellRing
                              className={`h-3.5 w-3.5 ${
                                isCalling ? 'animate-bounce' : ''
                              }`}
                            />
                            <span>
                              {isCalling
                                ? 'Memanggil...'
                                : isReady
                                ? 'Panggil Lagi'
                                : 'Panggil'}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {directTakenCount > 0 && (
                  <p className="text-[11px] text-slate-500">
                    {directTakenCount} transaksi langsung dibawa tidak memerlukan panggilan.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hold Cart Modal */}
      {holdFormOpen && onHoldCart && (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onHoldCart(
                holdLabelInput.trim() || `Pesanan ${heldOrders.length + 1}`,
                holdNoteInput.trim()
              );
              setHoldFormOpen(false);
            }}
            className="ios-glass-strong flex w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <PauseCircle className="h-5 w-5 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Tahan Pesanan (Open Bill)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHoldFormOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Pelanggan / Nomor Meja *
                </label>
                <input
                  type="text"
                  required
                  value={holdLabelInput}
                  onChange={(e) => setHoldLabelInput(e.target.value)}
                  placeholder="Contoh: Meja 4 / Ibu Ani"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={holdNoteInput}
                  onChange={(e) => setHoldNoteInput(e.target.value)}
                  placeholder="Contoh: Tambah es setelah makan"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>
            <div className="border-t border-slate-200 bg-white p-4 flex gap-2.5">
              <button
                type="button"
                onClick={() => setHoldFormOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[44px] flex-[2] rounded-xl bg-amber-600 text-xs font-bold text-white hover:bg-amber-700"
              >
                Simpan ke Antrean
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Held Orders List Modal */}
      {heldListOpen && onResumeHeldOrder && (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
          <div className="ios-glass-strong flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Layers className="h-5 w-5 text-amber-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Antrean Pesanan Tertahan ({heldOrders.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Lanjutkan pesanan kembali ke keranjang kasir
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHeldListOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {heldOrders.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Tidak ada pesanan yang sedang ditahan.
                </p>
              ) : (
                <div className="divide-y divide-slate-200/60 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  {heldOrders.map((order) => {
                    const orderTotal = calculateCartTotals(order.items).subtotal;
                    return (
                      <div
                        key={order.id}
                        className="flex flex-col gap-2.5 p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {order.label}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              · {formatTimeOnlyID(order.createdAt)}
                            </span>
                          </div>
                          <p className="truncate text-xs text-slate-600">
                            {order.items
                              .map((it) => `${it.product.name} (${it.qty}x)`)
                              .join(', ')}
                          </p>
                          {order.note && (
                            <p className="text-[11px] text-amber-800">
                              Catatan: {order.note}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 shrink-0 sm:justify-end">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {formatRupiah(orderTotal)}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              await onResumeHeldOrder(order);
                              setHeldListOpen(false);
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-teal-700 px-3 text-xs font-bold text-white hover:bg-teal-800 whitespace-nowrap"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Lanjut</span>
                          </button>
                          {onDeleteHeldOrder && (
                            <button
                              type="button"
                              onClick={() => onDeleteHeldOrder(order.id)}
                              aria-label={`Hapus ${order.label}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
