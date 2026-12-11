import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type { Product } from '../types/pos';
import {
  downloadProductCsvTemplate,
  exportProductsCsv,
  formatRupiah,
  parseProductsCsv,
  type ParsedCsvProductRow,
} from '../utils/format';

interface ProductCsvModalProps {
  isOpen: boolean;
  products: Product[];
  onClose: () => void;
  onImportCsv: (rows: ParsedCsvProductRow[]) => Promise<{
    createdCount: number;
    updatedCount: number;
  }>;
}

export const ProductCsvModal: React.FC<ProductCsvModalProps> = ({
  isOpen,
  products,
  onClose,
  onImportCsv,
}) => {
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedCsvProductRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFileName('');
    setParsedRows([]);
    setParseError(null);
    setIsImporting(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setParseError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    try {
      const text = await file.text();
      const rows = parseProductsCsv(text);
      if (rows.length === 0) {
        setParsedRows([]);
        setParseError(
          'Tidak ada baris produk valid. Pastikan kolom Nama Produk dan Harga Jual terisi sesuai template.'
        );
        return;
      }
      setParsedRows(rows);
    } catch {
      setParsedRows([]);
      setParseError('Gagal membaca file CSV.');
    }
  };

  const handleConfirmImport = async () => {
    if (parsedRows.length === 0) return;
    setIsImporting(true);
    setParseError(null);
    try {
      await onImportCsv(parsedRows);
      onClose();
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Gagal mengimpor data CSV produk.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
      <div className="ios-glass-strong flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/70 bg-white/75 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-700 text-white shrink-0">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Ekspor & Impor Massal CSV Produk
              </h2>
              <p className="text-xs text-slate-500">
                Kelola ratusan produk sekaligus lewat Excel atau Google Sheets
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal CSV produk"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Export & Template Actions */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-800">
              1. Unduh Katalog atau Template Contoh
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => exportProductsCsv(products)}
                disabled={products.length === 0}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-4 w-4 text-teal-700" />
                <span>Ekspor Katalog ({products.length})</span>
              </button>
              <button
                type="button"
                onClick={() => downloadProductCsvTemplate()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-4 w-4 text-teal-700" />
                <span>Unduh Template Impor</span>
              </button>
            </div>
          </div>

          {/* Upload CSV */}
          <div className="space-y-2.5 border-t border-slate-200/70 pt-4">
            <h3 className="text-xs font-bold text-slate-800">
              2. Pilih File CSV untuk Impor / Pembaruan Massal
            </h3>
            <p className="text-xs text-slate-500">
              Produk dengan <strong>barcode</strong> atau <strong>nama</strong> yang sama akan diperbarui otomatis; produk baru akan dibuat beserta kategorinya.
            </p>
            <label className="flex min-h-[56px] cursor-pointer items-center justify-center gap-2.5 rounded-2xl border border-dashed border-teal-600/50 bg-teal-50/40 px-4 py-3 text-xs font-bold text-teal-800 hover:bg-teal-50">
              <Upload className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {fileName ? `File dipilih: ${fileName}` : 'Pilih File .CSV dari Perangkat'}
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {parseError && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                {parseError}
              </p>
            )}

            {parsedRows.length > 0 && (
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-teal-800">
                    <CheckCircle2 className="h-4 w-4" />
                    {parsedRows.length} produk siap diimpor
                  </span>
                  <span className="text-slate-500">
                    Pratinjau {Math.min(10, parsedRows.length)} teratas
                  </span>
                </div>
                <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto">
                  {parsedRows.slice(0, 10).map((r, idx) => (
                    <div
                      key={`${r.name}-${idx}`}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">
                          {r.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {r.categoryName} · Stok {r.stock} {r.unit} (Min {r.minStock})
                          {r.wholesaleMinQty > 1 && r.wholesalePrice > 0
                            ? ` · Grosir ≥${r.wholesaleMinQty}: ${formatRupiah(r.wholesalePrice)}`
                            : ''}
                        </p>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-slate-900 shrink-0">
                        {formatRupiah(r.price)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/70 bg-white/85 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={isImporting || parsedRows.length === 0}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" />
            <span>
              {isImporting
                ? 'Mengimpor...'
                : `Impor / Perbarui (${parsedRows.length})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
