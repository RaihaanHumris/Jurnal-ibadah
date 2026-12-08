export type JournalTab = 'kamera' | 'sholat' | 'keagamaan' | 'riwayat';

export type WaktuSholat =
  | 'Tahajjud'
  | 'Subuh'
  | 'Dhuha'
  | 'Dzuhur'
  | 'Ashar'
  | 'Maghrib'
  | 'Isya';

export const WAKTU_SHOLAT_OPTIONS: {
  value: WaktuSholat;
  label: string;
  rentang: string;
}[] = [
  { value: 'Tahajjud', label: 'Tahajjud', rentang: '02:00 – 04:09' },
  { value: 'Subuh', label: 'Subuh', rentang: '04:10 – 06:14' },
  { value: 'Dhuha', label: 'Dhuha', rentang: '06:15 – 11:29' },
  { value: 'Dzuhur', label: 'Dzuhur', rentang: '11:30 – 14:49' },
  { value: 'Ashar', label: 'Ashar', rentang: '14:50 – 17:44' },
  { value: 'Maghrib', label: 'Maghrib', rentang: '17:45 – 18:59' },
  { value: 'Isya', label: 'Isya', rentang: '19:00 – 01:59' },
];

export const JENIS_KEGIATAN_OPTIONS = [
  "Tadarus Al-Qur'an",
  'Kajian / Pengajian',
  'Kultum / Ceramah',
  'Dzikir & Doa Bersama',
  'Yasinan / Tahlilan',
  'Infaq / Kegiatan Sosial',
  'Kegiatan Keagamaan Lainnya',
] as const;

export type JenisKegiatanKeagamaan = (typeof JENIS_KEGIATAN_OPTIONS)[number];

export type ExifTimeSource =
  | 'exif-original'
  | 'exif-create'
  | 'exif-modify'
  | 'file-modified'
  | 'manual';

export interface DetectedPhotoTime {
  date: Date;
  hariTanggal: string;
  tanggalISO: string;
  jam: string;
  waktuSholat: WaktuSholat;
  source: ExifTimeSource;
  sourceLabel: string;
}

export interface SholatPayload {
  mode: 'sholat';
  hariTanggal: string;
  tanggalISO: string;
  jam: string;
  waktuSholat: WaktuSholat;
  catatan: string;
  imageBase64: string;
  mimeType: string;
}

export interface KeagamaanPayload {
  mode: 'keagamaan';
  hariTanggal: string;
  tanggalISO: string;
  jam: string;
  jenisKegiatan: string;
  judulMateri: string;
  catatan: string;
  imageBase64: string;
  mimeType: string;
}

export type JournalSubmissionPayload = SholatPayload | KeagamaanPayload;

export interface JournalHistoryEntry {
  id: string;
  mode: JournalTab;
  hariTanggal: string;
  tanggalISO: string;
  jam: string;
  kategori: string;
  judulMateri?: string;
  catatan: string;
  hasPhoto: boolean;
  submittedAt: string;
}

export interface MissingPrayerDay {
  no: string;
  hariTanggal: string;
  belumDiisi: string[];
}

export interface RemindersResponse {
  status: string;
  checkedAt: string;
  totalHariBelumLengkap: number;
  missingList: MissingPrayerDay[];
}

export interface CameraTimeOverride {
  date: Date;
  hariTanggal: string;
  tanggalISO: string;
  jam: string;
  waktuSholat: WaktuSholat;
}
