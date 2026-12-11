import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  LogOut,
  Package,
  Plus,
  Settings,
  ShoppingCart,
  Store,
} from 'lucide-react';
import type {
  AppTab,
  CartItem,
  CashierShift,
  Category,
  DailyReportData,
  HeldOrder,
  PaymentMethod,
  PeriodReportData,
  Product,
  StoreSettings,
  Transaction,
  UserAccount,
  UserRole,
} from './types/pos';
import {
  adjustProductStock,
  bulkImportProductsCsv,
  closeCashierShift,
  createCategory,
  createOperationalExpense,
  createOwnerWithdrawal,
  createPartialReturn,
  createStockPurchase,
  createTransaction,
  deleteCategory,
  deleteHeldOrder,
  deleteProduct,
  findProductByBarcode,
  findTransactionByReceiptNumber,
  getActiveShift,
  getCategories,
  getDailyReport,
  getHeldOrders,
  getPeriodReport,
  getProducts,
  getStoreSettings,
  getUnpaidTransactions,
  hasAdminAccount,
  hasCashierAccount,
  markTransactionOrderReady,
  openCashierShift,
  saveHeldOrder,
  saveProduct,
  saveStoreSettings,
  settleDeferredTransaction,
  updateCategory,
  updateProductRequiresPreparation,
  voidOperationalExpense,
  voidOwnerWithdrawal,
  voidTransaction,
} from './db/sqlite';
import {
  addDaysToDateString,
  formatRupiah,
  getLocalDateString,
  playCustomOrderCall,
  playDeferredSaleSound,
  playNonCashReceivedSound,
  playOrderReadyCall,
  playOwnerWithdrawalSound,
  playScanBeep,
  playTransactionCompleteSound,
  type ParsedCsvProductRow,
} from './utils/format';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { CashierView } from './components/CashierView';
import { ProductsView } from './components/ProductsView';
import { DailyReportView } from './components/DailyReportView';
import { SettingsView } from './components/SettingsView';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { CheckoutModal } from './components/CheckoutModal';
import { ReceiptModal } from './components/ReceiptModal';
import { SettleDebtModal } from './components/SettleDebtModal';
import { OwnerWithdrawalModal } from './components/OwnerWithdrawalModal';
import { ProductFormModal } from './components/ProductFormModal';
import { LandingPage } from './components/LandingPage';
import { AuthGateModal } from './components/AuthGateModal';
import { ShiftExpenseModal } from './components/ShiftExpenseModal';
import { StockPurchaseModal } from './components/StockPurchaseModal';
import { ProductCsvModal } from './components/ProductCsvModal';
import { PartialReturnModal } from './components/PartialReturnModal';

