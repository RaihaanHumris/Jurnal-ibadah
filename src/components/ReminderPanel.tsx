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
} from 'lucide-react';
import type { CameraTimeOverride, RemindersResponse } from '../types/journal';
import { normalizeWaktuSholat } from '../utils/exifAndTime';

interface ReminderPanelProps {
  reminders: RemindersResponse | null;
  isLoading: boolean;
  error: string | null;
  notificationsEnabled: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  activeTimeOverride: CameraTimeOverride | null;
  onRefresh: () => void;
  onToggleNotifications: () => void;
  onSelectMissingSlot: (hariTanggal: string, waktuSholat: string) => void;
  onResetTimeOverride: () => void;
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
  activeTimeOverride,
  onRefresh,
  onToggleNotifications,
  onSelectMissingSlot,
  onResetTimeOverride,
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

  const isSlotActive = (hariTanggal: string, sholat: string): boolean => {
    if (!activeTimeOverride) return false;
    return (
      activeTimeOverride.hariTanggal.toLowerCase() ===
        hariTanggal.trim().toLowerCase() &&
      activeTimeOverride.waktuSholat === normalizeWaktuSholat(sholat)
    );
  };

  return (
    <section
      aria-label="Pengingat Jurnal Google Docs"
      className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900 sm:px-5 sm:py-4"
    >
      {/* Baris Header Pengingat */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <div
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              error
                ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                : hasMissing
                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                  : isAllComplete
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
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
            <h2 className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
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

            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {hasMissing ? (
                <>
                  <span className="font-mono font-medium tabular-nums text-amber-800 dark:text-amber-400">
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
                <span className="text-red-700 dark:text-red-400">{error}</span>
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
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${
                isLoading
                  ? 'animate-spin text-emerald-700 dark:text-emerald-400'
                  : ''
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
                expanded
                  ? 'Sembunyikan daftar belum diisi'
                  : 'Lihat daftar belum diisi'
              }
              className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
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

      {/* Ringkasan Cepat Saat Dilipat */}
      {hasMissing && !expanded && (
        <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 text-xs">
            <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
              {missingList[0].hariTanggal}
            </p>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="shrink-0 font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 cursor-pointer whitespace-nowrap"
            >
              Lihat Semua ({missingList.length})
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {missingList[0].belumDiisi.map((sholat) => {
              const active = isSlotActive(missingList[0].hariTanggal, sholat);
              return (
                <button
                  key={`${missingList[0].no}-${sholat}`}
                  type="button"
                  onClick={() =>
                    onSelectMissingSlot(missingList[0].hariTanggal, sholat)
                  }
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-emerald-700/40 hover:bg-emerald-50 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-emerald-500/50 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-300'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Foto {sholat}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Daftar Detail Tanggal & Tombol Waktu Sholat */}
      {hasMissing && expanded && (
        <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-slate-800">
          <p className="mb-2 text-[11px] text-slate-500 dark:text-slate-400">
            Ketuk waktu sholat untuk langsung mengatur tanggal &amp; jam kamera
            sesuai kolom yang belum diisi:
          </p>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {missingList.map((item) => (
              <li
                key={`${item.no}-${item.hariTanggal}`}
                className="space-y-2 py-2.5 first:pt-1 last:pb-1"
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-[11px] font-medium tabular-nums text-slate-400 dark:text-slate-500">
                    #{item.no}
                  </span>
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100 sm:text-sm">
                    {item.hariTanggal}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {item.belumDiisi.map((sholat) => {
                    const active = isSlotActive(item.hariTanggal, sholat);
                    return (
                      <button
                        key={`${item.no}-${sholat}`}
                        type="button"
                        onClick={() =>
                          onSelectMissingSlot(item.hariTanggal, sholat)
                        }
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600'
                            : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-emerald-700/40 hover:bg-emerald-50 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-emerald-500/50 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-300'
                        }`}
                      >
                        <Camera
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{sholat}</span>
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Indikator mode tanggal pengingat + tombol Refresh balik ke waktu nyata */}
      {activeTimeOverride && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs dark:border-emerald-800/70 dark:bg-emerald-950/50">
          <div className="min-w-0">
            <p className="truncate font-semibold text-emerald-950 dark:text-emerald-200">
              Kamera disetel: {activeTimeOverride.hariTanggal} ·{' '}
              <span className="font-mono tabular-nums">
                {activeTimeOverride.jam}
              </span>{' '}
              ({activeTimeOverride.waktuSholat})
            </p>
          </div>
          <button
            type="button"
            onClick={onResetTimeOverride}
            title="Kembalikan waktu kamera ke waktu sekarang"
            className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Waktu Sekarang</span>
          </button>
        </div>
      )}

      {/* Bilah Pengaturan Notifikasi Otomatis Browser / PWA */}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          {notificationsEnabled && notificationPermission === 'granted' ? (
            <>
              <Bell
                className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span className="truncate font-medium text-emerald-800 dark:text-emerald-400">
                Notifikasi sholat &amp; pengingat Docs aktif
              </span>
            </>
          ) : notificationPermission === 'denied' ? (
            <>
              <BellOff
                className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
              <span className="truncate">
                Notifikasi diblokir — izinkan di pengaturan browser
              </span>
            </>
          ) : notificationPermission === 'unsupported' ? (
            <>
              <BellOff
                className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
              <span className="truncate">
                Browser ini belum mendukung notifikasi push lokal
              </span>
            </>
          ) : (
            <>
              <Bell
                className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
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
                  ? 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-900/60'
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
