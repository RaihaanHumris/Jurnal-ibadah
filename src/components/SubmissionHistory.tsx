import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { JournalHistoryEntry } from '../types/journal';

interface SubmissionHistoryProps {
  entries: JournalHistoryEntry[];
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
}

export function SubmissionHistory({
  entries,
  onDeleteEntry,
  onClearAll,
}: SubmissionHistoryProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  if (entries.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="riwayat-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2
            id="riwayat-heading"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Riwayat Terkirim di Perangkat Ini
          </h2>
          <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {entries.length} catatan terakhir tersimpan lokal
          </p>
        </div>

        {!confirmClear ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
          >
            Bersihkan
          </button>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClearAll();
                setConfirmClear(false);
              }}
              className="min-h-[34px] rounded-lg bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer whitespace-nowrap"
            >
              Hapus Semua
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="min-h-[34px] rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Batal
            </button>
          </div>
        )}
      </div>

      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {entries.map((entry) => (
          <li
            key={entry.id}
            className="flex items-start justify-between gap-3 py-3.5 first:pt-4 last:pb-0"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {entry.kategori}
                </span>
                <span
                  aria-hidden="true"
                  className="text-slate-300 dark:text-slate-700"
                >
                  ·
                </span>
                <span className="font-mono text-xs font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                  {entry.jam}
                </span>
                <span
                  aria-hidden="true"
                  className="text-slate-300 dark:text-slate-700"
                >
                  ·
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {entry.mode === 'sholat' ? 'Sholat' : 'Keagamaan'}
                </span>
              </div>

              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {entry.hariTanggal}
                {entry.hasPhoto ? ' · Dengan foto' : ' · Tanpa foto'}
              </p>

              {entry.judulMateri && (
                <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                  {entry.judulMateri}
                </p>
              )}

              {entry.catatan && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {entry.catatan}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onDeleteEntry(entry.id)}
              aria-label={`Hapus riwayat ${entry.kategori}`}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
