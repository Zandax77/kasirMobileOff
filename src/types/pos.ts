export type PaymentMethod = 'tunai' | 'qris' | 'transfer' | 'ewallet' | 'hutang';

export type PaymentStatus = 'paid' | 'unpaid';

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: string;
}

export interface Product {
  id: string;
  name: string;
  categoryId: string;
  categoryName?: string;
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
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  product: Product;
  qty: number;
  itemDiscount?: number;
}

export interface HeldOrder {
  id: string;
  label: string;
  createdAt: string;
  cashierName: string;
  note: string;
  items: CartItem[];
}

export interface TransactionItem {
  id: string;
  transactionId: string;
  productId: string | null;
  productName: string;
  qty: number;
  returnedQty: number;
  price: number;
  costPrice: number;
  itemDiscount: number;
  isWholesale: boolean;
  subtotal: number;
  requiresPreparation?: boolean;
}

export interface Transaction {
  id: string;
  receiptNumber: string;
  createdAt: string;
  localDate: string;
  subtotal: number;
  discount: number;
  taxAmount: number;
  serviceChargeAmount: number;
  total: number;
  returnedAmount: number;
  paymentMethod: PaymentMethod;
  paidAmount: number;
  changeAmount: number;
  paymentStatus: PaymentStatus;
  dueDate: string;
  paidAt: string;
  settledMethod: string;
  customerName: string;
  customerPhone: string;
  cashierId?: string;
  cashierName?: string;
  note: string;
  status: 'completed' | 'void';
  requiresCall: boolean;
  orderReadyAt?: string;
  items: TransactionItem[];
}

export interface TransactionReturnItem {
  id: string;
  returnId: string;
  transactionItemId: string;
  productId: string | null;
  productName: string;
  qty: number;
  unitPrice: number;
  refundSubtotal: number;
}

export interface TransactionReturn {
  id: string;
  returnNumber: string;
  transactionId: string;
  receiptNumber: string;
  createdAt: string;
  localDate: string;
  reason: string;
  refundMethod: 'tunai' | 'potong_piutang';
  totalRefund: number;
  recordedBy: string;
  items: TransactionReturnItem[];
}

export interface CashierShift {
  id: string;
  openedAt: string;
  closedAt: string;
  localDate: string;
  cashierId: string;
  cashierName: string;
  openingCash: number;
  expectedCash: number;
  closingCash: number;
  cashDifference: number;
  notes: string;
  status: 'open' | 'closed';
}

export interface ShiftLiveSummary {
  shift: CashierShift;
  cashSalesTotal: number;
  cashSalesCount: number;
  cashSettlementTotal: number;
  cashRefundTotal: number;
  drawerExpenseTotal: number;
  expectedCash: number;
}

export interface OperationalExpense {
  id: string;
  expenseNumber: string;
  createdAt: string;
  localDate: string;
  category: string;
  description: string;
  amount: number;
  paidFromDrawer: boolean;
  recordedBy: string;
  status: 'completed' | 'void';
}

export interface StockPurchaseItem {
  id: string;
  purchaseId: string;
  productId: string | null;
  productName: string;
  unit: string;
  qty: number;
  unitCost: number;
  subtotal: number;
}

export interface StockPurchase {
  id: string;
  purchaseNumber: string;
  createdAt: string;
  localDate: string;
  supplierName: string;
  note: string;
  totalItems: number;
  totalCost: number;
  recordedBy: string;
  recordedAsExpense: boolean;
  items: StockPurchaseItem[];
}

export interface OwnerWithdrawalItem {
  id: string;
  withdrawalId: string;
  productId: string | null;
  productName: string;
  unit: string;
  qty: number;
  costPrice: number;
  retailPrice: number;
  costSubtotal: number;
  retailSubtotal: number;
}

export interface OwnerWithdrawal {
  id: string;
  withdrawalNumber: string;
  createdAt: string;
  localDate: string;
  totalItems: number;
  totalCost: number;
  totalRetail: number;
  takenBy: string;
  recordedBy: string;
  note: string;
  status: 'completed' | 'void';
  items: OwnerWithdrawalItem[];
}

export type UserRole = 'admin' | 'kasir';

export type CashierSecurityMode = 'fingerprint' | 'camera' | 'either';

export type VerificationMethod = 'fingerprint' | 'camera' | 'pin';

