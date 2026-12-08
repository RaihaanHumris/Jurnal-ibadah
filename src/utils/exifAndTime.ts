import exifr from 'exifr';
import type { DetectedPhotoTime, ExifTimeSource, WaktuSholat } from '../types/journal';

const HARI_INDONESIA = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

const BULAN_INDONESIA = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatHariTanggalID(date: Date): string {
  const hari = HARI_INDONESIA[date.getDay()];
  const tanggal = date.getDate();
  const bulan = BULAN_INDONESIA[date.getMonth()];
  const tahun = date.getFullYear();
  return `${hari}, ${tanggal} ${bulan} ${tahun}`;
}

export function formatTanggalISO(date: Date): string {
  const tahun = date.getFullYear();
  const bulan = pad2(date.getMonth() + 1);
  const tanggal = pad2(date.getDate());
  return `${tahun}-${bulan}-${tanggal}`;
}

export function formatJam(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatHariTanggalFromISO(tanggalISO: string): string {
  const parts = tanggalISO.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return formatHariTanggalID(new Date());
  }
  const [year, month, day] = parts;
  const localDate = new Date(year, month - 1, day, 12, 0, 0);
  return formatHariTanggalID(localDate);
}

/**
 * Deteksi kategori waktu sholat otomatis berdasarkan jam (HH:mm):
 * - 02:00 – 04:09 -> Tahajjud
 * - 04:10 – 06:14 -> Subuh
 * - 06:15 – 11:29 -> Dhuha
 * - 11:30 – 14:49 -> Dzuhur
 * - 14:50 – 17:44 -> Ashar
 * - 17:45 – 18:59 -> Maghrib
 * - 19:00 – 01:59 -> Isya
 */
export function detectWaktuSholatFromMinutes(totalMinutes: number): WaktuSholat {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;

  if (normalized >= 120 && normalized <= 249) return 'Tahajjud'; // 02:00 - 04:09
  if (normalized >= 250 && normalized <= 374) return 'Subuh'; // 04:10 - 06:14
  if (normalized >= 375 && normalized <= 689) return 'Dhuha'; // 06:15 - 11:29
  if (normalized >= 690 && normalized <= 889) return 'Dzuhur'; // 11:30 - 14:49
  if (normalized >= 890 && normalized <= 1064) return 'Ashar'; // 14:50 - 17:44
  if (normalized >= 1065 && normalized <= 1139) return 'Maghrib'; // 17:45 - 18:59
  return 'Isya'; // 19:00 - 01:59
}

export function detectWaktuSholatFromDate(date: Date): WaktuSholat {
  return detectWaktuSholatFromMinutes(date.getHours() * 60 + date.getMinutes());
}

export function detectWaktuSholatFromJam(jam: string): WaktuSholat {
  const [hoursStr, minutesStr] = jam.split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) {
    return detectWaktuSholatFromDate(new Date());
  }
  return detectWaktuSholatFromMinutes(hours * 60 + minutes);
}

function parseExifDateValue(value: unknown): Date | null {
  if (!value) return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }

  if (typeof value === 'string') {
    // Handle standard EXIF format "YYYY:MM:DD HH:mm:ss"
    const exifMatch = value.match(
      /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/
    );
    if (exifMatch) {
      const [, y, m, d, hh, mm, ss = '0'] = exifMatch;
      const parsed = new Date(
        Number(y),
        Number(m) - 1,
        Number(d),
        Number(hh),
        Number(mm),
        Number(ss)
      );
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }

    const fallbackDate = new Date(value);
    if (!Number.isNaN(fallbackDate.getTime())) {
      return fallbackDate;
    }
  }

  return null;
}

export function getSourceLabel(source: ExifTimeSource): string {
  switch (source) {
    case 'exif-original':
      return 'EXIF DateTimeOriginal';
    case 'exif-create':
      return 'EXIF CreateDate';
    case 'exif-modify':
      return 'EXIF ModifyDate';
    case 'file-modified':
      return 'Waktu file (tanpa EXIF)';
    case 'manual':
      return 'Diubah manual';
  }
}

