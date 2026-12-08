import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { WAKTU_SHOLAT_OPTIONS, type WaktuSholat } from '../types/journal';
import {
  detectWaktuSholatFromDate,
  formatHariTanggalID,
} from '../utils/exifAndTime';

interface PrayerWindowStart {
  name: WaktuSholat;
  startMinutes: number;
}

const PRAYER_STARTS: PrayerWindowStart[] = [
  { name: 'Tahajjud', startMinutes: 2 * 60 },
  { name: 'Subuh', startMinutes: 4 * 60 + 10 },
  { name: 'Dhuha', startMinutes: 6 * 60 + 15 },
  { name: 'Dzuhur', startMinutes: 11 * 60 + 30 },
  { name: 'Ashar', startMinutes: 14 * 60 + 50 },
  { name: 'Maghrib', startMinutes: 17 * 60 + 45 },
  { name: 'Isya', startMinutes: 19 * 60 },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getNextPrayerInfo(now: Date): {
  nextName: WaktuSholat;
  countdown: string;
} {
  const currentSec =
    now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();

  for (const slot of PRAYER_STARTS) {
    const slotSec = slot.startMinutes * 60;
    if (slotSec > currentSec) {
      const diff = slotSec - currentSec;
      const h = Math.floor(diff / 3600);
      const m = Math.floor((diff % 3600) / 60);
      const s = diff % 60;
      return {
        nextName: slot.name,
        countdown: `${pad2(h)}:${pad2(m)}:${pad2(s)}`,
      };
    }
  }

  const nextDayTahajjudSec = 24 * 3600 + 2 * 3600;
  const diff = nextDayTahajjudSec - currentSec;
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  return {
    nextName: 'Tahajjud',
    countdown: `${pad2(h)}:${pad2(m)}:${pad2(s)}`,
  };
}

interface PrayerClockBoardProps {
  defaultExpanded?: boolean;
}

export function PrayerClockBoard({
  defaultExpanded = false,
}: PrayerClockBoardProps) {
  const [now, setNow] = useState(() => new Date());
  const [expanded, setExpanded] = useState(defaultExpanded);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const currentPrayer = detectWaktuSholatFromDate(now);
  const hariTanggal = formatHariTanggalID(now);
  const clockStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(
    now.getSeconds()
  )}`;
  const { nextName, countdown } = getNextPrayerInfo(now);

  return (
    <section
      aria-label="Papan Waktu Sholat"
      className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900 sm:px-5 sm:py-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <p className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-slate-100 sm:text-3xl">
              {clockStr}
            </p>
            <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {currentPrayer}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {hariTanggal}
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {nextName} -{countdown}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
        >
          <span>Papan Waktu</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-3.5 border-t border-slate-200 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {WAKTU_SHOLAT_OPTIONS.map((slot) => {
              const isActive = slot.value === currentPrayer;
              return (
                <div
                  key={slot.value}
                  className={`rounded-xl border px-3 py-2 transition-colors ${
                    isActive
                      ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600'
                      : 'border-slate-200 bg-slate-50/60 text-slate-800 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200'
                  }`}
                >
                  <p
                    className={`text-xs font-semibold ${
                      isActive
                        ? 'text-white'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {slot.label}
                  </p>
                  <p
                    className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                      isActive
                        ? 'text-emerald-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {slot.rentang}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
