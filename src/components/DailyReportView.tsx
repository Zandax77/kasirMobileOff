import React, { useEffect, useState } from 'react';
import {
  Ban,
  BarChart3,
  BellRing,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Download,
  Printer,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import type { DailyReportData, PaymentMethod, Transaction } from '../types/pos';
import {
  exportDailyReportCsv,
  exportOwnerWithdrawalsCsv,
  formatCompactRupiah,
  formatDateHeadingID,
  formatRupiah,
  formatShortDateID,
  formatTimeOnlyID,
  getDateDiffDays,
  getLocalDateString,
  getPaymentMethodLabel,
  getYesterdayDateString,
} from '../utils/format';

interface DailyReportViewProps {
  report: DailyReportData | null;
  unpaidTransactions?: Transaction[];
  selectedDate: string;
  isAdmin?: boolean;
  onChangeDate: (date: string) => void;
  onOpenReceipt: (tx: Transaction) => void;
  onLookupReceipt?: (query: string) => Promise<void>;
  onOpenReceiptScanner?: () => void;
  onCallOrderReady?: (tx: Transaction) => void;
  onRequestSettleDebt?: (tx: Transaction) => void;
  onVoidTransaction: (txId: string) => Promise<void>;
  onOpenOwnerWithdrawal?: () => void;
  onVoidOwnerWithdrawal?: (withdrawalId: string) => Promise<void>;
}

const PAYMENT_LIST: PaymentMethod[] = [
  'tunai',
  'qris',
  'ewallet',
  'transfer',
  'hutang',
];

export const DailyReportView: React.FC<DailyReportViewProps> = ({
  report,
  unpaidTransactions = [],
  selectedDate,
  isAdmin = true,
  onChangeDate,
  onOpenReceipt,
  onLookupReceipt,
  onOpenReceiptScanner,
  onCallOrderReady,
  onRequestSettleDebt,
  onVoidTransaction,
  onOpenOwnerWithdrawal,
  onVoidOwnerWithdrawal,
}) => {
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [confirmVoidWithdrawalId, setConfirmVoidWithdrawalId] = useState<string | null>(null);
  const [callingTxId, setCallingTxId] = useState<string | null>(null);
  const [receiptSearch, setReceiptSearch] = useState('');
  const [debtFilter, setDebtFilter] = useState<'all' | 'due'>('all');
  const [chartMode, setChartMode] = useState<'daily' | 'hourly'>('daily');
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  const today = getLocalDateString();
  const yesterday = getYesterdayDateString();

  useEffect(() => {
    setFocusedIndex(null);
  }, [selectedDate, chartMode]);

  const dailyBars = report?.dailyTrend || [];
  const hourlyBars = report?.hourlyTrend || [];

  const maxDailyRevenue = Math.max(
    1,
    ...dailyBars.map((d) => d.revenue)
  );
  const maxHourlyRevenue = Math.max(
    1,
    ...hourlyBars.map((h) => h.revenue)
  );

  const activeDailyIndex =
    focusedIndex !== null && focusedIndex < dailyBars.length
      ? focusedIndex
      : dailyBars.findIndex((d) => d.date === selectedDate);

  const activeDailyBar =
    activeDailyIndex >= 0 ? dailyBars[activeDailyIndex] : dailyBars[dailyBars.length - 1];

  const activeHourlyIndex =
    focusedIndex !== null && focusedIndex < hourlyBars.length
      ? focusedIndex
      : hourlyBars.reduce(
          (bestIdx, item, idx, arr) =>
            item.revenue > (arr[bestIdx]?.revenue ?? -1) ? idx : bestIdx,
          0
        );
  const activeHourlyBar =
    hourlyBars.length > 0 ? hourlyBars[activeHourlyIndex] : undefined;

  return (
    <div className="space-y-6">
      {/* Header & Date Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="ios-glass flex h-11 w-11 items-center justify-center rounded-2xl text-teal-700 shrink-0">
            <BarChart3 className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Laporan</h1>
            <p className="text-xs text-slate-500">
              {formatDateHeadingID(selectedDate)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="ios-glass-subtle flex items-center rounded-2xl p-1">
            <button
              type="button"
              onClick={() => onChangeDate(today)}
              className={`min-h-[38px] rounded-xl px-3 text-xs font-bold transition whitespace-nowrap ${
                selectedDate === today
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(yesterday)}
              className={`min-h-[38px] rounded-xl px-3 text-xs font-bold transition whitespace-nowrap ${
                selectedDate === yesterday
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Kemarin
            </button>
          </div>

          <div className="relative">
            <Calendar className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && onChangeDate(e.target.value)}
              aria-label="Pilih tanggal laporan"
              className="ios-glass min-h-[44px] rounded-2xl pr-3 pl-9 font-mono text-xs font-bold text-slate-800 focus:border-teal-700 focus:outline-none"
            />
          </div>

          {onCallOrderReady &&
            report?.transactions.some(
              (t) => t.status === 'completed' && t.requiresCall
            ) && (
              <button
                type="button"
                onClick={() => {
                  document
                    .getElementById('riwayat-transaksi')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-teal-700 px-3.5 text-xs font-bold text-white shadow-sm hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                <BellRing className="h-4 w-4" />
                <span>Panggil Pesanan</span>
              </button>
            )}

          {onOpenReceiptScanner && (
            <button
              type="button"
              onClick={onOpenReceiptScanner}
              className="ios-glass-dark inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-white shadow-sm hover:opacity-95 whitespace-nowrap shrink-0"
            >
              <QrCode className="h-4 w-4 text-teal-400" />
              <span>Scan Struk</span>
            </button>
          )}

          {isAdmin && report && report.transactions.length > 0 && (
            <button
              type="button"
              onClick={() => exportDailyReportCsv(selectedDate, report.transactions)}
              aria-label="Ekspor CSV"
              title="Ekspor CSV"
              className="ios-glass-subtle inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-slate-800 hover:bg-white/90 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4 text-teal-700" />
              <span className="hidden sm:inline">CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Lacak Struk / Komplain Pelanggan (Lintas Tanggal) */}
      {(onLookupReceipt || onOpenReceiptScanner) && (
        <div className="ios-glass rounded-3xl p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!receiptSearch.trim() || !onLookupReceipt) return;
              await onLookupReceipt(receiptSearch.trim());
            }}
            className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={receiptSearch}
                onChange={(e) => setReceiptSearch(e.target.value)}
                placeholder="Lacak struk komplain lintas tanggal (misal: INV-0001 atau 1)..."
                className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-white/85 pr-3.5 pl-10 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onLookupReceipt && (
                <button
                  type="submit"
                  disabled={!receiptSearch.trim()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-teal-700 px-4 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 sm:flex-initial whitespace-nowrap"
                >
                  <Search className="h-4 w-4" />
                  <span>Lacak Struk</span>
                </button>
              )}
              {onOpenReceiptScanner && (
                <button
                  type="button"
                  onClick={onOpenReceiptScanner}
                  className="ios-glass-subtle inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-slate-800 hover:bg-white whitespace-nowrap"
                >
                  <QrCode className="h-4 w-4 text-teal-700" />
                  <span>Scan Barcode</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* KPI Metrics Row */}
      <div
        className={`grid grid-cols-2 gap-3 ${
          isAdmin ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
        }`}
      >
        <div className="ios-glass rounded-3xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700">
              <Wallet className="h-3.5 w-3.5" />
            </span>
            <span>Omzet</span>
          </div>
          <p className="mt-2 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {formatRupiah(report?.totalRevenue || 0)}
          </p>
          {(report?.unpaidCount || 0) > 0 && (
            <p className="mt-1 text-[11px] font-medium text-amber-800">
              Termasuk {report?.unpaidCount} hutang ({formatRupiah(report?.unpaidTotal || 0)})
            </p>
          )}
        </div>

        {isAdmin && (
          <div className="ios-glass rounded-3xl p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700">
                <TrendingUp className="h-3.5 w-3.5" />
              </span>
              <span>Laba Kotor</span>
            </div>
            <p className="mt-2 font-mono text-xl font-bold tabular-nums text-teal-700 sm:text-2xl">
              {formatRupiah(report?.totalProfit || 0)}
            </p>
          </div>
        )}

        <div className="ios-glass rounded-3xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-slate-900/10 text-slate-700">
              <Receipt className="h-3.5 w-3.5" />
            </span>
            <span>Transaksi</span>
          </div>
          <p className="mt-2 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {report?.transactionCount || 0}
          </p>
        </div>

        <div className="ios-glass rounded-3xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-slate-900/10 text-slate-700">
              <ShoppingBag className="h-3.5 w-3.5" />
            </span>
            <span>Item Terjual</span>
          </div>
          <p className="mt-2 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {report?.itemsSold || 0}
          </p>
        </div>
      </div>

      {/* Piutang / Penjualan Ditunda (Lintas Tanggal) */}
      {unpaidTransactions.length > 0 && (() => {
        const totalOutstanding = unpaidTransactions.reduce(
          (sum, t) => sum + Math.max(0, t.total - t.paidAmount),
          0
        );
        const dueOrOverdueCount = unpaidTransactions.filter(
          (t) => t.dueDate && t.dueDate <= today
        ).length;
        const visibleDebts =
          debtFilter === 'due'
            ? unpaidTransactions.filter((t) => t.dueDate && t.dueDate <= today)
            : unpaidTransactions;

        return (
          <section className="ios-glass overflow-hidden rounded-3xl border border-amber-200/80">
            <div className="flex flex-col gap-3 border-b border-amber-200/60 bg-amber-50/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-600 text-white shrink-0">
                  <CalendarClock className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Piutang / Pembayaran Ditunda ({unpaidTransactions.length})
                  </h2>
                  <p className="text-xs text-amber-900">
                    Total sisa tagihan{' '}
                    <span className="font-mono font-bold">
                      {formatRupiah(totalOutstanding)}
                    </span>
                    {dueOrOverdueCount > 0
                      ? ` · ${dueOrOverdueCount} sudah jatuh tempo`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center self-start rounded-xl border border-amber-200 bg-white/80 p-1 sm:self-auto">
                <button
                  type="button"
                  onClick={() => setDebtFilter('all')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-bold transition whitespace-nowrap ${
                    debtFilter === 'all'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua ({unpaidTransactions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDebtFilter('due')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-bold transition whitespace-nowrap ${
                    debtFilter === 'due'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Jatuh Tempo ({dueOrOverdueCount})
                </button>
              </div>
            </div>

            {visibleDebts.length === 0 ? (
              <p className="px-5 py-6 text-center text-xs text-slate-500">
                Belum ada transaksi terhutang yang jatuh tempo hari ini.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {visibleDebts.map((tx) => {
                  const remaining = Math.max(0, tx.total - tx.paidAmount);
                  const diffDays = tx.dueDate
                    ? getDateDiffDays(today, tx.dueDate)
                    : null;
                  const isOverdue = diffDays !== null && diffDays < 0;
                  const isDueToday = diffDays === 0;

                  return (
                    <div
                      key={tx.id}
                      className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {tx.customerName || 'Pelanggan'}
                          </span>
                          <span className="font-mono text-xs font-semibold text-slate-500">
                            {tx.receiptNumber} · {formatShortDateID(tx.localDate)}
                          </span>
                        </div>
                        <p className="text-xs font-semibold">
                          {isOverdue ? (
                            <span className="text-rose-700">
                              Lewat {Math.abs(diffDays!)} hari · Tempo{' '}
                              {formatShortDateID(tx.dueDate)}
                            </span>
                          ) : isDueToday ? (
                            <span className="text-amber-700">
                              Jatuh tempo hari ini ({formatShortDateID(tx.dueDate)})
                            </span>
                          ) : tx.dueDate ? (
                            <span className="text-slate-600">
                              Tempo {formatShortDateID(tx.dueDate)} ({diffDays} hari lagi)
                            </span>
                          ) : (
                            <span className="text-slate-500">Belum ada tanggal tempo</span>
                          )}
                          {tx.paidAmount > 0 && (
                            <span className="ml-2 font-normal text-slate-500">
                              · DP {formatRupiah(tx.paidAmount)}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2.5 sm:justify-end shrink-0">
                        <span className="font-mono text-sm font-bold tabular-nums text-amber-800">
                          Sisa {formatRupiah(remaining)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(tx)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5 text-teal-700" />
                          <span>Struk</span>
                        </button>
                        {onRequestSettleDebt && (
                          <button
                            type="button"
                            onClick={() => onRequestSettleDebt(tx)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-bold text-white hover:bg-amber-700 whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Lunasi</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* Interactive Bar Chart Visualization */}
      <section className="ios-glass rounded-3xl p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {chartMode === 'daily'
                  ? 'Grafik Pendapatan Harian (7 Hari Terakhir)'
                  : 'Distribusi Pendapatan Per Jam'}
              </h2>
              <p className="text-xs text-slate-500">
                {chartMode === 'daily'
                  ? 'Ketuk batang tanggal untuk melihat detail laporan hari tersebut'
                  : `Pola jam ramai pada ${formatDateHeadingID(selectedDate)}`}
              </p>
            </div>
          </div>

          <div className="inline-flex items-center self-start rounded-xl border border-slate-200 bg-slate-50 p-1 sm:self-auto">
            <button
              type="button"
              onClick={() => setChartMode('daily')}
              className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap ${
                chartMode === 'daily'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 Hari Terakhir
            </button>
            <button
              type="button"
              onClick={() => setChartMode('hourly')}
              className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap ${
                chartMode === 'hourly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Per Jam
            </button>
          </div>
        </div>

        {/* Active Bar Readout */}
        {chartMode === 'daily' && activeDailyBar && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-slate-800">
              {formatDateHeadingID(activeDailyBar.date)}
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
              <span className="font-bold text-slate-900">
                Omzet: {formatRupiah(activeDailyBar.revenue)}
              </span>
              <span className="text-teal-700 font-semibold">
                Laba: {formatRupiah(activeDailyBar.profit)}
              </span>
              <span className="text-slate-500">
                {activeDailyBar.transactionCount} transaksi
              </span>
            </div>
          </div>
        )}

        {chartMode === 'hourly' && activeHourlyBar && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-slate-800">
              Pukul {activeHourlyBar.label} –{' '}
              {String(activeHourlyBar.hour).padStart(2, '0')}:59
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
              <span className="font-bold text-slate-900">
                Omzet: {formatRupiah(activeHourlyBar.revenue)}
              </span>
              <span className="text-slate-500">
                {activeHourlyBar.transactionCount} transaksi
              </span>
            </div>
          </div>
        )}

        {/* Bar Chart Canvas */}
        {chartMode === 'daily' ? (
          <div className="mt-5 flex gap-3">
            {/* Y-Axis Labels */}
            <div className="hidden h-48 flex-col justify-between pb-7 text-right font-mono text-[11px] text-slate-400 sm:flex shrink-0 w-14">
              <span>{formatCompactRupiah(maxDailyRevenue)}</span>
              <span>{formatCompactRupiah(Math.round(maxDailyRevenue / 2))}</span>
              <span>0</span>
            </div>

            {/* Bars Grid */}
            <div className="relative flex-1">
              {/* Subtle Horizontal Gridlines */}
              <div className="pointer-events-none absolute inset-x-0 top-0 bottom-7 flex flex-col justify-between">
                <div className="border-t border-dashed border-slate-200" />
                <div className="border-t border-dashed border-slate-200" />
                <div className="border-t border-slate-200" />
              </div>

              <div className="relative grid h-48 grid-cols-7 items-end gap-1.5 sm:gap-3">
                {dailyBars.map((bar, idx) => {
                  const isSelected = bar.date === selectedDate;
                  const isFocused = idx === activeDailyIndex;
                  const pct =
                    bar.revenue > 0
                      ? Math.max(8, Math.round((bar.revenue / maxDailyRevenue) * 100))
                      : 0;

                  return (
                    <button
                      key={bar.date}
                      type="button"
                      onMouseEnter={() => setFocusedIndex(idx)}
                      onFocus={() => setFocusedIndex(idx)}
                      onClick={() => {
                        setFocusedIndex(idx);
                        onChangeDate(bar.date);
                      }}
                      aria-label={`${bar.shortLabel}: ${formatRupiah(bar.revenue)}, ${bar.transactionCount} transaksi`}
                      className="group flex h-full flex-col items-center justify-end focus:outline-none"
                    >
                      {/* Value above bar */}
                      <span
                        className={`mb-1 font-mono text-[10px] leading-none transition sm:text-[11px] ${
                          isSelected || isFocused
                            ? 'font-bold text-teal-800 opacity-100'
                            : 'text-slate-500 opacity-80 group-hover:opacity-100'
                        }`}
                      >
                        {bar.revenue > 0 ? formatCompactRupiah(bar.revenue) : '-'}
                      </span>

                      {/* Bar Track */}
                      <div className="flex w-full flex-1 items-end justify-center px-0.5 sm:px-1.5">
                        <div
                          style={{ height: pct > 0 ? `${pct}%` : '4px' }}
                          className={`w-full max-w-[44px] rounded-t-lg transition-all duration-200 ${
                            bar.revenue === 0
                              ? 'bg-slate-200'
                              : isSelected
                              ? 'bg-teal-700 shadow-sm'
                              : isFocused
                              ? 'bg-teal-600'
                              : 'bg-teal-600/35 group-hover:bg-teal-600/70'
                          }`}
                        />
                      </div>

                      {/* X-Axis Day Label */}
                      <span
                        className={`mt-2 h-5 truncate font-mono text-[10px] sm:text-[11px] ${
                          isSelected
                            ? 'font-bold text-teal-800'
                            : 'font-medium text-slate-500'
                        }`}
                      >
                        {bar.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-5 flex gap-3 overflow-x-auto pb-1 no-scrollbar">
            {/* Y-Axis Labels */}
            <div className="hidden h-48 flex-col justify-between pb-7 text-right font-mono text-[11px] text-slate-400 sm:flex shrink-0 w-14">
              <span>{formatCompactRupiah(maxHourlyRevenue)}</span>
              <span>{formatCompactRupiah(Math.round(maxHourlyRevenue / 2))}</span>
              <span>0</span>
            </div>

            <div className="relative min-w-[540px] flex-1">
              <div className="pointer-events-none absolute inset-x-0 top-0 bottom-7 flex flex-col justify-between">
                <div className="border-t border-dashed border-slate-200" />
                <div className="border-t border-dashed border-slate-200" />
                <div className="border-t border-slate-200" />
              </div>

              <div
                className="relative grid h-48 items-end gap-1.5"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, hourlyBars.length)}, minmax(0, 1fr))`,
                }}
              >
                {hourlyBars.map((bar, idx) => {
                  const isFocused = idx === activeHourlyIndex;
                  const pct =
                    bar.revenue > 0
                      ? Math.max(8, Math.round((bar.revenue / maxHourlyRevenue) * 100))
                      : 0;

                  return (
                    <button
                      key={bar.hour}
                      type="button"
                      onMouseEnter={() => setFocusedIndex(idx)}
                      onFocus={() => setFocusedIndex(idx)}
                      onClick={() => setFocusedIndex(idx)}
                      aria-label={`Pukul ${bar.label}: ${formatRupiah(bar.revenue)}`}
                      className="group flex h-full flex-col items-center justify-end focus:outline-none"
                    >
                      <span
                        className={`mb-1 font-mono text-[10px] leading-none ${
                          bar.revenue > 0
                            ? isFocused
                              ? 'font-bold text-teal-800'
                              : 'text-slate-500'
                            : 'text-transparent'
                        }`}
                      >
                        {bar.revenue > 0 ? formatCompactRupiah(bar.revenue) : '0'}
                      </span>

                      <div className="flex w-full flex-1 items-end justify-center px-0.5">
                        <div
                          style={{ height: pct > 0 ? `${pct}%` : '4px' }}
                          className={`w-full max-w-[32px] rounded-t-md transition-all duration-200 ${
                            bar.revenue === 0
                              ? 'bg-slate-200'
                              : isFocused
                              ? 'bg-teal-700'
                              : 'bg-teal-600/45 group-hover:bg-teal-600/75'
                          }`}
                        />
                      </div>

                      <span
                        className={`mt-2 h-5 font-mono text-[10px] ${
                          isFocused
                            ? 'font-bold text-teal-800'
                            : 'text-slate-500'
                        }`}
                      >
                        {String(bar.hour).padStart(2, '0')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Payment Breakdown & Top Products */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="ios-glass rounded-3xl p-5 lg:col-span-5">
          <h2 className="text-sm font-bold text-slate-900">
            Metode Pembayaran
          </h2>
          <div className="mt-3 divide-y divide-slate-200/50">
            {PAYMENT_LIST.map((pm) => {
              const info = report?.byPaymentMethod[pm] || { count: 0, total: 0 };
              const pct =
                report && report.totalRevenue > 0
                  ? Math.round((info.total / report.totalRevenue) * 100)
                  : 0;

              return (
                <div key={pm} className="py-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {getPaymentMethodLabel(pm)}
                      <span className="ml-1.5 font-mono font-normal text-slate-400">
                        · {info.count}
                      </span>
                    </span>
                    <span className="font-mono font-bold tabular-nums text-slate-900">
                      {formatRupiah(info.total)}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/10">
                    <div
                      className="h-full rounded-full bg-teal-700 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="ios-glass rounded-3xl p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Produk Terlaris
            </h2>
            <TrendingUp className="h-4 w-4 text-teal-700" />
          </div>
          {!report || report.topProducts.length === 0 ? (
            <p className="mt-6 text-center text-xs text-slate-500">
              Belum ada penjualan tercatat pada tanggal ini.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {report.topProducts.map((item, idx) => (
                <div
                  key={item.productName}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-5 font-mono font-semibold text-slate-400">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <span className="truncate font-semibold text-slate-800">
                      {item.productName}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <span className="font-mono text-slate-500">
                      {item.qty} terjual
                    </span>
                    <span className="w-24 text-right font-mono font-bold text-slate-900">
                      {formatRupiah(item.revenue)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Pengambilan Pribadi Pemilik Toko (Prive Barang) */}
      <section className="ios-glass overflow-hidden rounded-3xl">
        <div className="flex flex-col gap-3 border-b border-slate-200/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-white shrink-0">
              <UserCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Pengambilan Pribadi Pemilik ({report?.ownerWithdrawalCount || 0})
              </h2>
              <p className="text-xs text-slate-500">
                Mengurangi stok barang tanpa masuk ke omzet penjualan
                {(report?.ownerWithdrawalItemsCount || 0) > 0 && (
                  <>
                    {' · '}
                    <span className="font-mono font-semibold text-slate-700 tabular-nums">
                      {report?.ownerWithdrawalItemsCount} unit · Modal{' '}
                      {formatRupiah(report?.ownerWithdrawalTotalCost || 0)}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdmin &&
              report &&
              report.ownerWithdrawals &&
              report.ownerWithdrawals.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    exportOwnerWithdrawalsCsv(
                      selectedDate,
                      report.ownerWithdrawals
                    )
                  }
                  className="ios-glass-subtle inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-slate-700 hover:bg-white whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 text-teal-700" />
                  <span>CSV Prive</span>
                </button>
              )}
            {onOpenOwnerWithdrawal && (
              <button
                type="button"
                onClick={onOpenOwnerWithdrawal}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <UserCheck className="h-3.5 w-3.5 text-teal-400" />
                <span>Catat Pengambilan</span>
              </button>
            )}
          </div>
        </div>

        {!report || !report.ownerWithdrawals || report.ownerWithdrawals.length === 0 ? (
          <div className="px-5 py-7 text-center">
            <p className="text-xs font-medium text-slate-500">
              Belum ada catatan pengambilan produk untuk keperluan pribadi pada tanggal ini.
            </p>
            {onOpenOwnerWithdrawal && (
              <button
                type="button"
                onClick={onOpenOwnerWithdrawal}
                className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <UserCheck className="h-3.5 w-3.5 text-teal-700" />
                <span>Catat Pengambilan Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {report.ownerWithdrawals.map((w) => {
              const isVoid = w.status === 'void';
              return (
                <div
                  key={w.id}
                  className={`flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                    isVoid ? 'bg-slate-50/70 opacity-65' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {w.withdrawalNumber}
                      </span>
                      <span className="text-xs text-slate-500">
                        · {formatTimeOnlyID(w.createdAt)} · {w.takenBy}
                        {w.recordedBy ? ` · Dicatat ${w.recordedBy}` : ''}
                        {w.note ? ` · ${w.note}` : ''}
                        {isVoid ? ' · Dibatalkan' : ''}
                      </span>
                    </div>
                    <p className="truncate text-xs text-slate-600">
                      {w.items
                        .map((i) => `${i.productName} (${i.qty} ${i.unit})`)
                        .join(', ')}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end shrink-0">
                    <div className="text-right">
                      <p
                        className={`font-mono text-sm font-bold tabular-nums ${
                          isVoid ? 'text-slate-400 line-through' : 'text-slate-900'
                        }`}
                      >
                        Modal {formatRupiah(w.totalCost)}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-slate-500">
                        Nilai jual {formatRupiah(w.totalRetail)} · {w.totalItems} item
                      </p>
                    </div>

                    {isAdmin &&
                      !isVoid &&
                      onVoidOwnerWithdrawal &&
                      (confirmVoidWithdrawalId === w.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await onVoidOwnerWithdrawal(w.id);
                              setConfirmVoidWithdrawalId(null);
                            }}
                            className="min-h-[40px] rounded-xl bg-rose-700 px-3 text-xs font-semibold text-white whitespace-nowrap"
                          >
                            Ya, Batalkan
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmVoidWithdrawalId(null)}
                            className="min-h-[40px] rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-600"
                          >
                            Tutup
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmVoidWithdrawalId(w.id)}
                          title="Batalkan pengambilan & kembalikan stok"
                          aria-label={`Batalkan ${w.withdrawalNumber}`}
                          className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                        >
                          <Ban className="h-4 w-4" />
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Transaction History List */}
      <div
        id="riwayat-transaksi"
        className="ios-glass overflow-hidden rounded-3xl scroll-mt-20"
      >
        <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
          <h2 className="text-sm font-bold text-slate-900">
            Riwayat ({report?.transactions.length || 0})
          </h2>
        </div>

        {!report || report.transactions.length === 0 ? (
          <div className="p-10 text-center">
            <Receipt className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              Belum ada transaksi pada tanggal ini
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Transaksi dari halaman Kasir akan otomatis muncul di sini.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {report.transactions.map((tx) => {
              const isVoid = tx.status === 'void';
              const isReady = Boolean(tx.orderReadyAt);
              const isCalling = callingTxId === tx.id;
              const isUnpaid = !isVoid && tx.paymentStatus === 'unpaid';
              const remainingDebt = Math.max(0, tx.total - tx.paidAmount);
              return (
                <div
                  key={tx.id}
                  className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
                    isVoid ? 'bg-slate-50/70 opacity-70' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {tx.receiptNumber}
                      </span>
                      <span className="text-xs text-slate-500">
                        · {formatTimeOnlyID(tx.createdAt)} ·{' '}
                        {getPaymentMethodLabel(tx.paymentMethod)}
                        {tx.customerName ? ` · ${tx.customerName}` : ''}
                        {isVoid ? ' · Dibatalkan' : ''}
                      </span>
                      {isUnpaid && (
                        <span className="text-xs font-bold text-amber-700">
                          · Terhutang{tx.dueDate ? ` (Tempo ${formatShortDateID(tx.dueDate)})` : ''} · Sisa {formatRupiah(remainingDebt)}
                        </span>
                      )}
                      {!isVoid && !isUnpaid && tx.paymentMethod === 'hutang' && (
                        <span className="text-xs font-semibold text-teal-700">
                          · Lunas
                        </span>
                      )}
                      {!isVoid && tx.requiresCall && isReady && tx.orderReadyAt && (
                        <span className="text-xs font-semibold text-teal-700">
                          · Siap {formatTimeOnlyID(tx.orderReadyAt)}
                        </span>
                      )}
                      {!isVoid && !tx.requiresCall && (
                        <span className="text-xs text-slate-500">
                          · Langsung dibawa
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-slate-600">
                      {tx.items
                        .map((i) => `${i.productName} (${i.qty}x)`)
                        .join(', ')}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end shrink-0">
                    <span
                      className={`font-mono text-sm font-bold ${
                        isVoid
                          ? 'text-slate-400 line-through'
                          : isUnpaid
                          ? 'text-amber-800'
                          : 'text-slate-900'
                      }`}
                    >
                      {formatRupiah(tx.total)}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {isUnpaid && onRequestSettleDebt && (
                        <button
                          type="button"
                          onClick={() => onRequestSettleDebt(tx)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-700 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Lunasi</span>
                        </button>
                      )}

                      {!isVoid && tx.requiresCall && onCallOrderReady && (
                        <button
                          type="button"
                          onClick={() => {
                            setCallingTxId(tx.id);
                            onCallOrderReady(tx);
                            window.setTimeout(() => {
                              setCallingTxId((prev) =>
                                prev === tx.id ? null : prev
                              );
                            }, 2400);
                          }}
                          title="Panggil pembeli via suara bahwa pesanan sudah siap"
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition whitespace-nowrap ${
                            isCalling
                              ? 'bg-amber-500 text-white shadow-sm'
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
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenReceipt(tx)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5 text-teal-700" />
                        <span>Struk</span>
                      </button>

                      {isAdmin &&
                        !isVoid &&
                        (confirmVoidId === tx.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onVoidTransaction(tx.id);
                                setConfirmVoidId(null);
                              }}
                              className="min-h-[40px] rounded-xl bg-rose-700 px-3 text-xs font-semibold text-white"
                            >
                              Ya, Batalkan
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmVoidId(null)}
                              className="min-h-[40px] rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-600"
                            >
                              Tutup
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmVoidId(tx.id)}
                            title="Batalkan transaksi & kembalikan stok"
                            className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
