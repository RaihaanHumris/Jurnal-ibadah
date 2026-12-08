import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  CheckSquare,
  History,
  Lock,
  Moon,
  ScanFace,
  Settings2,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { AppsScriptSettingsModal } from './components/AppsScriptSettingsModal';
import { FaceLockScreen } from './components/FaceLockScreen';
import { KeagamaanJournalForm } from './components/KeagamaanJournalForm';
import { LiveCameraPanel } from './components/LiveCameraPanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrayerClockBoard } from './components/PrayerClockBoard';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReminderPanel } from './components/ReminderPanel';
import { SholatJournalForm } from './components/SholatJournalForm';
import { SubmissionHistory } from './components/SubmissionHistory';
import { useTheme } from './hooks/useTheme';
import type {
  CameraTimeOverride,
  JournalHistoryEntry,
  JournalTab,
  RemindersResponse,
  WaktuSholat,
} from './types/journal';
import {
  buildCameraTimeOverride,
  detectWaktuSholatFromDate,
} from './utils/exifAndTime';
import {
  isSessionUnlocked,
  loadFaceAuthConfig,
  saveFaceAuthConfig,
  setSessionUnlocked,
  type FaceAuthConfig,
} from './utils/faceAuth';
import {
  addJournalHistoryEntry,
  clearJournalHistory,
  fetchRemindersFromAppsScript,
  isNotificationApiSupported,
  isValidAppsScriptUrl,
  loadAppsScriptUrl,
  loadCachedReminders,
  loadJournalHistory,
  loadNotificationsEnabled,
  removeJournalHistoryEntry,
  saveAppsScriptUrl,
  saveNotificationsEnabled,
  sendBrowserNotification,
} from './utils/storageAndApi';

const WAJIB_PRAYERS: WaktuSholat[] = [
  'Subuh',
  'Dzuhur',
  'Ashar',
  'Maghrib',
  'Isya',
];

function getCurrentNotificationPermission():
  | NotificationPermission
  | 'unsupported' {
  if (!isNotificationApiSupported()) return 'unsupported';
  return Notification.permission;
}

