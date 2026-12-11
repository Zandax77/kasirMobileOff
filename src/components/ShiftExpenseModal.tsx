import React, { useEffect, useState } from 'react';
import {
  Ban,
  Calculator,
  Clock,
  Plus,
  Receipt,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CashierShift,
  OperationalExpense,
  ShiftLiveSummary,
  UserAccount,
} from '../types/pos';
import { getShiftSummary } from '../db/sqlite';
import { formatRupiah, formatTimeOnlyID } from '../utils/format';

interface ShiftExpenseModalProps {
  isOpen: boolean;
  initialTab?: 'shift' | 'expense';
  currentUser: UserAccount | null;
  activeShift: CashierShift | null;
  todayExpenses: OperationalExpense[];
  isAdmin: boolean;
  onClose: () => void;
  onOpenShift: (openingCash: number, notes: string) => Promise<void>;
  onCloseShift: (
    shiftId: string,
    closingCash: number,
    notes: string
  ) => Promise<void>;
  onCreateExpense: (params: {
    category: string;
    description: string;
    amount: number;
    paidFromDrawer: boolean;
  }) => Promise<void>;
  onVoidExpense: (expenseId: string) => Promise<void>;
}

const EXPENSE_CATEGORIES = [
  'Bahan Baku',
  'Gas & Kemasan',
  'Listrik & Air',
  'Transport / Ongkir',
  'Gaji / Harian',
  'Lainnya',
];

