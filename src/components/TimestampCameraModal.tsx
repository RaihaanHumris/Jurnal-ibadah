import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  SwitchCamera,
  X,
} from 'lucide-react';
import type {
  JournalHistoryEntry,
  JournalTab,
  KeagamaanPayload,
  SholatPayload,
} from '../types/journal';
import {
  captureStampedPhotoFromVideo,
  formatWatermarkDate,
  formatWatermarkDayTime,
  formatWatermarkTime24,
  getDefaultReportLabel,
  getSatelliteTileUrl,
  reverseGeocodeIndonesia,
  stampFileWithWatermark,
  type GeoLocationInfo,
} from '../utils/cameraWatermark';
import {
  detectWaktuSholatFromDate,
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

interface TimestampCameraModalProps {
  isOpen: boolean;
  mode: JournalTab;
  scriptUrl: string;
  jenisKegiatan?: string;
  judulMateri?: string;
  defaultCatatan?: string;
  onClose: () => void;
  onOpenSettings: () => void;
  onAddToQueue: (file: File) => void;
  onDirectUploadSuccess: (entry: JournalHistoryEntry) => void;
}

type UploadState = 'idle' | 'compressing' | 'sending' | 'success' | 'error';

export function TimestampCameraModal({
  isOpen,
  mode,
  scriptUrl,
  jenisKegiatan,
  judulMateri,
  defaultCatatan = '',
  onClose,
  onOpenSettings,
  onAddToQueue,
  onDirectUploadSuccess,
}: TimestampCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment'
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStartingCamera, setIsStartingCamera] = useState(false);

  const [now, setNow] = useState<Date>(() => new Date());
  const [geo, setGeo] = useState<GeoLocationInfo>({
    lat: 0,
    lng: 0,
    cityLine: 'Mendeteksi lokasi GPS...',
    addressLine: 'Mohon izinkan akses lokasi pada browser',
    status: 'locating',
  });
  const [tilePreviewError, setTilePreviewError] = useState(false);

  const hasValidUrl = isValidAppsScriptUrl(scriptUrl);
  const [autoUpload, setAutoUpload] = useState<boolean>(true);
  const [quickCatatan, setQuickCatatan] = useState<string>(defaultCatatan);

  const [isCapturing, setIsCapturing] = useState(false);
  const [captured, setCaptured] = useState<{
    file: File;
    previewUrl: string;
    capturedAt: Date;
  } | null>(null);

  const [uploadState, setUploadState] = useState<UploadState>('idle');
  const [uploadFeedback, setUploadFeedback] = useState<string>('');

  // Sinkronkan catatan awal saat modal dibuka
  useEffect(() => {
    if (isOpen) {
      setQuickCatatan(defaultCatatan);
    }
  }, [isOpen, defaultCatatan]);

  // Jam live setiap detik selama modal terbuka
  useEffect(() => {
    if (!isOpen) return;
    setNow(new Date());
    const intervalId = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isOpen]);

  // Hentikan kamera helper
  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Mulai live camera stream
  const startCameraStream = useCallback(
    async (targetFacing: 'environment' | 'user') => {
      stopCameraStream();
      setCameraError(null);
      setIsStartingCamera(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setIsStartingCamera(false);
        setCameraError(
          'Browser tidak mendukung akses kamera langsung. Gunakan tombol Kamera Bawaan HP di bawah.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: targetFacing },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          // Fallback ke kamera apapun jika facingMode spesifik gagal
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        setCameraError(
          'Izin kamera belum diberikan atau kamera sedang digunakan aplikasi lain.'
        );
      } finally {
        setIsStartingCamera(false);
      }
    },
    [stopCameraStream]
  );

  // Mulai kamera & deteksi GPS saat modal terbuka
  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      return;
    }

    if (!captured) {
      void startCameraStream(facingMode);
    }

    return () => {
      stopCameraStream();
    };
  }, [isOpen, facingMode, captured, startCameraStream, stopCameraStream]);

  // Deteksi lokasi GPS + Reverse Geocoding
  const refreshLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGeo({
        lat: 0,
        lng: 0,
        cityLine: 'MAK Negeri Ende, Nusa Tenggara Timur',
        addressLine: 'GPS tidak didukung pada browser ini',
        status: 'unavailable',
      });
      return;
    }

    setGeo((prev) => ({
      ...prev,
      status: prev.status === 'ready' ? 'ready' : 'locating',
    }));
    setTilePreviewError(false);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setGeo({
          lat,
          lng,
          accuracy: pos.coords.accuracy,
          cityLine: 'Memuat nama wilayah...',
          addressLine: `Lat ${lat.toFixed(6)}°, Long ${lng.toFixed(6)}°`,
          status: 'ready',
        });

        const place = await reverseGeocodeIndonesia(lat, lng);
        setGeo({
          lat,
          lng,
          accuracy: pos.coords.accuracy,
          cityLine: place.cityLine,
          addressLine: place.addressLine,
          status: 'ready',
        });
      },
      (err) => {
        setGeo({
          lat: 0,
          lng: 0,
          cityLine: 'MAK Negeri Ende, Nusa Tenggara Timur',
          addressLine:
            err.code === err.PERMISSION_DENIED
              ? 'Izin lokasi ditolak • Lokasi PKL MAK Negeri Ende'
              : 'Sinyal GPS belum tersedia • Lokasi PKL MAK Negeri Ende',
          status: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable',
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 30000,
      }
    );
  }, []);

  useEffect(() => {
    if (isOpen) {
      refreshLocation();
    }
  }, [isOpen, refreshLocation]);

  // Bersihkan previewUrl hasil tangkapan saat ditutup/diganti
  useEffect(() => {
    const currentUrl = captured?.previewUrl;
    return () => {
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [captured]);

  // Upload langsung ke Google Apps Script (Docs/Sheet)
  const uploadCapturedPhoto = useCallback(
    async (fileToUpload: File, capturedAt: Date, noteText: string) => {
      if (!isValidAppsScriptUrl(scriptUrl)) {
        setUploadState('error');
        setUploadFeedback(
          'URL Google Apps Script belum valid. Atur URL terlebih dahulu.'
        );
        return;
      }

      try {
        setUploadState('compressing');
        setUploadFeedback('Mengompresi foto (maks. 0,6 MB)...');
        const compressed = await compressImageToBase64(fileToUpload);

        setUploadState('sending');
        setUploadFeedback('Mengirim langsung ke Docs / Spreadsheet...');

        const hariTanggal = formatHariTanggalID(capturedAt);
        const tanggalISO = formatTanggalISO(capturedAt);
        const jam = formatJam(capturedAt);

        if (mode === 'sholat') {
          const waktuSholat = detectWaktuSholatFromDate(capturedAt);
          const payload: SholatPayload = {
            mode: 'sholat',
            hariTanggal,
            tanggalISO,
            jam,
            waktuSholat,
            catatan: noteText.trim(),
            imageBase64: compressed.base64,
            mimeType: compressed.mimeType,
          };

          const result = await submitJournalToAppsScript(scriptUrl, payload);

          onDirectUploadSuccess({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            mode: 'sholat',
            hariTanggal,
            tanggalISO,
            jam,
            kategori: waktuSholat,
            catatan: noteText.trim(),
            hasPhoto: true,
            submittedAt: new Date().toISOString(),
          });

          setUploadState('success');
          setUploadFeedback(
            `Terkirim (${waktuSholat} • ${jam}). ${result.message} (${formatFileSize(
              compressed.originalSizeBytes
            )} → ${formatFileSize(compressed.compressedSizeBytes)})`
          );
        } else {
          const activityName = jenisKegiatan || "Tadarus Al-Qur'an";
          const payload: KeagamaanPayload = {
            mode: 'keagamaan',
            hariTanggal,
            tanggalISO,
            jam,
            jenisKegiatan: activityName,
            judulMateri: (judulMateri || '').trim(),
            catatan: noteText.trim(),
            imageBase64: compressed.base64,
            mimeType: compressed.mimeType,
          };

          const result = await submitJournalToAppsScript(scriptUrl, payload);

          onDirectUploadSuccess({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            mode: 'keagamaan',
            hariTanggal,
            tanggalISO,
            jam,
            kategori: activityName,
            judulMateri: judulMateri?.trim() || undefined,
            catatan: noteText.trim(),
            hasPhoto: true,
            submittedAt: new Date().toISOString(),
          });

          setUploadState('success');
          setUploadFeedback(
            `Terkirim (${activityName} • ${jam}). ${result.message} (${formatFileSize(
              compressed.originalSizeBytes
            )} → ${formatFileSize(compressed.compressedSizeBytes)})`
          );
        }
      } catch (err) {
        setUploadState('error');
        setUploadFeedback(
          err instanceof Error
            ? err.message
            : 'Gagal mengunggah foto ke Google Apps Script.'
        );
      }
    },
    [mode, scriptUrl, jenisKegiatan, judulMateri, onDirectUploadSuccess]
  );

  // Ambil foto dari live video stream + tempelkan watermark
  const handleShutter = async () => {
    if (!videoRef.current || isCapturing) return;
    setIsCapturing(true);
    setUploadState('idle');
    setUploadFeedback('');

    const capturedAt = new Date();
    const reportLabel = getDefaultReportLabel(mode, capturedAt, jenisKegiatan);

    try {
      const result = await captureStampedPhotoFromVideo(
        videoRef.current,
        {
          capturedAt,
          geo,
          reportLabel,
          brandTitle: 'JURNAL IBADAH',
          brandSubtitle: 'MAKN',
        },
        facingMode === 'user'
      );

      stopCameraStream();
      setCaptured({
        file: result.file,
        previewUrl: result.previewUrl,
        capturedAt,
      });

      if (autoUpload && hasValidUrl) {
        void uploadCapturedPhoto(result.file, capturedAt, quickCatatan);
      }
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Gagal mengambil foto.'
      );
    } finally {
      setIsCapturing(false);
    }
  };

  // Fallback jika pengguna memakai kamera bawaan HP
  const handleFallbackCameraFile = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const rawFile = event.target.files?.[0];
    event.target.value = '';
    if (!rawFile) return;

    setIsCapturing(true);
    setUploadState('idle');
    setUploadFeedback('');
    const capturedAt = new Date();
    const reportLabel = getDefaultReportLabel(mode, capturedAt, jenisKegiatan);

    try {
      const result = await stampFileWithWatermark(rawFile, {
        capturedAt,
        geo,
        reportLabel,
        brandTitle: 'JURNAL IBADAH',
        brandSubtitle: 'MAKN',
      });
      stopCameraStream();
      setCaptured({
        file: result.file,
        previewUrl: result.previewUrl,
        capturedAt,
      });

      if (autoUpload && hasValidUrl) {
        void uploadCapturedPhoto(result.file, capturedAt, quickCatatan);
      }
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Gagal memproses foto dari kamera.'
      );
    } finally {
      setIsCapturing(false);
    }
  };

  const handleRetake = () => {
    setCaptured(null);
    setUploadState('idle');
    setUploadFeedback('');
  };

  const handleAddCapturedToList = () => {
    if (!captured) return;
    onAddToQueue(captured.file);
    setCaptured(null);
    setUploadState('idle');
    setUploadFeedback('');
    onClose();
  };

  const handleCloseModal = () => {
    stopCameraStream();
    setCaptured(null);
    setUploadState('idle');
    setUploadFeedback('');
    onClose();
  };

  if (!isOpen) return null;

  const liveReportLabel = getDefaultReportLabel(mode, now, jenisKegiatan);
  const liveSatelliteUrl =
    geo.status === 'ready' ? getSatelliteTileUrl(geo.lat, geo.lng, 16) : null;
  const isUploading = uploadState === 'compressing' || uploadState === 'sending';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Kamera Timestamp Jurnal Ibadah MAKN"
    >
      {/* Input fallback kamera bawaan HP */}
      <input
        ref={fallbackInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFallbackCameraFile}
        className="sr-only"
      />

      {/* Bar Atas Kamera */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-slate-950/95 px-3 py-2.5 sm:px-4">
        <button
          type="button"
          onClick={handleCloseModal}
          disabled={isUploading}
          aria-label="Tutup kamera"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-sm font-bold tracking-tight text-white">
            Jurnal Ibadah MAKN
          </p>
          <p className="truncate text-[11px] text-slate-400">
            {geo.status === 'ready'
              ? `GPS Aktif • ${geo.cityLine}`
              : geo.status === 'locating'
              ? 'Mencari koordinat GPS...'
              : 'Mode Waktu Perangkat'}
          </p>
        </div>

        <div className="flex items-center gap-1">
          {!captured && (
            <button
              type="button"
              onClick={refreshLocation}
              aria-label="Perbarui lokasi GPS"
              title="Perbarui lokasi GPS"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-white/80 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <MapPin className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {!captured && (
            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) =>
                  prev === 'environment' ? 'user' : 'environment'
                )
              }
              aria-label="Ganti kamera depan atau belakang"
              title="Ganti kamera"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-white/80 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <SwitchCamera className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Area Viewfinder / Pratinjau Foto */}
      <div className="relative flex-1 overflow-hidden bg-black">
        {!captured ? (
          <>
            {/* Live Video */}
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-cover ${
                facingMode === 'user' ? 'scale-x-[-1]' : ''
              }`}
            />

            {isStartingCamera && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/80">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                <p className="text-xs font-medium text-slate-300">
                  Membuka kamera...
                </p>
              </div>
            )}

            {cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center">
                <AlertCircle className="h-8 w-8 text-amber-400" />
                <p className="mt-3 max-w-xs text-sm font-semibold text-white">
                  Kamera Langsung Tidak Tersedia
                </p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
                  {cameraError}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void startCameraStream(facingMode)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/15 cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>Coba Lagi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fallbackInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-600 cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    <span>Kamera Bawaan HP</span>
                  </button>
                </div>
              </div>
            )}

            {/* Live Overlay Timestamp Bergaya GPS Map Camera ("Jurnal Ibadah MAKN") */}
            {!cameraError && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto max-w-lg px-3">
                {/* Badge kanan atas: JURNAL IBADAH MAKN */}
                <div className="mb-1.5 flex justify-end">
                  <div className="inline-flex items-center gap-2 rounded-lg bg-slate-950/75 px-2.5 py-1.5 backdrop-blur-xs border border-white/10">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-700 text-white">
                      <MapPin className="h-4 w-4 text-rose-400 fill-rose-500" />
                    </div>
                    <div className="leading-tight">
                      <p className="text-[11px] font-bold tracking-wide text-white">
                        JURNAL IBADAH
                      </p>
                      <p className="text-[10px] font-semibold tracking-wider text-slate-300">
                        MAKN
                      </p>
                    </div>
                  </div>
                </div>

                {/* Kartu Bawah: Mini Peta Kiri + Info Tanggal/Lokasi Kanan */}
                <div className="grid grid-cols-[96px_1fr] gap-2 sm:grid-cols-[112px_1fr]">
                  {/* Kiri: Mini Peta Satelit + Pin Merah + Lat/Long */}
                  <div className="overflow-hidden rounded-xl border border-white/15 bg-slate-900/90 flex flex-col">
                    <div className="relative h-[72px] sm:h-[82px] w-full overflow-hidden bg-emerald-950">
                      {liveSatelliteUrl && !tilePreviewError ? (
                        <img
                          src={liveSatelliteUrl}
                          alt="Peta lokasi satelit"
                          referrerPolicy="no-referrer"
                          onError={() => setTilePreviewError(true)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          className="h-full w-full"
                          style={{
                            backgroundImage:
                              'linear-gradient(135deg, #364938 0%, #465845 50%, #2b3a2e 100%)',
                          }}
                        />
                      )}
                      {/* Pin Merah di Tengah */}
                      <div className="absolute inset-0 flex items-center justify-center">
                        <MapPin className="h-6 w-6 -mt-1.5 text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)] fill-rose-600" />
                      </div>
                    </div>
                    <div className="bg-slate-950/90 px-1.5 py-1 font-mono text-[9px] leading-tight tabular-nums text-slate-100">
                      <p className="truncate">
                        {geo.status === 'ready'
                          ? `Lat ${geo.lat.toFixed(6)}°`
                          : 'Lat —'}
                      </p>
                      <p className="truncate">
                        {geo.status === 'ready'
                          ? `Long ${geo.lng.toFixed(6)}°`
                          : 'Long —'}
                      </p>
                    </div>
                  </div>

                  {/* Kanan: Tanggal, Jam, Kota (Emas), Alamat, Report */}
                  <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2 backdrop-blur-xs">
                    <div>
                      <p className="text-sm font-bold leading-tight text-white sm:text-base">
                        {formatWatermarkDate(now)}
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-200">
                        {formatWatermarkDayTime(now)} ({formatWatermarkTime24(now)})
                      </p>
                      <p className="mt-1 truncate text-xs font-bold text-amber-400">
                        {geo.status === 'ready'
                          ? geo.cityLine
                          : 'MAK Negeri Ende, Nusa Tenggara Timur'}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-100">
                        {geo.status === 'ready'
                          ? geo.addressLine
                          : 'Lokasi PKL Peserta MAK Negeri Ende, Indonesia'}
                      </p>
                    </div>
                    <p className="mt-1 truncate text-right text-[11px] font-semibold text-white">
                      {liveReportLabel}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          /* Pratinjau Foto Hasil Stamp */
          <div className="relative flex h-full w-full items-center justify-center bg-black">
            <img
              src={captured.previewUrl}
              alt="Hasil foto dengan timestamp Jurnal Ibadah MAKN"
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full object-contain"
            />
          </div>
        )}
      </div>

      {/* Panel Kontrol Bawah */}
      <div className="border-t border-white/10 bg-slate-950 px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-lg space-y-3">
          {!captured ? (
            <>
              {/* Baris Pengaturan Cepat sebelum Jepret */}
              <div className="flex items-center justify-between gap-3">
                <input
                  type="text"
                  value={quickCatatan}
                  onChange={(e) => setQuickCatatan(e.target.value)}
                  maxLength={160}
                  placeholder="Catatan singkat (opsional)..."
                  className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-white/10 px-3 text-xs text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />

                <button
                  type="button"
                  role="switch"
                  aria-checked={autoUpload}
                  onClick={() => setAutoUpload((prev) => !prev)}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    autoUpload
                      ? 'border-emerald-500/50 bg-emerald-700/30 text-emerald-200'
                      : 'border-white/15 bg-white/5 text-slate-300'
                  }`}
                >
                  <span>Auto-Upload</span>
                  <span
                    className={`inline-block h-2.5 w-2.5 rounded-full ${
                      autoUpload ? 'bg-emerald-400' : 'bg-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </div>

              {/* Tombol Shutter */}
              <div className="flex items-center justify-between gap-4 pt-0.5">
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="min-h-[44px] rounded-xl px-3 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  Kamera HP
                </button>

                <button
                  type="button"
                  onClick={handleShutter}
                  disabled={isCapturing || Boolean(cameraError) || isStartingCamera}
                  aria-label="Ambil foto dengan timestamp"
                  className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-white/15 p-1 transition-transform active:scale-95 disabled:opacity-40 cursor-pointer"
                >
                  <span className="flex h-full w-full items-center justify-center rounded-full bg-white text-slate-900">
                    {isCapturing ? (
                      <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
                    ) : null}
                  </span>
                </button>

                <div className="w-[82px] text-right text-[11px] font-medium text-slate-400">
                  {autoUpload ? 'Langsung Docs' : 'Pratinjau'}
                </div>
              </div>
            </>
          ) : (
            /* Panel Aksi Setelah Foto Diambil */
            <div className="space-y-3">
              {/* Status Upload */}
              {uploadState !== 'idle' && (
                <div
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    uploadState === 'success'
                      ? 'border-emerald-500/40 bg-emerald-950/70 text-emerald-100'
                      : uploadState === 'error'
                      ? 'border-red-500/40 bg-red-950/70 text-red-100'
                      : 'border-white/15 bg-white/10 text-slate-100'
                  }`}
                >
                  {isUploading ? (
                    <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-emerald-400" />
                  ) : uploadState === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  )}
                  <span className="leading-relaxed">{uploadFeedback}</span>
                </div>
              )}

              {/* Jika URL Apps Script belum valid */}
              {!hasValidUrl && uploadState !== 'success' && (
                <button
                  type="button"
                  onClick={() => {
                    handleCloseModal();
                    onOpenSettings();
                  }}
                  className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-950/60 px-3 text-xs font-semibold text-amber-200 cursor-pointer"
                >
                  <Settings2 className="h-4 w-4" />
                  <span>Atur URL Google Apps Script Terlebih Dahulu</span>
                </button>
              )}

              {/* Input catatan jika belum terkirim */}
              {uploadState !== 'success' && !isUploading && (
                <input
                  type="text"
                  value={quickCatatan}
                  onChange={(e) => setQuickCatatan(e.target.value)}
                  maxLength={160}
                  placeholder="Tambah catatan singkat (opsional)..."
                  className="w-full min-h-[42px] rounded-xl border border-white/15 bg-white/10 px-3 text-xs text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              )}

              {/* Tombol Aksi */}
              {uploadState === 'success' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleRetake}
                    className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/15 cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="h-4 w-4" />
                    <span>Foto Lagi</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Selesai</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRetake}
                    disabled={isUploading}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Ulangi</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleAddCapturedToList}
                    disabled={isUploading}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <span>Ke Daftar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void uploadCapturedPhoto(
                        captured.file,
                        captured.capturedAt,
                        quickCatatan
                      )
                    }
                    disabled={isUploading || !hasValidUrl}
                    className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {isUploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Mengirim...</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        <span>
                          {uploadState === 'error'
                            ? 'Kirim Ulang ke Docs'
                            : 'Upload ke Docs'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
