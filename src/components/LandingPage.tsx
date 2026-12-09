import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Clock,
  Delete,
  Fingerprint,
  Info,
  LogIn,
  MapPin,
  SlidersHorizontal,
  ShieldCheck,
  Store,
  UserCheck,
  X,
} from 'lucide-react';
import type { UserRole } from '../types/pos';
import { formatRupiah } from '../utils/format';
import { PWAInstallButton } from './PWAInstallButton';
import { LandingInfoPage } from './LandingInfoPage';
import heroLokakasirImg from '../assets/images/hero_lokakasir_pos_1795738690725.jpg';

interface LandingPageProps {
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  productCount?: number;
  appLogoData?: string;
  landingHeroImageData?: string;
  onOpenAuth: (role: UserRole) => void;
}

function evaluateBasicArithmetic(expr: string): number | null {
  const clean = expr.replace(/\s+/g, '');
  if (!clean || !/^[0-9+\-*/.]+$/.test(clean)) return null;
  const tokens = clean.match(/(\d+(?:\.\d+)?|[+\-*/])/g);
  if (!tokens || tokens.length === 0) return null;

  const values: number[] = [];
  const ops: string[] = [];
  const precedence = (op: string) => (op === '*' || op === '/' ? 2 : 1);
  const applyOp = () => {
    const op = ops.pop();
    const b = values.pop();
    const a = values.pop();
    if (op === undefined || a === undefined || b === undefined) {
      throw new Error('Invalid');
    }
    if (op === '+') values.push(a + b);
    else if (op === '-') values.push(a - b);
    else if (op === '*') values.push(a * b);
    else if (op === '/') {
      if (b === 0) throw new Error('Div0');
      values.push(a / b);
    }
  };

  try {
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (/^\d/.test(tok)) {
        values.push(Number(tok));
      } else {
        if (tok === '-' && (i === 0 || /^[+\-*/]$/.test(tokens[i - 1]))) {
          const next = tokens[i + 1];
          if (!next || !/^\d/.test(next)) return null;
          values.push(-Number(next));
          i++;
          continue;
        }
        while (
          ops.length > 0 &&
          precedence(ops[ops.length - 1]) >= precedence(tok)
        ) {
          applyOp();
        }
        ops.push(tok);
      }
    }
    while (ops.length > 0) {
      applyOp();
    }
    if (values.length !== 1 || !Number.isFinite(values[0])) return null;
    return values[0];
  } catch {
    return null;
  }
}