const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'Kedai Nusantara UMKM',
  storeAddress: '',
  storePhone: '',
  cashierName: 'Kasir Utama',
  receiptFooter: '',
  qrisMerchantName: 'Kedai Nusantara UMKM',
  qrisPayload: '',
  bankAccountInfo: '',
  ewalletInfo: '',
  soundEnabled: true,
  btPrinterName: '',
  btPrinterAddress: '',
  cashierSecurityMode: 'either',
  requireCashierBiometricOnCheckout: true,
  appLogoData: '',
  landingHeroImageData: '',
  taxRatePercent: 0,
  serviceChargePercent: 0,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('kasir');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [hasAdmin, setHasAdmin] = useState<boolean>(false);
  const [hasCashier, setHasCashier] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authInitialRole, setAuthInitialRole] = useState<UserRole>('kasir');

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [appLogoFailed, setAppLogoFailed] = useState(false);
  const [reportDate, setReportDate] = useState<string>(getLocalDateString());

  useEffect(() => {
    setAppLogoFailed(false);
  }, [settings.appLogoData]);

  useEffect(() => {
    if (settings.storeName) {
      document.title = `${settings.storeName} — Kasir & POS Offline`;
    }
    if (settings.appLogoData) {
      const linkFavicon = document.querySelector("link[rel='icon']") as HTMLLinkElement;
      if (linkFavicon) linkFavicon.href = settings.appLogoData;
      const linkApple = document.querySelector("link[rel='apple-touch-icon']") as HTMLLinkElement;
      if (linkApple) linkApple.href = settings.appLogoData;
    }
  }, [settings.storeName, settings.appLogoData]);
  const [dailyReport, setDailyReport] = useState<DailyReportData | null>(null);
  const [todayTransactions, setTodayTransactions] = useState<Transaction[]>([]);
  const [unpaidTransactions, setUnpaidTransactions] = useState<Transaction[]>([]);
  const [activeShift, setActiveShift] = useState<CashierShift | null>(null);
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([]);
  const [periodStart, setPeriodStart] = useState<string>(() =>
    addDaysToDateString(getLocalDateString(), -6)
  );
  const [periodEnd, setPeriodEnd] = useState<string>(() => getLocalDateString());
  const [periodReport, setPeriodReport] = useState<PeriodReportData | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [toast, setToast] = useState<{
    message: string;
    unknownBarcode?: string;
  } | null>(null);

  // Modals
  const [scannerState, setScannerState] = useState<{
    open: boolean;
    mode: 'cashier' | 'input' | 'receipt';
    onInputDetected?: (code: string) => void;
  }>({ open: false, mode: 'cashier' });
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [settleDebtTx, setSettleDebtTx] = useState<Transaction | null>(null);
  const [partialReturnTx, setPartialReturnTx] = useState<Transaction | null>(null);
  const [shiftModal, setShiftModal] = useState<{
    open: boolean;
    tab: 'shift' | 'expense';
  }>({ open: false, tab: 'shift' });
  const [stockPurchaseOpen, setStockPurchaseOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [ownerWithdrawalModal, setOwnerWithdrawalModal] = useState<{
    open: boolean;
    initialItems: CartItem[];
    clearCartOnConfirm: boolean;
  }>({ open: false, initialItems: [], clearCartOnConfirm: false });
  const [productModal, setProductModal] = useState<{
    open: boolean;
    editing: Product | null;
    prefillBarcode?: string;
  }>({ open: false, editing: null });

  const showToast = useCallback(
    (message: string, unknownBarcode?: string) => {
      setToast({ message, unknownBarcode });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const loadAllData = useCallback(
    async (dateOverride?: string) => {
      const todayStr = getLocalDateString();
      const targetDate = dateOverride || reportDate;
      const [
        cats,
        prods,
        storeCfg,
        rep,
        todayRep,
        unpaidList,
        adminExists,
        cashierExists,
        shift,
        holds,
      ] = await Promise.all([
        getCategories(),
        getProducts(),
        getStoreSettings(),
        getDailyReport(targetDate),
        targetDate === todayStr ? Promise.resolve(null) : getDailyReport(todayStr),
        getUnpaidTransactions(),
        hasAdminAccount(),
        hasCashierAccount(),
        getActiveShift(),
        getHeldOrders(),
      ]);
      setCategories(cats);
      setProducts(prods);
      setSettings(storeCfg);
      setDailyReport(rep);
      setTodayTransactions(todayRep ? todayRep.transactions : rep.transactions);
      setUnpaidTransactions(unpaidList);
      setHasAdmin(adminExists);
      setHasCashier(cashierExists);
      setActiveShift(shift);
      setHeldOrders(holds);
      return { adminExists, cashierExists };
    },
    [reportDate]
  );

  useEffect(() => {
    loadAllData()
      .then(() => setIsLoading(false))
      .catch((err) => {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat database SQLite lokal.'
        );
        setIsLoading(false);
      });
  }, [loadAllData]);

  const handleChangeReportDate = async (nextDate: string) => {
    setReportDate(nextDate);
    const rep = await getDailyReport(nextDate);
    setDailyReport(rep);
  };

  // Cart operations
  const handleAddToCart = useCallback(
    (product: Product) => {
      if (product.stock <= 0) {
        showToast(`Stok ${product.name} sedang habis.`);
        return;
      }
      setCart((prev) => {
        const existing = prev.find((i) => i.product.id === product.id);
        if (existing) {
          if (existing.qty >= product.stock) {
            showToast(`Maksimal stok tersedia untuk ${product.name} (${product.stock}).`);
            return prev;
          }
          return prev.map((i) =>
            i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i
          );
        }
        return [...prev, { product, qty: 1 }];
      });
    },
    [showToast]
  );

  const handleUpdateCartQty = useCallback((productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const nextQty = item.qty + delta;
          if (nextQty <= 0) return null;
          if (nextQty > item.product.stock) return item;
          return { ...item, qty: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  }, []);

  const handleUpdateItemDiscount = useCallback(
    (productId: string, discount: number) => {
      const safe = Math.max(0, Math.round(discount));
      setCart((prev) =>
        prev.map((item) =>
          item.product.id === productId ? { ...item, itemDiscount: safe } : item
        )
      );
    },
    []
  );

  const handleHoldCart = async (label: string, note: string) => {
    if (cart.length === 0) return;
    const saved = await saveHeldOrder({
      label,
      note,
      cashierName: currentUser?.displayName || settings.cashierName,
      items: cart,
    });
    setCart([]);
    await loadAllData();
    showToast(`Pesanan "${saved.label}" ditahan ke antrean.`);
  };

  const handleResumeHeldOrder = async (order: HeldOrder) => {
    const productById = new Map(products.map((p) => [p.id, p]));
    setCart((prev) => {
      const next = [...prev];
      for (const heldItem of order.items) {
        const freshProd = productById.get(heldItem.product.id) || heldItem.product;
        if (freshProd.stock <= 0) continue;
        const existingIdx = next.findIndex((i) => i.product.id === freshProd.id);
        if (existingIdx >= 0) {
          const mergedQty = Math.min(
            freshProd.stock,
            next[existingIdx].qty + heldItem.qty
          );
          next[existingIdx] = {
            ...next[existingIdx],
            product: freshProd,
            qty: mergedQty,
            itemDiscount: heldItem.itemDiscount || next[existingIdx].itemDiscount || 0,
          };
        } else {
          next.push({
            product: freshProd,
            qty: Math.min(freshProd.stock, heldItem.qty),
            itemDiscount: heldItem.itemDiscount || 0,
          });
        }
      }
      return next;
    });
    await deleteHeldOrder(order.id);
    await loadAllData();
    showToast(`Pesanan "${order.label}" dikembalikan ke keranjang.`);
  };

  const handleDeleteHeldOrder = async (orderId: string) => {
    await deleteHeldOrder(orderId);
    await loadAllData();
    showToast('Antrean pesanan tertahan dihapus.');
  };

  const handleBarcodeScannedInCashier = useCallback(
    async (code: string) => {
      const cleanCode = code.trim();
      const found = await findProductByBarcode(cleanCode);
      if (found) {
        playScanBeep(settings.soundEnabled);
        handleAddToCart(found);
        showToast(`Ditambahkan: ${found.name}`);
        return;
      }

      if (/^(INV[-_ ]?\d+|tx_[a-z0-9_]+)$/i.test(cleanCode)) {
        const receipt = await findTransactionByReceiptNumber(cleanCode);
        if (receipt) {
          playScanBeep(settings.soundEnabled);
          setScannerState({ open: false, mode: 'cashier' });
          setReceiptTx(receipt);
          if (receipt.localDate !== reportDate) {
            setReportDate(receipt.localDate);
            const rep = await getDailyReport(receipt.localDate);
            setDailyReport(rep);
          }
          showToast(`Struk ${receipt.receiptNumber} (${receipt.localDate}) ditemukan.`);
          return;
        }
        showToast(`Struk "${cleanCode}" tidak ditemukan di database.`);
        return;
      }

      showToast(`Barcode ${cleanCode} belum terdaftar.`, cleanCode);
    },
    [handleAddToCart, reportDate, settings.soundEnabled, showToast]
  );

  const handleConfirmPayment = async (params: {
    paymentMethod: PaymentMethod;
    paidAmount: number;
    discount: number;
    customerName: string;
    customerPhone: string;
    note: string;
    dueDate: string;
    requiresCall: boolean;
    nonCashPreConfirmed?: boolean;
  }) => {
    const tx = await createTransaction({
      items: cart,
      discount: params.discount,
      paymentMethod: params.paymentMethod,
      paidAmount: params.paidAmount,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      cashierId: currentUser?.id || '',
      cashierName: currentUser?.displayName || settings.cashierName,
      taxRatePercent: settings.taxRatePercent,
      serviceChargePercent: settings.serviceChargePercent,
      note: params.note,
      dueDate: params.dueDate,
      requiresCall: params.requiresCall,
    });
    setCart([]);
    setCheckoutOpen(false);
    setReceiptTx(tx);

    if (params.paymentMethod === 'hutang' && tx.paymentStatus === 'unpaid') {
      playDeferredSaleSound(settings.soundEnabled, {
        customerName: params.customerName,
        dueDate: params.dueDate,
      });
    } else if (params.paymentMethod !== 'tunai' && !params.nonCashPreConfirmed) {
      playNonCashReceivedSound(settings.soundEnabled, {
        method: params.paymentMethod,
        amount: tx.total,
      });
      playTransactionCompleteSound(settings.soundEnabled, {
        delayMs: 650,
        queueSpeech: true,
      });
    } else {
      playTransactionCompleteSound(settings.soundEnabled, {
        delayMs: 0,
        queueSpeech: true,
      });
    }

    await loadAllData();
  };

  const handleConfirmSettleDebt = async (params: {
    txId: string;
    payAmount: number;
    method: Exclude<PaymentMethod, 'hutang'>;
  }) => {
    const updated = await settleDeferredTransaction(params);
    if (!updated) {
      showToast('Transaksi piutang tidak ditemukan atau sudah dibatalkan.');
      return;
    }

    if (params.method !== 'tunai') {
      playNonCashReceivedSound(settings.soundEnabled, {
        method: params.method,
        amount: params.payAmount,
      });
    } else {
      playTransactionCompleteSound(settings.soundEnabled, {
        delayMs: 0,
        queueSpeech: false,
      });
    }

    setReceiptTx((prev) => (prev && prev.id === updated.id ? updated : prev));
    await loadAllData();

    const remainingAfter = Math.max(0, updated.total - updated.paidAmount);
    if (updated.paymentStatus === 'paid') {
      showToast(
        `Pelunasan ${updated.receiptNumber} (${updated.customerName || 'Pelanggan'}) sebesar ${formatRupiah(params.payAmount)} dicatat — LUNAS.`
      );
    } else {
      showToast(
        `Cicilan ${updated.receiptNumber} sebesar ${formatRupiah(params.payAmount)} dicatat, sisa ${formatRupiah(remainingAfter)}.`
      );
    }
  };

  const isAdmin = currentUser?.role === 'admin';

  const handleVoidTransaction = async (txId: string) => {
    if (!isAdmin) {
      showToast('Hanya akun Admin yang dapat membatalkan transaksi.');
      return;
    }
    await voidTransaction(txId);
    setReceiptTx((prev) => (prev && prev.id === txId ? { ...prev, status: 'void' } : prev));
    await loadAllData();
    showToast('Transaksi dibatalkan dan stok produk telah dikembalikan.');
  };

  const handleConfirmOwnerWithdrawal = async (params: {
    items: CartItem[];
    takenBy: string;
    note: string;
  }) => {
    const record = await createOwnerWithdrawal({
      items: params.items,
      takenBy: params.takenBy,
      recordedBy: currentUser?.displayName || settings.cashierName,
      note: params.note,
    });
    if (ownerWithdrawalModal.clearCartOnConfirm) {
      setCart([]);
    }
    playOwnerWithdrawalSound(settings.soundEnabled, {
      takenBy: record.takenBy,
      totalItems: record.totalItems,
    });
    await loadAllData();
    showToast(
      `Pengambilan pribadi ${record.withdrawalNumber} (${record.totalItems} item) dicatat tanpa masuk omzet.`
    );
  };

  const handleVoidOwnerWithdrawal = async (withdrawalId: string) => {
    if (!isAdmin) {
      showToast('Hanya akun Admin yang dapat membatalkan catatan pengambilan pribadi.');
      return;
    }
    await voidOwnerWithdrawal(withdrawalId);
    await loadAllData();
    showToast('Catatan pengambilan pribadi dibatalkan dan stok dikembalikan.');
  };

  const handleCallOrderReady = useCallback(
    async (tx: Transaction) => {
      if (tx.status === 'void') return;
      const announcement = playOrderReadyCall(tx, true);
      showToast(announcement);
      const readyAt = await markTransactionOrderReady(tx.id);
      setReceiptTx((prev) =>
        prev && prev.id === tx.id ? { ...prev, orderReadyAt: readyAt } : prev
      );
      setTodayTransactions((prev) =>
        prev.map((item) =>
          item.id === tx.id ? { ...item, orderReadyAt: readyAt } : item
        )
      );
      const rep = await getDailyReport(reportDate);
      setDailyReport(rep);
    },
    [reportDate, showToast]
  );

  const handleCallCustomName = useCallback(
    (label: string) => {
      const announcement = playCustomOrderCall(label, true);
      showToast(announcement);
    },
    [showToast]
  );

  const handleLookupReceipt = useCallback(
    async (query: string) => {
      const found = await findTransactionByReceiptNumber(query);
      if (!found) {
        showToast(`Struk "${query.trim()}" tidak ditemukan di database.`);
        return;
      }
      setReceiptTx(found);
      if (found.localDate !== reportDate) {
        setReportDate(found.localDate);
        const rep = await getDailyReport(found.localDate);
        setDailyReport(rep);
      }
      showToast(`Struk ${found.receiptNumber} (${found.localDate}) ditemukan.`);
    },
    [reportDate, showToast]
  );

  const handleSaveProduct = async (data: {
    id?: string;
    name: string;
    categoryId: string;
    price: number;
    costPrice: number;
    stock: number;
    minStock?: number;
    wholesaleMinQty?: number;
    wholesalePrice?: number;
    barcode: string;
    unit: string;
    imageData: string;
    requiresPreparation: boolean;
  }) => {
    if (!isAdmin) {
      showToast('Hanya akun Admin yang dapat mengubah data produk.');
      return;
    }
    await saveProduct(data);
    await loadAllData();
    showToast(
      data.id ? 'Data produk diperbarui.' : 'Produk baru berhasil ditambahkan.'
    );
  };

  const handleOpenShift = async (openingCash: number, notes: string) => {
    await openCashierShift({
      cashierId: currentUser?.id || '',
      cashierName: currentUser?.displayName || settings.cashierName,
      openingCash,
      notes,
    });
    await loadAllData();
    showToast(`Shift kasir dibuka dengan modal ${formatRupiah(openingCash)}.`);
  };

  const handleCloseShift = async (
    shiftId: string,
    closingCash: number,
    notes: string
  ) => {
    const closed = await closeCashierShift({ shiftId, closingCash, notes });
    await loadAllData();
    showToast(
      `Shift ditutup (${formatRupiah(closed.closingCash)}, selisih ${
        closed.cashDifference >= 0 ? '+' : ''
      }${formatRupiah(closed.cashDifference)}).`
    );
  };

  const handleCreateExpense = async (params: {
    category: string;
    description: string;
    amount: number;
    paidFromDrawer: boolean;
  }) => {
    const exp = await createOperationalExpense({
      ...params,
      recordedBy: currentUser?.displayName || settings.cashierName,
    });
    await loadAllData();
    showToast(`Pengeluaran ${exp.expenseNumber} (${formatRupiah(exp.amount)}) dicatat.`);
  };

  const handleVoidExpense = async (expenseId: string) => {
    if (!isAdmin) return;
    await voidOperationalExpense(expenseId);
    await loadAllData();
    showToast('Catatan pengeluaran dibatalkan.');
  };

  const handleConfirmStockPurchase = async (params: {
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
  }) => {
    if (!isAdmin) return;
    const po = await createStockPurchase({
      ...params,
      recordedBy: currentUser?.displayName || settings.cashierName,
    });
    await loadAllData();
    showToast(
      `Kulakan ${po.purchaseNumber} (+${po.totalItems} unit dari ${po.supplierName}) berhasil dicatat.`
    );
  };

  const handleImportCsv = async (rows: ParsedCsvProductRow[]) => {
    if (!isAdmin) throw new Error('Hanya akun Admin yang dapat mengimpor CSV.');
    const res = await bulkImportProductsCsv(rows);
    await loadAllData();
    showToast(
      `Impor CSV selesai: ${res.createdCount} produk baru, ${res.updatedCount} diperbarui.`
    );
    return res;
  };

  const handleConfirmPartialReturn = async (params: {
    transactionId: string;
    items: Array<{ transactionItemId: string; qty: number }>;
    reason: string;
    refundMethod: 'tunai' | 'potong_piutang';
    recordedBy: string;
  }) => {
    if (!isAdmin) return;
    const res = await createPartialReturn(params);
    setReceiptTx((prev) =>
      prev && prev.id === res.updatedTransaction.id ? res.updatedTransaction : prev
    );
    await loadAllData();
    showToast(
      `Retur ${res.returnRecord.returnNumber} (${formatRupiah(
        res.returnRecord.totalRefund
      )}) berhasil diproses & stok dikembalikan.`
    );
  };

  const handleLoadPeriodReport = async (startDate: string, endDate: string) => {
    setPeriodStart(startDate);
    setPeriodEnd(endDate);
    const rep = await getPeriodReport(startDate, endDate);
    setPeriodReport(rep);
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!isAdmin) return;
    await deleteProduct(productId);
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
    await loadAllData();
    showToast('Produk dihapus dari katalog.');
  };

  const handleAdjustStock = async (productId: string, delta: number) => {
    if (!isAdmin) return;
    await adjustProductStock(productId, delta);
    await loadAllData();
  };

  const handleToggleProductPreparation = async (
    productId: string,
    requiresPreparation: boolean
  ) => {
    if (!isAdmin) return;
    await updateProductRequiresPreparation(productId, requiresPreparation);
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? { ...item, product: { ...item.product, requiresPreparation } }
          : item
      )
    );
    await loadAllData();
    showToast(
      requiresPreparation
        ? 'Produk diatur sebagai Harus Diproses (struk ada tombol Panggil).'
        : 'Produk diatur sebagai Langsung Dibawa (tanpa tombol Panggil).'
    );
  };

  const handleCreateCategory = async (name: string) => {
    if (!isAdmin) throw new Error('Hanya akun Admin yang dapat menambah kategori.');
    const created = await createCategory(name);
    await loadAllData();
    return created;
  };

  const handleUpdateCategory = async (id: string, name: string) => {
    if (!isAdmin) return;
    await updateCategory(id, name);
    await loadAllData();
  };

  const handleDeleteCategory = async (id: string) => {
    if (!isAdmin) return;
    await deleteCategory(id);
    await loadAllData();
  };

  const handleSaveSettings = async (next: StoreSettings) => {
    await saveStoreSettings(next);
    setSettings(next);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setCart([]);
    setCheckoutOpen(false);
    setReceiptTx(null);
    setPartialReturnTx(null);
    setShiftModal({ open: false, tab: 'shift' });
    setStockPurchaseOpen(false);
    setCsvModalOpen(false);
    setPeriodReport(null);
    setProductModal({ open: false, editing: null });
    setScannerState({ open: false, mode: 'cashier' });
    setActiveTab('kasir');
  };

  const barcodeProducts = products.filter((p) => Boolean(p.barcode));

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-teal-700" />
        <p className="mt-4 text-sm font-semibold text-slate-800">
          Menyiapkan database SQLite offline...
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <p className="text-base font-bold text-rose-700">Gagal Memuat Aplikasi</p>
        <p className="mt-2 max-w-md text-sm text-slate-600">{loadError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 min-h-[44px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <OfflineIndicator />
        <LandingPage
          storeName={settings.storeName}
          storeAddress={settings.storeAddress}
          storePhone={settings.storePhone}
          productCount={products.filter((p) => p.isActive).length}
          appLogoData={settings.appLogoData}
          landingHeroImageData={settings.landingHeroImageData}
          onOpenAuth={(role) => {
            setAuthInitialRole(role);
            setAuthModalOpen(true);
          }}
        />
        <AuthGateModal
          isOpen={authModalOpen}
          hasAdmin={hasAdmin}
          hasCashier={hasCashier}
          initialRole={authInitialRole}
          settings={settings}
          onAccountsInitialized={async () => {
            await loadAllData();
          }}
          onAuthenticated={async (user) => {
            setCurrentUser(user);
            setAuthModalOpen(false);
            setActiveTab(user.role === 'admin' ? 'pengaturan' : 'kasir');
            await loadAllData();
            showToast(
              `Selamat bertugas, ${user.displayName} (${
                user.role === 'admin' ? 'Admin' : 'Kasir'
              }).`
            );
          }}
          onClose={() => setAuthModalOpen(false)}
        />
      </>
    );
  }

  const effectiveSettings: StoreSettings = {
    ...settings,
    cashierName: currentUser.displayName || settings.cashierName,
  };

  const navItems: Array<{
    id: AppTab;
    label: string;
    desktopLabel: string;
    icon: React.FC<{ className?: string }>;
  }> = isAdmin
    ? [
        { id: 'kasir', label: 'Kasir', desktopLabel: 'Kasir', icon: ShoppingCart },
        { id: 'produk', label: 'Produk', desktopLabel: 'Produk', icon: Package },
        { id: 'laporan', label: 'Laporan', desktopLabel: 'Laporan', icon: BarChart3 },
        { id: 'pengaturan', label: 'Atur', desktopLabel: 'Atur', icon: Settings },
      ]
    : [
        { id: 'kasir', label: 'Kasir', desktopLabel: 'Kasir', icon: ShoppingCart },
        { id: 'laporan', label: 'Riwayat', desktopLabel: 'Riwayat', icon: BarChart3 },
      ];

  const safeActiveTab: AppTab =
    !isAdmin && (activeTab === 'produk' || activeTab === 'pengaturan')
      ? 'kasir'
      : activeTab;

  return (
    <div className="ios-ambient-bg min-h-screen text-slate-900">
      <OfflineIndicator />

      {/* Top Navigation Bar (Frosted iOS Glass 3-zone contract) */}
      <header className="no-print ios-glass-strong sticky top-0 z-30 border-b border-white/70">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-6 px-4 sm:h-16 sm:px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('kasir')}
            className="inline-flex items-center gap-2.5 text-left text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            {settings.appLogoData && !appLogoFailed ? (
              <img
                src={settings.appLogoData}
                alt={`Logo ${settings.storeName || 'LokaKasir'}`}
                onError={() => setAppLogoFailed(true)}
                className="h-8 w-8 rounded-xl object-contain shrink-0"
              />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm shrink-0">
                <Store className="h-4 w-4" />
              </span>
            )}
            <span>LokaKasir</span>
          </button>

          {/* Zone 2: Desktop Icon-Dominant Nav Tabs */}
          <nav className="hidden items-center gap-2 rounded-2xl bg-slate-900/5 p-1 lg:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = safeActiveTab === item.id;
              const showDebtCount = item.id === 'laporan' && unpaidTransactions.length > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-bold transition whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-teal-700 shadow-sm'
                      : 'text-slate-600 hover:bg-white/50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.desktopLabel}</span>
                  {showDebtCount && (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-md bg-amber-500 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                      {unpaidTransactions.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Icon Quick Add + User Logout */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {isAdmin && (
              <button
                type="button"
                onClick={() =>
                  setProductModal({ open: true, editing: null })
                }
                aria-label="Tambah Produk"
                title="Tambah Produk"
                className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-sm transition hover:bg-teal-800 active:scale-95 shrink-0"
              >
                <Plus className="h-5 w-5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              title={`Keluar (${currentUser.displayName})`}
              className="ios-glass-subtle inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl px-3 text-xs font-bold text-slate-700 transition hover:bg-white/90 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4 text-slate-600" />
              <span className="max-w-[82px] truncate">{currentUser.displayName}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`no-print mx-auto max-w-[1440px] px-4 py-5 sm:px-6 ${
          cart.length > 0 && safeActiveTab === 'kasir'
            ? 'pb-36 lg:pb-8'
            : 'pb-24 lg:pb-8'
        }`}
      >
        {safeActiveTab === 'kasir' && (
          <CashierView
            products={products}
            categories={categories}
            cart={cart}
            todayTransactions={todayTransactions}
            activeShift={activeShift}
            heldOrders={heldOrders}
            onAddToCart={handleAddToCart}
            onUpdateQty={handleUpdateCartQty}
            onUpdateItemDiscount={handleUpdateItemDiscount}
            onClearCart={() => setCart([])}
            onOpenScanner={() =>
              setScannerState({ open: true, mode: 'cashier' })
            }
            onBarcodeScanned={handleBarcodeScannedInCashier}
            onOpenCheckout={() => setCheckoutOpen(true)}
            onOpenShiftModal={(tab = 'shift') => setShiftModal({ open: true, tab })}
            onHoldCart={handleHoldCart}
            onResumeHeldOrder={handleResumeHeldOrder}
            onDeleteHeldOrder={handleDeleteHeldOrder}
            onCallOrderReady={handleCallOrderReady}
            onCallCustomName={handleCallCustomName}
            onOpenOwnerWithdrawal={(fromCart) =>
              setOwnerWithdrawalModal({
                open: true,
                initialItems: fromCart ? cart : [],
                clearCartOnConfirm: fromCart && cart.length > 0,
              })
            }
          />
        )}

        {safeActiveTab === 'produk' && isAdmin && (
          <ProductsView
            products={products}
            categories={categories}
            onAddProduct={() =>
              setProductModal({ open: true, editing: null })
            }
            onEditProduct={(product) =>
              setProductModal({ open: true, editing: product })
            }
            onDeleteProduct={handleDeleteProduct}
            onAdjustStock={handleAdjustStock}
            onTogglePreparation={handleToggleProductPreparation}
            onCreateCategory={handleCreateCategory}
            onUpdateCategory={handleUpdateCategory}
            onDeleteCategory={handleDeleteCategory}
            onOpenStockPurchase={() => setStockPurchaseOpen(true)}
            onOpenCsvModal={() => setCsvModalOpen(true)}
            onOpenOwnerWithdrawal={(initialProduct) =>
              setOwnerWithdrawalModal({
                open: true,
                initialItems:
                  initialProduct && initialProduct.stock > 0
                    ? [{ product: initialProduct, qty: 1 }]
                    : [],
                clearCartOnConfirm: false,
              })
            }
            onOpenScannerLookup={() =>
              setScannerState({
                open: true,
                mode: 'input',
                onInputDetected: async (code) => {
                  const found = await findProductByBarcode(code);
                  if (found) {
                    setProductModal({ open: true, editing: found });
                  } else {
                    setProductModal({
                      open: true,
                      editing: null,
                      prefillBarcode: code,
                    });
                    showToast(
                      `Barcode ${code} belum ada. Lengkapi data untuk menambahkannya.`
                    );
                  }
                },
              })
            }
          />
        )}

        {safeActiveTab === 'laporan' && (
          <DailyReportView
            report={dailyReport}
            unpaidTransactions={unpaidTransactions}
            selectedDate={reportDate}
            isAdmin={isAdmin}
            storeName={settings.storeName}
            periodStartDate={periodStart}
            periodEndDate={periodEnd}
            periodReport={periodReport}
            onChangeDate={handleChangeReportDate}
            onLoadPeriodReport={handleLoadPeriodReport}
            onOpenReceipt={(tx) => setReceiptTx(tx)}
            onLookupReceipt={handleLookupReceipt}
            onOpenReceiptScanner={() =>
              setScannerState({
                open: true,
                mode: 'receipt',
                onInputDetected: handleLookupReceipt,
              })
            }
            onCallOrderReady={handleCallOrderReady}
            onRequestSettleDebt={(tx) => setSettleDebtTx(tx)}
            onRequestPartialReturn={(tx) => setPartialReturnTx(tx)}
            onVoidTransaction={handleVoidTransaction}
            onOpenShiftModal={(tab = 'shift') => setShiftModal({ open: true, tab })}
            onVoidExpense={handleVoidExpense}
            onOpenOwnerWithdrawal={() =>
              setOwnerWithdrawalModal({
                open: true,
                initialItems: [],
                clearCartOnConfirm: false,
              })
            }
            onVoidOwnerWithdrawal={handleVoidOwnerWithdrawal}
          />
        )}

        {safeActiveTab === 'pengaturan' && isAdmin && (
          <SettingsView
            settings={settings}
            currentUser={currentUser}
            products={products}
            onSaveSettings={handleSaveSettings}
            onToggleProductPreparation={handleToggleProductPreparation}
            onOpenProductsTab={() => setActiveTab('produk')}
            onAccountsChanged={async () => {
              await loadAllData();
            }}
            onDatabaseReloaded={async () => {
              setCart([]);
              setReceiptTx(null);
              setSettleDebtTx(null);
              setPartialReturnTx(null);
              setPeriodReport(null);
              const { adminExists } = await loadAllData();
              if (!adminExists) {
                setCurrentUser(null);
              }
            }}
          />
        )}
      </main>

      {/* Mobile Fixed Frosted iOS Tab Bar */}
      <nav
        aria-label="Navigasi utama"
        className="no-print ios-glass-strong fixed right-0 bottom-0 left-0 z-40 border-t border-white/80 lg:hidden pb-safe"
      >
        <div
          className={`grid h-[60px] items-center px-2 ${
            navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-2'
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = safeActiveTab === item.id;
            const showDebtDot = item.id === 'laporan' && unpaidTransactions.length > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-2xl transition ${
                  active
                    ? 'text-teal-700'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span
                  className={`relative flex h-7 w-11 items-center justify-center rounded-xl transition ${
                    active ? 'bg-teal-700/12' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {showDebtDot && (
                    <span className="absolute top-0.5 right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-md bg-amber-500 px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                      {unpaidTransactions.length}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-bold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="no-print ios-glass-dark fixed top-20 right-4 left-4 z-50 mx-auto max-w-md rounded-2xl px-4 py-3 text-xs font-medium text-white sm:left-auto">
          <div className="flex items-center justify-between gap-3">
            <span>{toast.message}</span>
            {isAdmin && toast.unknownBarcode && (
              <button
                type="button"
                onClick={() => {
                  const code = toast.unknownBarcode;
                  setToast(null);
                  setScannerState({ open: false, mode: 'cashier' });
                  setProductModal({
                    open: true,
                    editing: null,
                    prefillBarcode: code,
                  });
                }}
                className="min-h-[36px] rounded-xl bg-teal-600 px-3 text-xs font-bold text-white hover:bg-teal-500 whitespace-nowrap shrink-0"
              >
                Tambah
              </button>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <BarcodeScannerModal
        isOpen={scannerState.open}
        mode={scannerState.mode}
        barcodeProducts={barcodeProducts}
        onClose={() => setScannerState({ open: false, mode: 'cashier' })}
        onDetected={(code) => {
          if (
            (scannerState.mode === 'input' || scannerState.mode === 'receipt') &&
            scannerState.onInputDetected
          ) {
            playScanBeep(settings.soundEnabled);
            scannerState.onInputDetected(code);
          } else {
            handleBarcodeScannedInCashier(code);
          }
        }}
      />

      <CheckoutModal
        isOpen={checkoutOpen}
        items={cart}
        settings={effectiveSettings}
        currentUser={currentUser}
        onUserUpdated={(updatedUser) => setCurrentUser(updatedUser)}
        onClose={() => setCheckoutOpen(false)}
        onConfirmPayment={handleConfirmPayment}
      />

      <ReceiptModal
        transaction={receiptTx}
        settings={effectiveSettings}
        isAdmin={isAdmin}
        onSaveSettings={handleSaveSettings}
        onCallOrderReady={handleCallOrderReady}
        onRequestSettleDebt={(tx) => setSettleDebtTx(tx)}
        onRequestPartialReturn={(tx) => setPartialReturnTx(tx)}
        onClose={() => setReceiptTx(null)}
      />

      <SettleDebtModal
        transaction={settleDebtTx}
        onClose={() => setSettleDebtTx(null)}
        onConfirmSettle={handleConfirmSettleDebt}
      />

      <PartialReturnModal
        transaction={partialReturnTx}
        recordedBy={currentUser?.displayName || settings.cashierName}
        onClose={() => setPartialReturnTx(null)}
        onConfirmReturn={handleConfirmPartialReturn}
      />

      <ShiftExpenseModal
        isOpen={shiftModal.open}
        initialTab={shiftModal.tab}
        currentUser={currentUser}
        activeShift={activeShift}
        todayExpenses={dailyReport?.expenses || []}
        isAdmin={isAdmin}
        onClose={() => setShiftModal({ open: false, tab: 'shift' })}
        onOpenShift={handleOpenShift}
        onCloseShift={handleCloseShift}
        onCreateExpense={handleCreateExpense}
        onVoidExpense={handleVoidExpense}
      />

      {isAdmin && (
        <>
          <StockPurchaseModal
            isOpen={stockPurchaseOpen}
            products={products}
            currentUserName={currentUser?.displayName || settings.cashierName}
            onClose={() => setStockPurchaseOpen(false)}
            onConfirmPurchase={handleConfirmStockPurchase}
          />
          <ProductCsvModal
            isOpen={csvModalOpen}
            products={products}
            onClose={() => setCsvModalOpen(false)}
            onImportCsv={handleImportCsv}
          />
        </>
      )}

      <OwnerWithdrawalModal
        isOpen={ownerWithdrawalModal.open}
        products={products}
        categories={categories}
        defaultTakenBy={isAdmin ? currentUser?.displayName || 'Pemilik Toko' : 'Pemilik Toko'}
        initialItems={ownerWithdrawalModal.initialItems}
        onClose={() =>
          setOwnerWithdrawalModal({
            open: false,
            initialItems: [],
            clearCartOnConfirm: false,
          })
        }
        onOpenBarcodeScanner={(cb) =>
          setScannerState({
            open: true,
            mode: 'input',
            onInputDetected: cb,
          })
        }
        onConfirmWithdrawal={handleConfirmOwnerWithdrawal}
      />

      {isAdmin && (
        <ProductFormModal
          isOpen={productModal.open}
          editingProduct={
            productModal.editing
              ? productModal.editing
              : productModal.prefillBarcode
              ? {
                  id: '',
                  name: '',
                  categoryId: categories[0]?.id || '',
                  price: 0,
                  costPrice: 0,
                  stock: 20,
                  minStock: 5,
                  wholesaleMinQty: 0,
                  wholesalePrice: 0,
                  barcode: productModal.prefillBarcode,
                  unit: 'pcs',
                  imageData: '',
                  requiresPreparation: false,
                  isActive: true,
                  createdAt: '',
                  updatedAt: '',
                }
              : null
          }
          categories={categories}
          onClose={() => setProductModal({ open: false, editing: null })}
          onSave={async (data) => {
            await handleSaveProduct({
              ...data,
              id: data.id || undefined,
            });
          }}
          onCreateCategory={handleCreateCategory}
          onOpenBarcodeScanner={(cb) => {
            setScannerState({
              open: true,
              mode: 'input',
              onInputDetected: cb,
            });
          }}
        />
      )}
    </div>
  );
}
