import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Send,
  Settings2,
  X,
} from 'lucide-react';
import {
  JENIS_KEGIATAN_OPTIONS,
  type JournalHistoryEntry,
  type KeagamaanPayload,
} from '../types/journal';
import {
  extractPhotoTimestamp,
  formatHariTanggalFromISO,
  formatHariTanggalID,
  formatJam,
  formatTanggalISO,
} from '../utils/exifAndTime';
import {
  compressImageToBase64,
  formatFileSize,
} from '../utils/imageProcessor';
import {
  isValidAppsScriptUrl,
  submitJournalToAppsScript,
} from '../utils/storageAndApi';
import { PhotoDropzone } from './PhotoDropzone';

interface KeagamaanJournalFormProps {
  scriptUrl: string;
  onOpenSettings: () => void;
  onSuccessSubmit: (entry: JournalHistoryEntry) => void;
}

interface KeagamaanPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
}

export function KeagamaanJournalForm({
  scriptUrl,
  onOpenSettings,
  onSuccessSubmit,
}: KeagamaanJournalFormProps) {
  const now = new Date();
  const [jenisKegiatan, setJenisKegiatan] = useState<string>(
    JENIS_KEGIATAN_OPTIONS[0]
  );
  const [judulMateri, setJudulMateri] = useState('');
  const [tanggalISO, setTanggalISO] = useState(() => formatTanggalISO(now));
  const [hariTanggal, setHariTanggal] = useState(() => formatHariTanggalID(now));
  const [jam, setJam] = useState(() => formatJam(now));
  const [isManualTime, setIsManualTime] = useState(false);
  const [timeSourceNote, setTimeSourceNote] = useState<string>(
    'Waktu perangkat saat ini'
  );
  const [catatan, setCatatan] = useState('');

  const [photos, setPhotos] = useState<KeagamaanPhotoItem[]>([]);
  const [isReadingExif, setIsReadingExif] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    title: string;
    detail?: string;
  } | null>(null);

  const previewUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const hasValidUrl = isValidAppsScriptUrl(scriptUrl);

  const revokeUrl = (url: string) => {
    URL.revokeObjectURL(url);
    previewUrlsRef.current.delete(url);
  };

  const handleSelectFiles = async (incomingFiles: File[]) => {
    setFeedback(null);

    const wasEmpty = photos.length === 0;
    const newItems: KeagamaanPhotoItem[] = incomingFiles.map((file, idx) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      return {
        id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl,
      };
    });

    setPhotos((prev) => [...prev, ...newItems]);

    // Baca EXIF foto pertama untuk mengisi tanggal & jam otomatis jika belum diubah manual
    if (wasEmpty && !isManualTime && newItems[0]) {
      setIsReadingExif(true);
      try {
        const info = await extractPhotoTimestamp(newItems[0].file);
        setTanggalISO(info.tanggalISO);
        setHariTanggal(info.hariTanggal);
        setJam(info.jam);
        setTimeSourceNote(`Otomatis dari ${info.sourceLabel}`);
      } finally {
        setIsReadingExif(false);
      }
    }
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) revokeUrl(target.previewUrl);
      const next = prev.filter((p) => p.id !== id);
      if (next.length === 0 && !isManualTime) {
        setTimeSourceNote('Waktu perangkat / manual');
      }
      return next;
    });
  };

  const handleClearPhotos = () => {
    setPhotos((prev) => {
      prev.forEach((p) => revokeUrl(p.previewUrl));
      return [];
    });
    if (!isManualTime) {
      setTimeSourceNote('Waktu perangkat / manual');
    }
  };

  const handleDateChange = (newIso: string) => {
    setTanggalISO(newIso);
    if (newIso) {
      setHariTanggal(formatHariTanggalFromISO(newIso));
      setIsManualTime(true);
      setTimeSourceNote('Diatur manual');
    }
  };

  const handleTimeChange = (newJam: string) => {
    setJam(newJam);
    setIsManualTime(true);
    setTimeSourceNote('Diatur manual');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);

    if (!judulMateri.trim() && !catatan.trim() && photos.length === 0) {
      setFeedback({
        type: 'error',
        title: 'Lengkapi detail kegiatan',
        detail:
          'Isi judul/materi kegiatan, catatan, atau lampirkan minimal 1 foto dokumentasi sebelum mengirim.',
      });
      return;
    }

    if (!hasValidUrl) {
      setFeedback({
        type: 'error',
        title: 'URL Google Apps Script belum diatur',
        detail:
          'Masukkan URL Web App Google Apps Script terlebih dahulu sebelum mengirim jurnal.',
      });
      onOpenSettings();
      return;
    }

    setIsSubmitting(true);

    try {
      // Kasus tanpa foto
      if (photos.length === 0) {
        setProgressLabel('Mengirim Jurnal Keagamaan...');
        const payload: KeagamaanPayload = {
          mode: 'keagamaan',
          hariTanggal,
          tanggalISO,
          jam,
          jenisKegiatan,
          judulMateri: judulMateri.trim(),
          catatan: catatan.trim(),
          imageBase64: '',
          mimeType: '',
        };

        const result = await submitJournalToAppsScript(scriptUrl, payload);

        onSuccessSubmit({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          mode: 'keagamaan',
          hariTanggal,
          tanggalISO,
          jam,
          kategori: jenisKegiatan,
          judulMateri: judulMateri.trim() || undefined,
          catatan: catatan.trim(),
          hasPhoto: false,
          submittedAt: new Date().toISOString(),
        });

        const resetNow = new Date();
        setJudulMateri('');
        setCatatan('');
        setTanggalISO(formatTanggalISO(resetNow));
        setHariTanggal(formatHariTanggalID(resetNow));
        setJam(formatJam(resetNow));
        setIsManualTime(false);
        setTimeSourceNote('Waktu perangkat saat ini');

        setFeedback({
          type: 'success',
          title: `Jurnal ${jenisKegiatan} terkirim`,
          detail: result.message,
        });
        return;
      }

      // Kasus 1 hingga 5 foto (kirim berurutan agar aman dengan Apps Script)
      const total = photos.length;
      const succeededIds = new Set<string>();
      let totalOriginalBytes = 0;
      let totalCompressedBytes = 0;
      let lastError = '';

      for (let i = 0; i < photos.length; i++) {
        const photo = photos[i];
        const stepLabel = total > 1 ? ` ${i + 1}/${total}` : '';

        try {
          setProgressLabel(`Mengompresi foto${stepLabel}...`);
          const compressed = await compressImageToBase64(photo.file);
          totalOriginalBytes += compressed.originalSizeBytes;
          totalCompressedBytes += compressed.compressedSizeBytes;

          setProgressLabel(`Mengirim jurnal${stepLabel}...`);
          const baseCatatan = catatan.trim();
          const finalCatatan =
            total > 1
              ? baseCatatan
                ? `${baseCatatan} (Foto ${i + 1}/${total})`
                : `Foto ${i + 1}/${total}`
              : baseCatatan;

          const payload: KeagamaanPayload = {
            mode: 'keagamaan',
            hariTanggal,
            tanggalISO,
            jam,
            jenisKegiatan,
            judulMateri: judulMateri.trim(),
            catatan: finalCatatan,
            imageBase64: compressed.base64,
            mimeType: compressed.mimeType,
          };

          await submitJournalToAppsScript(scriptUrl, payload);
          succeededIds.add(photo.id);
        } catch (err) {
          lastError =
            err instanceof Error
              ? err.message
              : 'Terjadi kesalahan saat mengirim foto.';
        }
      }

      if (succeededIds.size > 0) {
        onSuccessSubmit({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          mode: 'keagamaan',
          hariTanggal,
          tanggalISO,
          jam,
          kategori: jenisKegiatan,
          judulMateri: judulMateri.trim() || undefined,
          catatan:
            succeededIds.size > 1
              ? `${catatan.trim() ? `${catatan.trim()} · ` : ''}${
                  succeededIds.size
                } foto terkirim`
              : catatan.trim(),
          hasPhoto: true,
          submittedAt: new Date().toISOString(),
        });
      }

      const failedCount = total - succeededIds.size;

      if (failedCount === 0) {
        setPhotos((prev) => {
          prev.forEach((p) => revokeUrl(p.previewUrl));
          return [];
        });

        const resetNow = new Date();
        setJudulMateri('');
        setCatatan('');
        setTanggalISO(formatTanggalISO(resetNow));
        setHariTanggal(formatHariTanggalID(resetNow));
        setJam(formatJam(resetNow));
        setIsManualTime(false);
        setTimeSourceNote('Waktu perangkat saat ini');

        setFeedback({
          type: 'success',
          title:
            total === 1
              ? `Jurnal ${jenisKegiatan} terkirim`
              : `Jurnal ${jenisKegiatan} (${total} foto) terkirim`,
          detail: `Foto dikompresi ${formatFileSize(
            totalOriginalBytes
          )} → ${formatFileSize(totalCompressedBytes)}.`,
        });
      } else {
        setPhotos((prev) => {
          prev.forEach((p) => {
            if (succeededIds.has(p.id)) revokeUrl(p.previewUrl);
          });
          return prev.filter((p) => !succeededIds.has(p.id));
        });

        setFeedback({
          type: 'error',
          title:
            succeededIds.size > 0
              ? `${succeededIds.size} foto terkirim, ${failedCount} gagal`
              : `Gagal mengirim ${failedCount} foto`,
          detail:
            lastError ||
            'Foto yang gagal masih ada di daftar. Tekan tombol kirim untuk mencoba ulang.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        title: 'Gagal mengirim jurnal',
        detail:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan yang tidak terduga saat mengirim data.',
      });
    } finally {
      setIsSubmitting(false);
      setProgressLabel('');
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6"
    >
      <div className="space-y-5">
        {/* Bagian 1: Jenis & Judul Kegiatan */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="jenis-kegiatan"
              className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Jenis Kegiatan Keagamaan
            </label>
            <div className="relative">
              <select
                id="jenis-kegiatan"
                value={jenisKegiatan}
                onChange={(e) => setJenisKegiatan(e.target.value)}
                disabled={isSubmitting}
                className="w-full min-h-[46px] appearance-none rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-slate-600 dark:focus:border-emerald-500 cursor-pointer"
              >
                {JENIS_KEGIATAN_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="judul-materi"
              className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Surah / Materi / Topik Kegiatan
            </label>
            <input
              id="judul-materi"
              type="text"
              value={judulMateri}
              onChange={(e) => setJudulMateri(e.target.value)}
              disabled={isSubmitting}
              maxLength={160}
              placeholder="Contoh: QS. Al-Kahfi ayat 1–20 atau Kajian Adab Bekerja"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Bagian 2: Foto Dokumentasi (tanpa batas jumlah) */}
        <div className="border-t border-slate-200 pt-5 space-y-3 dark:border-slate-800">
          <PhotoDropzone
            currentCount={photos.length}
            onSelectFiles={handleSelectFiles}
            label="Foto Dokumentasi Kegiatan (Opsional)"
            helperText="Lampirkan satu atau banyak foto dokumentasi sekaligus. Tanggal dan jam terisi otomatis dari EXIF foto pertama."
            disabled={isSubmitting}
          />

          {photos.length > 0 && (
            <div className="space-y-2.5">
              {photos.length > 1 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleClearPhotos}
                    disabled={isSubmitting}
                    className="min-h-[32px] rounded-lg px-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-red-700 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400 cursor-pointer whitespace-nowrap"
                  >
                    Hapus Semua Foto
                  </button>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                {photos.map((photo, idx) => (
                  <div key={photo.id} className="space-y-1">
                    <div className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                      <img
                        src={photo.previewUrl}
                        alt={`Dokumentasi kegiatan ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(photo.id)}
                        disabled={isSubmitting}
                        aria-label={`Hapus foto ${idx + 1}`}
                        className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/70 text-white transition-colors hover:bg-red-600 disabled:opacity-40 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="truncate text-center font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {formatFileSize(photo.file.size)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bagian 3: Tanggal & Jam Kegiatan */}
        <div className="border-t border-slate-200 pt-5 space-y-3 dark:border-slate-800">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Waktu Pelaksanaan
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isReadingExif ? 'Membaca EXIF...' : timeSourceNote}
            </span>
          </div>

          <p className="text-sm font-medium text-emerald-800 dark:text-emerald-400">
            {hariTanggal}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="keagamaan-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Tanggal
              </label>
              <input
                id="keagamaan-date"
                type="date"
                value={tanggalISO}
                onChange={(e) => handleDateChange(e.target.value)}
                disabled={isSubmitting}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="keagamaan-time"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Jam (24 Jam)
              </label>
              <input
                id="keagamaan-time"
                type="time"
                value={jam}
                onChange={(e) => handleTimeChange(e.target.value)}
                disabled={isSubmitting}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Bagian 4: Catatan / Ringkasan */}
        <div className="border-t border-slate-200 pt-5 space-y-1.5 dark:border-slate-800">
          <label
            htmlFor="catatan-keagamaan"
            className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Catatan / Ringkasan{' '}
            <span className="font-normal text-slate-500 dark:text-slate-400">
              (Opsional)
            </span>
          </label>
          <textarea
            id="catatan-keagamaan"
            rows={3}
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            disabled={isSubmitting}
            maxLength={400}
            placeholder="Tuliskan ringkasan singkat pelaksanaan kegiatan keagamaan di lokasi PKL..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-emerald-500 resize-none"
          />
        </div>

        {/* Pemberitahuan jika URL Web App belum diisi */}
        {!hasValidUrl && (
          <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/50 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
                aria-hidden="true"
              />
              <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                URL Web App Google Apps Script belum diatur. Simpan URL tujuan
                agar jurnal bisa terkirim ke Spreadsheet.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-50 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Atur URL</span>
            </button>
          </div>
        )}

        {/* Umpan Balik Sukses / Gagal */}
        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`flex items-start gap-2.5 rounded-xl border p-3.5 ${
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'border-red-200 bg-red-50/70 text-red-950 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 text-xs leading-relaxed">
              <p className="font-semibold">{feedback.title}</p>
              {feedback.detail && (
                <p className="mt-0.5 opacity-90">{feedback.detail}</p>
              )}
            </div>
          </div>
        )}

        {/* Tombol Kirim Utama */}
        <button
          type="submit"
          disabled={isSubmitting || isReadingExif}
          className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition-all hover:bg-emerald-800 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:focus-visible:ring-offset-slate-900 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 cursor-pointer whitespace-nowrap"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{progressLabel || 'Mengirim Jurnal...'}</span>
            </>
          ) : (
            <>
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>
                {photos.length > 1
                  ? `Kirim Jurnal Keagamaan (${photos.length} Foto)`
                  : 'Kirim Jurnal Keagamaan'}
              </span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
