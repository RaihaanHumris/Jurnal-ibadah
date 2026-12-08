import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Clock,
  Download,
  Grid3x3,
  Loader2,
  RefreshCw,
  Send,
  SwitchCamera,
  Trash2,
} from 'lucide-react';
import {
  detectWaktuSholatFromDate,
  formatHariTanggalID,
  formatJam,
  formatTanggalISO,
} from '../utils/exifAndTime';
import { formatFileSize } from '../utils/imageProcessor';

export interface CapturedShot {
  id: string;
  file: File;
  previewUrl: string;
  capturedAt: Date;
  jam: string;
  waktuSholat: string;
}

interface LiveCameraPanelProps {
  mode: 'standalone' | 'modal';
  onConfirmModalShots?: (files: File[]) => void;
  onCancelModal?: () => void;
  onSendToSholat?: (files: File[]) => void;
}

type CameraStatus = 'starting' | 'active' | 'error';

export function LiveCameraPanel({
  mode,
  onConfirmModalShots,
  onCancelModal,
  onSendToSholat,
}: LiveCameraPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment'
  );
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(false);
  const [stampTimestamp, setStampTimestamp] = useState(true);
  const [isFlashing, setIsFlashing] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [now, setNow] = useState(() => new Date());

  // Jam live untuk tampilan viewfinder
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Bersihkan seluruh preview URL saat unmount
  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: 'environment' | 'user') => {
      stopStream();
      setCameraStatus('starting');
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('error');
        setCameraError(
          'Browser ini belum mendukung akses kamera langsung. Gunakan tombol Kamera Bawaan Perangkat di bawah.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: requestedFacing },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          // Fallback ke kamera apa saja jika facingMode ideal tidak tersedia (misal webcam laptop)
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraStatus('active');
      } catch (err) {
        setCameraStatus('error');
        if (err instanceof DOMException) {
          if (
            err.name === 'NotAllowedError' ||
            err.name === 'PermissionDeniedError'
          ) {
            setCameraError(
              'Izin kamera ditolak. Izinkan akses kamera di pengaturan browser, lalu tekan Coba Lagi.'
            );
          } else if (
            err.name === 'NotFoundError' ||
            err.name === 'DevicesNotFoundError'
          ) {
            setCameraError(
              'Perangkat kamera tidak ditemukan. Anda tetap bisa memakai Kamera Bawaan Perangkat.'
            );
          } else if (err.name === 'NotReadableError') {
            setCameraError(
              'Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi tersebut lalu tekan Coba Lagi.'
            );
          } else {
            setCameraError(
              `Gagal mengakses kamera (${err.name}). Gunakan tombol Kamera Bawaan Perangkat sebagai alternatif.`
            );
          }
        } else {
          setCameraError(
            'Tidak dapat membuka kamera langsung. Gunakan tombol Kamera Bawaan Perangkat di bawah.'
          );
        }
      }
    },
    [stopStream]
  );

  useEffect(() => {
    startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [facingMode, startCamera, stopStream]);

  const handleSwitchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const addShotFromFile = (file: File, capturedAt: Date) => {
    const previewUrl = URL.createObjectURL(file);
    previewUrlsRef.current.add(previewUrl);
    const shot: CapturedShot = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl,
      capturedAt,
      jam: formatJam(capturedAt),
      waktuSholat: detectWaktuSholatFromDate(capturedAt),
    };
    setShots((prev) => [shot, ...prev]);
  };

  const handleCapture = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || cameraStatus !== 'active' || isCapturing) return;

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) return;

    setIsCapturing(true);
    setIsFlashing(true);
    window.setTimeout(() => setIsFlashing(false), 140);

    try {
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Mirror horizontal hanya untuk kamera depan agar natural
      ctx.save();
      if (facingMode === 'user') {
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, width, height);
      ctx.restore();

      const capturedAt = new Date();
      const hariTanggal = formatHariTanggalID(capturedAt);
      const tanggalISO = formatTanggalISO(capturedAt);
      const jam = formatJam(capturedAt);
      const waktuSholat = detectWaktuSholatFromDate(capturedAt);

      // Opsional cap waktu rapi di pojok kiri bawah foto
      if (stampTimestamp) {
        const barHeight = Math.max(54, Math.round(height * 0.085));
        const gradient = ctx.createLinearGradient(
          0,
          height - barHeight * 1.4,
          0,
          height
        );
        gradient.addColorStop(0, 'rgba(15, 23, 42, 0)');
        gradient.addColorStop(1, 'rgba(15, 23, 42, 0.78)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, height - barHeight * 1.4, width, barHeight * 1.4);

        const padX = Math.max(18, Math.round(width * 0.025));
        const padBottom = Math.max(16, Math.round(height * 0.024));
        const primaryFontSize = Math.max(18, Math.round(width * 0.026));
        const subFontSize = Math.max(13, Math.round(width * 0.017));

        ctx.fillStyle = '#FFFFFF';
        ctx.textBaseline = 'bottom';
        ctx.font = `600 ${primaryFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.fillText(
          `${jam} · ${waktuSholat} · ${hariTanggal}`,
          padX,
          height - padBottom - subFontSize - 6
        );

        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.font = `500 ${subFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.fillText('PKL MAK Negeri Ende', padX, height - padBottom);
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );

      if (blob) {
        const filename = `PKL_${tanggalISO}_${jam.replace(':', '')}_${waktuSholat}.jpg`;
        const file = new File([blob], filename, {
          type: 'image/jpeg',
          lastModified: capturedAt.getTime(),
        });
        addShotFromFile(file, capturedAt);
      }
    } finally {
      setIsCapturing(false);
    }
  };

  const handleNativeCameraFallback = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      const capturedAt = file.lastModified
        ? new Date(file.lastModified)
        : new Date();
      addShotFromFile(file, capturedAt);
    }
    event.target.value = '';
  };

  const handleRemoveShot = (id: string) => {
    setShots((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((s) => s.id !== id);
    });
  };

  const handleClearShots = () => {
    setShots((prev) => {
      prev.forEach((s) => {
        URL.revokeObjectURL(s.previewUrl);
        previewUrlsRef.current.delete(s.previewUrl);
      });
      return [];
    });
  };

  const handleDownloadShot = (shot: CapturedShot) => {
    const link = document.createElement('a');
    link.href = shot.previewUrl;
    link.download = shot.file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadAll = () => {
    shots.forEach((shot, index) => {
      window.setTimeout(() => handleDownloadShot(shot), index * 180);
    });
  };

  const handleUseInModal = () => {
    if (!onConfirmModalShots || shots.length === 0) return;
    // Urutkan kronologis dari foto pertama ke terakhir
    const files = [...shots].reverse().map((s) => s.file);
    onConfirmModalShots(files);
  };

  const handleSendShotsToSholat = () => {
    if (!onSendToSholat || shots.length === 0) return;
    const files = [...shots].reverse().map((s) => s.file);
    handleClearShots();
    onSendToSholat(files);
  };

  const liveHariTanggal = formatHariTanggalID(now);
  const liveClock = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  const liveSholat = detectWaktuSholatFromDate(now);

  return (
    <div className="space-y-4">
      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleNativeCameraFallback}
        className="sr-only"
        aria-label="Kamera bawaan perangkat"
      />

      {/* Viewfinder Kamera */}
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 sm:aspect-[4/3]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover ${
            facingMode === 'user' ? '-scale-x-100' : ''
          } ${cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'}`}
        />

        {/* Grid bantu komposisi 3x3 */}
        {showGrid && cameraStatus === 'active' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
          >
            <div className="border-r border-b border-white/25" />
            <div className="border-r border-b border-white/25" />
            <div className="border-b border-white/25" />
            <div className="border-r border-b border-white/25" />
            <div className="border-r border-b border-white/25" />
            <div className="border-b border-white/25" />
            <div className="border-r border-white/25" />
            <div className="border-r border-white/25" />
            <div />
          </div>
        )}

        {/* Efek kilat shutter singkat */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-white transition-opacity duration-150 ${
            isFlashing ? 'opacity-80' : 'opacity-0'
          }`}
        />

        {/* Info waktu live di bagian atas viewfinder */}
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-slate-950/75 via-slate-950/35 to-transparent px-4 pb-8 pt-3.5 text-white">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-xs font-medium text-white/90">
              {liveHariTanggal}
            </p>
            <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-white">
              {liveClock} · {liveSholat}
            </span>
          </div>
        </div>

        {/* Status Memuat Kamera */}
        {cameraStatus === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950 px-6 text-center text-white">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
            <p className="text-sm font-medium">Menyiapkan kamera...</p>
            <p className="text-xs text-slate-400">
              Izinkan akses kamera jika browser meminta konfirmasi.
            </p>
          </div>
        )}

        {/* Status Gagal Akses Kamera */}
        {cameraStatus === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-slate-950 px-6 text-center text-white">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-amber-300">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="max-w-sm space-y-1">
              <p className="text-sm font-semibold">Kamera Langsung Belum Aktif</p>
              <p className="text-xs leading-relaxed text-slate-300">
                {cameraError}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => startCamera(facingMode)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kamera Bawaan HP</span>
              </button>
            </div>
          </div>
        )}

        {/* Indikator Cap Waktu di bawah viewfinder */}
        {cameraStatus === 'active' && stampTimestamp && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/70 to-transparent px-4 pb-3 pt-6">
            <p className="text-[11px] font-medium text-white/85">
              Cap waktu aktif · PKL MAK Negeri Ende
            </p>
          </div>
        )}
      </div>

      {/* Bar Kontrol Kamera */}
      <div className="flex items-center justify-between gap-2 px-1">
        <button
          type="button"
          onClick={handleSwitchCamera}
          disabled={cameraStatus !== 'active'}
          className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
        >
          <SwitchCamera className="h-5 w-5" aria-hidden="true" />
          <span>{facingMode === 'environment' ? 'Depan' : 'Belakang'}</span>
        </button>

        {/* Tombol Shutter Utama */}
        <button
          type="button"
          onClick={handleCapture}
          disabled={cameraStatus !== 'active' || isCapturing}
          aria-label="Ambil foto"
          className="group flex h-16 w-16 items-center justify-center rounded-full border-[3px] border-emerald-700 bg-white p-1.5 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-40 cursor-pointer"
        >
          <span className="h-full w-full rounded-full bg-emerald-700 transition-colors group-hover:bg-emerald-800" />
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setStampTimestamp((prev) => !prev)}
            aria-pressed={stampTimestamp}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              stampTimestamp
                ? 'bg-emerald-50 text-emerald-800'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span>Cap Waktu</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((prev) => !prev)}
            aria-pressed={showGrid}
            aria-label="Tampilkan garis grid kamera"
            className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showGrid
                ? 'bg-emerald-50 text-emerald-800'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Grid3x3 className="h-4 w-4" aria-hidden="true" />
            <span>Grid</span>
          </button>
        </div>
      </div>

      {/* Daftar Hasil Jepretan */}
      {shots.length > 0 && (
        <div className="border-t border-slate-200 pt-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Hasil Jepretan
              </h3>
              <p className="text-xs font-mono tabular-nums text-slate-500">
                {shots.length} foto tersimpan sementara
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearShots}
              className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-red-700 cursor-pointer whitespace-nowrap"
            >
              Hapus Semua
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {shots.map((shot, idx) => (
              <div key={shot.id} className="space-y-1">
                <div className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  <img
                    src={shot.previewUrl}
                    alt={`Hasil kamera ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute right-1 top-1 flex items-center gap-1">
                    {mode === 'standalone' && (
                      <button
                        type="button"
                        onClick={() => handleDownloadShot(shot)}
                        aria-label={`Unduh foto ${idx + 1}`}
                        title="Unduh foto"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/70 text-white transition-colors hover:bg-emerald-700 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveShot(shot.id)}
                      aria-label={`Hapus foto ${idx + 1}`}
                      title="Hapus foto"
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/70 text-white transition-colors hover:bg-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <p className="truncate text-center font-mono text-[11px] tabular-nums text-slate-500">
                  {shot.jam} · {formatFileSize(shot.file.size)}
                </p>
              </div>
            ))}
          </div>

          {/* Aksi Setelah Memotret */}
          {mode === 'modal' ? (
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onCancelModal}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleUseInModal}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 cursor-pointer whitespace-nowrap sm:flex-none"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Gunakan {shots.length} Foto</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
              <button
                type="button"
                onClick={handleSendShotsToSholat}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>Masukkan ke Jurnal Sholat ({shots.length})</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadAll}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Unduh ({shots.length})</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Opsi Kamera Bawaan HP di bagian bawah saat kamera aktif (fallback cepat) */}
      {cameraStatus === 'active' && (
        <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-500">
          <span>Bisa jepret berkali-kali tanpa batas</span>
          <button
            type="button"
            onClick={() => nativeCameraInputRef.current?.click()}
            className="font-semibold text-slate-700 underline-offset-4 hover:text-emerald-700 hover:underline cursor-pointer whitespace-nowrap"
          >
            Pakai Kamera Bawaan HP
          </button>
        </div>
      )}
    </div>
  );
}
