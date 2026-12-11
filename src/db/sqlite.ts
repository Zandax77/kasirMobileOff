import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import type {
  CartItem,
  CashierSalesSummary,
  CashierShift,
  Category,
  DailyReportData,
  DailyRevenuePoint,
  HeldOrder,
  HourlyRevenuePoint,
  OperationalExpense,
  OwnerWithdrawal,
  OwnerWithdrawalItem,
  PaymentMethod,
  PaymentStatus,
  PeriodReportData,
  Product,
  SecurityLogEntry,
  ShiftLiveSummary,
  StockPurchase,
  StockPurchaseItem,
  StoreSettings,
  Transaction,
  TransactionItem,
  TransactionReturn,
  TransactionReturnItem,
  UserAccount,
  UserRole,
} from '../types/pos';
import {
  calculateCartTotals,
  formatShortDayLabel,
  generateId,
  getEffectiveCartItemPricing,
  getLocalDateString,
  isSafeRasterImageDataUrl,
  type ParsedCsvProductRow,
} from '../utils/format';
import { hashCredential, verifyCredential } from '../utils/auth';

const IDB_NAME = 'LokaKasirSQLiteStore';
const IDB_STORE = 'databases';
const IDB_KEY = 'main_sqlite_db';

let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;

function openIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadDatabaseBytes(): Promise<Uint8Array | null> {
  try {
    const idb = await openIndexedDB();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        const res = req.result;
        if (res instanceof Uint8Array) resolve(res);
        else if (res instanceof ArrayBuffer) resolve(new Uint8Array(res));
        else resolve(null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function saveDatabaseBytes(bytes: Uint8Array): Promise<void> {
  const idb = await openIndexedDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(bytes, IDB_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function createSchema(db: Database): void {
  db.run(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category_id TEXT NOT NULL,
      price INTEGER NOT NULL,
      cost_price INTEGER DEFAULT 0,
      stock INTEGER DEFAULT 0,
      barcode TEXT DEFAULT '',
      unit TEXT DEFAULT 'pcs',
      image_data TEXT DEFAULT '',
      requires_preparation INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      receipt_number TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL,
      local_date TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      discount INTEGER DEFAULT 0,
      total INTEGER NOT NULL,
      payment_method TEXT NOT NULL,
      paid_amount INTEGER NOT NULL,
      change_amount INTEGER DEFAULT 0,
      payment_status TEXT DEFAULT 'paid',
      due_date TEXT DEFAULT '',
      paid_at TEXT DEFAULT '',
      settled_method TEXT DEFAULT '',
      customer_name TEXT DEFAULT '',
      note TEXT DEFAULT '',
      status TEXT DEFAULT 'completed',
      requires_call INTEGER DEFAULT 1,
      order_ready_at TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(local_date);

    CREATE TABLE IF NOT EXISTS transaction_items (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL,
      product_id TEXT,
      product_name TEXT NOT NULL,
      qty INTEGER NOT NULL,
      price INTEGER NOT NULL,
      cost_price INTEGER DEFAULT 0,
      subtotal INTEGER NOT NULL,
      requires_preparation INTEGER DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_tx_items_tx_id ON transaction_items(transaction_id);

    CREATE TABLE IF NOT EXISTS store_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      biometric_enabled INTEGER DEFAULT 1,
      webauthn_credential_id TEXT DEFAULT '',
      camera_ref_photo TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      action TEXT NOT NULL,
      method TEXT NOT NULL,
      photo_data TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS owner_withdrawals (
      id TEXT PRIMARY KEY,
      withdrawal_number TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL,
      local_date TEXT NOT NULL,
      total_items INTEGER NOT NULL,
      total_cost INTEGER NOT NULL,
      total_retail INTEGER NOT NULL,
      taken_by TEXT NOT NULL,
      recorded_by TEXT DEFAULT '',
      note TEXT DEFAULT '',
      status TEXT DEFAULT 'completed'
    );

    CREATE INDEX IF NOT EXISTS idx_owner_withdrawals_date ON owner_withdrawals(local_date);

    CREATE TABLE IF NOT EXISTS owner_withdrawal_items (
      id TEXT PRIMARY KEY,
      withdrawal_id TEXT NOT NULL,
      product_id TEXT,
      product_name TEXT NOT NULL,
      unit TEXT DEFAULT 'pcs',
      qty INTEGER NOT NULL,
      cost_price INTEGER DEFAULT 0,
      retail_price INTEGER NOT NULL,
      cost_subtotal INTEGER NOT NULL,
      retail_subtotal INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_owner_withdrawal_items_wid ON owner_withdrawal_items(withdrawal_id);

    CREATE TABLE IF NOT EXISTS held_orders (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      cashier_name TEXT DEFAULT '',
      note TEXT DEFAULT '',
      items_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cashier_shifts (
      id TEXT PRIMARY KEY,
      opened_at TEXT NOT NULL,
      closed_at TEXT DEFAULT '',
      local_date TEXT NOT NULL,
      cashier_id TEXT DEFAULT '',
      cashier_name TEXT NOT NULL,
      opening_cash INTEGER DEFAULT 0,
      expected_cash INTEGER DEFAULT 0,
      closing_cash INTEGER DEFAULT 0,
      cash_difference INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      status TEXT DEFAULT 'open'
    );

    CREATE INDEX IF NOT EXISTS idx_shifts_status_date ON cashier_shifts(status, local_date);

    CREATE TABLE IF NOT EXISTS operational_expenses (
      id TEXT PRIMARY KEY,
      expense_number TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL,
      local_date TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount INTEGER NOT NULL,
      paid_from_drawer INTEGER DEFAULT 1,
      recorded_by TEXT DEFAULT '',
      status TEXT DEFAULT 'completed'
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_date ON operational_expenses(local_date);

    CREATE TABLE IF NOT EXISTS stock_purchases (
      id TEXT PRIMARY KEY,
      purchase_number TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL,
      local_date TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      note TEXT DEFAULT '',
      total_items INTEGER NOT NULL,
      total_cost INTEGER NOT NULL,
      recorded_by TEXT DEFAULT '',
      recorded_as_expense INTEGER DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_purchases_date ON stock_purchases(local_date);

    CREATE TABLE IF NOT EXISTS stock_purchase_items (
      id TEXT PRIMARY KEY,
      purchase_id TEXT NOT NULL,
      product_id TEXT,
      product_name TEXT NOT NULL,
      unit TEXT DEFAULT 'pcs',
      qty INTEGER NOT NULL,
      unit_cost INTEGER DEFAULT 0,
      subtotal INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_purchase_items_pid ON stock_purchase_items(purchase_id);

    CREATE TABLE IF NOT EXISTS transaction_returns (
      id TEXT PRIMARY KEY,
      return_number TEXT UNIQUE NOT NULL,
      transaction_id TEXT NOT NULL,
      receipt_number TEXT NOT NULL,
      created_at TEXT NOT NULL,
      local_date TEXT NOT NULL,
      reason TEXT DEFAULT '',
      refund_method TEXT DEFAULT 'tunai',
      total_refund INTEGER NOT NULL,
      recorded_by TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_returns_tx ON transaction_returns(transaction_id);
    CREATE INDEX IF NOT EXISTS idx_returns_date ON transaction_returns(local_date);

    CREATE TABLE IF NOT EXISTS transaction_return_items (
      id TEXT PRIMARY KEY,
      return_id TEXT NOT NULL,
      transaction_item_id TEXT NOT NULL,
      product_id TEXT,
      product_name TEXT NOT NULL,
      qty INTEGER NOT NULL,
      unit_price INTEGER NOT NULL,
      refund_subtotal INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_return_items_rid ON transaction_return_items(return_id);
  `);

  const prodCols = queryRows<{ name: string }>(
    db,
    'PRAGMA table_info(products)'
  );
  if (!prodCols.some((c) => c.name === 'requires_preparation')) {
    db.run(
      'ALTER TABLE products ADD COLUMN requires_preparation INTEGER DEFAULT 1'
    );
    db.run(
      "UPDATE products SET requires_preparation = 0 WHERE category_id = 'cat_kemasan' OR id IN ('prod_air', 'prod_tehbotol', 'prod_keripik')"
    );
  }
  if (!prodCols.some((c) => c.name === 'min_stock')) {
    db.run('ALTER TABLE products ADD COLUMN min_stock INTEGER DEFAULT 5');
  }
  if (!prodCols.some((c) => c.name === 'wholesale_min_qty')) {
    db.run(
      'ALTER TABLE products ADD COLUMN wholesale_min_qty INTEGER DEFAULT 0'
    );
  }
  if (!prodCols.some((c) => c.name === 'wholesale_price')) {
    db.run('ALTER TABLE products ADD COLUMN wholesale_price INTEGER DEFAULT 0');
  }

  const txItemCols = queryRows<{ name: string }>(
    db,
    'PRAGMA table_info(transaction_items)'
  );
  if (!txItemCols.some((c) => c.name === 'requires_preparation')) {
    db.run(
      'ALTER TABLE transaction_items ADD COLUMN requires_preparation INTEGER DEFAULT 1'
    );
    db.run(
      `UPDATE transaction_items
       SET requires_preparation = COALESCE(
         (SELECT p.requires_preparation FROM products p WHERE p.id = transaction_items.product_id),
         1
       )`
    );
  }
  if (!txItemCols.some((c) => c.name === 'returned_qty')) {
    db.run(
      'ALTER TABLE transaction_items ADD COLUMN returned_qty INTEGER DEFAULT 0'
    );
  }
  if (!txItemCols.some((c) => c.name === 'item_discount')) {
    db.run(
      'ALTER TABLE transaction_items ADD COLUMN item_discount INTEGER DEFAULT 0'
    );
  }
  if (!txItemCols.some((c) => c.name === 'is_wholesale')) {
    db.run(
      'ALTER TABLE transaction_items ADD COLUMN is_wholesale INTEGER DEFAULT 0'
    );
  }

  const txCols = queryRows<{ name: string }>(
    db,
    'PRAGMA table_info(transactions)'
  );
  if (!txCols.some((c) => c.name === 'order_ready_at')) {
    db.run(
      "ALTER TABLE transactions ADD COLUMN order_ready_at TEXT DEFAULT ''"
    );
  }
  if (!txCols.some((c) => c.name === 'requires_call')) {
    db.run(
      'ALTER TABLE transactions ADD COLUMN requires_call INTEGER DEFAULT 1'
    );
    db.run(
      `UPDATE transactions
       SET requires_call = 0
       WHERE NOT EXISTS (
         SELECT 1
         FROM transaction_items ti
         LEFT JOIN products p ON p.id = ti.product_id
         WHERE ti.transaction_id = transactions.id
           AND COALESCE(ti.requires_preparation, p.requires_preparation, 1) = 1
       )`
    );
  }
  if (!txCols.some((c) => c.name === 'payment_status')) {
    db.run(
      "ALTER TABLE transactions ADD COLUMN payment_status TEXT DEFAULT 'paid'"
    );
  }
  if (!txCols.some((c) => c.name === 'due_date')) {
    db.run("ALTER TABLE transactions ADD COLUMN due_date TEXT DEFAULT ''");
  }
  if (!txCols.some((c) => c.name === 'paid_at')) {
    db.run("ALTER TABLE transactions ADD COLUMN paid_at TEXT DEFAULT ''");
    db.run(
      "UPDATE transactions SET paid_at = created_at WHERE COALESCE(payment_status, 'paid') = 'paid' AND (paid_at IS NULL OR paid_at = '')"
    );
  }
  if (!txCols.some((c) => c.name === 'settled_method')) {
    db.run(
      "ALTER TABLE transactions ADD COLUMN settled_method TEXT DEFAULT ''"
    );
  }
  if (!txCols.some((c) => c.name === 'tax_amount')) {
    db.run('ALTER TABLE transactions ADD COLUMN tax_amount INTEGER DEFAULT 0');
  }
  if (!txCols.some((c) => c.name === 'service_charge_amount')) {
    db.run(
      'ALTER TABLE transactions ADD COLUMN service_charge_amount INTEGER DEFAULT 0'
    );
  }
  if (!txCols.some((c) => c.name === 'returned_amount')) {
    db.run(
      'ALTER TABLE transactions ADD COLUMN returned_amount INTEGER DEFAULT 0'
    );
  }
  if (!txCols.some((c) => c.name === 'customer_phone')) {
    db.run(
      "ALTER TABLE transactions ADD COLUMN customer_phone TEXT DEFAULT ''"
    );
  }
  if (!txCols.some((c) => c.name === 'cashier_id')) {
    db.run("ALTER TABLE transactions ADD COLUMN cashier_id TEXT DEFAULT ''");
  }
  if (!txCols.some((c) => c.name === 'cashier_name')) {
    db.run(
      "ALTER TABLE transactions ADD COLUMN cashier_name TEXT DEFAULT ''"
    );
  }
  db.run(
    'CREATE INDEX IF NOT EXISTS idx_transactions_payment_status ON transactions(payment_status, due_date)'
  );
  db.run(
    'CREATE INDEX IF NOT EXISTS idx_transactions_cashier ON transactions(cashier_name)'
  );
}

function seedInitialData(db: Database): void {
  const now = new Date().toISOString();
  const today = getLocalDateString();

  const categories: Array<[string, string, number]> = [
    ['cat_makanan', 'Makanan', 1],
    ['cat_minuman', 'Minuman', 2],
    ['cat_camilan', 'Camilan', 3],
    ['cat_kemasan', 'Produk Kemasan', 4],
  ];

  for (const [id, name, sortOrder] of categories) {
    db.run(
      'INSERT OR IGNORE INTO categories (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)',
      [id, name, sortOrder, now]
    );
  }

  const products: Array<
    [string, string, string, number, number, number, string, string, string, number]
  > = [
    [
      'prod_nasgor',
      'Nasi Goreng Spesial',
      'cat_makanan',
      18000,
      10000,
      35,
      '',
      'porsi',
      '/src/assets/images/nasi_goreng_spesial_1795700559413.jpg',
      1,
    ],
    [
      'prod_geprek',
      'Ayam Geprek Sambal',
      'cat_makanan',
      20000,
      11500,
      28,
      '',
      'porsi',
      '/src/assets/images/ayam_geprek_sambal_1795700560098.jpg',
      1,
    ],
    [
      'prod_kopi',
      'Es Kopi Susu Gula Aren',
      'cat_minuman',
      15000,
      7000,
      45,
      '',
      'gelas',
      '/src/assets/images/es_kopi_susu_1795700561373.jpg',
      1,
    ],
    [
      'prod_esteh',
      'Es Teh Manis Jumbo',
      'cat_minuman',
      6000,
      2000,
      80,
      '',
      'gelas',
      '/src/assets/images/es_teh_manis_1795700560873.jpg',
      1,
    ],
    [
      'prod_pisang',
      'Pisang Goreng Keju',
      'cat_camilan',
      14000,
      6500,
      25,
      '',
      'porsi',
      '/src/assets/images/pisang_goreng_keju_1795700561593.jpg',
      1,
    ],
    [
      'prod_air',
      'Air Mineral Botol 600ml',
      'cat_kemasan',
      4000,
      2500,
      60,
      '8992761139018',
      'botol',
      '',
      0,
    ],
    [
      'prod_tehbotol',
      'Teh Kemasan Botol 350ml',
      'cat_kemasan',
      6000,
      4000,
      48,
      '8996001301210',
      'botol',
      '',
      0,
    ],
    [
      'prod_keripik',
      'Keripik Singkong Balado 100g',
      'cat_kemasan',
      12000,
      8000,
      24,
      '8992741902113',
      'bungkus',
      '',
      0,
    ],
  ];

  for (const p of products) {
    db.run(
      `INSERT OR IGNORE INTO products
      (id, name, category_id, price, cost_price, stock, barcode, unit, image_data, requires_preparation, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [...p, now, now]
    );
  }

  const defaultSettings: Record<string, string> = {
    storeName: 'Kedai Nusantara UMKM',
    storeAddress: 'Jl. Merdeka No. 45, Bandung',
    storePhone: '0812-3456-7890',
    cashierName: 'Kasir Utama',
    receiptFooter: 'Simpan struk ini sebagai bukti pembayaran.',
    qrisMerchantName: 'Kedai Nusantara UMKM',
    qrisPayload: '',
    bankAccountInfo: 'BCA 1234567890 a.n. Kedai Nusantara',
    ewalletInfo: 'GoPay / DANA / OVO: 0812-3456-7890',
    soundEnabled: 'true',
    btPrinterName: '',
    btPrinterAddress: '',
    cashierSecurityMode: 'either',
    requireCashierBiometricOnCheckout: 'true',
    appLogoData: '',
    landingHeroImageData: '',
    taxRatePercent: '0',
    serviceChargePercent: '0',
    skipAutoSeed: 'false',
  };

  for (const [k, v] of Object.entries(defaultSettings)) {
    db.run('INSERT OR IGNORE INTO store_settings (key, value) VALUES (?, ?)', [k, v]);
  }

  // Seed 2 realistic sample transactions for today so Daily Report is immediately informative
  const tx1Time = new Date(Date.now() - 1000 * 60 * 95).toISOString();
  const tx2Time = new Date(Date.now() - 1000 * 60 * 35).toISOString();

  db.run(
    `INSERT OR IGNORE INTO transactions
    (id, receipt_number, created_at, local_date, subtotal, discount, total, payment_method, paid_amount, change_amount, customer_name, note, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')`,
    ['tx_seed_1', 'INV-0001', tx1Time, today, 33000, 0, 33000, 'tunai', 50000, 17000, 'Budi', '']
  );
  db.run(
    `INSERT OR IGNORE INTO transaction_items
    (id, transaction_id, product_id, product_name, qty, price, cost_price, subtotal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ['txi_seed_1a', 'tx_seed_1', 'prod_nasgor', 'Nasi Goreng Spesial', 1, 18000, 10000, 18000]
  );
  db.run(
    `INSERT OR IGNORE INTO transaction_items
    (id, transaction_id, product_id, product_name, qty, price, cost_price, subtotal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ['txi_seed_1b', 'tx_seed_1', 'prod_kopi', 'Es Kopi Susu Gula Aren', 1, 15000, 7000, 15000]
  );

  db.run(
    `INSERT OR IGNORE INTO transactions
    (id, receipt_number, created_at, local_date, subtotal, discount, total, payment_method, paid_amount, change_amount, customer_name, note, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')`,
    ['tx_seed_2', 'INV-0002', tx2Time, today, 40000, 0, 40000, 'qris', 40000, 0, 'Siti', '']
  );
  db.run(
    `INSERT OR IGNORE INTO transaction_items
    (id, transaction_id, product_id, product_name, qty, price, cost_price, subtotal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ['txi_seed_2a', 'tx_seed_2', 'prod_geprek', 'Ayam Geprek Sambal', 1, 20000, 11500, 20000]
  );
  db.run(
    `INSERT OR IGNORE INTO transaction_items
    (id, transaction_id, product_id, product_name, qty, price, cost_price, subtotal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ['txi_seed_2b', 'tx_seed_2', 'prod_pisang', 'Pisang Goreng Keju', 1, 14000, 6500, 14000]
  );
  db.run(
    `INSERT OR IGNORE INTO transaction_items
    (id, transaction_id, product_id, product_name, qty, price, cost_price, subtotal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ['txi_seed_2c', 'tx_seed_2', 'prod_esteh', 'Es Teh Manis Jumbo', 1, 6000, 2000, 6000]
  );

  // Seed historical transactions across the past 5 days for the 7-day revenue bar chart
  const historicalSeeds: Array<{
    daysAgo: number;
    receipt: string;
    method: PaymentMethod;
    items: Array<[string, string, number, number, number]>;
  }> = [
    {
      daysAgo: 1,
      receipt: 'INV-0000A',
      method: 'qris',
      items: [
        ['prod_nasgor', 'Nasi Goreng Spesial', 3, 18000, 10000],
        ['prod_kopi', 'Es Kopi Susu Gula Aren', 4, 15000, 7000],
      ],
    },
    {
      daysAgo: 2,
      receipt: 'INV-0000B',
      method: 'tunai',
      items: [
        ['prod_geprek', 'Ayam Geprek Sambal', 4, 20000, 11500],
        ['prod_esteh', 'Es Teh Manis Jumbo', 5, 6000, 2000],
        ['prod_pisang', 'Pisang Goreng Keju', 2, 14000, 6500],
      ],
    },
    {
      daysAgo: 3,
      receipt: 'INV-0000C',
      method: 'ewallet',
      items: [
        ['prod_nasgor', 'Nasi Goreng Spesial', 2, 18000, 10000],
        ['prod_pisang', 'Pisang Goreng Keju', 3, 14000, 6500],
      ],
    },
    {
      daysAgo: 4,
      receipt: 'INV-0000D',
      method: 'tunai',
      items: [
        ['prod_geprek', 'Ayam Geprek Sambal', 3, 20000, 11500],
        ['prod_kopi', 'Es Kopi Susu Gula Aren', 3, 15000, 7000],
        ['prod_air', 'Air Mineral Botol 600ml', 4, 4000, 2500],
      ],
    },
    {
      daysAgo: 5,
      receipt: 'INV-0000E',
      method: 'qris',
      items: [
        ['prod_nasgor', 'Nasi Goreng Spesial', 2, 18000, 10000],
        ['prod_esteh', 'Es Teh Manis Jumbo', 4, 6000, 2000],
      ],
    },
  ];

  historicalSeeds.forEach((h, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - h.daysAgo);
    d.setHours(13 + idx, 15, 0, 0);
    const localDateStr = getLocalDateString(d);
    const totalAmt = h.items.reduce((sum, it) => sum + it[2] * it[3], 0);
    const txId = `tx_hist_${h.daysAgo}`;

    db.run(
      `INSERT OR IGNORE INTO transactions
      (id, receipt_number, created_at, local_date, subtotal, discount, total, payment_method, paid_amount, change_amount, customer_name, note, status)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 0, 'Pelanggan', '', 'completed')`,
      [txId, h.receipt, d.toISOString(), localDateStr, totalAmt, totalAmt, h.method, totalAmt]
    );

    h.items.forEach((it, itemIdx) => {
      db.run(
        `INSERT OR IGNORE INTO transaction_items
        (id, transaction_id, product_id, product_name, qty, price, cost_price, subtotal)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [`${txId}_i${itemIdx}`, txId, it[0], it[1], it[2], it[3], it[4], it[2] * it[3]]
      );
    });
  });
}

export async function getDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const SQL = await initSqlJs({
      locateFile: () => '/sql-wasm.wasm',
    });

    const savedBytes = await loadDatabaseBytes();
    const db = savedBytes ? new SQL.Database(savedBytes) : new SQL.Database();
    createSchema(db);

    if (!savedBytes) {
      seedInitialData(db);
      await saveDatabaseBytes(db.export());
    } else {
      // Ensure any new schema columns or default settings exist
      const skipRes = db.exec(
        "SELECT value FROM store_settings WHERE key = 'skipAutoSeed' LIMIT 1"
      );
      const skipAutoSeed =
        String(skipRes[0]?.values[0]?.[0] ?? '') === 'true';
      const countRes = db.exec('SELECT COUNT(*) FROM categories');
      const catCount = Number(countRes[0]?.values[0]?.[0] ?? 0);
      if (catCount === 0 && !skipAutoSeed) {
        seedInitialData(db);
        await saveDatabaseBytes(db.export());
      }
    }

    dbInstance = db;
    return db;
  })();

  return initPromise;
}

async function persistDb(): Promise<void> {
  if (!dbInstance) return;
  const bytes = dbInstance.export();
  await saveDatabaseBytes(bytes);
}

function queryRows<T>(db: Database, sql: string, params: SqlValue[] = []): T[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as unknown as T);
  }
  stmt.free();
  return rows;
}

// --- CATEGORIES ---

export async function getCategories(): Promise<Category[]> {
  const db = await getDatabase();
  const rows = queryRows<{
    id: string;
    name: string;
    sort_order: number;
    created_at: string;
  }>(db, 'SELECT * FROM categories ORDER BY sort_order ASC, name ASC');

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    sortOrder: Number(r.sort_order),
    createdAt: r.created_at,
  }));
}

export async function createCategory(name: string): Promise<Category> {
  const db = await getDatabase();
  const id = generateId('cat');
  const now = new Date().toISOString();
  const maxRes = db.exec('SELECT COALESCE(MAX(sort_order), 0) FROM categories');
  const nextOrder = Number(maxRes[0]?.values[0]?.[0] ?? 0) + 1;

  db.run(
    'INSERT INTO categories (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)',
    [id, name.trim(), nextOrder, now]
  );
  await persistDb();
  return { id, name: name.trim(), sortOrder: nextOrder, createdAt: now };
}

export async function updateCategory(id: string, name: string): Promise<void> {
  const db = await getDatabase();
  db.run('UPDATE categories SET name = ? WHERE id = ?', [name.trim(), id]);
  await persistDb();
}

export async function deleteCategory(id: string): Promise<void> {
  const db = await getDatabase();
  const fallback = queryRows<{ id: string }>(
    db,
    'SELECT id FROM categories WHERE id != ? ORDER BY sort_order ASC LIMIT 1',
    [id]
  );
  if (fallback[0]) {
    db.run('UPDATE products SET category_id = ? WHERE category_id = ?', [fallback[0].id, id]);
  }
  db.run('DELETE FROM categories WHERE id = ?', [id]);
  await persistDb();
}

// --- PRODUCTS ---

interface RawProductRow {
  id: string;
  name: string;
  category_id: string;
  category_name: string | null;
  price: number;
  cost_price: number;
  stock: number;
  min_stock?: number | null;
  wholesale_min_qty?: number | null;
  wholesale_price?: number | null;
  barcode: string;
  unit: string;
  image_data: string;
  requires_preparation: number | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function mapRawProductRow(r: RawProductRow): Product {
  return {
    id: r.id,
    name: r.name,
    categoryId: r.category_id,
    categoryName: r.category_name ?? 'Lainnya',
    price: Number(r.price),
    costPrice: Number(r.cost_price),
    stock: Number(r.stock),
    minStock: Math.max(0, Number(r.min_stock ?? 5)),
    wholesaleMinQty: Math.max(0, Number(r.wholesale_min_qty ?? 0)),
    wholesalePrice: Math.max(0, Number(r.wholesale_price ?? 0)),
    barcode: r.barcode || '',
    unit: r.unit || 'pcs',
    imageData: r.image_data || '',
    requiresPreparation: Number(r.requires_preparation ?? 1) === 1,
    isActive: Number(r.is_active) === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function getProducts(includeInactive = false): Promise<Product[]> {
  const db = await getDatabase();
  const where = includeInactive ? '' : 'WHERE p.is_active = 1';
  const rows = queryRows<RawProductRow>(
    db,
    `SELECT p.*, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     ${where}
     ORDER BY c.sort_order ASC, p.name ASC`
  );

  return rows.map(mapRawProductRow);
}

export async function findProductByBarcode(barcode: string): Promise<Product | null> {
  const db = await getDatabase();
  const clean = barcode.trim();
  if (!clean) return null;
  const rows = queryRows<RawProductRow>(
    db,
    `SELECT p.*, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.barcode = ? AND p.is_active = 1
     LIMIT 1`,
    [clean]
  );

  if (!rows[0]) return null;
  return mapRawProductRow(rows[0]);
}

export interface UpsertProductInput {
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
}

export async function saveProduct(input: UpsertProductInput): Promise<Product> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  const id = input.id || generateId('prod');
  const requiresPrepInt = input.requiresPreparation ? 1 : 0;
  const minStockVal = Math.max(0, Math.round(input.minStock ?? 5));
  const wholesaleMinQtyVal = Math.max(0, Math.round(input.wholesaleMinQty ?? 0));
  const wholesalePriceVal =
    wholesaleMinQtyVal > 1 ? Math.max(0, Math.round(input.wholesalePrice ?? 0)) : 0;

  if (input.id) {
    db.run(
      `UPDATE products
       SET name = ?, category_id = ?, price = ?, cost_price = ?, stock = ?, min_stock = ?, wholesale_min_qty = ?, wholesale_price = ?, barcode = ?, unit = ?, image_data = ?, requires_preparation = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.name.trim(),
        input.categoryId,
        Math.round(input.price),
        Math.round(input.costPrice),
        Math.round(input.stock),
        minStockVal,
        wholesaleMinQtyVal,
        wholesalePriceVal,
        input.barcode.trim(),
        input.unit.trim() || 'pcs',
        input.imageData,
        requiresPrepInt,
        now,
        id,
      ]
    );
  } else {
    db.run(
      `INSERT INTO products
      (id, name, category_id, price, cost_price, stock, min_stock, wholesale_min_qty, wholesale_price, barcode, unit, image_data, requires_preparation, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        id,
        input.name.trim(),
        input.categoryId,
        Math.round(input.price),
        Math.round(input.costPrice),
        Math.round(input.stock),
        minStockVal,
        wholesaleMinQtyVal,
        wholesalePriceVal,
        input.barcode.trim(),
        input.unit.trim() || 'pcs',
        input.imageData,
        requiresPrepInt,
        now,
        now,
      ]
    );
  }

  await persistDb();
  const all = await getProducts(true);
  const found = all.find((p) => p.id === id);
  if (!found) throw new Error('Produk gagal disimpan');
  return found;
}

export async function bulkImportProductsCsv(
  rows: ParsedCsvProductRow[]
): Promise<{ createdCount: number; updatedCount: number }> {
  if (rows.length === 0) {
    return { createdCount: 0, updatedCount: 0 };
  }
  const db = await getDatabase();
  const now = new Date().toISOString();

  const existingCats = queryRows<{ id: string; name: string; sort_order: number }>(
    db,
    'SELECT id, name, sort_order FROM categories ORDER BY sort_order ASC'
  );
  const catMap = new Map<string, string>();
  let maxOrder = 0;
  for (const c of existingCats) {
    catMap.set(c.name.trim().toLowerCase(), c.id);
    if (Number(c.sort_order) > maxOrder) maxOrder = Number(c.sort_order);
  }

  const existingProds = queryRows<{ id: string; name: string; barcode: string }>(
    db,
    'SELECT id, name, barcode FROM products WHERE is_active = 1'
  );
  const byBarcode = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const p of existingProds) {
    if (p.barcode) byBarcode.set(p.barcode.trim().toLowerCase(), p.id);
    byName.set(p.name.trim().toLowerCase(), p.id);
  }

  let createdCount = 0;
  let updatedCount = 0;

  db.run('BEGIN TRANSACTION');
  try {
    for (const row of rows) {
      const catKey = (row.categoryName || 'Umum').trim().toLowerCase();
      let categoryId = catMap.get(catKey);
      if (!categoryId) {
        categoryId = generateId('cat');
        maxOrder += 1;
        db.run(
          'INSERT INTO categories (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)',
          [categoryId, row.categoryName.trim() || 'Umum', maxOrder, now]
        );
        catMap.set(catKey, categoryId);
      }

      const cleanBarcode = row.barcode.trim();
      const matchId =
        (cleanBarcode ? byBarcode.get(cleanBarcode.toLowerCase()) : undefined) ||
        byName.get(row.name.trim().toLowerCase());

      const wholesaleMinQty = Math.max(0, Math.round(row.wholesaleMinQty || 0));
      const wholesalePrice =
        wholesaleMinQty > 1 ? Math.max(0, Math.round(row.wholesalePrice || 0)) : 0;

      if (matchId) {
        db.run(
          `UPDATE products
           SET name = ?, category_id = ?, price = ?, cost_price = ?, stock = ?, min_stock = ?, wholesale_min_qty = ?, wholesale_price = ?, barcode = ?, unit = ?, requires_preparation = ?, updated_at = ?
           WHERE id = ?`,
          [
            row.name.trim(),
            categoryId,
            Math.round(row.price),
            Math.round(row.costPrice),
            Math.round(row.stock),
            Math.max(0, Math.round(row.minStock)),
            wholesaleMinQty,
            wholesalePrice,
            cleanBarcode,
            row.unit.trim() || 'pcs',
            row.requiresPreparation ? 1 : 0,
            now,
            matchId,
          ]
        );
        updatedCount++;
      } else {
        const newId = generateId('prod');
        db.run(
          `INSERT INTO products
          (id, name, category_id, price, cost_price, stock, min_stock, wholesale_min_qty, wholesale_price, barcode, unit, image_data, requires_preparation, is_active, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 1, ?, ?)`,
          [
            newId,
            row.name.trim(),
            categoryId,
            Math.round(row.price),
            Math.round(row.costPrice),
            Math.round(row.stock),
            Math.max(0, Math.round(row.minStock)),
            wholesaleMinQty,
            wholesalePrice,
            cleanBarcode,
            row.unit.trim() || 'pcs',
            row.requiresPreparation ? 1 : 0,
            now,
            now,
          ]
        );
        byName.set(row.name.trim().toLowerCase(), newId);
        if (cleanBarcode) byBarcode.set(cleanBarcode.toLowerCase(), newId);
        createdCount++;
      }
    }
    db.run('COMMIT');
    await persistDb();
    return { createdCount, updatedCount };
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

export async function adjustProductStock(id: string, delta: number): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  db.run(
    'UPDATE products SET stock = MAX(0, stock + ?), updated_at = ? WHERE id = ?',
    [delta, now, id]
  );
  await persistDb();
}

export async function updateProductRequiresPreparation(
  id: string,
  requiresPreparation: boolean
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  db.run(
    'UPDATE products SET requires_preparation = ?, updated_at = ? WHERE id = ?',
    [requiresPreparation ? 1 : 0, now, id]
  );
  await persistDb();
}

export async function deleteProduct(id: string): Promise<void> {
  const db = await getDatabase();
  db.run('UPDATE products SET is_active = 0, updated_at = ? WHERE id = ?', [
    new Date().toISOString(),
    id,
  ]);
  await persistDb();
}

// --- TRANSACTIONS & DAILY REPORT ---

export interface CreateTransactionInput {
  items: CartItem[];
  discount: number;
  paymentMethod: PaymentMethod;
  paidAmount: number;
  customerName: string;
  customerPhone?: string;
  cashierId?: string;
  cashierName?: string;
  taxRatePercent?: number;
  serviceChargePercent?: number;
  note: string;
  dueDate?: string;
  requiresCall?: boolean;
}

interface RawTransactionRow {
  id: string;
  receipt_number: string;
  created_at: string;
  local_date: string;
  subtotal: number;
  discount: number;
  tax_amount?: number | null;
  service_charge_amount?: number | null;
  total: number;
  returned_amount?: number | null;
  payment_method: PaymentMethod;
  paid_amount: number;
  change_amount: number;
  payment_status?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
  settled_method?: string | null;
  customer_name: string;
  customer_phone?: string | null;
  cashier_id?: string | null;
  cashier_name?: string | null;
  note: string;
  status: 'completed' | 'void';
  requires_call: number | null;
  order_ready_at: string | null;
}

function hydrateTransactionRow(db: Database, r: RawTransactionRow): Transaction {
  const itemsRows = queryRows<{
    id: string;
    transaction_id: string;
    product_id: string | null;
    product_name: string;
    qty: number;
    returned_qty?: number | null;
    price: number;
    cost_price: number;
    item_discount?: number | null;
    is_wholesale?: number | null;
    subtotal: number;
    requires_preparation: number | null;
  }>(db, 'SELECT * FROM transaction_items WHERE transaction_id = ?', [r.id]);

  const paymentStatus: PaymentStatus =
    r.payment_status === 'unpaid' ? 'unpaid' : 'paid';

  return {
    id: r.id,
    receiptNumber: r.receipt_number,
    createdAt: r.created_at,
    localDate: r.local_date,
    subtotal: Number(r.subtotal),
    discount: Number(r.discount),
    taxAmount: Number(r.tax_amount ?? 0),
    serviceChargeAmount: Number(r.service_charge_amount ?? 0),
    total: Number(r.total),
    returnedAmount: Number(r.returned_amount ?? 0),
    paymentMethod: r.payment_method,
    paidAmount: Number(r.paid_amount),
    changeAmount: Number(r.change_amount),
    paymentStatus,
    dueDate: r.due_date || '',
    paidAt: r.paid_at || '',
    settledMethod: r.settled_method || '',
    customerName: r.customer_name || '',
    customerPhone: r.customer_phone || '',
    cashierId: r.cashier_id || '',
    cashierName: r.cashier_name || '',
    note: r.note || '',
    status: r.status,
    requiresCall: Number(r.requires_call ?? 1) === 1,
    orderReadyAt: r.order_ready_at || '',
    items: itemsRows.map((it) => ({
      id: it.id,
      transactionId: it.transaction_id,
      productId: it.product_id,
      productName: it.product_name,
      qty: Number(it.qty),
      returnedQty: Number(it.returned_qty ?? 0),
      price: Number(it.price),
      costPrice: Number(it.cost_price),
      itemDiscount: Number(it.item_discount ?? 0),
      isWholesale: Number(it.is_wholesale ?? 0) === 1,
      subtotal: Number(it.subtotal),
      requiresPreparation: Number(it.requires_preparation ?? 1) === 1,
    })),
  };
}

export async function createTransaction(
  input: CreateTransactionInput
): Promise<Transaction> {
  const db = await getDatabase();
  const now = new Date();
  const createdAt = now.toISOString();
  const localDate = getLocalDateString(now);

  const countRes = db.exec('SELECT COUNT(*) FROM transactions');
  const nextNum = Number(countRes[0]?.values[0]?.[0] ?? 0) + 1;
  const receiptNumber = `INV-${String(nextNum).padStart(4, '0')}`;

  const totals = calculateCartTotals(
    input.items,
    input.discount,
    input.taxRatePercent ?? 0,
    input.serviceChargePercent ?? 0
  );
  const subtotal = totals.subtotal;
  const discount = totals.orderDiscount;
  const taxAmount = totals.taxAmount;
  const serviceChargeAmount = totals.serviceChargeAmount;
  const total = totals.total;

  const isDeferred = input.paymentMethod === 'hutang';
  const cleanCustomer = input.customerName.trim();
  const cleanPhone = (input.customerPhone || '').trim();
  const cleanCashierId = (input.cashierId || '').trim();
  const cleanCashierName = (input.cashierName || '').trim();
  const cleanDueDate = (input.dueDate || '').trim();

  if (isDeferred) {
    if (!cleanCustomer) {
      throw new Error('Nama pelanggan wajib diisi untuk pembayaran ditunda (hutang).');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDueDate)) {
      throw new Error('Tanggal kesepakatan jatuh tempo wajib dipilih.');
    }
  }

  const paidAmount = isDeferred
    ? Math.min(total, Math.max(0, Math.round(input.paidAmount)))
    : input.paymentMethod === 'tunai'
    ? Math.max(total, Math.round(input.paidAmount))
    : total;
  const changeAmount =
    input.paymentMethod === 'tunai' ? Math.max(0, paidAmount - total) : 0;

  const paymentStatus: PaymentStatus =
    isDeferred && paidAmount < total ? 'unpaid' : 'paid';
  const paidAt = paymentStatus === 'paid' ? createdAt : '';
  const dueDate = isDeferred ? cleanDueDate : '';
  const settledMethod = '';

  const requiresCall =
    input.requiresCall !== undefined
      ? input.requiresCall
      : input.items.some((it) => it.product.requiresPreparation);

  const txId = generateId('tx');

  db.run('BEGIN TRANSACTION');
  try {
    db.run(
      `INSERT INTO transactions
      (id, receipt_number, created_at, local_date, subtotal, discount, tax_amount, service_charge_amount, total, returned_amount, payment_method, paid_amount, change_amount, payment_status, due_date, paid_at, settled_method, customer_name, customer_phone, cashier_id, cashier_name, note, status, requires_call, order_ready_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, '')`,
      [
        txId,
        receiptNumber,
        createdAt,
        localDate,
        subtotal,
        discount,
        taxAmount,
        serviceChargeAmount,
        total,
        input.paymentMethod,
        paidAmount,
        changeAmount,
        paymentStatus,
        dueDate,
        paidAt,
        settledMethod,
        cleanCustomer,
        cleanPhone,
        cleanCashierId,
        cleanCashierName,
        input.note.trim(),
        requiresCall ? 1 : 0,
      ]
    );

    const txItems: TransactionItem[] = [];
    for (const cartItem of input.items) {
      const itemId = generateId('txi');
      const pricing = getEffectiveCartItemPricing(cartItem);
      const itemNeedsPrep = Boolean(cartItem.product.requiresPreparation);
      db.run(
        `INSERT INTO transaction_items
        (id, transaction_id, product_id, product_name, qty, returned_qty, price, cost_price, item_discount, is_wholesale, subtotal, requires_preparation)
        VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
        [
          itemId,
          txId,
          cartItem.product.id,
          cartItem.product.name,
          cartItem.qty,
          pricing.unitPrice,
          cartItem.product.costPrice,
          pricing.lineDiscount,
          pricing.isWholesale ? 1 : 0,
          pricing.lineNet,
          itemNeedsPrep ? 1 : 0,
        ]
      );

      db.run(
        'UPDATE products SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ?',
        [cartItem.qty, createdAt, cartItem.product.id]
      );

      txItems.push({
        id: itemId,
        transactionId: txId,
        productId: cartItem.product.id,
        productName: cartItem.product.name,
        qty: cartItem.qty,
        returnedQty: 0,
        price: pricing.unitPrice,
        costPrice: cartItem.product.costPrice,
        itemDiscount: pricing.lineDiscount,
        isWholesale: pricing.isWholesale,
        subtotal: pricing.lineNet,
        requiresPreparation: itemNeedsPrep,
      });
    }

    db.run('COMMIT');
    await persistDb();

    return {
      id: txId,
      receiptNumber,
      createdAt,
      localDate,
      subtotal,
      discount,
      taxAmount,
      serviceChargeAmount,
      total,
      returnedAmount: 0,
      paymentMethod: input.paymentMethod,
      paidAmount,
      changeAmount,
      paymentStatus,
      dueDate,
      paidAt,
      settledMethod,
      customerName: cleanCustomer,
      customerPhone: cleanPhone,
      cashierId: cleanCashierId,
      cashierName: cleanCashierName,
      note: input.note.trim(),
      status: 'completed',
      requiresCall,
      orderReadyAt: '',
      items: txItems,
    };
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

export async function voidTransaction(txId: string): Promise<void> {
  const db = await getDatabase();
  const txRows = queryRows<{ status: string }>(
    db,
    'SELECT status FROM transactions WHERE id = ?',
    [txId]
  );
  if (!txRows[0] || txRows[0].status === 'void') return;

  const items = queryRows<{
    product_id: string | null;
    qty: number;
    returned_qty?: number | null;
  }>(
    db,
    'SELECT product_id, qty, returned_qty FROM transaction_items WHERE transaction_id = ?',
    [txId]
  );

  const now = new Date().toISOString();
  db.run('BEGIN TRANSACTION');
  try {
    db.run("UPDATE transactions SET status = 'void' WHERE id = ?", [txId]);
    for (const item of items) {
      const remainingQty = Math.max(
        0,
        Number(item.qty) - Number(item.returned_qty ?? 0)
      );
      if (item.product_id && remainingQty > 0) {
        db.run('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?', [
          remainingQty,
          now,
          item.product_id,
        ]);
      }
    }
    db.run('COMMIT');
    await persistDb();
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

export async function markTransactionOrderReady(txId: string): Promise<string> {
  const db = await getDatabase();
  const readyAt = new Date().toISOString();
  db.run('UPDATE transactions SET order_ready_at = ? WHERE id = ?', [
    readyAt,
    txId,
  ]);
  await persistDb();
  return readyAt;
}

export async function getUnpaidTransactions(): Promise<Transaction[]> {
  const db = await getDatabase();
  const rows = queryRows<RawTransactionRow>(
    db,
    `SELECT * FROM transactions
     WHERE status = 'completed' AND COALESCE(payment_status, 'paid') = 'unpaid'
     ORDER BY CASE WHEN due_date = '' THEN '9999-12-31' ELSE due_date END ASC, created_at ASC`
  );
  return rows.map((r) => hydrateTransactionRow(db, r));
}

export async function settleDeferredTransaction(params: {
  txId: string;
  payAmount: number;
  method: Exclude<PaymentMethod, 'hutang'>;
}): Promise<Transaction | null> {
  const db = await getDatabase();
  const rows = queryRows<RawTransactionRow>(
    db,
    'SELECT * FROM transactions WHERE id = ? LIMIT 1',
    [params.txId]
  );
  const existing = rows[0];
  if (!existing || existing.status === 'void') return null;

  const total = Number(existing.total);
  const prevPaid = Number(existing.paid_amount);
  const addition = Math.max(0, Math.round(params.payAmount));
  if (addition <= 0 && prevPaid < total) {
    throw new Error('Nominal pembayaran harus lebih dari Rp 0.');
  }

  const nextPaid = Math.min(total, prevPaid + addition);
  const isNowPaid = nextPaid >= total;
  const nowIso = new Date().toISOString();

  db.run(
    `UPDATE transactions
     SET paid_amount = ?,
         payment_status = ?,
         paid_at = ?,
         settled_method = ?
     WHERE id = ?`,
    [
      nextPaid,
      isNowPaid ? 'paid' : 'unpaid',
      isNowPaid ? nowIso : existing.paid_at || '',
      params.method,
      params.txId,
    ]
  );
  await persistDb();

  const updatedRows = queryRows<RawTransactionRow>(
    db,
    'SELECT * FROM transactions WHERE id = ? LIMIT 1',
    [params.txId]
  );
  return updatedRows[0] ? hydrateTransactionRow(db, updatedRows[0]) : null;
}

// --- OWNER PERSONAL PRODUCT WITHDRAWAL (PRIVE BARANG PEMILIK) ---

interface RawOwnerWithdrawalRow {
  id: string;
  withdrawal_number: string;
  created_at: string;
  local_date: string;
  total_items: number;
  total_cost: number;
  total_retail: number;
  taken_by: string;
  recorded_by: string;
  note: string;
  status: 'completed' | 'void';
}

function hydrateOwnerWithdrawalRow(
  db: Database,
  r: RawOwnerWithdrawalRow
): OwnerWithdrawal {
  const itemRows = queryRows<{
    id: string;
    withdrawal_id: string;
    product_id: string | null;
    product_name: string;
    unit: string | null;
    qty: number;
    cost_price: number;
    retail_price: number;
    cost_subtotal: number;
    retail_subtotal: number;
  }>(db, 'SELECT * FROM owner_withdrawal_items WHERE withdrawal_id = ?', [r.id]);

  return {
    id: r.id,
    withdrawalNumber: r.withdrawal_number,
    createdAt: r.created_at,
    localDate: r.local_date,
    totalItems: Number(r.total_items),
    totalCost: Number(r.total_cost),
    totalRetail: Number(r.total_retail),
    takenBy: r.taken_by || 'Pemilik Toko',
    recordedBy: r.recorded_by || '',
    note: r.note || '',
    status: r.status === 'void' ? 'void' : 'completed',
    items: itemRows.map((it) => ({
      id: it.id,
      withdrawalId: it.withdrawal_id,
      productId: it.product_id,
      productName: it.product_name,
      unit: it.unit || 'pcs',
      qty: Number(it.qty),
      costPrice: Number(it.cost_price),
      retailPrice: Number(it.retail_price),
      costSubtotal: Number(it.cost_subtotal),
      retailSubtotal: Number(it.retail_subtotal),
    })),
  };
}

export async function createOwnerWithdrawal(input: {
  items: CartItem[];
  takenBy: string;
  recordedBy?: string;
  note: string;
}): Promise<OwnerWithdrawal> {
  if (input.items.length === 0) {
    throw new Error('Pilih minimal 1 produk yang akan diambil.');
  }

  const db = await getDatabase();
  const now = new Date();
  const createdAt = now.toISOString();
  const localDate = getLocalDateString(now);

  const cleanTakenBy = input.takenBy.trim() || 'Pemilik Toko';
  const cleanRecordedBy = (input.recordedBy || '').trim();
  const cleanNote = input.note.trim();

  // Validate stock from current DB state
  for (const cartItem of input.items) {
    if (cartItem.qty <= 0) {
      throw new Error(`Jumlah pengambilan ${cartItem.product.name} harus minimal 1.`);
    }
    const stockRow = queryRows<{ stock: number; name: string }>(
      db,
      'SELECT stock, name FROM products WHERE id = ? LIMIT 1',
      [cartItem.product.id]
    )[0];
    if (!stockRow) {
      throw new Error(`Produk "${cartItem.product.name}" tidak ditemukan.`);
    }
    if (Number(stockRow.stock) < cartItem.qty) {
      throw new Error(
        `Stok ${stockRow.name} tidak mencukupi (tersisa ${stockRow.stock}).`
      );
    }
  }

  const countRes = db.exec('SELECT COUNT(*) FROM owner_withdrawals');
  const nextNum = Number(countRes[0]?.values[0]?.[0] ?? 0) + 1;
  const withdrawalNumber = `PRV-${String(nextNum).padStart(4, '0')}`;
  const withdrawalId = generateId('prv');

  const totalItems = input.items.reduce((sum, it) => sum + it.qty, 0);
  const totalCost = input.items.reduce(
    (sum, it) => sum + it.product.costPrice * it.qty,
    0
  );
  const totalRetail = input.items.reduce(
    (sum, it) => sum + it.product.price * it.qty,
    0
  );

  db.run('BEGIN TRANSACTION');
  try {
    db.run(
      `INSERT INTO owner_withdrawals
      (id, withdrawal_number, created_at, local_date, total_items, total_cost, total_retail, taken_by, recorded_by, note, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')`,
      [
        withdrawalId,
        withdrawalNumber,
        createdAt,
        localDate,
        totalItems,
        totalCost,
        totalRetail,
        cleanTakenBy,
        cleanRecordedBy,
        cleanNote,
      ]
    );

    const items: OwnerWithdrawalItem[] = [];
    for (const cartItem of input.items) {
      const itemId = generateId('prvi');
      const costSub = cartItem.product.costPrice * cartItem.qty;
      const retailSub = cartItem.product.price * cartItem.qty;
      db.run(
        `INSERT INTO owner_withdrawal_items
        (id, withdrawal_id, product_id, product_name, unit, qty, cost_price, retail_price, cost_subtotal, retail_subtotal)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          itemId,
          withdrawalId,
          cartItem.product.id,
          cartItem.product.name,
          cartItem.product.unit || 'pcs',
          cartItem.qty,
          cartItem.product.costPrice,
          cartItem.product.price,
          costSub,
          retailSub,
        ]
      );

      db.run(
        'UPDATE products SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ?',
        [cartItem.qty, createdAt, cartItem.product.id]
      );

      items.push({
        id: itemId,
        withdrawalId,
        productId: cartItem.product.id,
        productName: cartItem.product.name,
        unit: cartItem.product.unit || 'pcs',
        qty: cartItem.qty,
        costPrice: cartItem.product.costPrice,
        retailPrice: cartItem.product.price,
        costSubtotal: costSub,
        retailSubtotal: retailSub,
      });
    }

    db.run('COMMIT');
    await persistDb();

    return {
      id: withdrawalId,
      withdrawalNumber,
      createdAt,
      localDate,
      totalItems,
      totalCost,
      totalRetail,
      takenBy: cleanTakenBy,
      recordedBy: cleanRecordedBy,
      note: cleanNote,
      status: 'completed',
      items,
    };
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

export async function getOwnerWithdrawals(
  date?: string
): Promise<OwnerWithdrawal[]> {
  const db = await getDatabase();
  const rows = date
    ? queryRows<RawOwnerWithdrawalRow>(
        db,
        'SELECT * FROM owner_withdrawals WHERE local_date = ? ORDER BY created_at DESC',
        [date]
      )
    : queryRows<RawOwnerWithdrawalRow>(
        db,
        'SELECT * FROM owner_withdrawals ORDER BY created_at DESC LIMIT 100'
      );
  return rows.map((r) => hydrateOwnerWithdrawalRow(db, r));
}

export async function voidOwnerWithdrawal(withdrawalId: string): Promise<void> {
  const db = await getDatabase();
  const rows = queryRows<{ status: string }>(
    db,
    'SELECT status FROM owner_withdrawals WHERE id = ?',
    [withdrawalId]
  );
  if (!rows[0] || rows[0].status === 'void') return;

  const items = queryRows<{ product_id: string | null; qty: number }>(
    db,
    'SELECT product_id, qty FROM owner_withdrawal_items WHERE withdrawal_id = ?',
    [withdrawalId]
  );

  const now = new Date().toISOString();
  db.run('BEGIN TRANSACTION');
  try {
    db.run("UPDATE owner_withdrawals SET status = 'void' WHERE id = ?", [
      withdrawalId,
    ]);
    for (const item of items) {
      if (item.product_id) {
        db.run(
          'UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?',
          [item.qty, now, item.product_id]
        );
      }
    }
    db.run('COMMIT');
    await persistDb();
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

export async function findTransactionByReceiptNumber(
  rawQuery: string
): Promise<Transaction | null> {
  const db = await getDatabase();
  const clean = rawQuery.trim();
  if (!clean) return null;

  const upper = clean.toUpperCase();
  const invMatch = upper.match(/^INV[-_ ]?(\d+)$/);
  const normalizedReceipt = /^\d+$/.test(clean)
    ? `INV-${clean.padStart(4, '0')}`
    : invMatch
    ? `INV-${invMatch[1].padStart(4, '0')}`
    : upper;

  const txRows = queryRows<RawTransactionRow>(
    db,
    `SELECT * FROM transactions
     WHERE UPPER(receipt_number) = ? OR UPPER(receipt_number) = ? OR id = ?
     ORDER BY created_at DESC
     LIMIT 1`,
    [upper, normalizedReceipt, clean]
  );

  const r = txRows[0];
  if (!r) return null;
  return hydrateTransactionRow(db, r);
}

// --- HELD ORDERS (TAHAN PESANAN / OPEN BILL) ---

export async function getHeldOrders(): Promise<HeldOrder[]> {
  const db = await getDatabase();
  const rows = queryRows<{
    id: string;
    label: string;
    created_at: string;
    cashier_name: string;
    note: string;
    items_json: string;
  }>(db, 'SELECT * FROM held_orders ORDER BY created_at DESC');

  return rows.map((r) => {
    let items: CartItem[] = [];
    try {
      const parsed = JSON.parse(r.items_json);
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }
    return {
      id: r.id,
      label: r.label,
      createdAt: r.created_at,
      cashierName: r.cashier_name || '',
      note: r.note || '',
      items,
    };
  });
}

export async function saveHeldOrder(input: {
  id?: string;
  label: string;
  cashierName: string;
  note?: string;
  items: CartItem[];
}): Promise<HeldOrder> {
  if (input.items.length === 0) {
    throw new Error('Keranjang kosong tidak bisa ditahan.');
  }
  const db = await getDatabase();
  const id = input.id || generateId('hold');
  const createdAt = new Date().toISOString();
  const label = input.label.trim() || 'Pesanan Tertahan';
  const note = (input.note || '').trim();
  const cashierName = (input.cashierName || '').trim();
  const itemsJson = JSON.stringify(input.items);

  db.run(
    `INSERT OR REPLACE INTO held_orders (id, label, created_at, cashier_name, note, items_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, label, createdAt, cashierName, note, itemsJson]
  );
  await persistDb();
  return {
    id,
    label,
    createdAt,
    cashierName,
    note,
    items: input.items,
  };
}

export async function deleteHeldOrder(id: string): Promise<void> {
  const db = await getDatabase();
  db.run('DELETE FROM held_orders WHERE id = ?', [id]);
  await persistDb();
}

// --- CASHIER SHIFTS (BUKA / TUTUP SHIFT KASIR) ---

interface RawShiftRow {
  id: string;
  opened_at: string;
  closed_at: string;
  local_date: string;
  cashier_id: string;
  cashier_name: string;
  opening_cash: number;
  expected_cash: number;
  closing_cash: number;
  cash_difference: number;
  notes: string;
  status: 'open' | 'closed';
}

function mapRawShiftRow(r: RawShiftRow): CashierShift {
  return {
    id: r.id,
    openedAt: r.opened_at,
    closedAt: r.closed_at || '',
    localDate: r.local_date,
    cashierId: r.cashier_id || '',
    cashierName: r.cashier_name || 'Kasir',
    openingCash: Number(r.opening_cash),
    expectedCash: Number(r.expected_cash),
    closingCash: Number(r.closing_cash),
    cashDifference: Number(r.cash_difference),
    notes: r.notes || '',
    status: r.status === 'closed' ? 'closed' : 'open',
  };
}

export async function getActiveShift(): Promise<CashierShift | null> {
  const db = await getDatabase();
  const rows = queryRows<RawShiftRow>(
    db,
    "SELECT * FROM cashier_shifts WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1"
  );
  return rows[0] ? mapRawShiftRow(rows[0]) : null;
}

export async function getShiftSummary(
  shiftId: string
): Promise<ShiftLiveSummary | null> {
  const db = await getDatabase();
  const rows = queryRows<RawShiftRow>(
    db,
    'SELECT * FROM cashier_shifts WHERE id = ? LIMIT 1',
    [shiftId]
  );
  if (!rows[0]) return null;
  const shift = mapRawShiftRow(rows[0]);
  const endBound = shift.closedAt || new Date().toISOString();

  const cashSalesRow = queryRows<{ total: number; cnt: number }>(
    db,
    `SELECT COALESCE(SUM(MAX(0, paid_amount - change_amount)), 0) AS total, COUNT(*) AS cnt
     FROM transactions
     WHERE status = 'completed'
       AND payment_method = 'tunai'
       AND created_at >= ?
       AND created_at <= ?`,
    [shift.openedAt, endBound]
  )[0];

  const cashSettlementRow = queryRows<{ total: number }>(
    db,
    `SELECT COALESCE(SUM(paid_amount), 0) AS total
     FROM transactions
     WHERE status = 'completed'
       AND payment_method = 'hutang'
       AND settled_method = 'tunai'
       AND paid_at >= ?
       AND paid_at <= ?`,
    [shift.openedAt, endBound]
  )[0];

  const cashRefundRow = queryRows<{ total: number }>(
    db,
    `SELECT COALESCE(SUM(total_refund), 0) AS total
     FROM transaction_returns
     WHERE refund_method = 'tunai'
       AND created_at >= ?
       AND created_at <= ?`,
    [shift.openedAt, endBound]
  )[0];

  const expenseRow = queryRows<{ total: number }>(
    db,
    `SELECT COALESCE(SUM(amount), 0) AS total
     FROM operational_expenses
     WHERE status = 'completed'
       AND paid_from_drawer = 1
       AND created_at >= ?
       AND created_at <= ?`,
    [shift.openedAt, endBound]
  )[0];

  const cashSalesTotal = Number(cashSalesRow?.total ?? 0);
  const cashSalesCount = Number(cashSalesRow?.cnt ?? 0);
  const cashSettlementTotal = Number(cashSettlementRow?.total ?? 0);
  const cashRefundTotal = Number(cashRefundRow?.total ?? 0);
  const drawerExpenseTotal = Number(expenseRow?.total ?? 0);
  const expectedCash = Math.max(
    0,
    shift.openingCash +
      cashSalesTotal +
      cashSettlementTotal -
      cashRefundTotal -
      drawerExpenseTotal
  );

  return {
    shift,
    cashSalesTotal,
    cashSalesCount,
    cashSettlementTotal,
    cashRefundTotal,
    drawerExpenseTotal,
    expectedCash,
  };
}

export async function openCashierShift(input: {
  cashierId: string;
  cashierName: string;
  openingCash: number;
  notes?: string;
}): Promise<CashierShift> {
  const db = await getDatabase();
  const existingOpen = await getActiveShift();
  if (existingOpen) {
    throw new Error(
      `Shift atas nama ${existingOpen.cashierName} masih aktif. Tutup shift sebelumnya terlebih dahulu.`
    );
  }
  const now = new Date();
  const openedAt = now.toISOString();
  const localDate = getLocalDateString(now);
  const id = generateId('shf');
  const openingCash = Math.max(0, Math.round(input.openingCash));
  const cleanName = input.cashierName.trim() || 'Kasir';
  const cleanNotes = (input.notes || '').trim();

  db.run(
    `INSERT INTO cashier_shifts
    (id, opened_at, closed_at, local_date, cashier_id, cashier_name, opening_cash, expected_cash, closing_cash, cash_difference, notes, status)
    VALUES (?, ?, '', ?, ?, ?, ?, ?, 0, 0, ?, 'open')`,
    [
      id,
      openedAt,
      localDate,
      input.cashierId,
      cleanName,
      openingCash,
      openingCash,
      cleanNotes,
    ]
  );
  await persistDb();
  return {
    id,
    openedAt,
    closedAt: '',
    localDate,
    cashierId: input.cashierId,
    cashierName: cleanName,
    openingCash,
    expectedCash: openingCash,
    closingCash: 0,
    cashDifference: 0,
    notes: cleanNotes,
    status: 'open',
  };
}

export async function closeCashierShift(input: {
  shiftId: string;
  closingCash: number;
  notes?: string;
}): Promise<CashierShift> {
  const db = await getDatabase();
  const summary = await getShiftSummary(input.shiftId);
  if (!summary) {
    throw new Error('Data shift tidak ditemukan.');
  }
  if (summary.shift.status === 'closed') {
    return summary.shift;
  }

  const closedAt = new Date().toISOString();
  const closingCash = Math.max(0, Math.round(input.closingCash));
  const expectedCash = summary.expectedCash;
  const cashDifference = closingCash - expectedCash;
  const nextNotes = input.notes?.trim()
    ? summary.shift.notes
      ? `${summary.shift.notes} | Tutup: ${input.notes.trim()}`
      : input.notes.trim()
    : summary.shift.notes;

  db.run(
    `UPDATE cashier_shifts
     SET closed_at = ?, expected_cash = ?, closing_cash = ?, cash_difference = ?, notes = ?, status = 'closed'
     WHERE id = ?`,
    [closedAt, expectedCash, closingCash, cashDifference, nextNotes, input.shiftId]
  );
  await persistDb();

  return {
    ...summary.shift,
    closedAt,
    expectedCash,
    closingCash,
    cashDifference,
    notes: nextNotes,
    status: 'closed',
  };
}

export async function getShifts(date?: string): Promise<CashierShift[]> {
  const db = await getDatabase();
  const rows = date
    ? queryRows<RawShiftRow>(
        db,
        'SELECT * FROM cashier_shifts WHERE local_date = ? ORDER BY opened_at DESC',
        [date]
      )
    : queryRows<RawShiftRow>(
        db,
        'SELECT * FROM cashier_shifts ORDER BY opened_at DESC LIMIT 40'
      );
  return rows.map(mapRawShiftRow);
}

// --- OPERATIONAL EXPENSES (PENGELUARAN TOKO) ---

interface RawExpenseRow {
  id: string;
  expense_number: string;
  created_at: string;
  local_date: string;
  category: string;
  description: string;
  amount: number;
  paid_from_drawer: number;
  recorded_by: string;
  status: 'completed' | 'void';
}

function mapRawExpenseRow(r: RawExpenseRow): OperationalExpense {
  return {
    id: r.id,
    expenseNumber: r.expense_number,
    createdAt: r.created_at,
    localDate: r.local_date,
    category: r.category,
    description: r.description,
    amount: Number(r.amount),
    paidFromDrawer: Number(r.paid_from_drawer) === 1,
    recordedBy: r.recorded_by || '',
    status: r.status === 'void' ? 'void' : 'completed',
  };
}

export async function createOperationalExpense(input: {
  category: string;
  description: string;
  amount: number;
  paidFromDrawer: boolean;
  recordedBy: string;
}): Promise<OperationalExpense> {
  const amount = Math.round(input.amount);
  if (amount <= 0) {
    throw new Error('Nominal pengeluaran harus lebih dari Rp 0.');
  }
  const cleanDesc = input.description.trim();
  if (!cleanDesc) {
    throw new Error('Keterangan pengeluaran wajib diisi.');
  }

  const db = await getDatabase();
  const now = new Date();
  const createdAt = now.toISOString();
  const localDate = getLocalDateString(now);
  const countRes = db.exec('SELECT COUNT(*) FROM operational_expenses');
  const nextNum = Number(countRes[0]?.values[0]?.[0] ?? 0) + 1;
  const expenseNumber = `EXP-${String(nextNum).padStart(4, '0')}`;
  const id = generateId('exp');
  const cleanCat = input.category.trim() || 'Operasional';
  const cleanRecordedBy = input.recordedBy.trim();

  db.run(
    `INSERT INTO operational_expenses
    (id, expense_number, created_at, local_date, category, description, amount, paid_from_drawer, recorded_by, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')`,
    [
      id,
      expenseNumber,
      createdAt,
      localDate,
      cleanCat,
      cleanDesc,
      amount,
      input.paidFromDrawer ? 1 : 0,
      cleanRecordedBy,
    ]
  );
  await persistDb();
  return {
    id,
    expenseNumber,
    createdAt,
    localDate,
    category: cleanCat,
    description: cleanDesc,
    amount,
    paidFromDrawer: input.paidFromDrawer,
    recordedBy: cleanRecordedBy,
    status: 'completed',
  };
}

export async function getOperationalExpenses(
  date?: string
): Promise<OperationalExpense[]> {
  const db = await getDatabase();
  const rows = date
    ? queryRows<RawExpenseRow>(
        db,
        'SELECT * FROM operational_expenses WHERE local_date = ? ORDER BY created_at DESC',
        [date]
      )
    : queryRows<RawExpenseRow>(
        db,
        'SELECT * FROM operational_expenses ORDER BY created_at DESC LIMIT 80'
      );
  return rows.map(mapRawExpenseRow);
}

export async function voidOperationalExpense(expenseId: string): Promise<void> {
  const db = await getDatabase();
  db.run("UPDATE operational_expenses SET status = 'void' WHERE id = ?", [
    expenseId,
  ]);
  await persistDb();
}

// --- STOCK PURCHASES (KULAKAN / STOK MASUK SUPPLIER) ---

export async function createStockPurchase(input: {
  supplierName: string;
  note?: string;
  recordedBy: string;
  recordAsExpense: boolean;
  items: Array<{
    productId: string;
    productName: string;
    unit: string;
    qty: number;
    unitCost: number;
  }>;
}): Promise<StockPurchase> {
  if (input.items.length === 0) {
    throw new Error('Pilih minimal 1 produk yang dibeli / ditambahkan stoknya.');
  }

  const db = await getDatabase();
  const now = new Date();
  const createdAt = now.toISOString();
  const localDate = getLocalDateString(now);

  const countRes = db.exec('SELECT COUNT(*) FROM stock_purchases');
  const nextNum = Number(countRes[0]?.values[0]?.[0] ?? 0) + 1;
  const purchaseNumber = `PO-${String(nextNum).padStart(4, '0')}`;
  const purchaseId = generateId('po');

  const cleanSupplier = input.supplierName.trim() || 'Supplier Umum';
  const cleanNote = (input.note || '').trim();
  const cleanRecordedBy = input.recordedBy.trim();

  let totalItems = 0;
  let totalCost = 0;
  for (const it of input.items) {
    if (it.qty <= 0) {
      throw new Error(`Jumlah kulakan ${it.productName} minimal 1.`);
    }
    totalItems += Math.round(it.qty);
    totalCost += Math.round(it.qty) * Math.max(0, Math.round(it.unitCost));
  }

  db.run('BEGIN TRANSACTION');
  try {
    db.run(
      `INSERT INTO stock_purchases
      (id, purchase_number, created_at, local_date, supplier_name, note, total_items, total_cost, recorded_by, recorded_as_expense)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        purchaseId,
        purchaseNumber,
        createdAt,
        localDate,
        cleanSupplier,
        cleanNote,
        totalItems,
        totalCost,
        cleanRecordedBy,
        input.recordAsExpense ? 1 : 0,
      ]
    );

    const savedItems: StockPurchaseItem[] = [];
    for (const it of input.items) {
      const itemId = generateId('poi');
      const qty = Math.round(it.qty);
      const unitCost = Math.max(0, Math.round(it.unitCost));
      const subtotal = qty * unitCost;
      db.run(
        `INSERT INTO stock_purchase_items
        (id, purchase_id, product_id, product_name, unit, qty, unit_cost, subtotal)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          itemId,
          purchaseId,
          it.productId,
          it.productName,
          it.unit || 'pcs',
          qty,
          unitCost,
          subtotal,
        ]
      );

      if (unitCost > 0) {
        db.run(
          'UPDATE products SET stock = stock + ?, cost_price = ?, updated_at = ? WHERE id = ?',
          [qty, unitCost, createdAt, it.productId]
        );
      } else {
        db.run(
          'UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?',
          [qty, createdAt, it.productId]
        );
      }

      savedItems.push({
        id: itemId,
        purchaseId,
        productId: it.productId,
        productName: it.productName,
        unit: it.unit || 'pcs',
        qty,
        unitCost,
        subtotal,
      });
    }

    if (input.recordAsExpense && totalCost > 0) {
      const expRes = db.exec('SELECT COUNT(*) FROM operational_expenses');
      const nextExp = Number(expRes[0]?.values[0]?.[0] ?? 0) + 1;
      const expNumber = `EXP-${String(nextExp).padStart(4, '0')}`;
      db.run(
        `INSERT INTO operational_expenses
        (id, expense_number, created_at, local_date, category, description, amount, paid_from_drawer, recorded_by, status)
        VALUES (?, ?, ?, ?, 'Kulakan Stok', ?, ?, 0, ?, 'completed')`,
        [
          generateId('exp'),
          expNumber,
          createdAt,
          localDate,
          `Kulakan ${cleanSupplier} (${purchaseNumber})`,
          totalCost,
          cleanRecordedBy,
        ]
      );
    }

    db.run('COMMIT');
    await persistDb();

    return {
      id: purchaseId,
      purchaseNumber,
      createdAt,
      localDate,
      supplierName: cleanSupplier,
      note: cleanNote,
      totalItems,
      totalCost,
      recordedBy: cleanRecordedBy,
      recordedAsExpense: input.recordAsExpense,
      items: savedItems,
    };
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

export async function getStockPurchases(limit = 40): Promise<StockPurchase[]> {
  const db = await getDatabase();
  const rows = queryRows<{
    id: string;
    purchase_number: string;
    created_at: string;
    local_date: string;
    supplier_name: string;
    note: string;
    total_items: number;
    total_cost: number;
    recorded_by: string;
    recorded_as_expense: number;
  }>(db, 'SELECT * FROM stock_purchases ORDER BY created_at DESC LIMIT ?', [
    limit,
  ]);

  return rows.map((r) => {
    const items = queryRows<{
      id: string;
      purchase_id: string;
      product_id: string | null;
      product_name: string;
      unit: string;
      qty: number;
      unit_cost: number;
      subtotal: number;
    }>(db, 'SELECT * FROM stock_purchase_items WHERE purchase_id = ?', [r.id]);

    return {
      id: r.id,
      purchaseNumber: r.purchase_number,
      createdAt: r.created_at,
      localDate: r.local_date,
      supplierName: r.supplier_name,
      note: r.note || '',
      totalItems: Number(r.total_items),
      totalCost: Number(r.total_cost),
      recordedBy: r.recorded_by || '',
      recordedAsExpense: Number(r.recorded_as_expense) === 1,
      items: items.map((it) => ({
        id: it.id,
        purchaseId: it.purchase_id,
        productId: it.product_id,
        productName: it.product_name,
        unit: it.unit || 'pcs',
        qty: Number(it.qty),
        unitCost: Number(it.unit_cost),
        subtotal: Number(it.subtotal),
      })),
    };
  });
}

// --- PARTIAL ITEM RETURN (RETUR SEBAGIAN ITEM) ---

interface RawReturnRow {
  id: string;
  return_number: string;
  transaction_id: string;
  receipt_number: string;
  created_at: string;
  local_date: string;
  reason: string;
  refund_method: 'tunai' | 'potong_piutang';
  total_refund: number;
  recorded_by: string;
}

function hydrateReturnRow(db: Database, r: RawReturnRow): TransactionReturn {
  const items = queryRows<{
    id: string;
    return_id: string;
    transaction_item_id: string;
    product_id: string | null;
    product_name: string;
    qty: number;
    unit_price: number;
    refund_subtotal: number;
  }>(db, 'SELECT * FROM transaction_return_items WHERE return_id = ?', [r.id]);

  return {
    id: r.id,
    returnNumber: r.return_number,
    transactionId: r.transaction_id,
    receiptNumber: r.receipt_number,
    createdAt: r.created_at,
    localDate: r.local_date,
    reason: r.reason || '',
    refundMethod:
      r.refund_method === 'potong_piutang' ? 'potong_piutang' : 'tunai',
    totalRefund: Number(r.total_refund),
    recordedBy: r.recorded_by || '',
    items: items.map((it) => ({
      id: it.id,
      returnId: it.return_id,
      transactionItemId: it.transaction_item_id,
      productId: it.product_id,
      productName: it.product_name,
      qty: Number(it.qty),
      unitPrice: Number(it.unit_price),
      refundSubtotal: Number(it.refund_subtotal),
    })),
  };
}

export async function createPartialReturn(input: {
  transactionId: string;
  items: Array<{ transactionItemId: string; qty: number }>;
  reason: string;
  refundMethod: 'tunai' | 'potong_piutang';
  recordedBy: string;
}): Promise<{ returnRecord: TransactionReturn; updatedTransaction: Transaction }> {
  const selected = input.items.filter((i) => Math.round(i.qty) > 0);
  if (selected.length === 0) {
    throw new Error('Pilih minimal 1 item untuk diretur.');
  }

  const db = await getDatabase();
  const txRows = queryRows<RawTransactionRow>(
    db,
    'SELECT * FROM transactions WHERE id = ? LIMIT 1',
    [input.transactionId]
  );
  const rawTx = txRows[0];
  if (!rawTx || rawTx.status === 'void') {
    throw new Error('Transaksi tidak ditemukan atau sudah dibatalkan.');
  }

  const hydratedTx = hydrateTransactionRow(db, rawTx);
  const itemById = new Map(hydratedTx.items.map((it) => [it.id, it]));

  const returnLines: Array<{
    txItem: TransactionItem;
    qty: number;
    unitRefundPrice: number;
    refundSubtotal: number;
  }> = [];

  let totalRefund = 0;
  for (const reqItem of selected) {
    const txItem = itemById.get(reqItem.transactionItemId);
    if (!txItem) {
      throw new Error('Item transaksi tidak valid.');
    }
    const returnable = Math.max(0, txItem.qty - txItem.returnedQty);
    const qty = Math.round(reqItem.qty);
    if (qty > returnable) {
      throw new Error(
        `Jumlah retur ${txItem.productName} melebihi sisa item (${returnable}).`
      );
    }
    const netUnit = txItem.qty > 0 ? Math.round(txItem.subtotal / txItem.qty) : txItem.price;
    const refundSubtotal =
      qty === returnable && txItem.returnedQty === 0
        ? txItem.subtotal
        : netUnit * qty;
    returnLines.push({
      txItem,
      qty,
      unitRefundPrice: netUnit,
      refundSubtotal,
    });
    totalRefund += refundSubtotal;
  }

  totalRefund = Math.min(hydratedTx.total, Math.max(0, totalRefund));
  if (totalRefund <= 0) {
    throw new Error('Nominal retur tidak valid.');
  }

  const now = new Date();
  const createdAt = now.toISOString();
  const localDate = getLocalDateString(now);
  const countRes = db.exec('SELECT COUNT(*) FROM transaction_returns');
  const nextNum = Number(countRes[0]?.values[0]?.[0] ?? 0) + 1;
  const returnNumber = `RET-${String(nextNum).padStart(4, '0')}`;
  const returnId = generateId('ret');

  const nextReturnedAmount = hydratedTx.returnedAmount + totalRefund;
  const nextTotal = Math.max(0, hydratedTx.total - totalRefund);
  const nextPaid =
    input.refundMethod === 'tunai' && hydratedTx.paymentStatus === 'paid'
      ? Math.min(hydratedTx.paidAmount, nextTotal)
      : Math.min(hydratedTx.paidAmount, nextTotal);
  const isNowPaid = nextPaid >= nextTotal;

  db.run('BEGIN TRANSACTION');
  try {
    db.run(
      `INSERT INTO transaction_returns
      (id, return_number, transaction_id, receipt_number, created_at, local_date, reason, refund_method, total_refund, recorded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        returnId,
        returnNumber,
        hydratedTx.id,
        hydratedTx.receiptNumber,
        createdAt,
        localDate,
        input.reason.trim() || 'Retur pelanggan',
        input.refundMethod,
        totalRefund,
        input.recordedBy.trim(),
      ]
    );

    const returnItems: TransactionReturnItem[] = [];
    for (const line of returnLines) {
      const retItemId = generateId('reti');
      db.run(
        `INSERT INTO transaction_return_items
        (id, return_id, transaction_item_id, product_id, product_name, qty, unit_price, refund_subtotal)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          retItemId,
          returnId,
          line.txItem.id,
          line.txItem.productId,
          line.txItem.productName,
          line.qty,
          line.unitRefundPrice,
          line.refundSubtotal,
        ]
      );

      db.run(
        'UPDATE transaction_items SET returned_qty = COALESCE(returned_qty, 0) + ? WHERE id = ?',
        [line.qty, line.txItem.id]
      );

      if (line.txItem.productId) {
        db.run(
          'UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?',
          [line.qty, createdAt, line.txItem.productId]
        );
      }

      returnItems.push({
        id: retItemId,
        returnId,
        transactionItemId: line.txItem.id,
        productId: line.txItem.productId,
        productName: line.txItem.productName,
        qty: line.qty,
        unitPrice: line.unitRefundPrice,
        refundSubtotal: line.refundSubtotal,
      });
    }

    db.run(
      `UPDATE transactions
       SET returned_amount = ?,
           total = ?,
           paid_amount = ?,
           payment_status = ?,
           paid_at = CASE WHEN ? = 'paid' AND (paid_at IS NULL OR paid_at = '') THEN ? ELSE paid_at END
       WHERE id = ?`,
      [
        nextReturnedAmount,
        nextTotal,
        nextPaid,
        isNowPaid ? 'paid' : 'unpaid',
        isNowPaid ? 'paid' : 'unpaid',
        createdAt,
        hydratedTx.id,
      ]
    );

    db.run('COMMIT');
    await persistDb();

    const updatedRaw = queryRows<RawTransactionRow>(
      db,
      'SELECT * FROM transactions WHERE id = ? LIMIT 1',
      [hydratedTx.id]
    )[0];

    return {
      returnRecord: {
        id: returnId,
        returnNumber,
        transactionId: hydratedTx.id,
        receiptNumber: hydratedTx.receiptNumber,
        createdAt,
        localDate,
        reason: input.reason.trim() || 'Retur pelanggan',
        refundMethod: input.refundMethod,
        totalRefund,
        recordedBy: input.recordedBy.trim(),
        items: returnItems,
      },
      updatedTransaction: hydrateTransactionRow(db, updatedRaw),
    };
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

export async function getTransactionReturns(
  date?: string
): Promise<TransactionReturn[]> {
  const db = await getDatabase();
  const rows = date
    ? queryRows<RawReturnRow>(
        db,
        'SELECT * FROM transaction_returns WHERE local_date = ? ORDER BY created_at DESC',
        [date]
      )
    : queryRows<RawReturnRow>(
        db,
        'SELECT * FROM transaction_returns ORDER BY created_at DESC LIMIT 60'
      );
  return rows.map((r) => hydrateReturnRow(db, r));
}

function summarizeTransactionsAndCashiers(completed: Transaction[]): {
  totalRevenue: number;
  totalCost: number;
  itemsSold: number;
  unpaidCount: number;
  unpaidTotal: number;
  byPaymentMethod: Record<PaymentMethod, { count: number; total: number }>;
  byCashier: CashierSalesSummary[];
} {
  const byPaymentMethod: Record<PaymentMethod, { count: number; total: number }> = {
    tunai: { count: 0, total: 0 },
    qris: { count: 0, total: 0 },
    transfer: { count: 0, total: 0 },
    ewallet: { count: 0, total: 0 },
    hutang: { count: 0, total: 0 },
  };
  const cashierMap = new Map<string, CashierSalesSummary>();

  let totalRevenue = 0;
  let totalCost = 0;
  let itemsSold = 0;
  let unpaidCount = 0;
  let unpaidTotal = 0;

  for (const tx of completed) {
    totalRevenue += tx.total;
    if (tx.paymentStatus === 'unpaid') {
      unpaidCount += 1;
      unpaidTotal += Math.max(0, tx.total - tx.paidAmount);
    }
    const pm = byPaymentMethod[tx.paymentMethod];
    if (pm) {
      pm.count += 1;
      pm.total += tx.total;
    }

    const cName = tx.cashierName?.trim() || 'Kasir';
    const cPrev = cashierMap.get(cName) || {
      cashierName: cName,
      transactionCount: 0,
      itemsSold: 0,
      totalRevenue: 0,
    };
    cPrev.transactionCount += 1;
    cPrev.totalRevenue += tx.total;

    for (const item of tx.items) {
      const effectiveQty = Math.max(0, item.qty - (item.returnedQty || 0));
      itemsSold += effectiveQty;
      cPrev.itemsSold += effectiveQty;
      totalCost += item.costPrice * effectiveQty;
    }
    cashierMap.set(cName, cPrev);
  }

  const byCashier = Array.from(cashierMap.values()).sort(
    (a, b) => b.totalRevenue - a.totalRevenue
  );

  return {
    totalRevenue,
    totalCost,
    itemsSold,
    unpaidCount,
    unpaidTotal,
    byPaymentMethod,
    byCashier,
  };
}

export async function getDailyReport(date: string): Promise<DailyReportData> {
  const db = await getDatabase();

  const txRows = queryRows<RawTransactionRow>(
    db,
    'SELECT * FROM transactions WHERE local_date = ? ORDER BY created_at DESC',
    [date]
  );

  const transactions: Transaction[] = txRows.map((r) =>
    hydrateTransactionRow(db, r)
  );
  const completed = transactions.filter((t) => t.status === 'completed');

  const summary = summarizeTransactionsAndCashiers(completed);
  const totalProfit = Math.max(0, summary.totalRevenue - summary.totalCost);

  const topRows = queryRows<{
    product_name: string;
    qty: number;
    revenue: number;
  }>(
    db,
    `SELECT ti.product_name,
            SUM(MAX(0, ti.qty - COALESCE(ti.returned_qty, 0))) AS qty,
            SUM(CASE WHEN ti.qty > 0 THEN ROUND(ti.subtotal * 1.0 * MAX(0, ti.qty - COALESCE(ti.returned_qty, 0)) / ti.qty) ELSE 0 END) AS revenue
     FROM transaction_items ti
     INNER JOIN transactions t ON t.id = ti.transaction_id
     WHERE t.local_date = ? AND t.status = 'completed'
     GROUP BY ti.product_name
     HAVING qty > 0
     ORDER BY qty DESC, revenue DESC
     LIMIT 8`,
    [date]
  );

  const catRows = queryRows<{
    category_name: string | null;
    qty: number;
    revenue: number;
  }>(
    db,
    `SELECT COALESCE(c.name, 'Lainnya') AS category_name,
            SUM(MAX(0, ti.qty - COALESCE(ti.returned_qty, 0))) AS qty,
            SUM(CASE WHEN ti.qty > 0 THEN ROUND(ti.subtotal * 1.0 * MAX(0, ti.qty - COALESCE(ti.returned_qty, 0)) / ti.qty) ELSE 0 END) AS revenue
     FROM transaction_items ti
     INNER JOIN transactions t ON t.id = ti.transaction_id
     LEFT JOIN products p ON p.id = ti.product_id
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE t.local_date = ? AND t.status = 'completed'
     GROUP BY COALESCE(c.name, 'Lainnya')
     HAVING qty > 0
     ORDER BY revenue DESC`,
    [date]
  );

  // Build 7-day revenue trend ending at `date`
  const [yr, mo, dy] = date.split('-').map(Number);
  const endDateObj = new Date(yr, (mo || 1) - 1, dy || 1);
  const dayDates: string[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(endDateObj);
    d.setDate(endDateObj.getDate() - offset);
    dayDates.push(getLocalDateString(d));
  }
  const startDateStr = dayDates[0];

  const dailyRevRows = queryRows<{
    local_date: string;
    revenue: number;
    tx_count: number;
  }>(
    db,
    `SELECT local_date, SUM(total) AS revenue, COUNT(*) AS tx_count
     FROM transactions
     WHERE local_date >= ? AND local_date <= ? AND status = 'completed'
     GROUP BY local_date`,
    [startDateStr, date]
  );

  const dailyCostRows = queryRows<{
    local_date: string;
    total_cost: number;
  }>(
    db,
    `SELECT t.local_date, COALESCE(SUM(ti.cost_price * MAX(0, ti.qty - COALESCE(ti.returned_qty, 0))), 0) AS total_cost
     FROM transaction_items ti
     INNER JOIN transactions t ON t.id = ti.transaction_id
     WHERE t.local_date >= ? AND t.local_date <= ? AND t.status = 'completed'
     GROUP BY t.local_date`,
    [startDateStr, date]
  );

  const revByDate = new Map(
    dailyRevRows.map((r) => [
      r.local_date,
      { revenue: Number(r.revenue), count: Number(r.tx_count) },
    ])
  );
  const costByDate = new Map(
    dailyCostRows.map((r) => [r.local_date, Number(r.total_cost)])
  );

  const dailyTrend: DailyRevenuePoint[] = dayDates.map((d) => {
    const entry = revByDate.get(d);
    const rev = entry?.revenue || 0;
    const cost = costByDate.get(d) || 0;
    return {
      date: d,
      shortLabel: formatShortDayLabel(d),
      revenue: rev,
      profit: Math.max(0, rev - cost),
      transactionCount: entry?.count || 0,
    };
  });

  // Build hourly revenue trend for the selected date
  const hourMap = new Map<number, { revenue: number; count: number }>();
  let minHour = 8;
  let maxHour = 21;
  for (const tx of completed) {
    const h = new Date(tx.createdAt).getHours();
    if (h < minHour) minHour = h;
    if (h > maxHour) maxHour = h;
    const prev = hourMap.get(h) || { revenue: 0, count: 0 };
    hourMap.set(h, {
      revenue: prev.revenue + tx.total,
      count: prev.count + 1,
    });
  }

  const hourlyTrend: HourlyRevenuePoint[] = [];
  for (let h = minHour; h <= maxHour; h++) {
    const entry = hourMap.get(h);
    hourlyTrend.push({
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      revenue: entry?.revenue || 0,
      transactionCount: entry?.count || 0,
    });
  }

  const ownerWithdrawalRows = queryRows<RawOwnerWithdrawalRow>(
    db,
    'SELECT * FROM owner_withdrawals WHERE local_date = ? ORDER BY created_at DESC',
    [date]
  );
  const ownerWithdrawals: OwnerWithdrawal[] = ownerWithdrawalRows.map((r) =>
    hydrateOwnerWithdrawalRow(db, r)
  );
  const completedWithdrawals = ownerWithdrawals.filter(
    (w) => w.status === 'completed'
  );
  const ownerWithdrawalCount = completedWithdrawals.length;
  const ownerWithdrawalItemsCount = completedWithdrawals.reduce(
    (sum, w) => sum + w.totalItems,
    0
  );
  const ownerWithdrawalTotalCost = completedWithdrawals.reduce(
    (sum, w) => sum + w.totalCost,
    0
  );
  const ownerWithdrawalTotalRetail = completedWithdrawals.reduce(
    (sum, w) => sum + w.totalRetail,
    0
  );

  const expenses = await getOperationalExpenses(date);
  const totalExpenses = expenses
    .filter((ex) => ex.status === 'completed')
    .reduce((sum, ex) => sum + ex.amount, 0);
  const netProfit = totalProfit - totalExpenses;
  const shifts = await getShifts(date);
  const returns = await getTransactionReturns(date);

  return {
    date,
    totalRevenue: summary.totalRevenue,
    totalProfit,
    totalExpenses,
    netProfit,
    transactionCount: completed.length,
    itemsSold: summary.itemsSold,
    unpaidCount: summary.unpaidCount,
    unpaidTotal: summary.unpaidTotal,
    ownerWithdrawalCount,
    ownerWithdrawalItemsCount,
    ownerWithdrawalTotalCost,
    ownerWithdrawalTotalRetail,
    byPaymentMethod: summary.byPaymentMethod,
    byCashier: summary.byCashier,
    topProducts: topRows.map((r) => ({
      productName: r.product_name,
      qty: Number(r.qty),
      revenue: Number(r.revenue),
    })),
    byCategory: catRows.map((r) => ({
      categoryName: r.category_name || 'Lainnya',
      qty: Number(r.qty),
      revenue: Number(r.revenue),
    })),
    dailyTrend,
    hourlyTrend,
    transactions,
    ownerWithdrawals,
    expenses,
    shifts,
    returns,
  };
}

export async function getPeriodReport(
  startDate: string,
  endDate: string
): Promise<PeriodReportData> {
  const db = await getDatabase();
  const safeStart = startDate <= endDate ? startDate : endDate;
  const safeEnd = startDate <= endDate ? endDate : startDate;

  const txRows = queryRows<RawTransactionRow>(
    db,
    'SELECT * FROM transactions WHERE local_date >= ? AND local_date <= ? ORDER BY created_at DESC',
    [safeStart, safeEnd]
  );
  const transactions = txRows.map((r) => hydrateTransactionRow(db, r));
  const completed = transactions.filter((t) => t.status === 'completed');

  const summary = summarizeTransactionsAndCashiers(completed);
  const totalProfit = Math.max(0, summary.totalRevenue - summary.totalCost);

  const expenseRows = queryRows<RawExpenseRow>(
    db,
    'SELECT * FROM operational_expenses WHERE local_date >= ? AND local_date <= ? ORDER BY created_at DESC',
    [safeStart, safeEnd]
  );
  const expenses = expenseRows.map(mapRawExpenseRow);
  const totalExpenses = expenses
    .filter((ex) => ex.status === 'completed')
    .reduce((sum, ex) => sum + ex.amount, 0);
  const netProfit = totalProfit - totalExpenses;

  const withdrawalRows = queryRows<{
    status: string;
    total_cost: number;
  }>(
    db,
    "SELECT status, total_cost FROM owner_withdrawals WHERE local_date >= ? AND local_date <= ? AND status = 'completed'",
    [safeStart, safeEnd]
  );
  const ownerWithdrawalCount = withdrawalRows.length;
  const ownerWithdrawalTotalCost = withdrawalRows.reduce(
    (sum, w) => sum + Number(w.total_cost),
    0
  );

  const topRows = queryRows<{
    product_name: string;
    qty: number;
    revenue: number;
  }>(
    db,
    `SELECT ti.product_name,
            SUM(MAX(0, ti.qty - COALESCE(ti.returned_qty, 0))) AS qty,
            SUM(CASE WHEN ti.qty > 0 THEN ROUND(ti.subtotal * 1.0 * MAX(0, ti.qty - COALESCE(ti.returned_qty, 0)) / ti.qty) ELSE 0 END) AS revenue
     FROM transaction_items ti
     INNER JOIN transactions t ON t.id = ti.transaction_id
     WHERE t.local_date >= ? AND t.local_date <= ? AND t.status = 'completed'
     GROUP BY ti.product_name
     HAVING qty > 0
     ORDER BY qty DESC, revenue DESC
     LIMIT 10`,
    [safeStart, safeEnd]
  );

  const catRows = queryRows<{
    category_name: string | null;
    qty: number;
    revenue: number;
  }>(
    db,
    `SELECT COALESCE(c.name, 'Lainnya') AS category_name,
            SUM(MAX(0, ti.qty - COALESCE(ti.returned_qty, 0))) AS qty,
            SUM(CASE WHEN ti.qty > 0 THEN ROUND(ti.subtotal * 1.0 * MAX(0, ti.qty - COALESCE(ti.returned_qty, 0)) / ti.qty) ELSE 0 END) AS revenue
     FROM transaction_items ti
     INNER JOIN transactions t ON t.id = ti.transaction_id
     LEFT JOIN products p ON p.id = ti.product_id
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE t.local_date >= ? AND t.local_date <= ? AND t.status = 'completed'
     GROUP BY COALESCE(c.name, 'Lainnya')
     HAVING qty > 0
     ORDER BY revenue DESC`,
    [safeStart, safeEnd]
  );

  const dailyRevRows = queryRows<{
    local_date: string;
    revenue: number;
    tx_count: number;
  }>(
    db,
    `SELECT local_date, SUM(total) AS revenue, COUNT(*) AS tx_count
     FROM transactions
     WHERE local_date >= ? AND local_date <= ? AND status = 'completed'
     GROUP BY local_date
     ORDER BY local_date ASC`,
    [safeStart, safeEnd]
  );

  const dailyCostRows = queryRows<{
    local_date: string;
    total_cost: number;
  }>(
    db,
    `SELECT t.local_date, COALESCE(SUM(ti.cost_price * MAX(0, ti.qty - COALESCE(ti.returned_qty, 0))), 0) AS total_cost
     FROM transaction_items ti
     INNER JOIN transactions t ON t.id = ti.transaction_id
     WHERE t.local_date >= ? AND t.local_date <= ? AND t.status = 'completed'
     GROUP BY t.local_date`,
    [safeStart, safeEnd]
  );
  const costMap = new Map(
    dailyCostRows.map((r) => [r.local_date, Number(r.total_cost)])
  );

  const dailyBreakdown: DailyRevenuePoint[] = dailyRevRows.map((r) => {
    const rev = Number(r.revenue);
    const cost = costMap.get(r.local_date) || 0;
    return {
      date: r.local_date,
      shortLabel: formatShortDayLabel(r.local_date),
      revenue: rev,
      profit: Math.max(0, rev - cost),
      transactionCount: Number(r.tx_count),
    };
  });

  return {
    startDate: safeStart,
    endDate: safeEnd,
    totalRevenue: summary.totalRevenue,
    totalProfit,
    totalExpenses,
    netProfit,
    transactionCount: completed.length,
    itemsSold: summary.itemsSold,
    unpaidCount: summary.unpaidCount,
    unpaidTotal: summary.unpaidTotal,
    ownerWithdrawalCount,
    ownerWithdrawalTotalCost,
    byPaymentMethod: summary.byPaymentMethod,
    byCashier: summary.byCashier,
    topProducts: topRows.map((r) => ({
      productName: r.product_name,
      qty: Number(r.qty),
      revenue: Number(r.revenue),
    })),
    byCategory: catRows.map((r) => ({
      categoryName: r.category_name || 'Lainnya',
      qty: Number(r.qty),
      revenue: Number(r.revenue),
    })),
    dailyBreakdown,
    transactions,
    expenses,
  };
}

// --- STORE SETTINGS & BACKUP ---

export async function getStoreSettings(): Promise<StoreSettings> {
  const db = await getDatabase();
  const rows = queryRows<{ key: string; value: string }>(
    db,
    'SELECT key, value FROM store_settings'
  );
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;

  return {
    storeName: map.storeName || 'Kedai Nusantara UMKM',
    storeAddress: map.storeAddress || '',
    storePhone: map.storePhone || '',
    cashierName: map.cashierName || 'Kasir Utama',
    receiptFooter: map.receiptFooter || '',
    qrisMerchantName: map.qrisMerchantName || map.storeName || 'Kedai Nusantara UMKM',
    qrisPayload: map.qrisPayload || '',
    bankAccountInfo: map.bankAccountInfo || '',
    ewalletInfo: map.ewalletInfo || '',
    soundEnabled: map.soundEnabled !== 'false',
    btPrinterName: map.btPrinterName || '',
    btPrinterAddress: map.btPrinterAddress || '',
    cashierSecurityMode:
      map.cashierSecurityMode === 'fingerprint' ||
      map.cashierSecurityMode === 'camera' ||
      map.cashierSecurityMode === 'either'
        ? map.cashierSecurityMode
        : 'either',
    requireCashierBiometricOnCheckout:
      map.requireCashierBiometricOnCheckout !== 'false',
    appLogoData: isSafeRasterImageDataUrl(map.appLogoData || '')
      ? map.appLogoData
      : '',
    landingHeroImageData: isSafeRasterImageDataUrl(
      map.landingHeroImageData || ''
    )
      ? map.landingHeroImageData
      : '',
    taxRatePercent: Math.max(0, Number(map.taxRatePercent || 0) || 0),
    serviceChargePercent: Math.max(0, Number(map.serviceChargePercent || 0) || 0),
  };
}

export async function saveStoreSettings(settings: StoreSettings): Promise<void> {
  const db = await getDatabase();
  const safeLogo = isSafeRasterImageDataUrl(settings.appLogoData)
    ? settings.appLogoData
    : '';
  const safeHero = isSafeRasterImageDataUrl(settings.landingHeroImageData)
    ? settings.landingHeroImageData
    : '';

  const entries: Array<[string, string]> = [
    ['storeName', settings.storeName],
    ['storeAddress', settings.storeAddress],
    ['storePhone', settings.storePhone],
    ['cashierName', settings.cashierName],
    ['receiptFooter', settings.receiptFooter],
    ['qrisMerchantName', settings.qrisMerchantName],
    ['qrisPayload', settings.qrisPayload],
    ['bankAccountInfo', settings.bankAccountInfo],
    ['ewalletInfo', settings.ewalletInfo],
    ['soundEnabled', String(settings.soundEnabled)],
    ['btPrinterName', settings.btPrinterName || ''],
    ['btPrinterAddress', settings.btPrinterAddress || ''],
    ['cashierSecurityMode', settings.cashierSecurityMode || 'either'],
    [
      'requireCashierBiometricOnCheckout',
      String(settings.requireCashierBiometricOnCheckout),
    ],
    ['appLogoData', safeLogo],
    ['landingHeroImageData', safeHero],
    ['taxRatePercent', String(Math.max(0, Number(settings.taxRatePercent) || 0))],
    [
      'serviceChargePercent',
      String(Math.max(0, Number(settings.serviceChargePercent) || 0)),
    ],
  ];

  for (const [k, v] of entries) {
    db.run('INSERT OR REPLACE INTO store_settings (key, value) VALUES (?, ?)', [k, v]);
  }
  await persistDb();
}

// --- ACCOUNTS & BIOMETRIC/CAMERA SECURITY ---

function mapRowToUserAccount(r: {
  id: string;
  username: string;
  display_name: string;
  role: string;
  is_active: number;
  biometric_enabled: number;
  webauthn_credential_id: string;
  camera_ref_photo: string;
  created_at: string;
  updated_at: string;
}): UserAccount {
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    role: r.role === 'admin' ? 'admin' : 'kasir',
    isActive: Number(r.is_active) === 1,
    biometricEnabled: Number(r.biometric_enabled) !== 0,
    webauthnCredentialId: r.webauthn_credential_id || '',
    cameraRefPhoto: r.camera_ref_photo || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function hasAnyUserAccount(): Promise<boolean> {
  const db = await getDatabase();
  const rows = queryRows<{ cnt: number }>(
    db,
    'SELECT COUNT(*) AS cnt FROM users'
  );
  return Number(rows[0]?.cnt ?? 0) > 0;
}

export async function hasAdminAccount(): Promise<boolean> {
  const db = await getDatabase();
  const rows = queryRows<{ cnt: number }>(
    db,
    "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1"
  );
  return Number(rows[0]?.cnt ?? 0) > 0;
}

export async function hasCashierAccount(): Promise<boolean> {
  const db = await getDatabase();
  const rows = queryRows<{ cnt: number }>(
    db,
    "SELECT COUNT(*) AS cnt FROM users WHERE role = 'kasir' AND is_active = 1"
  );
  return Number(rows[0]?.cnt ?? 0) > 0;
}

export async function getUserAccounts(roleFilter?: UserRole): Promise<UserAccount[]> {
  const db = await getDatabase();
  const sql = roleFilter
    ? `SELECT id, username, display_name, role, is_active, biometric_enabled, webauthn_credential_id, camera_ref_photo, created_at, updated_at
       FROM users WHERE role = ? ORDER BY role ASC, display_name ASC`
    : `SELECT id, username, display_name, role, is_active, biometric_enabled, webauthn_credential_id, camera_ref_photo, created_at, updated_at
       FROM users ORDER BY role ASC, display_name ASC`;
  const rows = queryRows<{
    id: string;
    username: string;
    display_name: string;
    role: string;
    is_active: number;
    biometric_enabled: number;
    webauthn_credential_id: string;
    camera_ref_photo: string;
    created_at: string;
    updated_at: string;
  }>(db, sql, roleFilter ? [roleFilter] : []);
  return rows.map(mapRowToUserAccount);
}

export async function bootstrapInitialAdmin(params: {
  adminName: string;
  adminUsername: string;
  adminPin: string;
}): Promise<UserAccount> {
  const db = await getDatabase();
  const existingAdmin = await hasAdminAccount();
  if (existingAdmin) {
    throw new Error('Akun Admin sudah terdaftar. Silakan masuk sebagai Admin.');
  }

  const adminUsername = params.adminUsername.trim().toLowerCase() || 'admin';
  if (params.adminPin.trim().length < 4) {
    throw new Error('PIN / Password Admin minimal 4 karakter.');
  }

  const duplicate = queryRows<{ cnt: number }>(
    db,
    'SELECT COUNT(*) AS cnt FROM users WHERE LOWER(username) = ?',
    [adminUsername]
  );
  if (Number(duplicate[0]?.cnt ?? 0) > 0) {
    throw new Error('Username tersebut sudah digunakan.');
  }

  const now = new Date().toISOString();
  const adminHash = await hashCredential(params.adminPin);
  const adminId = generateId('usr');

  db.run(
    `INSERT INTO users
    (id, username, display_name, role, pin_hash, is_active, biometric_enabled, webauthn_credential_id, camera_ref_photo, created_at, updated_at)
    VALUES (?, ?, ?, 'admin', ?, 1, 0, '', '', ?, ?)`,
    [
      adminId,
      adminUsername,
      params.adminName.trim() || 'Admin Utama',
      adminHash,
      now,
      now,
    ]
  );

  await persistDb();
  const all = await getUserAccounts();
  return all.find((u) => u.id === adminId)!;
}

export async function authenticateUserWithPin(
  username: string,
  pin: string,
  expectedRole?: UserRole
): Promise<UserAccount | null> {
  const db = await getDatabase();
  const cleanUser = username.trim().toLowerCase();
  const rows = queryRows<{
    id: string;
    username: string;
    display_name: string;
    role: string;
    pin_hash: string;
    is_active: number;
    biometric_enabled: number;
    webauthn_credential_id: string;
    camera_ref_photo: string;
    created_at: string;
    updated_at: string;
  }>(
    db,
    `SELECT id, username, display_name, role, pin_hash, is_active, biometric_enabled, webauthn_credential_id, camera_ref_photo, created_at, updated_at
     FROM users WHERE LOWER(username) = ? LIMIT 1`,
    [cleanUser]
  );

  const row = rows[0];
  if (!row || Number(row.is_active) !== 1) return null;
  if (expectedRole && row.role !== expectedRole) return null;

  const valid = await verifyCredential(pin, row.pin_hash);
  if (!valid) return null;
  return mapRowToUserAccount(row);
}

export async function saveUserAccount(input: {
  id?: string;
  username: string;
  displayName: string;
  role: UserRole;
  pin?: string;
  isActive: boolean;
  biometricEnabled: boolean;
  webauthnCredentialId?: string;
  cameraRefPhoto?: string;
}): Promise<UserAccount> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  const cleanUsername = input.username.trim().toLowerCase();
  if (!cleanUsername) {
    throw new Error('Username tidak boleh kosong.');
  }

  const dupRows = queryRows<{ cnt: number }>(
    db,
    input.id
      ? 'SELECT COUNT(*) AS cnt FROM users WHERE LOWER(username) = ? AND id != ?'
      : 'SELECT COUNT(*) AS cnt FROM users WHERE LOWER(username) = ?',
    input.id ? [cleanUsername, input.id] : [cleanUsername]
  );
  if (Number(dupRows[0]?.cnt ?? 0) > 0) {
    throw new Error('Username sudah digunakan akun lain.');
  }

  if (input.id) {
    const existingRows = queryRows<{
      id: string;
      role: string;
      pin_hash: string;
      webauthn_credential_id: string;
      camera_ref_photo: string;
    }>(
      db,
      'SELECT id, role, pin_hash, webauthn_credential_id, camera_ref_photo FROM users WHERE id = ?',
      [input.id]
    );
    const existing = existingRows[0];
    if (!existing) throw new Error('Akun tidak ditemukan.');

    if (existing.role === 'admin' && (!input.isActive || input.role !== 'admin')) {
      const activeAdmins = queryRows<{ cnt: number }>(
        db,
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?",
        [input.id]
      );
      if (Number(activeAdmins[0]?.cnt ?? 0) === 0) {
        throw new Error('Minimal harus ada 1 akun Admin yang aktif.');
      }
    }

    const nextHash =
      input.pin && input.pin.trim().length > 0
        ? await hashCredential(input.pin)
        : existing.pin_hash;

    db.run(
      `UPDATE users SET
        username = ?,
        display_name = ?,
        role = ?,
        pin_hash = ?,
        is_active = ?,
        biometric_enabled = ?,
        webauthn_credential_id = ?,
        camera_ref_photo = ?,
        updated_at = ?
       WHERE id = ?`,
      [
        cleanUsername,
        input.displayName.trim() || cleanUsername,
        input.role,
        nextHash,
        input.isActive ? 1 : 0,
        input.biometricEnabled ? 1 : 0,
        input.webauthnCredentialId !== undefined
          ? input.webauthnCredentialId
          : existing.webauthn_credential_id,
        input.cameraRefPhoto !== undefined
          ? input.cameraRefPhoto
          : existing.camera_ref_photo,
        now,
        input.id,
      ]
    );
    await persistDb();
    const list = await getUserAccounts();
    return list.find((u) => u.id === input.id)!;
  }

  if (!input.pin || input.pin.trim().length < 4) {
    throw new Error('PIN / Password akun baru minimal 4 karakter.');
  }
  const newId = generateId('usr');
  const pinHash = await hashCredential(input.pin);
  db.run(
    `INSERT INTO users
    (id, username, display_name, role, pin_hash, is_active, biometric_enabled, webauthn_credential_id, camera_ref_photo, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId,
      cleanUsername,
      input.displayName.trim() || cleanUsername,
      input.role,
      pinHash,
      input.isActive ? 1 : 0,
      input.biometricEnabled ? 1 : 0,
      input.webauthnCredentialId || '',
      input.cameraRefPhoto || '',
      now,
      now,
    ]
  );
  await persistDb();
  const list = await getUserAccounts();
  return list.find((u) => u.id === newId)!;
}

export async function updateUserBiometricEnrollment(
  userId: string,
  patch: {
    webauthnCredentialId?: string;
    cameraRefPhoto?: string;
    biometricEnabled?: boolean;
  }
): Promise<UserAccount | null> {
  const db = await getDatabase();
  const rows = queryRows<{
    id: string;
    biometric_enabled: number;
    webauthn_credential_id: string;
    camera_ref_photo: string;
  }>(
    db,
    'SELECT id, biometric_enabled, webauthn_credential_id, camera_ref_photo FROM users WHERE id = ?',
    [userId]
  );
  const existing = rows[0];
  if (!existing) return null;

  db.run(
    `UPDATE users SET
      biometric_enabled = ?,
      webauthn_credential_id = ?,
      camera_ref_photo = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      patch.biometricEnabled !== undefined
        ? patch.biometricEnabled
          ? 1
          : 0
        : existing.biometric_enabled,
      patch.webauthnCredentialId !== undefined
        ? patch.webauthnCredentialId
        : existing.webauthn_credential_id,
      patch.cameraRefPhoto !== undefined
        ? patch.cameraRefPhoto
        : existing.camera_ref_photo,
      new Date().toISOString(),
      userId,
    ]
  );
  await persistDb();
  const all = await getUserAccounts();
  return all.find((u) => u.id === userId) || null;
}

export async function deleteUserAccount(userId: string): Promise<void> {
  const db = await getDatabase();
  const target = queryRows<{ role: string }>(
    db,
    'SELECT role FROM users WHERE id = ?',
    [userId]
  )[0];
  if (!target) return;

  if (target.role === 'admin') {
    const admins = queryRows<{ cnt: number }>(
      db,
      "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?",
      [userId]
    );
    if (Number(admins[0]?.cnt ?? 0) === 0) {
      throw new Error('Tidak dapat menghapus satu-satunya akun Admin aktif.');
    }
  }

  db.run('DELETE FROM users WHERE id = ?', [userId]);
  await persistDb();
}

export async function recordSecurityLog(
  entry: Omit<SecurityLogEntry, 'id' | 'createdAt'>
): Promise<void> {
  const db = await getDatabase();
  const id = generateId('sec');
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO security_logs (id, user_id, display_name, role, action, method, photo_data, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      entry.userId,
      entry.displayName,
      entry.role,
      entry.action,
      entry.method,
      entry.photoData || '',
      now,
    ]
  );
  // Keep latest 100 logs to preserve SQLite database size
  db.run(
    `DELETE FROM security_logs WHERE id NOT IN (
      SELECT id FROM security_logs ORDER BY created_at DESC LIMIT 100
    )`
  );
  await persistDb();
}

export async function getRecentSecurityLogs(
  limit = 20
): Promise<SecurityLogEntry[]> {
  const db = await getDatabase();
  const rows = queryRows<{
    id: string;
    user_id: string;
    display_name: string;
    role: string;
    action: string;
    method: string;
    photo_data: string;
    created_at: string;
  }>(
    db,
    `SELECT id, user_id, display_name, role, action, method, photo_data, created_at
     FROM security_logs ORDER BY created_at DESC LIMIT ?`,
    [limit]
  );
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    displayName: r.display_name,
    role: r.role === 'admin' ? 'admin' : 'kasir',
    action: r.action === 'checkout' ? 'checkout' : 'login',
    method:
      r.method === 'fingerprint' || r.method === 'camera' || r.method === 'pin'
        ? r.method
        : 'pin',
    photoData: r.photo_data || '',
    createdAt: r.created_at,
  }));
}

export async function exportSqliteFile(): Promise<{ blob: Blob; sizeBytes: number }> {
  const db = await getDatabase();
  const bytes = db.export();
  const copy = new Uint8Array(bytes);
  return {
    blob: new Blob([copy.buffer], { type: 'application/x-sqlite3' }),
    sizeBytes: copy.byteLength,
  };
}

export async function getSqliteSizeBytes(): Promise<number> {
  const db = await getDatabase();
  return db.export().byteLength;
}

export async function importSqliteFile(file: File): Promise<void> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const SQL = await initSqlJs({
    locateFile: () => '/sql-wasm.wasm',
  });
  const importedDb = new SQL.Database(bytes);
  // Validate required tables exist
  const check = importedDb.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('products','transactions')"
  );
  const tableCount = check[0]?.values?.length ?? 0;
  if (tableCount < 2) {
    importedDb.close();
    throw new Error('File SQLite tidak valid atau bukan backup LokaKasir.');
  }
  createSchema(importedDb);
  if (dbInstance) dbInstance.close();
  dbInstance = importedDb;
  await persistDb();
}