export interface UserAccount {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  biometricEnabled: boolean;
  webauthnCredentialId: string;
  cameraRefPhoto: string;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityLogEntry {
  id: string;
  userId: string;
  displayName: string;
  role: UserRole;
  action: 'login' | 'checkout';
  method: VerificationMethod;
  photoData: string;
  createdAt: string;
}

export interface StoreSettings {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  cashierName: string;
  receiptFooter: string;
  qrisMerchantName: string;
  qrisPayload: string;
  bankAccountInfo: string;
  ewalletInfo: string;
  soundEnabled: boolean;
  btPrinterName: string;
  btPrinterAddress: string;
  cashierSecurityMode: CashierSecurityMode;
  requireCashierBiometricOnCheckout: boolean;
  appLogoData: string;
  landingHeroImageData: string;
  taxRatePercent: number;
  serviceChargePercent: number;
}

export interface BluetoothPrinterDevice {
  name: string;
  address: string;
  bonded: boolean;
  isLikelyPrinter: boolean;
}

export interface AndroidReceiptBridge {
  printHtml?: (html: string, jobName: string) => void;
  savePngBase64?: (fileName: string, base64Data: string) => boolean;
  sharePngBase64?: (
    fileName: string,
    base64Data: string,
    title: string,
    text: string
  ) => boolean;
  shareText?: (title: string, text: string) => void;
  isBluetoothSupported?: () => boolean;
  isBluetoothEnabled?: () => boolean;
  hasBluetoothPermissions?: () => boolean;
  requestBluetoothPermissions?: () => void;
  enableBluetooth?: () => void;
  openBluetoothSettings?: () => void;
  getBondedBluetoothPrinters?: () => string;
  startBluetoothDiscovery?: () => boolean;
  stopBluetoothDiscovery?: () => void;
  printEscPosToAddress?: (
    address: string,
    base64Bytes: string,
    callbackId: string
  ) => void;
  getBiometricStatus?: () => string;
  authenticateBiometric?: (
    title: string,
    subtitle: string,
    callbackId: string
  ) => void;
  speakText?: (text: string, queue: boolean) => boolean;
}

declare global {
  interface Window {
    AndroidReceiptBridge?: AndroidReceiptBridge;
  }
}

export interface DailyRevenuePoint {
  date: string;
  shortLabel: string;
  revenue: number;
  profit: number;
  transactionCount: number;
}

export interface HourlyRevenuePoint {
  hour: number;
  label: string;
  revenue: number;
  transactionCount: number;
}

export interface CashierSalesSummary {
  cashierName: string;
  transactionCount: number;
  itemsSold: number;
  totalRevenue: number;
}

export interface DailyReportData {
  date: string;
  totalRevenue: number;
  totalProfit: number;
  totalExpenses: number;
  netProfit: number;
  transactionCount: number;
  itemsSold: number;
  unpaidCount: number;
  unpaidTotal: number;
  ownerWithdrawalCount: number;
  ownerWithdrawalItemsCount: number;
  ownerWithdrawalTotalCost: number;
  ownerWithdrawalTotalRetail: number;
  byPaymentMethod: Record<PaymentMethod, { count: number; total: number }>;
  byCashier: CashierSalesSummary[];
  topProducts: Array<{
    productName: string;
    qty: number;
    revenue: number;
  }>;
  byCategory: Array<{
    categoryName: string;
    qty: number;
    revenue: number;
  }>;
  dailyTrend: DailyRevenuePoint[];
  hourlyTrend: HourlyRevenuePoint[];
  transactions: Transaction[];
  ownerWithdrawals: OwnerWithdrawal[];
  expenses: OperationalExpense[];
  shifts: CashierShift[];
  returns: TransactionReturn[];
}

export interface PeriodReportData {
  startDate: string;
  endDate: string;
  totalRevenue: number;
  totalProfit: number;
  totalExpenses: number;
  netProfit: number;
  transactionCount: number;
  itemsSold: number;
  unpaidCount: number;
  unpaidTotal: number;
  ownerWithdrawalCount: number;
  ownerWithdrawalTotalCost: number;
  byPaymentMethod: Record<PaymentMethod, { count: number; total: number }>;
  byCashier: CashierSalesSummary[];
  topProducts: Array<{
    productName: string;
    qty: number;
    revenue: number;
  }>;
  byCategory: Array<{
    categoryName: string;
    qty: number;
    revenue: number;
  }>;
  dailyBreakdown: DailyRevenuePoint[];
  transactions: Transaction[];
  expenses: OperationalExpense[];
}

export type AppTab = 'kasir' | 'produk' | 'laporan' | 'pengaturan';
