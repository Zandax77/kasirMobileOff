import type {
  OwnerWithdrawal,
  PaymentMethod,
  StoreSettings,
  Transaction,
} from '../types/pos';
import {
  buildCode128SvgMarkup,
  encodeCode128B,
  sanitizeCode128BValue,
} from './barcode';

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatCompactRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (safe === 0) return '0';
  if (safe >= 1_000_000) {
    const jt = safe / 1_000_000;
    return `${jt % 1 === 0 ? jt.toFixed(0) : jt.toFixed(1).replace('.', ',')}jt`;
  }
  if (safe >= 1_000) {
    const rb = safe / 1_000;
    return `${rb % 1 === 0 ? rb.toFixed(0) : rb.toFixed(1).replace('.', ',')}rb`;
  }
  return String(safe);
}

export function formatShortDayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  return `${dayNames[dateObj.getDay()]} ${d}`;
}

export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getYesterdayDateString(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateString(d);
}

export function addDaysToDateString(baseDateStr: string, days: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  dateObj.setDate(dateObj.getDate() + days);
  return getLocalDateString(dateObj);
}

export function getDateDiffDays(fromDateStr: string, toDateStr: string): number {
  const [y1, m1, d1] = fromDateStr.split('-').map(Number);
  const [y2, m2, d2] = toDateStr.split('-').map(Number);
  const t1 = new Date(y1, (m1 || 1) - 1, d1 || 1).getTime();
  const t2 = new Date(y2, (m2 || 1) - 1, d2 || 1).getTime();
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export function formatShortDateID(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  return dateObj.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeID(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeOnlyID(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateHeadingID(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  return dateObj.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function getPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'tunai':
      return 'Tunai';
    case 'qris':
      return 'QRIS';
    case 'transfer':
      return 'Transfer Bank';
    case 'ewallet':
      return 'E-Wallet';
    case 'hutang':
      return 'Hutang / Tempo';
    default:
      return method;
  }
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateEan13Barcode(): string {
  const prefix = '899'; // Indonesia GS1 prefix
  let digits = prefix;
  for (let i = 0; i < 9; i++) {
    digits += Math.floor(Math.random() * 10).toString();
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(digits[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return digits + checkDigit.toString();
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => undefined);
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function scheduleToneSequence(
  notes: Array<{
    freq: number;
    startOffset: number;
    duration: number;
    gain?: number;
    type?: OscillatorType;
  }>
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime + 0.01;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const peak = n.gain ?? 0.14;
      const start = now + n.startOffset;
      const end = start + n.duration;

      osc.type = n.type ?? 'sine';
      osc.frequency.setValueAtTime(n.freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, end);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

function speakIndonesianPosNotice(text: string, queue = false): void {
  if (typeof window === 'undefined' || !text.trim()) return;

  try {
    const handledNative = window.AndroidReceiptBridge?.speakText?.(
      text,
      queue
    );
    if (handledNative) return;
  } catch {
    // Fall through to browser speech synthesis
  }

  try {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      return;
    }
    const synth = window.speechSynthesis;
    if (!queue) {
      synth.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'id-ID';
    utterance.rate = 1.04;
    utterance.pitch = 1.02;
    utterance.volume = 0.9;

    const voices = synth.getVoices();
    const idVoice = voices.find((v) =>
      v.lang.toLowerCase().startsWith('id')
    );
    if (idVoice) {
      utterance.voice = idVoice;
    }
    synth.speak(utterance);
  } catch {
    // Ignore speech synthesis restrictions
  }
}

export function playScanBeep(enabled = true): void {
  if (!enabled) return;
  scheduleToneSequence([
    { freq: 1480, startOffset: 0, duration: 0.11, gain: 0.09, type: 'sine' },
  ]);
}

export function playNonCashReceivedSound(
  enabled = true,
  options?: { method?: PaymentMethod; amount?: number }
): void {
  if (!enabled) return;

  // Crisp 4-note ascending electronic payment soundbox chime (E5 - G#5 - B5 - E6)
  scheduleToneSequence([
    { freq: 659.25, startOffset: 0, duration: 0.13, gain: 0.14, type: 'triangle' },
    { freq: 830.61, startOffset: 0.09, duration: 0.14, gain: 0.15, type: 'triangle' },
    { freq: 987.77, startOffset: 0.18, duration: 0.15, gain: 0.15, type: 'triangle' },
    { freq: 1318.51, startOffset: 0.27, duration: 0.34, gain: 0.18, type: 'sine' },
  ]);

  const methodText = options?.method
    ? getPaymentMethodLabel(options.method)
    : 'non tunai';
  const amountText =
    options?.amount && options.amount > 0
      ? ` sebesar ${Math.round(options.amount)} rupiah`
      : '';
  speakIndonesianPosNotice(`Pembayaran ${methodText}${amountText} diterima`, false);
}

export function playTransactionCompleteSound(
  enabled = true,
  options?: { delayMs?: number; queueSpeech?: boolean }
): void {
  if (!enabled) return;

  const trigger = () => {
    // Warm POS completion chime (G5 -> C6 + E6 shimmer)
    scheduleToneSequence([
      { freq: 783.99, startOffset: 0, duration: 0.14, gain: 0.14, type: 'sine' },
      { freq: 1046.5, startOffset: 0.11, duration: 0.26, gain: 0.16, type: 'sine' },
      { freq: 1318.51, startOffset: 0.19, duration: 0.36, gain: 0.14, type: 'triangle' },
    ]);
    speakIndonesianPosNotice(
      'Transaksi selesai, terima kasih',
      Boolean(options?.queueSpeech)
    );
  };

  if (options?.delayMs && options.delayMs > 0) {
    window.setTimeout(trigger, options.delayMs);
  } else {
    trigger();
  }
}

export function playDeferredSaleSound(
  enabled = true,
  options?: { customerName?: string; dueDate?: string }
): void {
  if (!enabled) return;

  scheduleToneSequence([
    { freq: 587.33, startOffset: 0, duration: 0.14, gain: 0.12, type: 'sine' },
    { freq: 880, startOffset: 0.11, duration: 0.28, gain: 0.14, type: 'sine' },
  ]);

  const customer = options?.customerName?.trim();
  const dueText = options?.dueDate ? ` jatuh tempo ${formatShortDateID(options.dueDate)}` : '';
  const spoken = customer
    ? `Transaksi terhutang atas nama ${customer}${dueText} berhasil dicatat`
    : `Transaksi pembayaran ditunda${dueText} berhasil dicatat`;
  speakIndonesianPosNotice(spoken, false);
}

export function playOwnerWithdrawalSound(
  enabled = true,
  options?: { takenBy?: string; totalItems?: number }
): void {
  if (!enabled) return;

  scheduleToneSequence([
    { freq: 523.25, startOffset: 0, duration: 0.11, gain: 0.11, type: 'sine' },
    { freq: 659.25, startOffset: 0.09, duration: 0.2, gain: 0.12, type: 'sine' },
  ]);

  const who = options?.takenBy?.trim() || 'Pemilik toko';
  const count = options?.totalItems ?? 0;
  const spoken =
    count > 0
      ? `Pengambilan pribadi oleh ${who} sebanyak ${count} barang dicatat`
      : `Pengambilan pribadi oleh ${who} berhasil dicatat`;
  speakIndonesianPosNotice(spoken, false);
}

function formatReceiptForSpeech(receiptNumber: string): string {
  const clean = receiptNumber.trim();
  const invMatch = /^INV-0*(\d+)$/i.exec(clean);
  if (invMatch) {
    return `nomor ${Number(invMatch[1])}`;
  }
  return `nomor ${clean.replace(/-/g, ' ')}`;
}

export function buildOrderReadyAnnouncement(
  tx: Pick<Transaction, 'receiptNumber' | 'customerName'>
): string {
  const customer = tx.customerName.trim();
  const spokenReceipt = formatReceiptForSpeech(tx.receiptNumber);

  if (customer) {
    return `Perhatian, pesanan atas nama ${customer}, ${spokenReceipt}, sudah siap untuk diambil. Terima kasih.`;
  }
  return `Perhatian, pesanan ${spokenReceipt}, sudah siap untuk diambil. Terima kasih.`;
}

export function playOrderReadyCall(
  tx: Pick<Transaction, 'receiptNumber' | 'customerName'>,
  enabled = true
): string {
  const announcement = buildOrderReadyAnnouncement(tx);
  if (!enabled) return announcement;

  // Pleasant two-chord service bell chime (C5 -> E5 -> G5 -> C6)
  scheduleToneSequence([
    { freq: 523.25, startOffset: 0, duration: 0.16, gain: 0.14, type: 'sine' },
    { freq: 659.25, startOffset: 0.12, duration: 0.16, gain: 0.14, type: 'sine' },
    { freq: 783.99, startOffset: 0.24, duration: 0.18, gain: 0.15, type: 'sine' },
    { freq: 1046.5, startOffset: 0.36, duration: 0.42, gain: 0.18, type: 'triangle' },
  ]);

  if (typeof window !== 'undefined') {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
    window.setTimeout(() => {
      speakIndonesianPosNotice(announcement, false);
    }, 380);
  }

  return announcement;
}

export function playCustomOrderCall(label: string, enabled = true): string {
  const clean = label.trim();
  const announcement = clean
    ? `Perhatian, pesanan untuk ${clean}, sudah siap untuk diambil. Terima kasih.`
    : 'Perhatian, pesanan sudah siap untuk diambil. Terima kasih.';

  if (!enabled) return announcement;

  scheduleToneSequence([
    { freq: 523.25, startOffset: 0, duration: 0.16, gain: 0.14, type: 'sine' },
    { freq: 659.25, startOffset: 0.12, duration: 0.16, gain: 0.14, type: 'sine' },
    { freq: 783.99, startOffset: 0.24, duration: 0.18, gain: 0.15, type: 'sine' },
    { freq: 1046.5, startOffset: 0.36, duration: 0.42, gain: 0.18, type: 'triangle' },
  ]);

  if (typeof window !== 'undefined') {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
    window.setTimeout(() => {
      speakIndonesianPosNotice(announcement, false);
    }, 380);
  }

  return announcement;
}

export async function compressImageFile(file: File, maxSize = 512, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export function isSafeRasterImageDataUrl(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
    value.trim()
  );
}

export async function processBrandingImageFile(
  file: File,
  options: {
    maxSize: number;
    outputMime: 'image/png' | 'image/jpeg';
    quality?: number;
  }
): Promise<string> {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new Error(
      'Format file harus PNG, JPG, atau WEBP (SVG dan file non-gambar tidak diizinkan).'
    );
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Ukuran file terlalu besar. Maksimal 8 MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('File gambar rusak atau format tidak didukung.'));
      img.onload = () => {
        let { width, height } = img;
        if (width <= 0 || height <= 0) {
          reject(new Error('Dimensi gambar tidak valid.'));
          return;
        }
        const maxDim = options.maxSize;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxDim) / width));
            width = maxDim;
          } else {
            width = Math.max(1, Math.round((width * maxDim) / height));
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas browser tidak tersedia.'));
          return;
        }
        if (options.outputMime === 'image/jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
        } else {
          ctx.clearRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl =
          options.outputMime === 'image/png'
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', options.quality ?? 0.84);
        if (!isSafeRasterImageDataUrl(dataUrl)) {
          reject(new Error('Gagal mengonversi gambar.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

// Compute CRC-16/CCITT-FALSE for QRIS EMVCo dynamic payload
function crc16Ccitt(str: string): string {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildDynamicQrisPayload(
  baseQris: string,
  amount: number,
  merchantName: string,
  reference: string
): { payload: string; isConfiguredMerchant: boolean } {
  const cleanBase = baseQris.trim();
  const amtStr = String(Math.max(0, Math.round(amount)));

  // If user pasted a valid EMVCo static/dynamic QRIS string (starts with 000201)
  if (cleanBase.startsWith('000201')) {
    try {
      const tags: Array<{ id: string; value: string }> = [];
      let cursor = 0;
      while (cursor + 4 <= cleanBase.length) {
        const id = cleanBase.slice(cursor, cursor + 2);
        const lenStr = cleanBase.slice(cursor + 2, cursor + 4);
        const len = Number(lenStr);
        if (!/^\d{2}$/.test(lenStr) || cursor + 4 + len > cleanBase.length) {
          throw new Error('Invalid TLV');
        }
        const value = cleanBase.slice(cursor + 4, cursor + 4 + len);
        cursor += 4 + len;
        if (id === '63') break; // CRC tag will be regenerated
        if (id === '54') continue; // Replace any existing transaction amount
        tags.push({
          id,
          value: id === '01' ? '12' : value, // 12 = Dynamic QRIS
        });
      }

      const tag54 = { id: '54', value: amtStr };
      const idx58 = tags.findIndex((t) => t.id === '58');
      if (idx58 !== -1) {
        tags.splice(idx58, 0, tag54);
      } else {
        tags.push(tag54);
      }

      const serialized = tags
        .map((t) => `${t.id}${String(t.value.length).padStart(2, '0')}${t.value}`)
        .join('');
      const forCrc = `${serialized}6304`;
      return {
        payload: `${forCrc}${crc16Ccitt(forCrc)}`,
        isConfiguredMerchant: true,
      };
    } catch {
      // Fallback below
    }
  }

  // Fallback structured payment QR payload containing merchant & exact amount
  const payload = JSON.stringify({
    type: 'QRIS-UMKM',
    merchant: merchantName || 'LokaKasir UMKM',
    amount: Math.round(amount),
    currency: 'IDR',
    ref: reference,
  });
  return { payload, isConfiguredMerchant: false };
}

export function exportDailyReportCsv(
  date: string,
  transactions: Transaction[]
): void {
  const headers = [
    'No Struk',
    'Waktu',
    'Status',
    'Status Pembayaran',
    'Jatuh Tempo',
    'Pelanggan',
    'Metode Pembayaran',
    'Subtotal',
    'Diskon',
    'Total',
    'Sudah Dibayar',
    'Sisa Tagihan',
    'Kembali',
    'Item',
  ];

  const rows = transactions.map((tx) => {
    const itemsSummary = tx.items
      .map((item) => `${item.productName} x${item.qty}`)
      .join('; ');
    const remaining =
      tx.status === 'completed' && tx.paymentStatus === 'unpaid'
        ? Math.max(0, tx.total - tx.paidAmount)
        : 0;
    return [
      tx.receiptNumber,
      formatDateTimeID(tx.createdAt),
      tx.status === 'completed' ? 'Selesai' : 'Dibatalkan',
      tx.paymentStatus === 'unpaid' ? 'Terhutang' : 'Lunas',
      tx.dueDate || '-',
      tx.customerName || 'Umum',
      getPaymentMethodLabel(tx.paymentMethod),
      String(tx.subtotal),
      String(tx.discount),
      String(tx.total),
      String(tx.paidAmount),
      String(remaining),
      String(tx.changeAmount),
      itemsSummary,
    ]
      .map((cell) => `"${cell.replace(/"/g, '""')}"`)
      .join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Laporan-Penjualan-${date}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportOwnerWithdrawalsCsv(
  date: string,
  withdrawals: OwnerWithdrawal[]
): void {
  const headers = [
    'No Catatan',
    'Waktu',
    'Status',
    'Diambil Oleh',
    'Dicatat Oleh',
    'Keperluan / Catatan',
    'Total Unit',
    'Nilai Modal (HPP)',
    'Nilai Harga Jual',
    'Produk',
  ];

  const rows = withdrawals.map((w) => {
    const itemsSummary = w.items
      .map((item) => `${item.productName} x${item.qty} ${item.unit}`)
      .join('; ');
    return [
      w.withdrawalNumber,
      formatDateTimeID(w.createdAt),
      w.status === 'completed' ? 'Tercatat' : 'Dibatalkan',
      w.takenBy || 'Pemilik Toko',
      w.recordedBy || '-',
      w.note || '-',
      String(w.totalItems),
      String(w.totalCost),
      String(w.totalRetail),
      itemsSummary,
    ]
      .map((cell) => `"${cell.replace(/"/g, '""')}"`)
      .join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Pengambilan-Pribadi-Pemilik-${date}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function formatPlainRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal mengonversi gambar.'));
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.readAsDataURL(blob);
  });
}

export function buildReceiptPlainText(
  tx: Transaction,
  settings: StoreSettings
): string {
  const isUnpaid = tx.paymentStatus === 'unpaid';
  const remaining = Math.max(0, tx.total - tx.paidAmount);
  const lines: string[] = [];
  lines.push(`*${settings.storeName}*`);
  if (settings.storeAddress) lines.push(settings.storeAddress);
  if (settings.storePhone) lines.push(`Telp: ${settings.storePhone}`);
  lines.push('--------------------------------');
  lines.push(`No. Struk : ${tx.receiptNumber}`);
  lines.push(`Waktu     : ${formatDateTimeID(tx.createdAt)}`);
  lines.push(`Kasir     : ${settings.cashierName || 'Kasir'}`);
  if (tx.customerName) lines.push(`Pelanggan : ${tx.customerName}`);
  if (tx.status === 'void') lines.push('Status    : DIBATALKAN');
  if (isUnpaid) {
    lines.push('Pembayaran: DITUNDA (TERHUTANG)');
    if (tx.dueDate) {
      lines.push(`Jatuh Tempo: ${formatShortDateID(tx.dueDate)}`);
    }
  } else if (tx.paymentMethod === 'hutang') {
    lines.push('Pembayaran: LUNAS (EKS TEMPO)');
  }
  lines.push('--------------------------------');
  for (const item of tx.items) {
    lines.push(`${item.productName}`);
    lines.push(
      `  ${item.qty} x ${formatPlainRupiah(item.price)} = ${formatPlainRupiah(item.subtotal)}`
    );
  }
  lines.push('--------------------------------');
  lines.push(`Subtotal : ${formatPlainRupiah(tx.subtotal)}`);
  if (tx.discount > 0) {
    lines.push(`Diskon   : -${formatPlainRupiah(tx.discount)}`);
  }
  lines.push(`TOTAL    : ${formatPlainRupiah(tx.total)}`);
  if (tx.paymentMethod === 'hutang' || isUnpaid) {
    lines.push(`Dibayar  : ${formatPlainRupiah(tx.paidAmount)}`);
    if (isUnpaid) {
      lines.push(`Sisa Hutang : ${formatPlainRupiah(remaining)}`);
    } else if (tx.settledMethod) {
      lines.push(`Pelunasan   : ${getPaymentMethodLabel(tx.settledMethod as PaymentMethod)}`);
    }
  } else {
    lines.push(
      `Bayar (${getPaymentMethodLabel(tx.paymentMethod)}) : ${formatPlainRupiah(tx.paidAmount)}`
    );
    if (tx.paymentMethod === 'tunai') {
      lines.push(`Kembali  : ${formatPlainRupiah(tx.changeAmount)}`);
    }
  }
  if (tx.note) {
    lines.push(`Catatan  : ${tx.note}`);
  }
  lines.push('--------------------------------');
  if (settings.receiptFooter) lines.push(settings.receiptFooter);
  lines.push('Terima kasih telah berbelanja!');
  return lines.join('\n');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildReceiptPrintHtml(
  tx: Transaction,
  settings: StoreSettings
): string {
  const isUnpaid = tx.paymentStatus === 'unpaid';
  const remaining = Math.max(0, tx.total - tx.paidAmount);
  const itemsHtml = tx.items
    .map(
      (item) => `
      <div style="margin-bottom:6px;">
        <div style="font-weight:700;">${escapeHtml(item.productName)}</div>
        <div style="display:flex;justify-content:space-between;color:#334155;">
          <span>${item.qty} x ${escapeHtml(formatPlainRupiah(item.price))}</span>
          <span style="font-weight:600;color:#0f172a;">${escapeHtml(formatPlainRupiah(item.subtotal))}</span>
        </div>
      </div>`
    )
    .join('');

  const barcodeSvg = buildCode128SvgMarkup(tx.receiptNumber, 44);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: 80mm auto; margin: 3mm; }
  body { font-family: monospace; font-size: 12px; color: #0f172a; margin: 0; padding: 8px; max-width: 76mm; }
  .center { text-align: center; }
  .dash { border-top: 1px dashed #94a3b8; margin: 8px 0; }
  .row { display: flex; justify-content: space-between; margin: 2px 0; }
  .debt-box { border: 1px solid #d97706; background: #fffbeb; padding: 6px 8px; margin: 6px 0; font-family: sans-serif; font-size: 11px; color: #92400e; }
  .barcode-box { margin: 8px auto 4px; text-align: center; background: #fff; padding: 4px 6px; }
  .barcode-code { font-family: monospace; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; margin-top: 3px; }
  .barcode-hint { font-family: sans-serif; font-size: 10px; color: #64748b; margin-top: 2px; }
</style>
</head>
<body>
  <div class="center">
    <div style="font-family:sans-serif;font-size:16px;font-weight:700;">${escapeHtml(settings.storeName)}</div>
    ${settings.storeAddress ? `<div style="font-family:sans-serif;font-size:11px;margin-top:2px;">${escapeHtml(settings.storeAddress)}</div>` : ''}
    ${settings.storePhone ? `<div style="font-family:sans-serif;font-size:11px;">Telp: ${escapeHtml(settings.storePhone)}</div>` : ''}
  </div>
  <div class="dash"></div>
  <div class="row"><span>No. Struk</span><span><b>${escapeHtml(tx.receiptNumber)}</b></span></div>
  <div class="row"><span>Waktu</span><span>${escapeHtml(formatDateTimeID(tx.createdAt))}</span></div>
  <div class="row"><span>Kasir</span><span>${escapeHtml(settings.cashierName || 'Kasir')}</span></div>
  ${tx.customerName ? `<div class="row"><span>Pelanggan</span><span>${escapeHtml(tx.customerName)}</span></div>` : ''}
  ${isUnpaid ? `<div class="debt-box"><div><b>STATUS: TERHUTANG (DITUNDA)</b></div>${tx.dueDate ? `<div>Jatuh Tempo: <b>${escapeHtml(formatShortDateID(tx.dueDate))}</b></div>` : ''}</div>` : tx.paymentMethod === 'hutang' ? `<div class="row"><span>Status Bayar</span><span><b>LUNAS</b></span></div>` : ''}
  <div class="dash"></div>
  ${itemsHtml}
  <div class="dash"></div>
  <div class="row"><span>Subtotal</span><span>${escapeHtml(formatPlainRupiah(tx.subtotal))}</span></div>
  ${tx.discount > 0 ? `<div class="row"><span>Diskon</span><span>-${escapeHtml(formatPlainRupiah(tx.discount))}</span></div>` : ''}
  <div class="row" style="font-size:14px;font-weight:700;margin-top:4px;"><span>TOTAL</span><span>${escapeHtml(formatPlainRupiah(tx.total))}</span></div>
  ${
    tx.paymentMethod === 'hutang' || isUnpaid
      ? `<div class="row"><span>Sudah Dibayar / DP</span><span>${escapeHtml(formatPlainRupiah(tx.paidAmount))}</span></div>
         ${isUnpaid ? `<div class="row" style="font-weight:700;color:#b45309;"><span>SISA TERHUTANG</span><span>${escapeHtml(formatPlainRupiah(remaining))}</span></div>` : `<div class="row" style="font-weight:700;color:#0f766e;"><span>STATUS</span><span>LUNAS</span></div>`}`
      : `<div class="row"><span>Bayar (${escapeHtml(getPaymentMethodLabel(tx.paymentMethod))})</span><span>${escapeHtml(formatPlainRupiah(tx.paidAmount))}</span></div>
         ${tx.paymentMethod === 'tunai' ? `<div class="row"><span>Kembali</span><span>${escapeHtml(formatPlainRupiah(tx.changeAmount))}</span></div>` : ''}`
  }
  ${tx.note ? `<div style="margin-top:6px;font-family:sans-serif;font-size:11px;">Catatan: ${escapeHtml(tx.note)}</div>` : ''}
  <div class="dash"></div>
  <div class="barcode-box">
    ${barcodeSvg}
    <div class="barcode-code">${escapeHtml(tx.receiptNumber)}</div>
    <div class="barcode-hint">Scan barcode untuk lacak struk</div>
  </div>
  <div class="center" style="font-family:sans-serif;font-size:11px;margin-top:6px;">
    ${settings.receiptFooter ? `<div>${escapeHtml(settings.receiptFooter)}</div>` : ''}
    <div style="margin-top:4px;font-weight:600;">Terima kasih telah berbelanja!</div>
  </div>
</body>
</html>`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0 || !text.trim()) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export async function generateReceiptImageBlob(
  tx: Transaction,
  settings: StoreSettings
): Promise<Blob | null> {
  const logicalWidth = 420;
  const scale = 2; // High-DPI crisp PNG
  const padX = 24;
  const contentWidth = logicalWidth - padX * 2;
  const lineHeight = 22;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return null;

  type DrawOp =
    | { type: 'center'; text: string; font: string; color?: string; dy: number }
    | { type: 'left'; text: string; font: string; color?: string; dy: number }
    | { type: 'lr'; left: string; right: string; bold?: boolean; color?: string; dy: number }
    | { type: 'barcode'; value: string; barHeight: number; dy: number }
    | { type: 'divider'; dy: number };

  const ops: DrawOp[] = [];
  let totalY = 24;

  const pushCenter = (text: string, font: string, color = '#0F172A', dy = lineHeight) => {
    mCtx.font = font;
    const wrapped = wrapCanvasText(mCtx, text, contentWidth);
    for (const line of wrapped) {
      ops.push({ type: 'center', text: line, font, color, dy });
      totalY += dy;
    }
  };

  const pushLeft = (text: string, font: string, color = '#0F172A', dy = lineHeight) => {
    mCtx.font = font;
    const wrapped = wrapCanvasText(mCtx, text, contentWidth);
    for (const line of wrapped) {
      ops.push({ type: 'left', text: line, font, color, dy });
      totalY += dy;
    }
  };

  const pushLR = (
    left: string,
    right: string,
    bold = false,
    color = '#0F172A',
    dy = lineHeight
  ) => {
    ops.push({ type: 'lr', left, right, bold, color, dy });
    totalY += dy;
  };

  const pushDivider = () => {
    ops.push({ type: 'divider', dy: 16 });
    totalY += 16;
  };

  pushCenter(settings.storeName, 'bold 18px sans-serif', '#0F172A', 24);
  if (settings.storeAddress) {
    pushCenter(settings.storeAddress, '13px sans-serif', '#475569', 19);
  }
  if (settings.storePhone) {
    pushCenter(`Telp: ${settings.storePhone}`, '13px sans-serif', '#475569', 19);
  }
  pushDivider();

  pushLR(`No: ${tx.receiptNumber}`, formatTimeOnlyID(tx.createdAt));
  pushLR(`Kasir: ${settings.cashierName || 'Kasir'}`, tx.localDate);
  if (tx.customerName) pushLR('Pelanggan', tx.customerName);
  if (tx.status === 'void') pushLR('Status', 'DIBATALKAN', true, '#B91C1C');
  if (tx.paymentStatus === 'unpaid') {
    pushLR('Status Bayar', 'TERHUTANG', true, '#B45309');
    if (tx.dueDate) {
      pushLR('Jatuh Tempo', formatShortDateID(tx.dueDate), true, '#B45309');
    }
  } else if (tx.paymentMethod === 'hutang') {
    pushLR('Status Bayar', 'LUNAS (TEMPO)', true, '#0F766E');
  }
  pushDivider();

  for (const item of tx.items) {
    pushLeft(item.productName, 'bold 14px sans-serif', '#0F172A', 20);
    pushLR(
      `  ${item.qty} x ${formatPlainRupiah(item.price)}`,
      formatPlainRupiah(item.subtotal),
      false,
      '#334155',
      21
    );
  }
  pushDivider();

  pushLR('Subtotal', formatPlainRupiah(tx.subtotal), false, '#475569');
  if (tx.discount > 0) {
    pushLR('Diskon', `-${formatPlainRupiah(tx.discount)}`, false, '#BE123C');
  }
  pushLR('TOTAL', formatPlainRupiah(tx.total), true, '#0F172A', 26);
  if (tx.paymentMethod === 'hutang' || tx.paymentStatus === 'unpaid') {
    const remaining = Math.max(0, tx.total - tx.paidAmount);
    pushLR('Sudah Dibayar / DP', formatPlainRupiah(tx.paidAmount), false, '#334155');
    if (tx.paymentStatus === 'unpaid') {
      pushLR('Sisa Hutang', formatPlainRupiah(remaining), true, '#B45309');
    } else {
      pushLR('Status', 'LUNAS', true, '#0F766E');
    }
  } else {
    pushLR(
      `Bayar (${getPaymentMethodLabel(tx.paymentMethod)})`,
      formatPlainRupiah(tx.paidAmount),
      false,
      '#334155'
    );
    if (tx.paymentMethod === 'tunai') {
      pushLR('Kembali', formatPlainRupiah(tx.changeAmount), true, '#0F766E');
    }
  }

  if (tx.note) {
    totalY += 4;
    pushLeft(`Catatan: ${tx.note}`, '12px sans-serif', '#475569', 18);
  }

  pushDivider();
  ops.push({ type: 'barcode', value: tx.receiptNumber, barHeight: 46, dy: 56 });
  totalY += 56;
  pushCenter(tx.receiptNumber, 'bold 12px monospace', '#0F172A', 18);
  pushCenter('Scan barcode untuk lacak struk', '11px sans-serif', '#64748B', 18);
  if (settings.receiptFooter) {
    pushCenter(settings.receiptFooter, '12px sans-serif', '#64748B', 18);
  }
  pushCenter('Terima kasih telah berbelanja!', 'bold 12px sans-serif', '#334155', 20);

  const logicalHeight = totalY + 20;
  const canvas = document.createElement('canvas');
  canvas.width = logicalWidth * scale;
  canvas.height = logicalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);
  ctx.textBaseline = 'top';

  let y = 24;
  for (const op of ops) {
    if (op.type === 'center') {
      ctx.fillStyle = op.color || '#0F172A';
      ctx.font = op.font;
      ctx.textAlign = 'center';
      ctx.fillText(op.text, logicalWidth / 2, y);
      y += op.dy;
    } else if (op.type === 'left') {
      ctx.fillStyle = op.color || '#0F172A';
      ctx.font = op.font;
      ctx.textAlign = 'left';
      ctx.fillText(op.text, padX, y);
      y += op.dy;
    } else if (op.type === 'lr') {
      ctx.fillStyle = op.color || '#0F172A';
      ctx.font = `${op.bold ? 'bold ' : ''}13px monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(op.left.slice(0, 26), padX, y);
      ctx.textAlign = 'right';
      ctx.fillText(op.right, logicalWidth - padX, y);
      y += op.dy;
    } else if (op.type === 'barcode') {
      const encoded = encodeCode128B(op.value);
      const modulePx = Math.max(1, Math.floor(contentWidth / encoded.totalModules));
      const totalWidth = encoded.totalModules * modulePx;
      const startX = Math.floor((logicalWidth - totalWidth) / 2);
      ctx.fillStyle = '#0F172A';
      for (const bar of encoded.bars) {
        ctx.fillRect(
          startX + bar.x * modulePx,
          y + 2,
          bar.width * modulePx,
          op.barHeight
        );
      }
      y += op.dy;
    } else if (op.type === 'divider') {
      ctx.strokeStyle = '#CBD5E1';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(padX, y + 6);
      ctx.lineTo(logicalWidth - padX, y + 6);
      ctx.stroke();
      ctx.setLineDash([]);
      y += op.dy;
    }
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

function sanitizeEscPosText(value: string): string {
  return value.replace(/[^\x20-\x7E\n]/g, ' ');
}

function padEscPosLine(left: string, right: string, width = 32): string {
  const cleanLeft = sanitizeEscPosText(left);
  const cleanRight = sanitizeEscPosText(right);
  const safeLeft = cleanLeft.slice(0, Math.max(1, width - cleanRight.length - 1));
  const space = Math.max(1, width - safeLeft.length - cleanRight.length);
  return `${safeLeft}${' '.repeat(space)}${cleanRight}\n`;
}

export function buildEscPosReceiptBytes(
  tx: Transaction,
  settings: StoreSettings
): Uint8Array {
  const encoder = new TextEncoder();
  const bodyBeforeBarcode = [
    '\x1B\x40', // ESC @ init
    '\x1B\x61\x01', // center
    '\x1B\x45\x01', // bold on
    `${sanitizeEscPosText(settings.storeName)}\n`,
    '\x1B\x45\x00', // bold off
    settings.storeAddress ? `${sanitizeEscPosText(settings.storeAddress)}\n` : '',
    settings.storePhone ? `Telp: ${sanitizeEscPosText(settings.storePhone)}\n` : '',
    '--------------------------------\n',
    '\x1B\x61\x00', // left
    padEscPosLine(`No: ${tx.receiptNumber}`, formatTimeOnlyID(tx.createdAt)),
    padEscPosLine(`Tgl: ${tx.localDate}`, settings.cashierName || 'Kasir'),
    tx.customerName ? `Pelanggan: ${sanitizeEscPosText(tx.customerName)}\n` : '',
    tx.status === 'void' ? '*** TRANSAKSI DIBATALKAN ***\n' : '',
    tx.paymentStatus === 'unpaid'
      ? `STATUS: TERHUTANG / TEMPO\n${
          tx.dueDate ? `Jatuh Tempo: ${formatShortDateID(tx.dueDate)}\n` : ''
        }`
      : tx.paymentMethod === 'hutang'
      ? 'STATUS: LUNAS (EKS TEMPO)\n'
      : '',
    '--------------------------------\n',
    ...tx.items.map(
      (it) =>
        `${sanitizeEscPosText(it.productName)}\n` +
        padEscPosLine(
          ` ${it.qty}x ${formatPlainRupiah(it.price)}`,
          formatPlainRupiah(it.subtotal)
        )
    ),
    '--------------------------------\n',
    padEscPosLine('Subtotal', formatPlainRupiah(tx.subtotal)),
    tx.discount > 0 ? padEscPosLine('Diskon', `-${formatPlainRupiah(tx.discount)}`) : '',
    '\x1B\x45\x01',
    padEscPosLine('TOTAL', formatPlainRupiah(tx.total)),
    '\x1B\x45\x00',
    tx.paymentMethod === 'hutang' || tx.paymentStatus === 'unpaid'
      ? padEscPosLine('Dibayar / DP', formatPlainRupiah(tx.paidAmount)) +
        (tx.paymentStatus === 'unpaid'
          ? padEscPosLine(
              'SISA HUTANG',
              formatPlainRupiah(Math.max(0, tx.total - tx.paidAmount))
            )
          : padEscPosLine('Status Bayar', 'LUNAS'))
      : padEscPosLine(
          `Bayar (${getPaymentMethodLabel(tx.paymentMethod)})`,
          formatPlainRupiah(tx.paidAmount)
        ) +
        (tx.paymentMethod === 'tunai'
          ? padEscPosLine('Kembali', formatPlainRupiah(tx.changeAmount))
          : ''),
    tx.note ? `Catatan: ${sanitizeEscPosText(tx.note)}\n` : '',
    '--------------------------------\n',
    '\x1B\x61\x01', // center
  ].join('');

  // Native ESC/POS Code-128B barcode (GS H 2, GS h 52, GS w 2, GS k 73 n {B <data>)
  const barcodeData = sanitizeCode128BValue(tx.receiptNumber);
  const barcodeBytes = encoder.encode(barcodeData);
  const escPosBarcode = new Uint8Array([
    0x1d, 0x48, 0x02, // HRI below barcode
    0x1d, 0x68, 0x34, // height 52 dots
    0x1d, 0x77, 0x02, // module width 2
    0x1d, 0x6b, 0x49, // Code 128 (73)
    barcodeBytes.length + 2,
    0x7b, 0x42, // {B = Code Set B
    ...barcodeBytes,
  ]);

  const footerText = [
    '\nScan barcode untuk lacak struk\n',
    settings.receiptFooter
      ? `${sanitizeEscPosText(settings.receiptFooter)}\n`
      : '',
    'Terima kasih telah berbelanja!\n\n\n\n',
    '\x1D\x56\x41\x10', // GS V A partial cut
  ].join('');

  const head = encoder.encode(bodyBeforeBarcode);
  const tail = encoder.encode(footerText);
  const merged = new Uint8Array(head.length + escPosBarcode.length + tail.length);
  merged.set(head, 0);
  merged.set(escPosBarcode, head.length);
  merged.set(tail, head.length + escPosBarcode.length);
  return merged;
}

export function buildEscPosTestPrintBytes(settings: StoreSettings): Uint8Array {
  const now = new Date();
  const timeStr = `${getLocalDateString(now)} ${formatTimeOnlyID(now.toISOString())}`;
  const lines = [
    '\x1B\x40',
    '\x1B\x61\x01',
    '\x1B\x45\x01',
    `${sanitizeEscPosText(settings.storeName || 'LokaKasir POS')}\n`,
    '\x1B\x45\x00',
    'TES CETAK PRINTER BLUETOOTH\n',
    '--------------------------------\n',
    '\x1B\x61\x00',
    padEscPosLine('Status', 'TERHUBUNG'),
    padEscPosLine('Lebar Kertas', '58mm (32 kolom)'),
    settings.btPrinterName
      ? `Printer: ${sanitizeEscPosText(settings.btPrinterName)}\n`
      : '',
    settings.btPrinterAddress ? `MAC: ${settings.btPrinterAddress}\n` : '',
    `Waktu: ${timeStr}\n`,
    '--------------------------------\n',
    '\x1B\x61\x01',
    'Printer siap digunakan kasir.\n\n\n\n',
    '\x1D\x56\x41\x10',
  ].join('');

  return new TextEncoder().encode(lines);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function isAndroidBluetoothBridgeAvailable(): boolean {
  return Boolean(window.AndroidReceiptBridge?.getBondedBluetoothPrinters);
}

export function printViaAndroidBluetooth(
  address: string,
  escPosBytes: Uint8Array
): Promise<{ ok: boolean; message: string }> {
  const bridge = window.AndroidReceiptBridge;
  if (!bridge?.printEscPosToAddress) {
    return Promise.resolve({
      ok: false,
      message: 'Modul Bluetooth Android native tidak tersedia pada perangkat ini.',
    });
  }

  return new Promise((resolve) => {
    const callbackId = `bt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    let settled = false;

    const handler = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          callbackId?: string;
          ok?: boolean;
          message?: string;
        }>
      ).detail;
      if (!detail || detail.callbackId !== callbackId) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener('androidBluetoothPrintResult', handler);
      resolve({
        ok: Boolean(detail.ok),
        message:
          detail.message ||
          (detail.ok
            ? 'Struk berhasil dicetak via Bluetooth!'
            : 'Gagal mencetak ke printer Bluetooth.'),
      });
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      window.removeEventListener('androidBluetoothPrintResult', handler);
      resolve({
        ok: false,
        message:
          'Waktu koneksi printer Bluetooth habis. Pastikan printer menyala dan dalam jangkauan.',
      });
    }, 18000);

    window.addEventListener('androidBluetoothPrintResult', handler);
    bridge.printEscPosToAddress?.(address, uint8ToBase64(escPosBytes), callbackId);
  });
}

export async function printViaBluetoothEscPos(
  tx: Transaction,
  settings: StoreSettings
): Promise<{ ok: boolean; message: string }> {
  if (isAndroidBluetoothBridgeAvailable()) {
    if (!settings.btPrinterAddress) {
      return {
        ok: false,
        message: 'Belum ada printer Bluetooth yang dipilih.',
      };
    }
    return printViaAndroidBluetooth(
      settings.btPrinterAddress,
      buildEscPosReceiptBytes(tx, settings)
    );
  }

  const nav = navigator as unknown as {
    bluetooth?: {
      requestDevice: (opts: unknown) => Promise<{
        gatt?: {
          connect: () => Promise<{
            getPrimaryServices: () => Promise<
              Array<{
                getCharacteristics: () => Promise<
                  Array<{
                    properties: { write?: boolean; writeWithoutResponse?: boolean };
                    writeValue: (data: BufferSource) => Promise<void>;
                    writeValueWithResponse?: (data: BufferSource) => Promise<void>;
                    writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
                  }>
                >;
              }>
            >;
          }>;
        };
      }>;
    };
  };

  if (!nav.bluetooth) {
    return {
      ok: false,
      message:
        'Bluetooth Web tidak didukung di browser ini. Gunakan Chrome di Android/Desktop atau aplikasi APK Android LokaKasir.',
    };
  }

  try {
    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'],
    });
    const server = await device.gatt?.connect();
    if (!server) {
      return { ok: false, message: 'Gagal terhubung ke printer Bluetooth.' };
    }
    const services = await server.getPrimaryServices();
    let writableChar: {
      properties: { write?: boolean; writeWithoutResponse?: boolean };
      writeValue: (data: BufferSource) => Promise<void>;
      writeValueWithResponse?: (data: BufferSource) => Promise<void>;
      writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
    } | null = null;

    for (const svc of services) {
      const chars = await svc.getCharacteristics();
      const found = chars.find(
        (c) => c.properties.write || c.properties.writeWithoutResponse
      );
      if (found) {
        writableChar = found;
        break;
      }
    }

    if (!writableChar) {
      return {
        ok: false,
        message: 'Karakteristik printer ESC/POS tidak ditemukan.',
      };
    }

    const data = buildEscPosReceiptBytes(tx, settings);
    const chunkSize = 100;
    for (let i = 0; i < data.length; i += chunkSize) {
      const chunk = data.slice(i, i + chunkSize);
      if (
        writableChar.properties.writeWithoutResponse &&
        writableChar.writeValueWithoutResponse
      ) {
        await writableChar.writeValueWithoutResponse(chunk);
      } else if (writableChar.writeValueWithResponse) {
        await writableChar.writeValueWithResponse(chunk);
      } else {
        await writableChar.writeValue(chunk);
      }
    }

    return { ok: true, message: 'Struk berhasil dikirim ke printer Bluetooth!' };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Koneksi printer Bluetooth dibatalkan.',
    };
  }
}
