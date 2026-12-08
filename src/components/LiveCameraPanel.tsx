import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Grid3x3,
  Loader2,
  MapPin,
  RefreshCw,
  Send,
  SwitchCamera,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  detectWaktuSholatFromDate,
  formatHariTanggalID,
  formatJam,
  formatTanggalISO,
} from '../utils/exifAndTime';
import type { CameraTimeOverride } from '../types/journal';
import {
  DEFAULT_GPS_LOCATION,
  loadCenteredSatelliteMapCanvas,
  requestCurrentGpsPosition,
  reverseGeocodeIndonesia,
  type GpsLocationInfo,
} from '../utils/gpsLocation';
import {
  drawGpsMapWatermark,
  formatGpsDateLine,
  formatGpsDayTimeLine,
  formatLatLine,
  formatLongLine,
} from '../utils/gpsMapWatermark';
import { formatFileSize } from '../utils/imageProcessor';

const REPORT_STORAGE_KEY = 'jurnal_pkl_gps_report_label';
const DEFAULT_REPORT_TEXT = 'Report: Work Progress';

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
  timeOverride?: CameraTimeOverride | null;
  onUpdateTimeOverride?: (override: CameraTimeOverride) => void;
  onResetTimeOverride?: () => void;
  onConfirmModalShots?: (files: File[]) => void;
  onCancelModal?: () => void;
  onSendToSholat?: (files: File[]) => void;
}

type CameraStatus = 'starting' | 'active' | 'error';

interface ZoomCapabilityState {
  supportedHardware: boolean;
  min: number;
  max: number;
  step: number;
}

interface ExtendedTrackCapabilities extends MediaTrackCapabilities {
  zoom?: {
    min: number;
    max: number;
    step?: number;
  };
}

interface ExtendedTrackSettings extends MediaTrackSettings {
  zoom?: number;
}

