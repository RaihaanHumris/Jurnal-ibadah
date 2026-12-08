import { useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { RemindersResponse } from '../types/journal';

interface ReminderPanelProps {
  reminders: RemindersResponse | null;
  isLoading: boolean;
  error: string | null;
  notificationsEnabled: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  onRefresh: () => void;
  onToggleNotifications: () => void;
  onGoToSholat: () => void;
  onGoToCamera: () => void;
  defaultExpanded?: boolean;
}

function formatCheckedAt(isoString?: string): string {
  if (!isoString) return 'Belum dicek';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Baru saja';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function ReminderPanel({
  reminders,
  isLoading,
  error,
  notificationsEnabled,
  notificationPermission,
  onRefresh,
  onToggleNotifications,
  onGoToSholat,
  onGoToCamera,
  defaultExpanded = false,
}: ReminderPanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const missingList = reminders?.missingList ?? [];
  const totalDays = reminders?.totalHariBelumLengkap ?? 0;
  const totalMissingSlots = missingList.reduce(
    (sum, item) => sum + item.belumDiisi.length,
    0
  );
  const hasMissing = totalDays > 0 && missingList.length > 0;
  const isAllComplete = Boolean(reminders) && totalDays === 0;

  return (
    <section
      aria-label="Pengingat Jurnal Google Docs"
      className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 sm:px-5 sm:py-4"
    >
      {/* Baris Header Pengingat */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <div
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              error
                ? 'bg-red-50 text-red-600'
                : hasMissing
                  ? 'bg-amber-50 text-amber-700'
                  : isAllComplete
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
            }`}
          >
            {error ? (
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
            ) : hasMissing ? (
              <BellRing className="h-4 w-4" aria-hidden="true" />
            ) : isAllComplete ? (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Bell className="h-4 w-4" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0">
            <h2 className="text-sm font-semibold leading-snug text-slate-900">
              {isLoading && !reminders
                ? 'Memeriksa Google Docs...'
                : hasMissing
                  ? `${totalDays} Hari Belum Lengkap di Docs`
                  : isAllComplete
                    ? 'Semua Foto Sholat di Docs Lengkap'
                    : error
                      ? 'Gagal Memeriksa Google Docs'
                      : 'Pengingat Jurnal Docs'}
            </h2>

            <p className="mt-0.5 text-xs text-slate-500">
              {hasMissing ? (
                <>
                  <span className="font-mono font-medium tabular-nums text-amber-800">
                    {totalMissingSlots} waktu sholat
                  </span>{' '}
                  belum ada foto
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">
                    Cek {formatCheckedAt(reminders?.checkedAt)}
                  </span>
                </>
              ) : isAllComplete ? (
                <>
                  Tidak ada kolom kosong
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">
                    Cek {formatCheckedAt(reminders?.checkedAt)}
                  </span>
                </>
              ) : error ? (
                <span className="text-red-700">{error}</span>
              ) : (
                'Sinkronisasi otomatis dengan dokumen jurnal PKL'
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            title="Cek Ulang Docs"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${
                isLoading ? 'animate-spin text-emerald-700' : ''
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Cek Ulang Docs</span>
            <span className="sm:hidden">Cek Docs</span>
          </button>

          {hasMissing && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              aria-label={
                expanded ? 'Sembunyikan daftar belum diisi' : 'Lihat daftar belum diisi'
              }
              className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
            >
              {expanded ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Ringkasan Cepat Saat Dilipat (hanya tampil jika ada yang belum diisi & sedang tertutup) */}
      {hasMissing && !expanded && (
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
          <p className="truncate text-slate-600">
            Terdekat:{' '}
            <span className="font-semibold text-slate-900">
              {missingList[0].hariTanggal}
            </span>{' '}
            <span className="font-semibold text-amber-800">
              ({missingList[0].belumDiisi.join(', ')})
            </span>
          </p>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="shrink-0 font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer whitespace-nowrap"
          >
            Lihat Semua
          </button>
        </div>
      )}

      {/* Daftar Detail Tanggal & Waktu Sholat yang Belum Diisi */}
      {hasMissing && expanded && (
        <div className="mt-3 border-t border-slate-200 pt-2">
          <ul className="divide-y divide-slate-200">
            {missingList.map((item) => (
              <li
                key={`${item.no}-${item.hariTanggal}`}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[11px] font-medium tabular-nums text-slate-400">
                      #{item.no}
                    </span>
                    <p className="truncate text-xs font-semibold text-slate-900 sm:text-sm">
                      {item.hariTanggal}
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Belum diisi:{' '}
                    <span className="font-semibold text-amber-800">
                      {item.belumDiisi.join(' · ')}
                    </span>
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={onGoToCamera}
                    title="Ambil foto dengan kamera"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Foto</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGoToSholat}
                    title="Unggah foto ke Jurnal Sholat"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Isi</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Bilah Pengaturan Notifikasi Otomatis Browser / PWA */}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-2.5">
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
          {notificationsEnabled && notificationPermission === 'granted' ? (
            <>
              <Bell className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
              <span className="truncate text-emerald-800 font-medium">
                Notifikasi sholat &amp; pengingat Docs aktif
              </span>
            </>
          ) : notificationPermission === 'denied' ? (
            <>
              <BellOff className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate">
                Notifikasi diblokir — izinkan di pengaturan browser
              </span>
            </>
          ) : notificationPermission === 'unsupported' ? (
            <>
              <BellOff className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate">
                Browser ini belum mendukung notifikasi push lokal
              </span>
            </>
          ) : (
            <>
              <Bell className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate">
                Aktifkan notifikasi otomatis waktu sholat &amp; foto kosong
              </span>
            </>
          )}
        </div>

        {notificationPermission !== 'unsupported' &&
          notificationPermission !== 'denied' && (
            <button
              type="button"
              onClick={onToggleNotifications}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                notificationsEnabled && notificationPermission === 'granted'
                  ? 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              {notificationsEnabled && notificationPermission === 'granted'
                ? 'Matikan'
                : 'Aktifkan'}
            </button>
          )}
      </div>
    </section>
  );
}
