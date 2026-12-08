import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Pasang Aplikasi ke Layar Utama"
        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/40 cursor-pointer whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Pasang' : 'Pasang Aplikasi'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        title="Cara Pasang Aplikasi (PWA)"
        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Pasang' : 'Pasang App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-t-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3
                  id="pwa-guide-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Pasang Jurnal PKL di HP
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Buka layar penuh seperti aplikasi bawaan
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    1.
                  </span>
                  <span>
                    Ketuk ikon{' '}
                    <strong className="inline-flex items-center gap-1 text-slate-900 dark:text-slate-100">
                      <Share className="h-3.5 w-3.5" aria-hidden="true" /> Bagikan
                      (Share)
                    </strong>{' '}
                    di bilah bawah Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    2.
                  </span>
                  <span>
                    Gulir ke bawah lalu pilih{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      Tambah ke Layar Utama (Add to Home Screen)
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    3.
                  </span>
                  <span>
                    Ketuk{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      Tambah
                    </strong>{' '}
                    di pojok kanan atas.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    1.
                  </span>
                  <span>
                    Buka halaman ini di{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      Google Chrome
                    </strong>{' '}
                    atau{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      Edge
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    2.
                  </span>
                  <span>
                    Ketuk menu titik tiga (⋮) di pojok kanan atas browser.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    3.
                  </span>
                  <span>
                    Pilih{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      Instal aplikasi / Tambahkan ke layar utama
                    </strong>
                    .
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-emerald-700 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
