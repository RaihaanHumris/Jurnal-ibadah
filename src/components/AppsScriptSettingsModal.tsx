import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  APPS_SCRIPT_TEMPLATE,
  getDefaultAppsScriptUrl,
  isValidAppsScriptUrl,
} from '../utils/storageAndApi';

interface AppsScriptSettingsModalProps {
  isOpen: boolean;
  currentUrl: string;
  onSave: (url: string) => void;
  onClose: () => void;
}

export function AppsScriptSettingsModal({
  isOpen,
  currentUrl,
  onSave,
  onClose,
}: AppsScriptSettingsModalProps) {
  const [draftUrl, setDraftUrl] = useState(currentUrl);
  const [error, setError] = useState<string | null>(null);
  const [showScriptCode, setShowScriptCode] = useState(false);
  const [copied, setCopied] = useState(false);

  const defaultEnvUrl = getDefaultAppsScriptUrl();

  useEffect(() => {
    if (isOpen) {
      setDraftUrl(currentUrl);
      setError(null);
      setCopied(false);
    }
  }, [isOpen, currentUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = draftUrl.trim();
    if (trimmed && !isValidAppsScriptUrl(trimmed)) {
      setError(
        'Format URL tidak valid. Gunakan URL lengkap yang diawali https:// (contoh: https://script.google.com/macros/s/.../exec).'
      );
      return;
    }
    onSave(trimmed);
    onClose();
  };

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2
              id="settings-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              URL Web App Google Apps Script
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Tersimpan otomatis di browser perangkat ini
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          <div className="space-y-1.5">
            <label
              htmlFor="apps-script-url-input"
              className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Endpoint Web App (/exec)
            </label>
            <input
              id="apps-script-url-input"
              type="url"
              value={draftUrl}
              onChange={(e) => {
                setDraftUrl(e.target.value);
                if (error) setError(null);
              }}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              autoComplete="off"
              spellCheck={false}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-emerald-500"
            />
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Pastikan Web App di-deploy dengan opsi{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Execute as: Me
              </span>{' '}
              dan{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Who has access: Anyone
              </span>
              .
            </p>
          </div>

          {defaultEnvUrl && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-slate-800/70">
              <span className="truncate text-slate-600 dark:text-slate-300">
                Default bawaan tersedia dari konfigurasi aplikasi
              </span>
              <button
                type="button"
                onClick={() => {
                  setDraftUrl(defaultEnvUrl);
                  setError(null);
                }}
                className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Gunakan Default</span>
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {/* Bagian Contoh Kode Apps Script (opsional untuk pembimbing/admin) */}
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowScriptCode((prev) => !prev)}
              className="flex w-full min-h-[40px] items-center justify-between text-left text-xs font-semibold text-slate-700 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-400 cursor-pointer"
            >
              <span>Panduan &amp; Contoh Kode Google Apps Script (doPost)</span>
              {showScriptCode ? (
                <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
            </button>

            {showScriptCode && (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Tempel ke Ekstensi &rarr; Apps Script pada Google Sheet
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyTemplate}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Tersalin
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Salin Kode</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-52 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  <code>{APPS_SCRIPT_TEMPLATE}</code>
                </pre>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 cursor-pointer whitespace-nowrap"
            >
              Simpan URL
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