export const ShiftExpenseModal: React.FC<ShiftExpenseModalProps> = ({
  isOpen,
  initialTab = 'shift',
  currentUser,
  activeShift,
  todayExpenses,
  isAdmin,
  onClose,
  onOpenShift,
  onCloseShift,
  onCreateExpense,
  onVoidExpense,
}) => {
  const [tab, setTab] = useState<'shift' | 'expense'>(initialTab);
  const [shiftSummary, setShiftSummary] = useState<ShiftLiveSummary | null>(null);
  const [openingCashInput, setOpeningCashInput] = useState('200000');
  const [closingCashInput, setClosingCashInput] = useState('');
  const [shiftNotes, setShiftNotes] = useState('');
  const [expCategory, setExpCategory] = useState('Bahan Baku');
  const [expDesc, setExpDesc] = useState('');
  const [expAmountInput, setExpAmountInput] = useState('');
  const [paidFromDrawer, setPaidFromDrawer] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setError(null);
    setShiftNotes('');
    setExpDesc('');
    setExpAmountInput('');
    setPaidFromDrawer(Boolean(activeShift));

    if (activeShift) {
      getShiftSummary(activeShift.id).then((sum) => {
        setShiftSummary(sum);
        if (sum) {
          setClosingCashInput(String(sum.expectedCash));
        }
      });
    } else {
      setShiftSummary(null);
      setOpeningCashInput('200000');
      setClosingCashInput('');
    }
  }, [isOpen, initialTab, activeShift, todayExpenses.length]);

  if (!isOpen) return null;

  const expectedCash = shiftSummary?.expectedCash ?? activeShift?.openingCash ?? 0;
  const closingCashVal = Number(closingCashInput.replace(/\D/g, '')) || 0;
  const diffCash = closingCashVal - expectedCash;

  const handleOpenShiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsBusy(true);
    try {
      const opening = Number(openingCashInput.replace(/\D/g, '')) || 0;
      await onOpenShift(opening, shiftNotes);
      setShiftNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka shift kasir.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCloseShiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    setError(null);
    setIsBusy(true);
    try {
      await onCloseShift(activeShift.id, closingCashVal, shiftNotes);
      setShiftNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menutup shift kasir.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const amount = Number(expAmountInput.replace(/\D/g, '')) || 0;
    if (!expDesc.trim()) {
      setError('Isi keterangan pengeluaran terlebih dahulu.');
      return;
    }
    if (amount <= 0) {
      setError('Nominal pengeluaran harus lebih dari Rp 0.');
      return;
    }
    setIsBusy(true);
    try {
      await onCreateExpense({
        category: expCategory,
        description: expDesc.trim(),
        amount,
        paidFromDrawer,
      });
      setExpDesc('');
      setExpAmountInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat pengeluaran.');
    } finally {
      setIsBusy(false);
    }
  };

  const activeExpenses = todayExpenses.filter((e) => e.status === 'completed');
  const todayExpTotal = activeExpenses.reduce((s, e) => s + e.amount, 0);

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
      <div className="ios-glass-strong flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700 shrink-0">
              {tab === 'shift' ? (
                <Clock className="h-5 w-5" />
              ) : (
                <Receipt className="h-5 w-5" />
              )}
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Shift Kasir &amp; Pengeluaran
              </h2>
              <p className="text-xs text-slate-500">
                {activeShift
                  ? `Shift aktif: ${activeShift.cashierName} (${formatTimeOnlyID(
                      activeShift.openedAt
                    )})`
                  : 'Belum ada shift aktif saat ini'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel shift"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="border-b border-slate-200/50 bg-white/60 px-5 py-2.5">
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-900/5 p-1">
            <button
              type="button"
              onClick={() => {
                setTab('shift');
                setError(null);
              }}
              className={`min-h-[40px] rounded-xl px-3 text-xs font-bold transition whitespace-nowrap ${
                tab === 'shift'
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Shift Kasir {activeShift ? '· Aktif' : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('expense');
                setError(null);
              }}
              className={`min-h-[40px] rounded-xl px-3 text-xs font-bold transition whitespace-nowrap ${
                tab === 'expense'
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pengeluaran Hari Ini ({activeExpenses.length})
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {tab === 'shift' ? (
            activeShift ? (
              <form onSubmit={handleCloseShiftSubmit} className="space-y-4">
                {/* Summary Drawer Calculation */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                    <span className="inline-flex items-center gap-1.5">
                      <Calculator className="h-4 w-4 text-teal-700" />
                      <span>Ringkasan Kas Laci Shift Berjalan</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      Mulai {formatTimeOnlyID(activeShift.openedAt)}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200/70 text-xs">
                    <div className="flex justify-between py-1.5">
                      <span className="text-slate-600">Modal Awal Laci</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900">
                        {formatRupiah(activeShift.openingCash)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <span className="text-slate-600">
                        + Penjualan Tunai ({shiftSummary?.cashSalesCount || 0} trx)
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-teal-800">
                        +{formatRupiah(shiftSummary?.cashSalesTotal || 0)}
                      </span>
                    </div>
                    {(shiftSummary?.cashSettlementTotal || 0) > 0 && (
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-600">
                          + Pelunasan Hutang (Tunai)
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-teal-800">
                          +{formatRupiah(shiftSummary?.cashSettlementTotal || 0)}
                        </span>
                      </div>
                    )}
                    {(shiftSummary?.cashRefundTotal || 0) > 0 && (
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-600">- Retur Tunai</span>
                        <span className="font-mono font-semibold tabular-nums text-rose-700">
                          -{formatRupiah(shiftSummary?.cashRefundTotal || 0)}
                        </span>
                      </div>
                    )}
                    {(shiftSummary?.drawerExpenseTotal || 0) > 0 && (
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-600">
                          - Pengeluaran dari Laci
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-rose-700">
                          -{formatRupiah(shiftSummary?.drawerExpenseTotal || 0)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 text-sm font-bold text-slate-900">
                      <span>Perkiraan Kas Seharusnya</span>
                      <span className="font-mono tabular-nums text-teal-800">
                        {formatRupiah(expectedCash)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actual Closing Cash Input */}
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Hitung Uang Fisik Aktual di Laci (Rp) *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={closingCashInput}
                      onChange={(e) =>
                        setClosingCashInput(e.target.value.replace(/\D/g, ''))
                      }
                      placeholder="0"
                      className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 font-mono text-lg font-bold tabular-nums text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-slate-700">
                      Selisih Kas
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        diffCash === 0
                          ? 'text-emerald-700'
                          : diffCash > 0
                          ? 'text-teal-800'
                          : 'text-rose-700'
                      }`}
                    >
                      {diffCash === 0
                        ? 'Pas (Rp 0)'
                        : diffCash > 0
                        ? `+Lebih ${formatRupiah(diffCash)}`
                        : `-Kurang ${formatRupiah(Math.abs(diffCash))}`}
                    </span>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Catatan Tutup Shift (Opsional)
                    </label>
                    <input
                      type="text"
                      value={shiftNotes}
                      onChange={(e) => setShiftNotes(e.target.value)}
                      placeholder="Contoh: Setor ke pemilik Rp 500rb"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800 disabled:bg-slate-300"
                >
                  <Clock className="h-4 w-4 text-teal-400" />
                  <span>
                    {isBusy
                      ? 'Menutup Shift...'
                      : 'Tutup Shift & Simpan Rekonsiliasi'}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleOpenShiftSubmit} className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-2">
                  <p className="text-xs font-bold text-slate-900">
                    Buka Shift Kasir Baru
                  </p>
                  <p className="text-xs text-slate-600">
                    Petugas:{' '}
                    <span className="font-semibold text-slate-900">
                      {currentUser?.displayName || 'Kasir'}
                    </span>
                    . Masukkan jumlah uang tunai modal awal kembalian di laci.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Modal Awal Laci (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={openingCashInput}
                    onChange={(e) =>
                      setOpeningCashInput(e.target.value.replace(/\D/g, ''))
                    }
                    placeholder="200000"
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-lg font-bold tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[0, 100000, 200000, 300000, 500000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setOpeningCashInput(String(amt))}
                        className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs font-semibold text-slate-700 hover:border-teal-700 hover:text-teal-800"
                      >
                        {formatRupiah(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Catatan Buka Shift (Opsional)
                  </label>
                  <input
                    type="text"
                    value={shiftNotes}
                    onChange={(e) => setShiftNotes(e.target.value)}
                    placeholder="Contoh: Shift pagi"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 disabled:bg-slate-300"
                >
                  <Wallet className="h-4 w-4" />
                  <span>{isBusy ? 'Membuka...' : 'Buka Shift Kasir'}</span>
                </button>
              </form>
            )
          ) : (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateExpenseSubmit}
                className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4"
              >
                <p className="text-xs font-bold text-slate-900">
                  Catat Pengeluaran Operasional
                </p>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kategori
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Keterangan *
                    </label>
                    <input
                      type="text"
                      required
                      value={expDesc}
                      onChange={(e) => setExpDesc(e.target.value)}
                      placeholder="Contoh: Beli es batu & plastik"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Nominal (Rp) *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={expAmountInput}
                      onChange={(e) =>
                        setExpAmountInput(e.target.value.replace(/\D/g, ''))
                      }
                      placeholder="25000"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm font-bold tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={paidFromDrawer}
                    onChange={(e) => setPaidFromDrawer(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>
                    Ambil uang dari laci kasir (otomatis potong kas shift berjalan)
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white hover:bg-teal-800 disabled:bg-slate-300"
                >
                  <Plus className="h-4 w-4" />
                  <span>{isBusy ? 'Menyimpan...' : 'Simpan Pengeluaran'}</span>
                </button>
              </form>

              {/* Today's Expense List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">
                    Pengeluaran Hari Ini ({activeExpenses.length})
                  </span>
                  <span className="font-mono font-bold tabular-nums text-rose-700">
                    Total {formatRupiah(todayExpTotal)}
                  </span>
                </div>

                {todayExpenses.length === 0 ? (
                  <p className="rounded-2xl border border-slate-200 bg-white/70 p-5 text-center text-xs text-slate-500">
                    Belum ada pengeluaran toko dicatat hari ini.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    {todayExpenses.map((ex) => {
                      const isVoid = ex.status === 'void';
                      return (
                        <div
                          key={ex.id}
                          className={`flex items-center justify-between gap-3 px-4 py-3 text-xs ${
                            isVoid ? 'bg-slate-50 opacity-60' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">
                              {ex.description}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {ex.expenseNumber} · {ex.category} ·{' '}
                              {ex.paidFromDrawer ? 'Dari Laci' : 'Non-Laci'} ·{' '}
                              {formatTimeOnlyID(ex.createdAt)}
                              {isVoid ? ' · Dibatalkan' : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                isVoid
                                  ? 'text-slate-400 line-through'
                                  : 'text-rose-700'
                              }`}
                            >
                              -{formatRupiah(ex.amount)}
                            </span>
                            {isAdmin && !isVoid && (
                              <button
                                type="button"
                                onClick={() => onVoidExpense(ex.id)}
                                title="Batalkan pengeluaran"
                                className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"
                              >
                                <Ban className="h-4 w-4" />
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
          )}
        </div>
      </div>
    </div>
  );
};
