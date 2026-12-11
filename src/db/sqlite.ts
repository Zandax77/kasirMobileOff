import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import type {
  CartItem,
  Category,
  DailyReportData,
  DailyRevenuePoint,
  HourlyRevenuePoint,
  OwnerWithdrawal,
  OwnerWithdrawalItem,
  PaymentMethod,
  PaymentStatus,
  Product,
  SecurityLogEntry,
  StoreSettings,
  Transaction,
  TransactionItem,
  UserAccount,
  UserRole,
} from '../types/pos';
import {
  formatShortDayLabel,
  generateId,
  getLocalDateString,
  isSafeRasterImageDataUrl,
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
    db.run(
      "ALTER TABLE transactions ADD COLUMN due_date TEXT DEFAULT ''"
    );
  }
  if (!txCols.some((c) => c.name === 'paid_at')) {
    db.run(
      "ALTER TABLE transactions ADD COLUMN paid_at TEXT DEFAULT ''"
    );
    db.run(
      "UPDATE transactions SET paid_at = created_at WHERE COALESCE(payment_status, 'paid') = 'paid' AND (paid_at IS NULL OR paid_at = '')"
    );
  }
  if (!txCols.some((c) => c.name === 'settled_method')) {
    db.run(
      "ALTER TABLE transactions ADD COLUMN settled_method TEXT DEFAULT ''"
    );
  }
  db.run(
    'CREATE INDEX IF NOT EXISTS idx_transactions_payment_status ON transactions(payment_status, due_date)'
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

export async function getProducts(includeInactive = false): Promise<Product[]> {
  const db = await getDatabase();
  const where = includeInactive ? '' : 'WHERE p.is_active = 1';
  const rows = queryRows<{
    id: string;
    name: string;
    category_id: string;
    category_name: string | null;
    price: number;
    cost_price: number;
    stock: number;
    barcode: string;
    unit: string;
    image_data: string;
    requires_preparation: number | null;
    is_active: number;
    created_at: string;
    updated_at: string;
  }>(
    db,
    `SELECT p.*, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     ${where}
     ORDER BY c.sort_order ASC, p.name ASC`
  );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    categoryId: r.category_id,
    categoryName: r.category_name ?? 'Lainnya',
    price: Number(r.price),
    costPrice: Number(r.cost_price),
    stock: Number(r.stock),
    barcode: r.barcode || '',
    unit: r.unit || 'pcs',
    imageData: r.image_data || '',
    requiresPreparation: Number(r.requires_preparation ?? 1) === 1,
    isActive: Number(r.is_active) === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function findProductByBarcode(barcode: string): Promise<Product | null> {
  const db = await getDatabase();
  const clean = barcode.trim();
  if (!clean) return null;
  const rows = queryRows<{
    id: string;
    name: string;
    category_id: string;
    category_name: string | null;
    price: number;
    cost_price: number;
    stock: number;
    barcode: string;
    unit: string;
    image_data: string;
    requires_preparation: number | null;
    is_active: number;
    created_at: string;
    updated_at: string;
  }>(
    db,
    `SELECT p.*, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.barcode = ? AND p.is_active = 1
     LIMIT 1`,
    [clean]
  );

  if (!rows[0]) return null;
  const r = rows[0];
  return {
    id: r.id,
    name: r.name,
    categoryId: r.category_id,
    categoryName: r.category_name ?? 'Lainnya',
    price: Number(r.price),
    costPrice: Number(r.cost_price),
    stock: Number(r.stock),
    barcode: r.barcode || '',
    unit: r.unit || 'pcs',
    imageData: r.image_data || '',
    requiresPreparation: Number(r.requires_preparation ?? 1) === 1,
    isActive: Number(r.is_active) === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export interface UpsertProductInput {
  id?: string;
  name: string;
  categoryId: string;
  price: number;
  costPrice: number;
  stock: number;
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

  if (input.id) {
    db.run(
      `UPDATE products
       SET name = ?, category_id = ?, price = ?, cost_price = ?, stock = ?, barcode = ?, unit = ?, image_data = ?, requires_preparation = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.name.trim(),
        input.categoryId,
        Math.round(input.price),
        Math.round(input.costPrice),
        Math.round(input.stock),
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
      (id, name, category_id, price, cost_price, stock, barcode, unit, image_data, requires_preparation, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        id,
        input.name.trim(),
        input.categoryId,
        Math.round(input.price),
        Math.round(input.costPrice),
        Math.round(input.stock),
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
  total: number;
  payment_method: PaymentMethod;
  paid_amount: number;
  change_amount: number;
  payment_status?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
  settled_method?: string | null;
  customer_name: string;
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
    price: number;
    cost_price: number;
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
    total: Number(r.total),
    paymentMethod: r.payment_method,
    paidAmount: Number(r.paid_amount),
    changeAmount: Number(r.change_amount),
    paymentStatus,
    dueDate: r.due_date || '',
    paidAt: r.paid_at || '',
    settledMethod: r.settled_method || '',
    customerName: r.customer_name || '',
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
      price: Number(it.price),
      costPrice: Number(it.cost_price),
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

  const subtotal = input.items.reduce(
    (sum, it) => sum + it.product.price * it.qty,
    0
  );
  const discount = Math.min(subtotal, Math.max(0, Math.round(input.discount)));
  const total = Math.max(0, subtotal - discount);

  const isDeferred = input.paymentMethod === 'hutang';
  const cleanCustomer = input.customerName.trim();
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
      (id, receipt_number, created_at, local_date, subtotal, discount, total, payment_method, paid_amount, change_amount, payment_status, due_date, paid_at, settled_method, customer_name, note, status, requires_call, order_ready_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, '')`,
      [
        txId,
        receiptNumber,
        createdAt,
        localDate,
        subtotal,
        discount,
        total,
        input.paymentMethod,
        paidAmount,
        changeAmount,
        paymentStatus,
        dueDate,
        paidAt,
        settledMethod,
        cleanCustomer,
        input.note.trim(),
        requiresCall ? 1 : 0,
      ]
    );

    const txItems: TransactionItem[] = [];
    for (const cartItem of input.items) {
      const itemId = generateId('txi');
      const itemSub = cartItem.product.price * cartItem.qty;
      const itemNeedsPrep = Boolean(cartItem.product.requiresPreparation);
      db.run(
        `INSERT INTO transaction_items
        (id, transaction_id, product_id, product_name, qty, price, cost_price, subtotal, requires_preparation)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          itemId,
          txId,
          cartItem.product.id,
          cartItem.product.name,
          cartItem.qty,
          cartItem.product.price,
          cartItem.product.costPrice,
          itemSub,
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
        price: cartItem.product.price,
        costPrice: cartItem.product.costPrice,
        subtotal: itemSub,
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
      total,
      paymentMethod: input.paymentMethod,
      paidAmount,
      changeAmount,
      paymentStatus,
      dueDate,
      paidAt,
      settledMethod,
      customerName: cleanCustomer,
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

  const items = queryRows<{ product_id: string | null; qty: number }>(
    db,
    'SELECT product_id, qty FROM transaction_items WHERE transaction_id = ?',
    [txId]
  );

  const now = new Date().toISOString();
  db.run('BEGIN TRANSACTION');
  try {
    db.run("UPDATE transactions SET status = 'void' WHERE id = ?", [txId]);
    for (const item of items) {
      if (item.product_id) {
        db.run('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?', [
          item.qty,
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

  const byPaymentMethod: Record<PaymentMethod, { count: number; total: number }> = {
    tunai: { count: 0, total: 0 },
    qris: { count: 0, total: 0 },
    transfer: { count: 0, total: 0 },
    ewallet: { count: 0, total: 0 },
    hutang: { count: 0, total: 0 },
  };

  let totalRevenue = 0;
  let totalCost = 0;
  let totalDiscount = 0;
  let itemsSold = 0;
  let unpaidCount = 0;
  let unpaidTotal = 0;

  for (const tx of completed) {
    totalRevenue += tx.total;
    totalDiscount += tx.discount;
    if (tx.paymentStatus === 'unpaid') {
      unpaidCount += 1;
      unpaidTotal += Math.max(0, tx.total - tx.paidAmount);
    }
    const pm = byPaymentMethod[tx.paymentMethod];
    if (pm) {
      pm.count += 1;
      pm.total += tx.total;
    }
    for (const item of tx.items) {
      itemsSold += item.qty;
      totalCost += item.costPrice * item.qty;
    }
  }

  const totalProfit = Math.max(0, totalRevenue - totalCost);
  void totalDiscount;

  const topRows = queryRows<{
    product_name: string;
    qty: number;
    revenue: number;
  }>(
    db,
    `SELECT ti.product_name, SUM(ti.qty) AS qty, SUM(ti.subtotal) AS revenue
     FROM transaction_items ti
     INNER JOIN transactions t ON t.id = ti.transaction_id
     WHERE t.local_date = ? AND t.status = 'completed'
     GROUP BY ti.product_name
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
    `SELECT COALESCE(c.name, 'Lainnya') AS category_name, SUM(ti.qty) AS qty, SUM(ti.subtotal) AS revenue
     FROM transaction_items ti
     INNER JOIN transactions t ON t.id = ti.transaction_id
     LEFT JOIN products p ON p.id = ti.product_id
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE t.local_date = ? AND t.status = 'completed'
     GROUP BY COALESCE(c.name, 'Lainnya')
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
    `SELECT t.local_date, COALESCE(SUM(ti.cost_price * ti.qty), 0) AS total_cost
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

  return {
    date,
    totalRevenue,
    totalProfit,
    transactionCount: completed.length,
    itemsSold,
    unpaidCount,
    unpaidTotal,
    ownerWithdrawalCount,
    ownerWithdrawalItemsCount,
    ownerWithdrawalTotalCost,
    ownerWithdrawalTotalRetail,
    byPaymentMethod,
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
    db.run('DELETE FROM transaction_items');
    db.run('DELETE FROM transactions');
    db.run('DELETE FROM owner_withdrawal_items');
    db.run('DELETE FROM owner_withdrawals');
    db.run('DELETE FROM security_logs');

    if (params.mode === 'all_data') {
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