export async function resetDatabaseToDemo(): Promise<void> {
  const SQL = await initSqlJs({
    locateFile: () => '/sql-wasm.wasm',
  });
  if (dbInstance) dbInstance.close();
  const freshDb = new SQL.Database();
  createSchema(freshDb);
  seedInitialData(freshDb);
  dbInstance = freshDb;
  await persistDb();
}

export type DatabaseClearMode = 'sales_only' | 'all_data';

export interface ClearDatabaseResult {
  deletedTransactions: number;
  deletedWithdrawals: number;
  deletedProducts: number;
  deletedCategories: number;
  deletedUsers: number;
}

export async function clearDatabaseData(params: {
  mode: DatabaseClearMode;
  adminUserId: string;
  adminPin: string;
}): Promise<ClearDatabaseResult> {
  const db = await getDatabase();
  const adminRows = queryRows<{
    id: string;
    role: string;
    pin_hash: string;
    is_active: number;
  }>(
    db,
    "SELECT id, role, pin_hash, is_active FROM users WHERE id = ? AND role = 'admin' AND is_active = 1 LIMIT 1",
    [params.adminUserId]
  );

  const admin = adminRows[0];
  if (!admin) {
    throw new Error('Hanya akun Admin aktif yang dapat menghapus data database.');
  }

  const cleanPin = params.adminPin.trim();
  if (!cleanPin) {
    throw new Error('Masukkan PIN / Password Admin untuk konfirmasi.');
  }
  const pinValid = await verifyCredential(cleanPin, admin.pin_hash);
  if (!pinValid) {
    throw new Error('PIN / Password Admin tidak sesuai.');
  }

  const countTable = (table: string): number => {
    const res = db.exec(`SELECT COUNT(*) FROM ${table}`);
    return Number(res[0]?.values[0]?.[0] ?? 0);
  };

  const deletedTransactions = countTable('transactions');
  const deletedWithdrawals = countTable('owner_withdrawals');
  const deletedProducts = params.mode === 'all_data' ? countTable('products') : 0;
  const deletedCategories = params.mode === 'all_data' ? countTable('categories') : 0;
  const deletedUsers =
    params.mode === 'all_data'
      ? Math.max(0, countTable('users') - 1)
      : 0;

  db.run('BEGIN TRANSACTION');
  try {
    db.run('DELETE FROM transaction_return_items');
    db.run('DELETE FROM transaction_returns');
    db.run('DELETE FROM transaction_items');
    db.run('DELETE FROM transactions');
    db.run('DELETE FROM owner_withdrawal_items');
    db.run('DELETE FROM owner_withdrawals');
    db.run('DELETE FROM held_orders');
    db.run('DELETE FROM operational_expenses');
    db.run('DELETE FROM cashier_shifts');
    db.run('DELETE FROM security_logs');

    if (params.mode === 'all_data') {
      db.run('DELETE FROM stock_purchase_items');
      db.run('DELETE FROM stock_purchases');
      db.run('DELETE FROM products');
      db.run('DELETE FROM categories');
      db.run('DELETE FROM users WHERE id != ?', [admin.id]);
    }

    db.run(
      "INSERT OR REPLACE INTO store_settings (key, value) VALUES ('skipAutoSeed', 'true')"
    );
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }

  try {
    db.run('VACUUM');
  } catch {
    // Ignore VACUUM failures if unsupported in current transaction state
  }

  await persistDb();

  return {
    deletedTransactions,
    deletedWithdrawals,
    deletedProducts,
    deletedCategories,
    deletedUsers,
  };
}