export default function App() {
  const { isDark, toggleTheme } = useTheme();

  const [activeTab, setActiveTab] = useState<JournalTab>('kamera');
  const [scriptUrl, setScriptUrl] = useState<string>(() => loadAppsScriptUrl());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [queuedCameraFiles, setQueuedCameraFiles] = useState<File[]>([]);
  const [cameraTimeOverride, setCameraTimeOverride] =
    useState<CameraTimeOverride | null>(null);
  const cameraSectionRef = useRef<HTMLElement | null>(null);
  const [history, setHistory] = useState<JournalHistoryEntry[]>(() =>
    loadJournalHistory()
  );

  // State Pengingat & Sinkronisasi Google Docs (GET)
  const [reminders, setReminders] = useState<RemindersResponse | null>(() =>
    loadCachedReminders()
  );
  const [isLoadingReminders, setIsLoadingReminders] = useState(false);
  const [remindersError, setRemindersError] = useState<string | null>(null);

  // State Notifikasi Otomatis Browser / PWA
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() =>
    loadNotificationsEnabled()
  );
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getCurrentNotificationPermission());

  const lastNotifiedPrayerRef = useRef<WaktuSholat>(
    detectWaktuSholatFromDate(new Date())
  );
  const hasSentInitialDocsNotifRef = useRef(false);

  // State Verifikasi Wajah saat membuka aplikasi
  const [faceConfig, setFaceConfig] = useState<FaceAuthConfig>(() =>
    loadFaceAuthConfig()
  );
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const cfg = loadFaceAuthConfig();
    if (!cfg.enabled) return false;
    return !isSessionUnlocked();
  });
  const [isEnrollingFace, setIsEnrollingFace] = useState(false);

  const urlConfigured = isValidAppsScriptUrl(scriptUrl);

  const fetchReminders = useCallback(
    async (options?: { notifyIfMissing?: boolean }) => {
      if (!isValidAppsScriptUrl(scriptUrl)) {
        setRemindersError(
          'URL Google Apps Script belum diatur untuk pengecekan Docs.'
        );
        return;
      }

      setIsLoadingReminders(true);
      setRemindersError(null);

      try {
        const result = await fetchRemindersFromAppsScript(scriptUrl);
        setReminders(result);

        if (
          options?.notifyIfMissing &&
          notificationsEnabled &&
          isNotificationApiSupported() &&
          Notification.permission === 'granted' &&
          result.totalHariBelumLengkap > 0 &&
          result.missingList.length > 0
        ) {
          const first = result.missingList[0];
          const extra =
            result.totalHariBelumLengkap > 1
              ? ` dan ${result.totalHariBelumLengkap - 1} hari lainnya`
              : '';
          void sendBrowserNotification(
            `${result.totalHariBelumLengkap} Hari Jurnal Sholat Belum Lengkap`,
            `${first.hariTanggal} belum diisi: ${first.belumDiisi.join(', ')}${extra}.`,
            'jurnal-pkl-docs-reminder'
          );
        }
      } catch (err) {
        setRemindersError(
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data pengingat dari Google Docs.'
        );
      } finally {
        setIsLoadingReminders(false);
      }
    },
    [scriptUrl, notificationsEnabled]
  );

  // 1. Jalankan fetchReminders otomatis saat aplikasi pertama kali dibuka / URL berubah
  useEffect(() => {
    if (!urlConfigured) return;
    const shouldNotify = !hasSentInitialDocsNotifRef.current;
    hasSentInitialDocsNotifRef.current = true;
    void fetchReminders({ notifyIfMissing: shouldNotify });
  }, [urlConfigured, fetchReminders]);

  // 2. Pengingat otomatis saat jam masuk ke waktu sholat wajib berikutnya
  useEffect(() => {
    if (!notificationsEnabled || notificationPermission !== 'granted') return;

    const timer = window.setInterval(() => {
      const currentPrayer = detectWaktuSholatFromDate(new Date());
      if (currentPrayer !== lastNotifiedPrayerRef.current) {
        lastNotifiedPrayerRef.current = currentPrayer;
        if (WAJIB_PRAYERS.includes(currentPrayer)) {
          void sendBrowserNotification(
            `Waktunya Sholat ${currentPrayer}`,
            `Jangan lupa dokumentasikan foto Sholat ${currentPrayer} ke Jurnal PKL MAK Negeri Ende.`,
            `jurnal-pkl-prayer-${currentPrayer}`
          );
        }
      }
    }, 30000);

    return () => window.clearInterval(timer);
  }, [notificationsEnabled, notificationPermission]);

  const handleToggleNotifications = async () => {
    if (!isNotificationApiSupported()) return;

    if (notificationsEnabled && Notification.permission === 'granted') {
      saveNotificationsEnabled(false);
      setNotificationsEnabled(false);
      return;
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
      } catch {
        perm = 'denied';
      }
    }
    setNotificationPermission(perm);

    if (perm === 'granted') {
      saveNotificationsEnabled(true);
      setNotificationsEnabled(true);

      const missingDays = reminders?.totalHariBelumLengkap ?? 0;
      const body =
        missingDays > 0 && reminders?.missingList[0]
          ? `Saat ini ada ${missingDays} hari belum lengkap di Docs (${reminders.missingList[0].hariTanggal}: ${reminders.missingList[0].belumDiisi.join(', ')}).`
          : 'Pengingat waktu sholat dan pengecekan foto Jurnal Docs otomatis aktif.';
      void sendBrowserNotification(
        'Notifikasi Jurnal PKL Aktif',
        body,
        'jurnal-pkl-notif-enabled'
      );
    }
  };

  const handleSaveUrl = (newUrl: string) => {
    saveAppsScriptUrl(newUrl);
    setScriptUrl(newUrl);
  };

  const handleSuccessSubmit = (entry: JournalHistoryEntry) => {
    setHistory(addJournalHistoryEntry(entry));
  };

  const handleDeleteHistory = (id: string) => {
    setHistory(removeJournalHistoryEntry(id));
  };

  const handleClearHistory = () => {
    setHistory(clearJournalHistory());
  };

  const handleSendCameraFilesToSholat = (files: File[]) => {
    setQueuedCameraFiles(files);
    setActiveTab('sholat');
  };

  const handleSelectMissingSlot = (
    hariTanggal: string,
    waktuSholat: string
  ) => {
    const override = buildCameraTimeOverride(hariTanggal, waktuSholat);
    setCameraTimeOverride(override);
    setActiveTab('kamera');
    window.setTimeout(() => {
      cameraSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 80);
  };

  const handleResetTimeOverride = () => {
    setCameraTimeOverride(null);
  };

  const handleUnlockApp = (updatedConfig?: FaceAuthConfig) => {
    if (updatedConfig) {
      saveFaceAuthConfig(updatedConfig);
      setFaceConfig(updatedConfig);
    }
    setSessionUnlocked(true);
    setIsLocked(false);
    setIsEnrollingFace(false);
  };

  const handleSkipLockForNow = () => {
    const nextConfig: FaceAuthConfig = {
      ...faceConfig,
      enabled: false,
    };
    saveFaceAuthConfig(nextConfig);
    setFaceConfig(nextConfig);
    setSessionUnlocked(true);
    setIsLocked(false);
  };

  const handleManualLockNow = () => {
    const nextConfig: FaceAuthConfig = {
      ...faceConfig,
      enabled: true,
    };
    saveFaceAuthConfig(nextConfig);
    setFaceConfig(nextConfig);
    setSessionUnlocked(false);
    setIsLocked(true);
  };

  const handleToggleFaceLock = () => {
    const nextEnabled = !faceConfig.enabled;
    const nextConfig: FaceAuthConfig = {
      ...faceConfig,
      enabled: nextEnabled,
    };
    saveFaceAuthConfig(nextConfig);
    setFaceConfig(nextConfig);
    if (nextEnabled && !faceConfig.faceDescriptor && !faceConfig.webAuthnCredId) {
      setIsEnrollingFace(true);
    }
  };

  // Tampilkan layar Verifikasi Wajah saat aplikasi terkunci atau pendaftaran ulang wajah
  if (isLocked || isEnrollingFace) {
    return (
      <FaceLockScreen
        config={faceConfig}
        mode={isEnrollingFace ? 'enroll' : 'unlock'}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onUnlock={handleUnlockApp}
        onSkipWithoutLock={handleSkipLockForNow}
        onCancelEnroll={() => setIsEnrollingFace(false)}
      />
    );
  }

  const missingDaysCount = reminders?.totalHariBelumLengkap ?? 0;

  return (
    <div className="min-h-dvh pb-24">
      {/* Compact Native Sticky Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/92 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between gap-2 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <Camera className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold leading-tight text-slate-900 dark:text-slate-100 sm:text-base">
                Jurnal Ibadah PKL
              </h1>
              <p className="truncate text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400">
                MAK Negeri Ende · Hajra, S.Pd
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <PWAInstallButton compact />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                isDark ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'
              }
              title={isDark ? 'Mode Terang' : 'Mode Gelap'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-emerald-400 cursor-pointer"
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleManualLockNow}
              aria-label="Kunci aplikasi dengan verifikasi wajah"
              title="Kunci dengan Wajah"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-emerald-400 cursor-pointer"
            >
              <ScanFace className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Atur URL Web App Google Apps Script"
              title="Pengaturan URL Google Apps Script"
              className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 cursor-pointer ${
                urlConfigured
                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-emerald-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-emerald-400'
                  : 'border-emerald-700/40 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-300'
              }`}
            >
              <Settings2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <OfflineIndicator />
      </header>

      {/* Konten Utama Mobile-First */}
      <main className="mx-auto max-w-xl space-y-4 px-4 pt-4">
        {/* Papan Waktu Sholat & Jam Digital Live */}
        <PrayerClockBoard defaultExpanded={activeTab === 'sholat'} />

        {/* Pengingat & Sinkronisasi Google Docs (GET) */}
        <ReminderPanel
          reminders={reminders}
          isLoading={isLoadingReminders}
          error={remindersError}
          notificationsEnabled={notificationsEnabled}
          notificationPermission={notificationPermission}
          activeTimeOverride={cameraTimeOverride}
          onRefresh={() => void fetchReminders({ notifyIfMissing: true })}
          onToggleNotifications={() => void handleToggleNotifications()}
          onSelectMissingSlot={handleSelectMissingSlot}
          onResetTimeOverride={handleResetTimeOverride}
          defaultExpanded={activeTab === 'sholat'}
        />

        {activeTab === 'kamera' && (
          <section
            ref={cameraSectionRef}
            className="scroll-mt-16 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5"
          >
            <LiveCameraPanel
              mode="standalone"
              timeOverride={cameraTimeOverride}
              onUpdateTimeOverride={setCameraTimeOverride}
              onResetTimeOverride={handleResetTimeOverride}
              onSendToSholat={handleSendCameraFilesToSholat}
            />
          </section>
        )}

        {activeTab === 'sholat' && (
          <SholatJournalForm
            scriptUrl={scriptUrl}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onSuccessSubmit={handleSuccessSubmit}
            onUploadBatchComplete={() =>
              void fetchReminders({ notifyIfMissing: false })
            }
            incomingFiles={queuedCameraFiles}
            onConsumeIncomingFiles={() => setQueuedCameraFiles([])}
          />
        )}

        {activeTab === 'keagamaan' && (
          <KeagamaanJournalForm
            scriptUrl={scriptUrl}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onSuccessSubmit={handleSuccessSubmit}
          />
        )}

        {activeTab === 'riwayat' && (
          <div className="space-y-4">
            {/* Pengaturan Tampilan Tema Terang / Gelap */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-emerald-400">
                    {isDark ? (
                      <Moon className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Sun className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Tampilan Mode Gelap (Dark Mode)
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {isDark
                        ? 'Mode Gelap aktif — nyaman di malam hari'
                        : 'Mode Terang aktif — putih bersih & tegas'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isDark}
                  onClick={toggleTheme}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/40 cursor-pointer ${
                    isDark ? 'bg-emerald-600' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      isDark ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </section>

            {/* Pengaturan Keamanan Verifikasi Wajah & Aplikasi */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Verifikasi Wajah saat Buka Aplikasi
                    </h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {faceConfig.enabled
                        ? faceConfig.faceDescriptor || faceConfig.webAuthnCredId
                          ? 'Aktif · Wajah / biometrik terdaftar di perangkat ini'
                          : 'Aktif · Belum ada wajah terdaftar'
                        : 'Nonaktif · Aplikasi terbuka langsung tanpa pindai wajah'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={faceConfig.enabled}
                  onClick={handleToggleFaceLock}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/40 cursor-pointer ${
                    faceConfig.enabled
                      ? 'bg-emerald-700 dark:bg-emerald-600'
                      : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      faceConfig.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-3.5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEnrollingFace(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
                >
                  <ScanFace className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {faceConfig.faceDescriptor
                      ? 'Daftar Ulang Wajah'
                      : 'Daftarkan Wajah'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleManualLockNow}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kunci Sekarang</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
                >
                  <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>URL Apps Script</span>
                </button>
              </div>
            </section>

            {/* Riwayat Terkirim */}
            {history.length > 0 ? (
              <SubmissionHistory
                entries={history}
                onDeleteEntry={handleDeleteHistory}
                onClearAll={handleClearHistory}
              />
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Belum ada riwayat pengiriman
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Foto jurnal yang berhasil terkirim ke Google Sheet akan tampil
                  di sini.
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Fixed Native Bottom Tab Bar (Thumb Reach Zone) */}
      <nav
        aria-label="Navigasi Utama"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-950/95"
      >
        <div
          role="tablist"
          className="mx-auto grid h-16 max-w-xl grid-cols-4 items-center"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'kamera'}
            onClick={() => setActiveTab('kamera')}
            className={`relative flex h-full flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'kamera'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {activeTab === 'kamera' && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-10 rounded-full bg-emerald-700 dark:bg-emerald-400"
              />
            )}
            <Camera className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              Kamera
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sholat'}
            onClick={() => setActiveTab('sholat')}
            className={`relative flex h-full flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'sholat'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {activeTab === 'sholat' && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-10 rounded-full bg-emerald-700 dark:bg-emerald-400"
              />
            )}
            <div className="relative">
              <CheckSquare className="h-5 w-5" aria-hidden="true" />
              {missingDaysCount > 0 && (
                <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-600 px-1 font-mono text-[10px] font-bold tabular-nums text-white">
                  {missingDaysCount > 9 ? '9+' : missingDaysCount}
                </span>
              )}
            </div>
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              Sholat
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'keagamaan'}
            onClick={() => setActiveTab('keagamaan')}
            className={`relative flex h-full flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'keagamaan'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {activeTab === 'keagamaan' && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-10 rounded-full bg-emerald-700 dark:bg-emerald-400"
              />
            )}
            <BookOpen className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              Keagamaan
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'riwayat'}
            onClick={() => setActiveTab('riwayat')}
            className={`relative flex h-full flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'riwayat'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {activeTab === 'riwayat' && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-10 rounded-full bg-emerald-700 dark:bg-emerald-400"
              />
            )}
            <History className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              Riwayat
            </span>
          </button>
        </div>
      </nav>

      {/* Modal Pengaturan URL Apps Script */}
      <AppsScriptSettingsModal
        isOpen={isSettingsOpen}
        currentUrl={scriptUrl}
        onSave={handleSaveUrl}
        onClose={() => setIsSettingsOpen(false)}
      />
    </div>
  );
}
