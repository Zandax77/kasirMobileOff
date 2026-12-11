import React, { useEffect, useState } from 'react';
import {
  Banknote,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  QrCode,
  Smartphone,
  X,
} from 'lucide-react';
import type { PaymentMethod, Transaction } from '../types/pos';
import { formatRupiah, formatShortDateID } from '../utils/format';

type SettlementMethod = Exclude<PaymentMethod, 'hutang'>;

interface SettleDebtModalProps {
  transaction: Transaction | null;
  onClose: () => void;
  onConfirmSettle: (params: {
    txId: string;
    payAmount: number;
    method: SettlementMethod;
  }) => Promise<void>;
}

const SETTLE_METHODS: Array<{
  id: SettlementMethod;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'tunai', label: 'Tunai', icon: Banknote },
  { id: 'qris', label: 'QRIS', icon: QrCode },
  { id: 'ewallet', label: 'E-Wallet', icon: Smartphone },
  { id: 'transfer', label: 'Transfer', icon: CreditCard },
];

export const SettleDebtModal: React.FC<SettleDebtModalProps> = ({
  transaction,
  onClose,
  onConfirmSettle,
}) => {
  const [method, setMethod] = useState<SettlementMethod>('tunai');
  const [amountInput, setAmountInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const remaining = transaction
    ? Math.max(0, transaction.total - transaction.paidAmount)
    : 0;

  useEffect(() => {
    if (transaction) {
      setMethod('tunai');
      setAmountInput(String(Math.max(0, transaction.total - transaction.paidAmount)));
      setIsSubmitting(false);
    }
  }, [transaction]);

  if (!transaction) return null;

  const payAmount = Math.min(
    remaining,
    Math.max(0, Number(amountInput.replace(/\D/g, '')) || 0)
  );
  const afterRemaining = Math.max(0, remaining - payAmount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (payAmount <= 0 || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onConfirmSettle({
        txId: transaction.id,
        payAmount,
        method,
      });
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/55 backdrop-blur-md sm:items-center sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="ios-glass-strong flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700">
              <CalendarClock className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Pembayaran Piutang · {transaction.receiptNumber}
              </h3>
              <p className="text-xs text-slate-500">
                {transaction.customerName || 'Pelanggan'}
                {transaction.dueDate
                  ? ` · Tempo ${formatShortDateID(transaction.dueDate)}`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pelunasan"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs">
            <div>
              <p className="text-amber-800">Total Tagihan</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900">
                {formatRupiah(transaction.total)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-amber-800">Sisa Terhutang</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-800">
                {formatRupiah(remaining)}
              </p>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-700">
              Metode Pelunasan
            </label>
            <div className="grid grid-cols-4 gap-2">
              {SETTLE_METHODS.map((opt) => {
                const Icon = opt.icon;
                const active = method === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMethod(opt.id)}
                    className={`flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2 text-[11px] font-semibold transition ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="whitespace-nowrap">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Nominal Dibayar Sekarang (Rp)
              </label>
              <button
                type="button"
                onClick={() => setAmountInput(String(remaining))}
                className="text-xs font-bold text-teal-700 hover:underline"
              >
                Lunasi Penuh ({formatRupiah(remaining)})
              </button>
            </div>
            <input
              type="text"
              inputMode="numeric"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value.replace(/\D/g, ''))}
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
            />
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
              <span className="text-slate-600">
                {afterRemaining === 0 ? 'Status Setelah Bayar' : 'Sisa Setelah Cicilan'}
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  afterRemaining === 0 ? 'text-teal-700' : 'text-amber-700'
                }`}
              >
                {afterRemaining === 0 ? 'LUNAS' : formatRupiah(afterRemaining)}
              </span>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 bg-white p-4">
          <button
            type="submit"
            disabled={payAmount <= 0 || isSubmitting}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>
              {isSubmitting
                ? 'Menyimpan...'
                : afterRemaining === 0
                ? `Lunasi Hutang · ${formatRupiah(payAmount)}`
                : `Catat Cicilan · ${formatRupiah(payAmount)}`}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