export async function extractPhotoTimestamp(file: File): Promise<DetectedPhotoTime> {
  let detectedDate: Date | null = null;
  let source: ExifTimeSource = 'file-modified';

  try {
    const exif = await exifr.parse(file, {
      pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate'],
    });

    if (exif) {
      const original = parseExifDateValue(exif.DateTimeOriginal);
      const created = parseExifDateValue(exif.CreateDate);
      const modified = parseExifDateValue(exif.ModifyDate);

      if (original) {
        detectedDate = original;
        source = 'exif-original';
      } else if (created) {
        detectedDate = created;
        source = 'exif-create';
      } else if (modified) {
        detectedDate = modified;
        source = 'exif-modify';
      }
    }
  } catch {
    // Beberapa format gambar (screenshot/WebP/WA) tidak memiliki segmen EXIF.
    // Otomatis lanjut ke fallback file.lastModified.
  }

  if (!detectedDate) {
    detectedDate = file.lastModified ? new Date(file.lastModified) : new Date();
    source = 'file-modified';
  }

  return {
    date: detectedDate,
    hariTanggal: formatHariTanggalID(detectedDate),
    tanggalISO: formatTanggalISO(detectedDate),
    jam: formatJam(detectedDate),
    waktuSholat: detectWaktuSholatFromDate(detectedDate),
    source,
    sourceLabel: getSourceLabel(source),
  };
}

const MONTH_NAME_MAP: Record<string, number> = {
  januari: 0,
  jan: 0,
  january: 0,
  februari: 1,
  feb: 1,
  february: 1,
  maret: 2,
  mar: 2,
  march: 2,
  april: 3,
  apr: 3,
  mei: 4,
  may: 4,
  juni: 5,
  jun: 5,
  june: 5,
  juli: 6,
  jul: 6,
  july: 6,
  agustus: 7,
  agu: 7,
  ags: 7,
  aug: 7,
  august: 7,
  september: 8,
  sep: 8,
  sept: 8,
  oktober: 9,
  okt: 9,
  oct: 9,
  october: 9,
  november: 10,
  nov: 10,
  desember: 11,
  des: 11,
  dec: 11,
  december: 11,
};

export function normalizeWaktuSholat(label: string): WaktuSholat {
  const lower = label.trim().toLowerCase();
  if (lower.includes('tahaj')) return 'Tahajjud';
  if (lower.includes('subuh') || lower.includes('shubuh')) return 'Subuh';
  if (lower.includes('dhuha') || lower.includes('duha')) return 'Dhuha';
  if (lower.includes('dzuhur') || lower.includes('zuhur') || lower.includes('dhuhur')) return 'Dzuhur';
  if (lower.includes('ashar') || lower.includes('asar')) return 'Ashar';
  if (lower.includes('maghrib') || lower.includes('magrib')) return 'Maghrib';
  return 'Isya';
}

export function getDefaultJamForWaktuSholat(waktu: WaktuSholat): string {
  switch (waktu) {
    case 'Tahajjud':
      return '03:15';
    case 'Subuh':
      return '04:45';
    case 'Dhuha':
      return '08:30';
    case 'Dzuhur':
      return '12:20';
    case 'Ashar':
      return '15:30';
    case 'Maghrib':
      return '18:10';
    case 'Isya':
      return '19:30';
  }
}

/**
 * Mengubah teks tanggal Indonesia dari Google Docs (contoh: "Selasa, 1 Desember 2026")
 * beserta kategori sholat (contoh: "Ashar") menjadi objek tanggal/jam siap pakai di kamera.
 */
export function buildCameraTimeOverride(
  hariTanggalRaw: string,
  waktuSholatRaw: string,
  customJam?: string
): {
  date: Date;
  hariTanggal: string;
  tanggalISO: string;
  jam: string;
  waktuSholat: WaktuSholat;
} {
  const waktuSholat = normalizeWaktuSholat(waktuSholatRaw);
  const jam = customJam || getDefaultJamForWaktuSholat(waktuSholat);
  const [hhStr, mmStr] = jam.split(':');
  const hours = Number(hhStr) || 12;
  const minutes = Number(mmStr) || 0;

  let year = new Date().getFullYear();
  let month = new Date().getMonth();
  let day = new Date().getDate();

  const match = hariTanggalRaw.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (match) {
    const parsedDay = Number(match[1]);
    const parsedMonth = MONTH_NAME_MAP[match[2].toLowerCase()];
    const parsedYear = Number(match[3]);
    if (
      !Number.isNaN(parsedDay) &&
      typeof parsedMonth === 'number' &&
      !Number.isNaN(parsedYear)
    ) {
      day = parsedDay;
      month = parsedMonth;
      year = parsedYear;
    }
  }

  const date = new Date(year, month, day, hours, minutes, 0);

  return {
    date,
    hariTanggal: formatHariTanggalID(date),
    tanggalISO: formatTanggalISO(date),
    jam: formatJam(date),
    waktuSholat,
  };
}