function loadSavedReportText(): string {
  try {
    const saved = window.localStorage.getItem(REPORT_STORAGE_KEY);
    if (saved !== null) return saved;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_REPORT_TEXT;
}

function saveReportText(text: string): void {
  try {
    window.localStorage.setItem(REPORT_STORAGE_KEY, text);
  } catch {
    // Ignore storage errors
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function buildZoomPresets(min: number, max: number): number[] {
  const candidates = [0.5, 1, 2, 3, 5, 10];
  const presets: number[] = [];

  if (min < 0.85) {
    presets.push(Number(min.toFixed(1)));
  }

  for (const val of candidates) {
    if (val >= min && val <= max) {
      const tooClose = presets.some((p) => Math.abs(p - val) < 0.25);
      if (!tooClose) presets.push(val);
    }
  }

  if (presets.length === 0) {
    presets.push(Number(min.toFixed(1)));
  }

  // Tambahkan nilai maks asli kamera HP jika belum dekat dengan preset terakhir
  const last = presets[presets.length - 1];
  if (max - last >= 1.5 && presets.length < 5) {
    presets.push(Number(max.toFixed(1)));
  }

  return presets.slice(0, 5);
}

function formatZoomLabel(val: number): string {
  return Number.isInteger(val) ? `${val}x` : `${val.toFixed(1)}x`;
}

export function LiveCameraPanel({
  mode,
  timeOverride = null,
  onUpdateTimeOverride,
  onResetTimeOverride,
  onConfirmModalShots,
  onCancelModal,
  onSendToSholat,
}: LiveCameraPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const satelliteCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pinchStateRef = useRef<{
    initialDistance: number;
    initialZoom: number;
  } | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment'
  );
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(false);
  const [stampEnabled, setStampEnabled] = useState(true);
  const [isFlashing, setIsFlashing] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [now, setNow] = useState(() => new Date());

  // State Zoom Kamera (Hardware kamera HP + fallback digital)
  const [zoomCaps, setZoomCaps] = useState<ZoomCapabilityState>({
    supportedHardware: false,
    min: 1,
    max: 5,
    step: 0.1,
  });
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  // State GPS, Peta Satelit, dan Label Report
  const [location, setLocation] =
    useState<GpsLocationInfo>(DEFAULT_GPS_LOCATION);
  const [isLocating, setIsLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [satellitePreviewUrl, setSatellitePreviewUrl] = useState<string | null>(
    null
  );
  const [reportText, setReportText] = useState<string>(() =>
    loadSavedReportText()
  );
  const [showGpsEditor, setShowGpsEditor] = useState(false);

  // Jam live setiap detik untuk preview viewfinder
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

  // Muat peta satelit setiap kali koordinat lat/lng berubah
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const tileCanvas = await loadCenteredSatelliteMapCanvas(
        location.lat,
        location.lng,
        17
      );
      if (cancelled) return;
      satelliteCanvasRef.current = tileCanvas;
      if (tileCanvas) {
        try {
          setSatellitePreviewUrl(tileCanvas.toDataURL('image/jpeg', 0.85));
        } catch {
          setSatellitePreviewUrl(null);
        }
      } else {
        setSatellitePreviewUrl(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [location.lat, location.lng]);

  const fetchLiveGps = useCallback(async () => {
    setIsLocating(true);
    setGpsError(null);

    try {
      const coords = await requestCurrentGpsPosition();
      const geo = await reverseGeocodeIndonesia(coords.lat, coords.lng);

      setLocation({
        lat: coords.lat,
        lng: coords.lng,
        regionLine: geo.regionLine,
        addressLine: geo.addressLine,
        accuracyMeters: Math.round(coords.accuracy),
        source: 'gps',
      });
    } catch (err) {
      setGpsError(
        err instanceof Error
          ? err.message
          : 'Gagal mendapatkan lokasi GPS perangkat.'
      );
    } finally {
      setIsLocating(false);
    }
  }, []);

  useEffect(() => {
    void fetchLiveGps();
  }, [fetchLiveGps]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const applyCameraZoom = useCallback(
    async (targetZoom: number, capsOverride?: ZoomCapabilityState) => {
      const activeCaps = capsOverride ?? zoomCaps;
      const clamped = Number(
        clamp(targetZoom, activeCaps.min, activeCaps.max).toFixed(2)
      );
      setZoomLevel(clamped);

      if (activeCaps.supportedHardware && streamRef.current) {
        const videoTrack = streamRef.current.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.applyConstraints === 'function') {
          try {
            await videoTrack.applyConstraints({
              advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
            });
          } catch {
            // Jika driver menolak nilai tertentu, abaikan tanpa memutus stream
          }
        }
      }
    },
    [zoomCaps]
  );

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
              zoom: true,
            } as MediaTrackConstraints,
            audio: false,
          });
        } catch {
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
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          }
        }

        streamRef.current = stream;

        // Deteksi kapabilitas zoom asli kamera perangkat HP
        const videoTrack = stream.getVideoTracks()[0];
        let detectedCaps: ZoomCapabilityState = {
          supportedHardware: false,
          min: 1,
          max: 5,
          step: 0.1,
        };
        let initialZoom = 1;

        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const rawCaps =
            videoTrack.getCapabilities() as ExtendedTrackCapabilities;
          if (
            rawCaps.zoom &&
            typeof rawCaps.zoom.min === 'number' &&
            typeof rawCaps.zoom.max === 'number' &&
            rawCaps.zoom.max > rawCaps.zoom.min
          ) {
            detectedCaps = {
              supportedHardware: true,
              min: rawCaps.zoom.min,
              max: rawCaps.zoom.max,
              step:
                rawCaps.zoom.step && rawCaps.zoom.step > 0
                  ? rawCaps.zoom.step
                  : 0.1,
            };

            const settings =
              typeof videoTrack.getSettings === 'function'
                ? (videoTrack.getSettings() as ExtendedTrackSettings)
                : {};
            if (typeof settings.zoom === 'number') {
              initialZoom = clamp(
                settings.zoom,
                detectedCaps.min,
                detectedCaps.max
              );
            } else {
              initialZoom = clamp(1, detectedCaps.min, detectedCaps.max);
            }
          }
        }

        setZoomCaps(detectedCaps);
        setZoomLevel(Number(initialZoom.toFixed(2)));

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
    void startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [facingMode, startCamera, stopStream]);

  // Gestur Pinch-to-Zoom 2 jari di layar kamera
  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length === 2 && cameraStatus === 'active') {
      const dx = event.touches[0].clientX - event.touches[1].clientX;
      const dy = event.touches[0].clientY - event.touches[1].clientY;
      pinchStateRef.current = {
        initialDistance: Math.hypot(dx, dy) || 1,
        initialZoom: zoomLevel,
      };
    }
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (
      event.touches.length === 2 &&
      pinchStateRef.current &&
      cameraStatus === 'active'
    ) {
      const dx = event.touches[0].clientX - event.touches[1].clientX;
      const dy = event.touches[0].clientY - event.touches[1].clientY;
      const currentDistance = Math.hypot(dx, dy);
      const ratio = currentDistance / pinchStateRef.current.initialDistance;
      const nextZoom = pinchStateRef.current.initialZoom * ratio;
      void applyCameraZoom(nextZoom);
    }
  };

  const handleTouchEnd = () => {
    pinchStateRef.current = null;
  };

  const handleSwitchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleReportChange = (value: string) => {
    setReportText(value);
    saveReportText(value);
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

      ctx.save();
      if (facingMode === 'user') {
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
      }

      // Jika zoom menggunakan fallback digital, potong area tengah sesuai rasio zoom
      if (!zoomCaps.supportedHardware && zoomLevel > 1) {
        const cropW = width / zoomLevel;
        const cropH = height / zoomLevel;
        const cropX = (width - cropW) / 2;
        const cropY = (height - cropH) / 2;
        ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, width, height);
      } else {
        ctx.drawImage(video, 0, 0, width, height);
      }
      ctx.restore();

      const capturedAt = timeOverride
        ? new Date(timeOverride.date.getTime())
        : new Date();
      const tanggalISO = formatTanggalISO(capturedAt);
      const jam = formatJam(capturedAt);
      const waktuSholat = timeOverride
        ? timeOverride.waktuSholat
        : detectWaktuSholatFromDate(capturedAt);

      if (stampEnabled) {
        drawGpsMapWatermark({
          ctx,
          width,
          height,
          date: capturedAt,
          location,
          reportText,
          satelliteCanvas: satelliteCanvasRef.current,
        });
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );

      if (blob) {
        const filename = `GPS_PKL_${tanggalISO}_${jam.replace(
          ':',
          ''
        )}_${waktuSholat}.jpg`;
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

  const handleNativeCameraFallback = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const rawFile = event.target.files?.[0];
    event.target.value = '';
    if (!rawFile || !rawFile.type.startsWith('image/')) return;

    const capturedAt = timeOverride
      ? new Date(timeOverride.date.getTime())
      : rawFile.lastModified
        ? new Date(rawFile.lastModified)
        : new Date();

    if (!stampEnabled) {
      addShotFromFile(rawFile, capturedAt);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      addShotFromFile(rawFile, capturedAt);
      return;
    }

    const tempUrl = URL.createObjectURL(rawFile);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal memuat gambar'));
        el.src = tempUrl;
      });

      const maxDim = 1800;
      const scale = Math.min(
        1,
        maxDim / Math.max(img.naturalWidth, img.naturalHeight)
      );
      const width = Math.round(img.naturalWidth * scale);
      const height = Math.round(img.naturalHeight * scale);

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        addShotFromFile(rawFile, capturedAt);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      drawGpsMapWatermark({
        ctx,
        width,
        height,
        date: capturedAt,
        location,
        reportText,
        satelliteCanvas: satelliteCanvasRef.current,
      });

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );

      if (blob) {
        const tanggalISO = formatTanggalISO(capturedAt);
        const jam = formatJam(capturedAt);
        const waktuSholat = detectWaktuSholatFromDate(capturedAt);
        const stampedFile = new File(
          [blob],
          `GPS_PKL_${tanggalISO}_${jam.replace(':', '')}_${waktuSholat}.jpg`,
          { type: 'image/jpeg', lastModified: capturedAt.getTime() }
        );
        addShotFromFile(stampedFile, capturedAt);
      } else {
        addShotFromFile(rawFile, capturedAt);
      }
    } catch {
      addShotFromFile(rawFile, capturedAt);
    } finally {
      URL.revokeObjectURL(tempUrl);
    }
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
    const files = [...shots].reverse().map((s) => s.file);
    onConfirmModalShots(files);
  };

  const handleSendShotsToSholat = () => {
    if (!onSendToSholat || shots.length === 0) return;
    const files = [...shots].reverse().map((s) => s.file);
    handleClearShots();
    onSendToSholat(files);
  };

  const effectiveDate = timeOverride ? timeOverride.date : now;
  const liveDateLine = formatGpsDateLine(effectiveDate);
  const liveDayTimeLine = formatGpsDayTimeLine(effectiveDate);
  const zoomPresets = buildZoomPresets(zoomCaps.min, zoomCaps.max);

  const handleAdjustOverrideTime = (newJam: string) => {
    if (!timeOverride || !onUpdateTimeOverride || !newJam) return;
    const [hh, mm] = newJam.split(':').map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return;
    const updatedDate = new Date(timeOverride.date.getTime());
    updatedDate.setHours(hh, mm, 0, 0);
    onUpdateTimeOverride({
      date: updatedDate,
      hariTanggal: formatHariTanggalID(updatedDate),
      tanggalISO: formatTanggalISO(updatedDate),
      jam: formatJam(updatedDate),
      waktuSholat: detectWaktuSholatFromDate(updatedDate),
    });
  };

  // Transform video preview (mirror jika kamera depan + scale jika zoom digital)
  const digitalScale = !zoomCaps.supportedHardware ? zoomLevel : 1;
  const videoTransform =
    facingMode === 'user'
      ? `scaleX(-1) scale(${digitalScale})`
      : `scale(${digitalScale})`;

  return (
    <div className="space-y-3.5">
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

      {/* Banner Tanggal & Waktu Foto Custom (dari Pengingat Docs) + Tombol Refresh */}
      {timeOverride && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 dark:border-emerald-800/70 dark:bg-emerald-950/50">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-400">
              Mode Waktu Foto Pengingat
            </p>
            <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
              {timeOverride.hariTanggal} ·{' '}
              <span className="font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                {timeOverride.jam}
              </span>{' '}
              ({timeOverride.waktuSholat})
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {onUpdateTimeOverride && (
              <input
                type="time"
                aria-label="Ubah jam foto pengingat"
                value={timeOverride.jam}
                onChange={(e) => handleAdjustOverrideTime(e.target.value)}
                className="min-h-[36px] rounded-lg border border-emerald-300 bg-white px-2 font-mono text-xs font-semibold tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-emerald-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-emerald-500"
              />
            )}
            {onResetTimeOverride && (
              <button
                type="button"
                onClick={onResetTimeOverride}
                title="Kembali ke tanggal & jam sekarang"
                aria-label="Kembali ke waktu sekarang"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Viewfinder Kamera dengan Pinch-to-Zoom & Live Preview GPS MAP CAMERA */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative aspect-[3/4] w-full touch-none overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 dark:border-slate-800"
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{ transform: videoTransform }}
          className={`h-full w-full object-cover transition-transform duration-100 ${
            cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'
          }`}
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

        {/* Indikator Zoom & Tombol Refresh Waktu di sudut atas viewfinder */}
        {cameraStatus === 'active' && (
          <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
            <span className="pointer-events-none rounded-lg bg-slate-950/60 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-white backdrop-blur-[2px]">
              {formatZoomLabel(zoomLevel)}
            </span>
            {timeOverride && onResetTimeOverride && (
              <button
                type="button"
                onClick={onResetTimeOverride}
                title="Kembalikan ke waktu sekarang"
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-[2px] transition-colors hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  {timeOverride.jam} · {timeOverride.waktuSholat}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Efek kilat shutter singkat */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-white transition-opacity duration-150 ${
            isFlashing ? 'opacity-80' : 'opacity-0'
          }`}
        />

        {/* LIVE PREVIEW STAMP GPS MAP CAMERA */}
        {cameraStatus === 'active' && stampEnabled && (
          <div className="pointer-events-none absolute inset-x-2 bottom-2.5 space-y-1.5 sm:inset-x-3 sm:bottom-3">
            {/* Badge Kanan Atas: GPS MAP CAMERA */}
            <div className="flex justify-end">
              <div className="inline-flex items-center gap-1.5 rounded-md bg-slate-950/60 px-2 py-1 backdrop-blur-[2px]">
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5 shrink-0 rounded-[3px]"
                  aria-hidden="true"
                >
                  <rect width="24" height="24" rx="4" fill="#38bdf8" />
                  <path d="M0 9 L13 4 L24 13 L24 24 L0 24 Z" fill="#86efac" />
                  <path
                    d="M-2 21 L26 5"
                    stroke="#fde047"
                    strokeWidth="3.2"
                    fill="none"
                  />
                  <path
                    d="M12.5 5.5 C9.8 5.5 7.8 7.5 7.8 10.1 C7.8 13.5 12.5 19.2 12.5 19.2 C12.5 19.2 17.2 13.5 17.2 10.1 C17.2 7.5 15.2 5.5 12.5 5.5 Z"
                    fill="#f59e0b"
                  />
                  <circle cx="12.5" cy="10.1" r="2" fill="#ffffff" />
                </svg>
                <div className="leading-none text-white">
                  <p className="text-[10px] font-bold tracking-wide">GPS MAP</p>
                  <p className="mt-0.5 text-[8.5px] font-medium tracking-wider text-white/90">
                    CAMERA
                  </p>
                </div>
              </div>
            </div>

            {/* Baris Bawah: Peta Satelit Kiri + Kartu Info Kanan */}
            <div className="grid grid-cols-[29%_1fr] items-stretch gap-1.5 sm:gap-2">
              <div className="relative flex flex-col justify-between overflow-hidden rounded-lg bg-[#384a39]">
                {satellitePreviewUrl ? (
                  <img
                    src={satellitePreviewUrl}
                    alt="Pratinjau peta satelit GPS"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-br from-[#364a38] via-[#4c5942] to-[#2f3c33]"
                  />
                )}

                <div className="relative flex flex-1 items-center justify-center py-3">
                  <svg
                    viewBox="0 0 36 48"
                    className="h-8 w-6 drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)] sm:h-9 sm:w-7"
                    aria-hidden="true"
                  >
                    <path
                      d="M18 2 C9.2 2 2 9.2 2 18 C2 29.8 18 46 18 46 C18 46 34 29.8 34 18 C34 9.2 26.8 2 18 2 Z"
                      fill="#dc2626"
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="9.2"
                      fill="#0f172a"
                      stroke="rgba(255,255,255,0.75)"
                      strokeWidth="1.5"
                    />
                    <circle cx="18" cy="18" r="4" fill="#dc2626" />
                  </svg>
                </div>

                <div className="relative bg-black/78 px-1.5 py-1 text-[9px] font-medium leading-tight tabular-nums text-white sm:px-2 sm:text-[10px]">
                  <p className="truncate">{formatLatLine(location.lat)}</p>
                  <p className="truncate">{formatLongLine(location.lng)}</p>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-lg bg-[#0c0f14]/75 px-2.5 py-2 text-white backdrop-blur-[2px] sm:px-3 sm:py-2.5">
                <div>
                  <p className="text-xs font-semibold leading-tight tabular-nums sm:text-sm">
                    {liveDateLine}
                  </p>
                  <p className="mt-0.5 text-[10px] font-medium text-white/90 tabular-nums sm:text-[11px]">
                    {liveDayTimeLine}
                  </p>

                  <p className="mt-1.5 truncate text-[11px] font-bold leading-snug text-yellow-400 sm:text-xs">
                    {location.regionLine}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[10px] font-medium leading-snug text-white sm:text-[11px]">
                    {location.addressLine}
                  </p>
                </div>

                {reportText.trim() && (
                  <p className="mt-1.5 truncate text-right text-[10px] font-medium text-white sm:text-[11px]">
                    {reportText.trim()}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Status Memuat Kamera */}
        {cameraStatus === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950 px-6 text-center text-white">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
            <p className="text-sm font-medium">Menyiapkan kamera...</p>
            <p className="text-xs text-slate-400">
              Izinkan akses kamera &amp; lokasi jika browser meminta konfirmasi.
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
              <p className="text-sm font-semibold">
                Kamera Langsung Belum Aktif
              </p>
              <p className="text-xs leading-relaxed text-slate-300">
                {cameraError}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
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
      </div>

      {/* Kontrol Zoom Kamera (Mengikuti rentang zoom kamera HP + cubit layar) */}
      {cameraStatus === 'active' && (
        <div className="space-y-2.5 rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-slate-800/70">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {zoomPresets.map((preset) => {
                const isSelected = Math.abs(zoomLevel - preset) < 0.12;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => void applyCameraZoom(preset)}
                    className={`min-h-[34px] min-w-[42px] rounded-lg px-2 font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-emerald-700 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700 dark:hover:border-slate-600'
                    }`}
                  >
                    {formatZoomLabel(preset)}
                  </button>
                );
              })}
            </div>
            <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {zoomCaps.supportedHardware
                ? `Lensa ${formatZoomLabel(zoomCaps.min)}–${formatZoomLabel(
                    zoomCaps.max
                  )}`
                : `Digital ${formatZoomLabel(zoomCaps.min)}–${formatZoomLabel(
                    zoomCaps.max
                  )}`}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                void applyCameraZoom(zoomLevel - Math.max(0.2, zoomCaps.step * 2))
              }
              aria-label="Perkecil zoom"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ZoomOut className="h-4 w-4" aria-hidden="true" />
            </button>
            <input
              type="range"
              aria-label="Pengatur zoom kamera"
              min={zoomCaps.min}
              max={zoomCaps.max}
              step={zoomCaps.step}
              value={zoomLevel}
              onChange={(e) => void applyCameraZoom(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-emerald-700 dark:bg-slate-700 dark:accent-emerald-500"
            />
            <button
              type="button"
              onClick={() =>
                void applyCameraZoom(zoomLevel + Math.max(0.2, zoomCaps.step * 2))
              }
              aria-label="Perbesar zoom"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Bar Kontrol Shutter & Mode */}
      <div className="flex items-center justify-between gap-2 px-1">
        <button
          type="button"
          onClick={handleSwitchCamera}
          disabled={cameraStatus !== 'active'}
          className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          <SwitchCamera className="h-5 w-5" aria-hidden="true" />
          <span>{facingMode === 'environment' ? 'Depan' : 'Belakang'}</span>
        </button>

        {/* Tombol Shutter Utama */}
        <button
          type="button"
          onClick={() => void handleCapture()}
          disabled={cameraStatus !== 'active' || isCapturing}
          aria-label="Ambil foto"
          className="group flex h-16 w-16 items-center justify-center rounded-full border-[3px] border-emerald-700 bg-white p-1.5 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-40 dark:border-emerald-500 dark:bg-slate-900 dark:focus-visible:ring-offset-slate-900 cursor-pointer"
        >
          <span className="h-full w-full rounded-full bg-emerald-700 transition-colors group-hover:bg-emerald-800 dark:bg-emerald-500 dark:group-hover:bg-emerald-400" />
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setStampEnabled((prev) => !prev)}
            aria-pressed={stampEnabled}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              stampEnabled
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            <span>GPS Cap</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((prev) => !prev)}
            aria-pressed={showGrid}
            aria-label="Tampilkan garis grid kamera"
            className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showGrid
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            <Grid3x3 className="h-4 w-4" aria-hidden="true" />
            <span>Grid</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Status GPS + Pengaturan Label Report & Lokasi */}
      <div className="border-t border-slate-200 pt-3.5 space-y-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {isLocating ? 'Mencari koordinat GPS...' : location.regionLine}
            </p>
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatLatLine(location.lat)} · {formatLongLine(location.lng)}
              {location.source === 'gps' && location.accuracyMeters
                ? ` · ±${location.accuracyMeters}m`
                : location.source === 'default'
                  ? ' · Default'
                  : ' · Manual'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void fetchLiveGps()}
              disabled={isLocating}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
            >
              {isLocating ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Perbarui GPS</span>
            </button>

            <button
              type="button"
              onClick={() => setShowGpsEditor((prev) => !prev)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
            >
              <span>Edit Cap</span>
              {showGpsEditor ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {gpsError && (
          <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
            {gpsError}
          </p>
        )}

        {showGpsEditor && (
          <div className="space-y-3 rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/70">
            <div className="space-y-1">
              <label
                htmlFor="gps-report-text"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Teks Pojok Kanan Bawah (Report)
              </label>
              <input
                id="gps-report-text"
                type="text"
                value={reportText}
                onChange={(e) => handleReportChange(e.target.value)}
                maxLength={60}
                placeholder="Report: Work Progress"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="gps-region-line"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Kabupaten / Kota &amp; Provinsi (Teks Kuning)
              </label>
              <input
                id="gps-region-line"
                type="text"
                value={location.regionLine}
                onChange={(e) =>
                  setLocation((prev) => ({
                    ...prev,
                    regionLine: e.target.value,
                    source: 'manual',
                  }))
                }
                className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="gps-address-line"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Alamat Lengkap (Teks Putih)
              </label>
              <input
                id="gps-address-line"
                type="text"
                value={location.addressLine}
                onChange={(e) =>
                  setLocation((prev) => ({
                    ...prev,
                    addressLine: e.target.value,
                    source: 'manual',
                  }))
                }
                className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="gps-lat-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Latitude
                </label>
                <input
                  id="gps-lat-input"
                  type="number"
                  step="0.000001"
                  value={location.lat}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (!Number.isNaN(num)) {
                      setLocation((prev) => ({
                        ...prev,
                        lat: num,
                        source: 'manual',
                      }));
                    }
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="gps-lng-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Longitude
                </label>
                <input
                  id="gps-lng-input"
                  type="number"
                  step="0.000001"
                  value={location.lng}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (!Number.isNaN(num)) {
                      setLocation((prev) => ({
                        ...prev,
                        lng: num,
                        source: 'manual',
                      }));
                    }
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-emerald-500"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Daftar Hasil Jepretan */}
      {shots.length > 0 && (
        <div className="border-t border-slate-200 pt-4 space-y-3.5 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Hasil Jepretan
              </h3>
              <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {shots.length} foto tersimpan sementara
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearShots}
              className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-red-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400 cursor-pointer whitespace-nowrap"
            >
              Hapus Semua
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {shots.map((shot, idx) => (
              <div key={shot.id} className="space-y-1">
                <div className="relative aspect-[3/4] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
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
                <p className="truncate text-center font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {shot.jam} · {formatFileSize(shot.file.size)}
                </p>
              </div>
            ))}
          </div>

          {mode === 'modal' ? (
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onCancelModal}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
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
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Unduh ({shots.length})</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Opsi Kamera Bawaan HP di bagian bawah saat kamera aktif */}
      {cameraStatus === 'active' && (
        <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>Cubit layar untuk zoom · Cap GPS otomatis</span>
          <button
            type="button"
            onClick={() => nativeCameraInputRef.current?.click()}
            className="font-semibold text-slate-700 underline-offset-4 hover:text-emerald-700 hover:underline dark:text-slate-300 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
          >
            Kamera Bawaan HP
          </button>
        </div>
      )}
    </div>
  );
}