export const LandingPage: React.FC<LandingPageProps> = ({
  storeName,
  storeAddress = '',
  storePhone = '',
  productCount = 0,
  appLogoData = '',
  landingHeroImageData = '',
  onOpenAuth,
}) => {
  const [showInfoPage, setShowInfoPage] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [customHeroFailed, setCustomHeroFailed] = useState(false);
  const [defaultHeroFailed, setDefaultHeroFailed] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  // Quick utility calculator modal state
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcTab, setCalcTab] = useState<'change' | 'calc'>('change');
  const [billInput, setBillInput] = useState('');
  const [cashInput, setCashInput] = useState('');
  const [calcExpr, setCalcExpr] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setLogoImgFailed(false);
  }, [appLogoData]);

  useEffect(() => {
    setCustomHeroFailed(false);
  }, [landingHeroImageData]);

  const showCustomLogo = Boolean(appLogoData && !logoImgFailed);

  if (showInfoPage) {
    return (
      <LandingInfoPage
        storeName={storeName}
        appLogoData={showCustomLogo ? appLogoData : ''}
        onBack={() => setShowInfoPage(false)}
        onOpenAuth={onOpenAuth}
      />
    );
  }

  const usingCustomHero = Boolean(landingHeroImageData && !customHeroFailed);
  const activeHeroSrc = usingCustomHero ? landingHeroImageData : heroLokakasirImg;

  return (
    <div className="ios-ambient-bg flex min-h-screen flex-col text-slate-900">
      {/* Frosted iOS Top Bar (3-zone contract) */}
      <header className="ios-glass-strong sticky top-0 z-30 border-b border-white/70">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-6 px-4 sm:h-16 sm:px-6">
          {/* Zone 1: Brand */}
          <a
            href="#beranda"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            {showCustomLogo ? (
              <img
                src={appLogoData}
                alt={`Logo ${storeName || 'LokaKasir'}`}
                onError={() => setLogoImgFailed(true)}
                className="h-8 w-8 rounded-xl object-contain shrink-0"
              />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm shrink-0">
                <Store className="h-4 w-4" />
              </span>
            )}
            <span>LokaKasir</span>
          </a>

          {/* Zone 2: Minimal Icon-led Links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-6 md:flex"
          >
            <button
              type="button"
              onClick={() => onOpenAuth('kasir')}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <UserCheck className="h-4 w-4 text-teal-700" />
              <span>Kasir</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('admin')}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-4 w-4 text-slate-700" />
              <span>Admin</span>
            </button>
            <button
              type="button"
              onClick={() => setShowInfoPage(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <Info className="h-4 w-4 text-slate-600" />
              <span>Info Fitur</span>
            </button>
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => onOpenAuth('kasir')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-2xl bg-teal-700 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <LogIn className="h-4 w-4" />
              <span>Masuk</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Minimalist Glassy Hero */}
      <main id="beranda" className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col justify-center px-4 py-8 sm:px-6 lg:py-12">
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Left Glass Control Panel */}
          <div className="ios-glass flex flex-col justify-between rounded-[30px] p-6 sm:p-8 lg:col-span-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-teal-700">
                {storeName || 'LokaKasir POS'}
              </p>
              <h1
                className="font-bold tracking-tight text-slate-900"
                style={{
                  fontSize: 'clamp(2.1rem, 4vw, 3.25rem)',
                  lineHeight: 1.08,
                  textWrap: 'balance',
                }}
              >
                Kasir UMKM Offline
              </h1>
            </div>

            {/* Icon-Dominant Role Launchers */}
            <div className="mt-8 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onOpenAuth('kasir')}
                  className="group flex min-h-[116px] flex-col items-start justify-between rounded-3xl bg-teal-700 p-4 text-left text-white shadow-sm transition hover:bg-teal-800 active:scale-[0.98]"
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20">
                      <UserCheck className="h-6 w-6" />
                    </div>
                    <Fingerprint className="h-5 w-5 text-teal-100/90" />
                  </div>
                  <div className="flex w-full items-center justify-between pt-3">
                    <span className="text-base font-bold">Kasir</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenAuth('admin')}
                  className="ios-glass-strong group flex min-h-[116px] flex-col items-start justify-between rounded-3xl p-4 text-left text-slate-900 transition hover:bg-white/95 active:scale-[0.98]"
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-white">
                      <SlidersHorizontal className="h-5 w-5" />
                    </div>
                    <ShieldCheck className="h-5 w-5 text-slate-500" />
                  </div>
                  <div className="flex w-full items-center justify-between pt-3">
                    <span className="text-base font-bold">Admin</span>
                    <ArrowRight className="h-4 w-4 text-slate-500 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              </div>

              {/* Separate Info Page Trigger */}
              <button
                type="button"
                onClick={() => setShowInfoPage(true)}
                className="ios-glass-subtle flex min-h-[50px] w-full items-center justify-between rounded-2xl px-4 text-sm font-semibold text-slate-800 transition hover:bg-white/85 active:scale-[0.99]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Info className="h-5 w-5 text-teal-700" />
                  <span>Penjelasan &amp; Detail Fitur</span>
                </span>
                <ArrowRight className="h-4 w-4 text-slate-500" />
              </button>
            </div>
          </div>

          {/* Right Glass Hero Media Frame */}
          <div className="lg:col-span-6">
            <div className="ios-glass h-full rounded-[30px] p-2.5">
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[22px] bg-slate-200/70 lg:aspect-auto lg:h-full lg:min-h-[340px]">
                {!defaultHeroFailed ? (
                  <img
                    src={activeHeroSrc}
                    alt={`Tampilan ${storeName || 'LokaKasir'}`}
                    referrerPolicy="no-referrer"
                    onError={() => {
                      if (usingCustomHero) {
                        setCustomHeroFailed(true);
                      } else {
                        setDefaultHeroFailed(true);
                      }
                    }}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-teal-50 p-8 text-center">
                    <Store className="h-12 w-12 text-teal-700" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Useful Counter Utility Widgets */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          {/* Widget 1: Live Counter Clock & Date */}
          <div className="ios-glass flex items-center gap-3.5 rounded-2xl px-4 py-3.5 lg:col-span-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700">
              <Clock className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="font-mono text-lg font-bold tracking-tight tabular-nums text-slate-900">
                {now.toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </p>
              <p className="truncate text-xs text-slate-500">
                {now.toLocaleDateString('id-ID', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>

          {/* Widget 2: Store Counter Info & Catalog Summary */}
          <div className="ios-glass flex items-center gap-3.5 rounded-2xl px-4 py-3.5 lg:col-span-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-900/10 text-slate-800">
              <MapPin className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">
                {storeAddress || storeName || 'LokaKasir POS'}
              </p>
              <p className="truncate text-xs text-slate-500">
                {[storePhone || 'Siap melayani', `${productCount} produk`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>

          {/* Widget 3: Quick Change & Price Calculator */}
          <button
            type="button"
            onClick={() => setCalcOpen(true)}
            className="ios-glass group flex min-h-[70px] items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-left transition hover:bg-white/95 active:scale-[0.99] sm:col-span-2 lg:col-span-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-sm">
                <Calculator className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">
                  Kalkulator Cepat
                </p>
                <p className="truncate text-xs text-slate-500">
                  Hitung harga &amp; kembalian tunai
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
      </main>

      {/* Quiet Minimalist Footer */}
      <footer className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-4 py-5 text-xs text-slate-500 sm:px-6">
        <div className="flex items-center gap-2">
          {showCustomLogo && (
            <img
              src={appLogoData}
              alt={`Logo ${storeName || 'LokaKasir'}`}
              className="h-4 w-4 rounded object-contain shrink-0"
            />
          )}
          <span className="font-bold text-slate-700">LokaKasir</span>
        </div>
        <button
          type="button"
          onClick={() => setShowInfoPage(true)}
          className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-slate-600 hover:text-slate-900"
        >
          <Info className="h-3.5 w-3.5 text-teal-700" />
          <span>Info Aplikasi</span>
        </button>
      </footer>

      {/* Quick Change & Price Calculator Modal */}
      {calcOpen && (() => {
        const billAmt = Number(billInput.replace(/\D/g, '')) || 0;
        const cashAmt = Number(cashInput.replace(/\D/g, '')) || 0;
        const changeAmt = cashAmt - billAmt;
        const calcPreview = evaluateBasicArithmetic(calcExpr);

        return (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-md sm:items-center sm:p-4">
            <div className="ios-glass-strong w-full max-w-sm overflow-hidden rounded-t-3xl sm:rounded-3xl">
              <div className="flex items-center justify-between border-b border-slate-200/60 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700">
                    <Calculator className="h-4 w-4" />
                  </span>
                  <h2 className="text-sm font-bold text-slate-900">
                    Kalkulator Cepat
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCalcOpen(false)}
                  aria-label="Tutup kalkulator"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-white/70"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4 p-5">
                <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-900/5 p-1">
                  <button
                    type="button"
                    onClick={() => setCalcTab('change')}
                    className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
                      calcTab === 'change'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Cek Kembalian
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalcTab('calc')}
                    className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
                      calcTab === 'calc'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Hitung Angka
                  </button>
                </div>

                {calcTab === 'change' ? (
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Total Belanja (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={billInput}
                        onChange={(e) =>
                          setBillInput(e.target.value.replace(/\D/g, ''))
                        }
                        placeholder="Contoh: 35000"
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Uang Diterima (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={cashInput}
                        onChange={(e) =>
                          setCashInput(e.target.value.replace(/\D/g, ''))
                        }
                        placeholder="Contoh: 50000"
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {[10000, 20000, 50000, 100000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setCashInput(String(amt))}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white/80 font-mono text-xs font-bold tabular-nums text-slate-700 hover:border-teal-700 hover:text-teal-700"
                        >
                          {amt / 1000}rb
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <span className="text-xs font-semibold text-slate-600">
                        {changeAmt >= 0 ? 'Kembalian' : 'Kurang Bayar'}
                      </span>
                      <span
                        className={`font-mono text-lg font-bold tabular-nums ${
                          changeAmt >= 0 ? 'text-teal-700' : 'text-rose-700'
                        }`}
                      >
                        {formatRupiah(Math.abs(changeAmt))}
                      </span>
                    </div>

                    {(billInput || cashInput) && (
                      <button
                        type="button"
                        onClick={() => {
                          setBillInput('');
                          setCashInput('');
                        }}
                        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-right">
                      <p className="min-h-[20px] truncate font-mono text-xs tabular-nums text-slate-500">
                        {calcExpr || '0'}
                      </p>
                      <p className="mt-1 truncate font-mono text-2xl font-bold tabular-nums text-slate-900">
                        {calcPreview !== null
                          ? calcPreview.toLocaleString('id-ID', {
                              maximumFractionDigits: 2,
                            })
                          : '0'}
                      </p>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {[
                        'C',
                        '/',
                        '*',
                        'DEL',
                        '7',
                        '8',
                        '9',
                        '-',
                        '4',
                        '5',
                        '6',
                        '+',
                        '1',
                        '2',
                        '3',
                        '=',
                        '0',
                        '000',
                        '.',
                      ].map((key) => {
                        const isOp = ['/', '*', '-', '+'].includes(key);
                        const isEq = key === '=';
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              if (key === 'C') {
                                setCalcExpr('');
                              } else if (key === 'DEL') {
                                setCalcExpr((prev) => prev.slice(0, -1));
                              } else if (key === '=') {
                                const res = evaluateBasicArithmetic(calcExpr);
                                if (res !== null) {
                                  setCalcExpr(String(Number(res.toFixed(4))));
                                }
                              } else {
                                setCalcExpr((prev) => `${prev}${key}`);
                              }
                            }}
                            className={`flex min-h-[46px] items-center justify-center rounded-xl font-mono text-sm font-bold transition active:scale-95 ${
                              key === '0' ? 'col-span-2' : ''
                            } ${
                              isEq
                                ? 'bg-teal-700 text-white hover:bg-teal-800'
                                : isOp
                                ? 'bg-slate-900 text-white hover:bg-slate-800'
                                : key === 'C' || key === 'DEL'
                                ? 'bg-slate-200/80 text-slate-800 hover:bg-slate-200'
                                : 'border border-slate-200 bg-white text-slate-900 hover:bg-slate-50'
                            }`}
                          >
                            {key === 'DEL' ? (
                              <Delete className="h-4 w-4" />
                            ) : key === '*' ? (
                              '×'
                            ) : key === '/' ? (
                              '÷'
                            ) : (
                              key
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
