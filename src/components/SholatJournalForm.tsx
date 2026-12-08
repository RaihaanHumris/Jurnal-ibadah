import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Pencil,
  Send,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  WAKTU_SHOLAT_OPTIONS,
  type JournalHistoryEntry,
  type SholatPayload,
  type WaktuSholat,
} from '../types/journal';
import {
  detectWaktuSholatFromJam,
  extractPhotoTimestamp,
  formatHariTanggalFromISO,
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

interface SholatJournalFormProps {
  scriptUrl: string;
  onOpenSettings: () => void;
  onSuccessSubmit: (entry: JournalHistoryEntry) => void;
  onUploadBatchComplete?: () => void;
  incomingFiles?: File[];
  onConsumeIncomingFiles?: () => void;
}

type ItemSendStatus = 'ready' | 'compressing' | 'sending' | 'sent' | 'error';

interface SholatPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  isReadingExif: boolean;
  hariTanggal: string;
  tanggalISO: string;
  jam: string;
  waktuSholat: WaktuSholat;
  sourceLabel: string;
  isManualCategory: boolean;
  isEditingTime: boolean;
  catatan: string;
  status: ItemSendStatus;
  errorMessage?: string;
}

export function SholatJournalForm({
  scriptUrl,
  onOpenSettings,
  onSuccessSubmit,
  onUploadBatchComplete,
  incomingFiles,
  onConsumeIncomingFiles,
}: SholatJournalFormProps) {
  const [items, setItems] = useState<SholatPhotoItem[]>([]);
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

  useEffect(() => {
    if (incomingFiles && incomingFiles.length > 0) {
      void handleSelectFiles(incomingFiles);
      onConsumeIncomingFiles?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingFiles]);

  const hasValidUrl = isValidAppsScriptUrl(scriptUrl);
  const isAnyReadingExif = items.some((item) => item.isReadingExif);

  const revokeUrl = (url: string) => {
    URL.revokeObjectURL(url);
    previewUrlsRef.current.delete(url);
  };

  const handleSelectFiles = async (incomingFiles: File[]) => {
    setFeedback(null);

    const placeholders: SholatPhotoItem[] = incomingFiles.map((file, idx) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      return {
        id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl,
        isReadingExif: true,
        hariTanggal: '',
        tanggalISO: '',
        jam: '',
        waktuSholat: 'Dzuhur',
        sourceLabel: 'Membaca metadata...',
        isManualCategory: false,
        isEditingTime: false,
        catatan: '',
        status: 'ready',
      };
    });

    setItems((prev) => [...prev, ...placeholders]);

    await Promise.all(
      placeholders.map(async (placeholder) => {
        const info = await extractPhotoTimestamp(placeholder.file);
        setItems((prev) =>
          prev.map((item) =>
            item.id === placeholder.id
              ? {
                  ...item,
                  isReadingExif: false,
                  hariTanggal: info.hariTanggal,
                  tanggalISO: info.tanggalISO,
                  jam: info.jam,
                  waktuSholat: info.waktuSholat,
                  sourceLabel: info.sourceLabel,
                }
              : item
          )
        );
      })
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) revokeUrl(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleClearAll = () => {
    setFeedback(null);
    setItems((prev) => {
      prev.forEach((item) => revokeUrl(item.previewUrl));
      return [];
    });
  };

  const updateItem = (
    id: string,
    updater: (item: SholatPhotoItem) => SholatPhotoItem
  ) => {
    setItems((prev) => prev.map((item) => (item.id === id ? updater(item) : item)));
  };

  const handleManualDateChange = (id: string, newIso: string) => {
    updateItem(id, (item) => ({
      ...item,
      tanggalISO: newIso,
      hariTanggal: newIso ? formatHariTanggalFromISO(newIso) : item.hariTanggal,
      sourceLabel: 'Penyesuaian manual',
    }));
  };

  const handleManualTimeChange = (id: string, newJam: string) => {
    updateItem(id, (item) => ({
      ...item,
      jam: newJam,
      waktuSholat:
        newJam && !item.isManualCategory
          ? detectWaktuSholatFromJam(newJam)
          : item.waktuSholat,
      sourceLabel: 'Penyesuaian manual',
    }));
  };

  const handleCategoryChange = (id: string, value: WaktuSholat) => {
    updateItem(id, (item) => {
      const autoCategory = item.jam
        ? detectWaktuSholatFromJam(item.jam)
        : item.waktuSholat;
      return {
        ...item,
        waktuSholat: value,
        isManualCategory: value !== autoCategory,
      };
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);

    const pendingItems = items.filter((item) => item.status !== 'sent');
    if (pendingItems.length === 0) {
      setFeedback({
        type: 'error',
        title: 'Pilih minimal 1 foto dokumentasi',
        detail:
          'Unggah satu atau banyak foto kegiatan sholat agar waktu dapat terdeteksi otomatis.',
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
    const total = pendingItems.length;
    const succeededIds = new Set<string>();
    const succeededCategories: string[] = [];
    let totalOriginalBytes = 0;
    let totalCompressedBytes = 0;
    let lastError = '';

    for (let index = 0; index < pendingItems.length; index++) {
      const current = pendingItems[index];
      const stepLabel = total > 1 ? ` ${index + 1}/${total}` : '';

      try {
        setProgressLabel(`Mengompresi foto${stepLabel}...`);
        updateItem(current.id, (item) => ({
          ...item,
          status: 'compressing',
          errorMessage: undefined,
        }));

        const compressed = await compressImageToBase64(current.file);
        totalOriginalBytes += compressed.originalSizeBytes;
        totalCompressedBytes += compressed.compressedSizeBytes;

        setProgressLabel(`Mengirim jurnal${stepLabel} (${current.waktuSholat})...`);
        updateItem(current.id, (item) => ({
          ...item,
          status: 'sending',
        }));

        const payload: SholatPayload = {
          mode: 'sholat',
          hariTanggal: current.hariTanggal,
          tanggalISO: current.tanggalISO,
          jam: current.jam,
          waktuSholat: current.waktuSholat,
          catatan: current.catatan.trim(),
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
        };

        await submitJournalToAppsScript(scriptUrl, payload);

        succeededIds.add(current.id);
        succeededCategories.push(current.waktuSholat);

        updateItem(current.id, (item) => ({
          ...item,
          status: 'sent',
        }));

        const historyEntry: JournalHistoryEntry = {
          id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
          mode: 'sholat',
          hariTanggal: current.hariTanggal,
          tanggalISO: current.tanggalISO,
          jam: current.jam,
          kategori: current.waktuSholat,
          catatan: current.catatan.trim(),
          hasPhoto: true,
          submittedAt: new Date().toISOString(),
        };
        onSuccessSubmit(historyEntry);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan saat mengirim foto.';
        lastError = msg;
        updateItem(current.id, (item) => ({
          ...item,
          status: 'error',
          errorMessage: msg,
        }));
      }
    }

    setIsSubmitting(false);
    setProgressLabel('');

    if (succeededIds.size > 0) {
      onUploadBatchComplete?.();
    }

    const failedCount = total - succeededIds.size;

    if (failedCount === 0) {
      // Semua berhasil terkirim -> bersihkan daftar foto
      setItems((prev) => {
        prev.forEach((item) => revokeUrl(item.previewUrl));
        return [];
      });

      const summaryList = succeededCategories.join(', ');
      setFeedback({
        type: 'success',
        title:
          total === 1
            ? `Jurnal Sholat ${summaryList} terkirim`
            : `${total} Jurnal Sholat berhasil terkirim`,
        detail: `${
          total > 1 ? `Kategori: ${summaryList}. ` : ''
        }Foto dikompresi ${formatFileSize(
          totalOriginalBytes
        )} → ${formatFileSize(totalCompressedBytes)}.`,
      });
    } else {
      // Hapus yang sudah berhasil agar retry hanya mengirim ulang yang gagal
      setItems((prev) => {
        prev.forEach((item) => {
          if (succeededIds.has(item.id)) {
            revokeUrl(item.previewUrl);
          }
        });
        return prev.filter((item) => !succeededIds.has(item.id));
      });

      setFeedback({
        type: 'error',
        title:
          succeededIds.size > 0
            ? `${succeededIds.size} terkirim, ${failedCount} foto gagal`
            : `Gagal mengirim ${failedCount} foto`,
        detail:
          lastError ||
          'Foto yang gagal masih tersimpan di daftar. Tekan tombol kirim lagi untuk mencoba ulang.',
      });
    }
  };

  const pendingCount = items.filter((item) => item.status !== 'sent').length;

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6"
    >
      <div className="space-y-5">
        {/* Bagian 1: Upload / Kamera Multi-Foto (tanpa batas jumlah) */}
        <PhotoDropzone
          currentCount={items.length}
          onSelectFiles={handleSelectFiles}
          label="Foto Dokumentasi Sholat"
          helperText="Pilih satu atau banyak foto sekaligus dari galeri atau ambil dengan kamera. Tanggal, jam, dan waktu sholat tiap foto dibaca otomatis dari EXIF."
          disabled={isSubmitting}
        />

        {/* Bagian 2: Daftar Foto & Deteksi Waktu Otomatis */}
        {items.length > 0 && (
          <div className="border-t border-slate-200 pt-5 space-y-4 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Hasil Deteksi Otomatis
                </h2>
                <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {items.length} foto siap diperiksa sebelum dikirim
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearAll}
                disabled={isSubmitting}
                className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-red-700 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400 cursor-pointer whitespace-nowrap"
              >
                Hapus Semua
              </button>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  className="space-y-3.5 py-4 first:pt-1 last:pb-0"
                >
                  {/* Baris Pratinjau Thumbnail + Info Waktu */}
                  <div className="flex items-start gap-3.5">
                    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                      <img
                        src={item.previewUrl}
                        alt={`Foto sholat ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      {item.isReadingExif && (
                        <div className="absolute inset-0 flex items-center justify-center bg-white/80 dark:bg-slate-900/80">
                          <Loader2 className="h-4 w-4 animate-spin text-emerald-700 dark:text-emerald-400" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {item.isReadingExif ? (
                            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              Membaca waktu EXIF foto #{idx + 1}...
                            </p>
                          ) : (
                            <>
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {item.hariTanggal}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                                <span className="font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                  {item.jam}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {formatFileSize(item.file.size)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">
                                  {item.sourceLabel}
                                </span>
                              </div>
                            </>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(item.id, (cur) => ({
                                ...cur,
                                isEditingTime: !cur.isEditingTime,
                              }))
                            }
                            disabled={isSubmitting || item.isReadingExif}
                            aria-label={`Koreksi waktu foto ${idx + 1}`}
                            title="Koreksi tanggal & jam"
                            className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 disabled:opacity-40 cursor-pointer ${
                              item.isEditingTime
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                            }`}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            disabled={isSubmitting}
                            aria-label={`Hapus foto ${idx + 1}`}
                            title="Hapus foto"
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/30 disabled:opacity-40 dark:text-slate-500 dark:hover:bg-red-950/50 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {/* Status Pengiriman Per Foto */}
                      {item.status !== 'ready' && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium">
                          {item.status === 'compressing' && (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700 dark:text-emerald-400" />
                              <span className="text-slate-700 dark:text-slate-300">
                                Mengompresi foto...
                              </span>
                            </>
                          )}
                          {item.status === 'sending' && (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700 dark:text-emerald-400" />
                              <span className="text-emerald-800 dark:text-emerald-300">
                                Mengirim ke Google Sheet...
                              </span>
                            </>
                          )}
                          {item.status === 'sent' && (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                              <span className="text-emerald-700 dark:text-emerald-400">
                                Terkirim
                              </span>
                            </>
                          )}
                          {item.status === 'error' && (
                            <>
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                              <span className="text-red-700 dark:text-red-300">
                                {item.errorMessage || 'Gagal mengirim'}
                              </span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Koreksi Tanggal & Jam (opsional saat diklik) */}
                  {item.isEditingTime && !item.isReadingExif && (
                    <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                      <div className="space-y-1">
                        <label
                          htmlFor={`sholat-date-${item.id}`}
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                        >
                          Tanggal
                        </label>
                        <input
                          id={`sholat-date-${item.id}`}
                          type="date"
                          value={item.tanggalISO}
                          onChange={(e) =>
                            handleManualDateChange(item.id, e.target.value)
                          }
                          disabled={isSubmitting}
                          className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-emerald-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor={`sholat-time-${item.id}`}
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                        >
                          Jam (24 Jam)
                        </label>
                        <input
                          id={`sholat-time-${item.id}`}
                          type="time"
                          value={item.jam}
                          onChange={(e) =>
                            handleManualTimeChange(item.id, e.target.value)
                          }
                          disabled={isSubmitting}
                          className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  )}

                  {/* Kategori Sholat + Catatan Singkat untuk Foto Ini */}
                  {!item.isReadingExif && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <div className="flex items-baseline justify-between gap-1">
                          <label
                            htmlFor={`kategori-${item.id}`}
                            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                          >
                            Waktu Sholat
                          </label>
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">
                            {item.isManualCategory ? 'Manual' : 'Otomatis'}
                          </span>
                        </div>
                        <div className="relative">
                          <select
                            id={`kategori-${item.id}`}
                            value={item.waktuSholat}
                            onChange={(e) =>
                              handleCategoryChange(
                                item.id,
                                e.target.value as WaktuSholat
                              )
                            }
                            disabled={isSubmitting}
                            className="w-full min-h-[44px] appearance-none rounded-xl border border-slate-300 bg-white pl-3 pr-9 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-slate-600 dark:focus:border-emerald-500 cursor-pointer"
                          >
                            {WAKTU_SHOLAT_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label} ({opt.rentang})
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`catatan-${item.id}`}
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Catatan{' '}
                          <span className="font-normal text-slate-400 dark:text-slate-500">
                            (Opsional)
                          </span>
                        </label>
                        <input
                          id={`catatan-${item.id}`}
                          type="text"
                          value={item.catatan}
                          onChange={(e) =>
                            updateItem(item.id, (cur) => ({
                              ...cur,
                              catatan: e.target.value,
                            }))
                          }
                          disabled={isSubmitting}
                          maxLength={200}
                          placeholder="Contoh: Berjamaah di masjid"
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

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
          disabled={isSubmitting || isAnyReadingExif || pendingCount === 0}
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
                {pendingCount > 1
                  ? `Kirim ${pendingCount} Jurnal Sholat`
                  : 'Kirim Jurnal Sholat'}
              </span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
