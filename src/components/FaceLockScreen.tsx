import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Loader2,
  Moon,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  averageFaceVectors,
  checkPlatformBiometricAvailable,
  cosineSimilarity,
  detectNativeHumanFace,
  extractFaceSample,
  hashPin,
  registerPlatformBiometric,
  verifyPlatformBiometric,
  type FaceAuthConfig,
} from '../utils/faceAuth';

interface FaceLockScreenProps {
  config: FaceAuthConfig;
  mode?: 'unlock' | 'enroll';
  isDark?: boolean;
  onToggleTheme?: () => void;
  onUnlock: (updatedConfig?: FaceAuthConfig) => void;
  onSkipWithoutLock?: () => void;
  onCancelEnroll?: () => void;
}

type ScannerPhase =
  | 'starting'
  | 'ready'
  | 'scanning'
  | 'verified'
  | 'mismatch'
  | 'camera-error';

export function FaceLockScreen({
  config,
  mode = 'unlock',
  isDark = false,
  onToggleTheme,
  onUnlock,
  onSkipWithoutLock,
  onCancelEnroll,
}: FaceLockScreenProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const isEnrolled =
    mode !== 'enroll' &&
    Boolean(config.faceDescriptor && config.faceDescriptor.length > 0);

  const [phase, setPhase] = useState<ScannerPhase>('starting');
  const [statusMessage, setStatusMessage] = useState(
    isEnrolled
      ? 'Posisikan wajah di dalam bingkai untuk membuka aplikasi'
      : 'Daftarkan wajah Anda untuk keamanan saat membuka aplikasi'
  );
  const [scanProgress, setScanProgress] = useState(0);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [isBiometricBusy, setIsBiometricBusy] = useState(false);

  const [showPinInput, setShowPinInput] = useState(false);
  const [pinValue, setPinValue] = useState('');
  const [setupPin, setSetupPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startFrontCamera = useCallback(async () => {
    stopCamera();
    setPhase('starting');
    setScanProgress(0);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPhase('camera-error');
      setStatusMessage(
        'Kamera depan tidak tersedia di browser ini. Gunakan Biometrik HP atau PIN.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 640 },
          height: { ideal: 640 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setPhase('ready');
      setStatusMessage(
        isEnrolled
          ? 'Wajah siap dipindai — tekan Pindai Wajah atau tunggu sebentar'
          : 'Hadapkan wajah ke kamera lalu tekan Daftar & Buka'
      );
    } catch {
      setPhase('camera-error');
      setStatusMessage(
        'Izin kamera depan belum aktif. Aktifkan izin kamera atau gunakan PIN / Biometrik perangkat.'
      );
    }
  }, [isEnrolled, stopCamera]);

  useEffect(() => {
    void startFrontCamera();
    void checkPlatformBiometricAvailable().then(setBiometricAvailable);
    return () => {
      stopCamera();
    };
  }, [startFrontCamera, stopCamera]);

  const runFaceScan = useCallback(async () => {
    const video = videoRef.current;
    const canvas = scratchCanvasRef.current;
    if (!video || !canvas || phase === 'scanning' || phase === 'verified') {
      return;
    }

    setPhase('scanning');
    setPinError(null);
    setScanProgress(18);
    setStatusMessage(
      isEnrolled ? 'Memindai & mencocokkan wajah...' : 'Merekam pola wajah...'
    );

    const samples: number[][] = [];
    const totalFrames = 4;

    for (let i = 0; i < totalFrames; i++) {
      await new Promise((r) => window.setTimeout(r, 220));
      if (!videoRef.current || !streamRef.current) return;

      const faceCheck = await detectNativeHumanFace(videoRef.current);
      if (faceCheck === 'not-found') {
        setPhase('mismatch');
        setScanProgress(0);
        setStatusMessage(
          'Wajah tidak terdeteksi. Pastikan seluruh wajah berada di dalam lingkaran.'
        );
        return;
      }

      const sample = extractFaceSample(videoRef.current, canvas);
      if (!sample || sample.meanBrightness < 22 || sample.contrast < 8) {
        setPhase('mismatch');
        setScanProgress(0);
        setStatusMessage(
          'Pencahayaan terlalu gelap atau kamera tertutup. Pindah ke tempat lebih terang.'
        );
        return;
      }

      samples.push(sample.vector);
      setScanProgress(Math.round(((i + 1) / totalFrames) * 90));
    }

    const capturedDescriptor = averageFaceVectors(samples);

    if (!isEnrolled) {
      const trimmedPin = setupPin.trim();
      const hashedPin =
        trimmedPin.length >= 4 ? await hashPin(trimmedPin) : config.pinHash;

      setScanProgress(100);
      setPhase('verified');
      setStatusMessage('Wajah berhasil didaftarkan');

      const updated: FaceAuthConfig = {
        ...config,
        enabled: true,
        enrolledAt: new Date().toISOString(),
        faceDescriptor: capturedDescriptor,
        pinHash: hashedPin,
      };

      window.setTimeout(() => {
        stopCamera();
        onUnlock(updated);
      }, 450);
      return;
    }

    const similarity = cosineSimilarity(
      capturedDescriptor,
      config.faceDescriptor ?? []
    );

    if (similarity >= 0.72) {
      setScanProgress(100);
      setPhase('verified');
      setStatusMessage('Verifikasi wajah berhasil');
      window.setTimeout(() => {
        stopCamera();
        onUnlock();
      }, 380);
    } else {
      setScanProgress(0);
      setPhase('mismatch');
      setStatusMessage(
        'Wajah belum cocok. Hadapkan wajah lurus ke kamera lalu coba pindai lagi.'
      );
    }
  }, [config, isEnrolled, onUnlock, phase, setupPin, stopCamera]);

  useEffect(() => {
    if (isEnrolled && phase === 'ready') {
      const timer = window.setTimeout(() => {
        void runFaceScan();
      }, 550);
      return () => window.clearTimeout(timer);
    }
  }, [isEnrolled, phase, runFaceScan]);

  const handleBiometricAuth = async () => {
    setIsBiometricBusy(true);
    setPinError(null);
    try {
      if (config.webAuthnCredId) {
        const verified = await verifyPlatformBiometric(config.webAuthnCredId);
        if (verified) {
          stopCamera();
          onUnlock();
        }
      } else {
        const credId = await registerPlatformBiometric();
        const updated: FaceAuthConfig = {
          ...config,
          enabled: true,
          enrolledAt: config.enrolledAt ?? new Date().toISOString(),
          webAuthnCredId: credId,
        };
        stopCamera();
        onUnlock(updated);
      }
    } catch (err) {
      setPinError(
        err instanceof Error
          ? err.message
          : 'Verifikasi biometrik perangkat dibatalkan.'
      );
    } finally {
      setIsBiometricBusy(false);
    }
  };

  const handlePinUnlock = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!config.pinHash) return;
    const candidate = await hashPin(pinValue.trim());
    if (candidate === config.pinHash) {
      stopCamera();
      onUnlock();
    } else {
      setPinError('PIN cadangan tidak cocok. Coba lagi.');
    }
  };

  const handleResetFaceData = () => {
    const resetConfig: FaceAuthConfig = {
      enabled: true,
      enrolledAt: null,
      faceDescriptor: null,
      pinHash: null,
      webAuthnCredId: null,
    };
    setConfirmReset(false);
    stopCamera();
    onUnlock(resetConfig);
  };

  const ringRadius = 106;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (scanProgress / 100) * ringCircumference;

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-8">
      <canvas ref={scratchCanvasRef} className="hidden" />

      {onToggleTheme && (
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
          className="fixed right-4 top-4 flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
        >
          {isDark ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      )}

      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        {/* Identitas Aplikasi */}
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700 text-white">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {mode === 'enroll'
              ? 'Daftar Ulang Wajah'
              : isEnrolled
                ? 'Verifikasi Wajah'
                : 'Keamanan Buka Aplikasi'}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Jurnal Ibadah PKL · MAK Negeri Ende
          </p>
        </div>

        {/* Bingkai Pemindai Wajah Melingkar */}
        <div className="mt-6 flex flex-col items-center">
          <div className="relative flex h-56 w-56 items-center justify-center">
            <svg
              viewBox="0 0 224 224"
              className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="112"
                cy="112"
                r={ringRadius}
                fill="none"
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeWidth="5"
              />
              <circle
                cx="112"
                cy="112"
                r={ringRadius}
                fill="none"
                stroke={phase === 'mismatch' ? '#dc2626' : '#059669'}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-[stroke-dashoffset] duration-200"
              />
            </svg>

            <div className="relative h-48 w-48 overflow-hidden rounded-full border border-slate-200 bg-slate-950 dark:border-slate-800">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full -scale-x-100 object-cover ${
                  phase === 'camera-error' || phase === 'starting'
                    ? 'opacity-0'
                    : 'opacity-100'
                }`}
              />

              {phase !== 'camera-error' &&
                phase !== 'starting' &&
                phase !== 'verified' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-5 rounded-full border border-dashed border-white/60"
                  />
                )}

              {phase === 'starting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white">
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                  <span className="text-[11px] text-slate-300">
                    Membuka kamera...
                  </span>
                </div>
              )}

              {phase === 'verified' && (
                <div className="absolute inset-0 flex items-center justify-center bg-emerald-700/80 text-white">
                  <CheckCircle2 className="h-12 w-12" aria-hidden="true" />
                </div>
              )}

              {phase === 'camera-error' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-white">
                  <AlertCircle className="h-6 w-6 text-amber-300" />
                  <button
                    type="button"
                    onClick={() => void startFrontCamera()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Coba Lagi</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <p
            role={phase === 'mismatch' ? 'alert' : 'status'}
            className={`mt-4 text-center text-xs leading-relaxed ${
              phase === 'mismatch'
                ? 'font-medium text-red-700 dark:text-red-400'
                : phase === 'verified'
                  ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {statusMessage}
          </p>
        </div>

        {/* Input PIN Cadangan Saat Pendaftaran Awal */}
        {!isEnrolled && (
          <div className="mt-4 space-y-1">
            <label
              htmlFor="setup-backup-pin"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              PIN Cadangan 4–6 Digit{' '}
              <span className="font-normal text-slate-400 dark:text-slate-500">
                (Opsional)
              </span>
            </label>
            <input
              id="setup-backup-pin"
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={setupPin}
              onChange={(e) =>
                setSetupPin(e.target.value.replace(/[^0-9]/g, ''))
              }
              placeholder="Contoh: 1234"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-center font-mono text-sm tracking-[0.35em] text-slate-900 placeholder:tracking-normal placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>
        )}

        {/* Form PIN Cadangan Saat Unlock */}
        {isEnrolled && showPinInput && config.pinHash && (
          <form onSubmit={handlePinUnlock} className="mt-4 space-y-2.5">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinValue}
              onChange={(e) => {
                setPinValue(e.target.value.replace(/[^0-9]/g, ''));
                setPinError(null);
              }}
              placeholder="Masukkan PIN cadangan"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-center font-mono text-sm tracking-[0.35em] text-slate-900 placeholder:tracking-normal focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={pinValue.length < 4}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white dark:disabled:bg-slate-800 dark:disabled:text-slate-500 cursor-pointer"
            >
              Buka dengan PIN
            </button>
          </form>
        )}

        {pinError && (
          <p className="mt-3 text-center text-xs font-medium text-red-700 dark:text-red-400">
            {pinError}
          </p>
        )}

        {/* Tombol Aksi Utama */}
        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={() => void runFaceScan()}
            disabled={
              phase === 'starting' ||
              phase === 'scanning' ||
              phase === 'verified' ||
              phase === 'camera-error'
            }
            className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 cursor-pointer whitespace-nowrap"
          >
            {phase === 'scanning' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Memindai Wajah...</span>
              </>
            ) : (
              <>
                <ScanFace className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isEnrolled ? 'Pindai Wajah Sekarang' : 'Daftar & Buka Aplikasi'}
                </span>
              </>
            )}
          </button>

          {biometricAvailable && (
            <button
              type="button"
              onClick={() => void handleBiometricAuth()}
              disabled={isBiometricBusy}
              className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              {isBiometricBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Fingerprint
                  className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                  aria-hidden="true"
                />
              )}
              <span>
                {config.webAuthnCredId
                  ? 'Buka dengan Face ID / Biometrik HP'
                  : 'Aktifkan Face ID / Biometrik HP'}
              </span>
            </button>
          )}

          {isEnrolled && config.pinHash && (
            <button
              type="button"
              onClick={() => setShowPinInput((prev) => !prev)}
              className="flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {showPinInput ? 'Sembunyikan PIN' : 'Gunakan PIN Cadangan'}
              </span>
            </button>
          )}

          {mode === 'enroll' && onCancelEnroll && (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onCancelEnroll();
              }}
              className="w-full min-h-[42px] rounded-xl px-3 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
            >
              Batal
            </button>
          )}

          {mode === 'unlock' && !isEnrolled && onSkipWithoutLock && (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onSkipWithoutLock();
              }}
              className="w-full min-h-[42px] rounded-xl px-3 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Lewati untuk Sekarang
            </button>
          )}

          {mode === 'unlock' && isEnrolled && (
            <div className="pt-1 text-center">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="text-[11px] font-medium text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300 cursor-pointer"
                >
                  Wajah sulit terbaca? Reset kunci wajah
                </button>
              ) : (
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleResetFaceData}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                  >
                    Ya, Reset &amp; Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Batal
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
