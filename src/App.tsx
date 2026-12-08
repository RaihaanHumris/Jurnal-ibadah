import { useState } from 'react';
import {
  BookOpen,
  Camera,
  CheckSquare,
  History,
  Lock,
  ScanFace,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import { AppsScriptSettingsModal } from './components/AppsScriptSettingsModal';
import { FaceLockScreen } from './components/FaceLockScreen';
import { KeagamaanJournalForm } from './components/KeagamaanJournalForm';
import { LiveCameraPanel } from './components/LiveCameraPanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrayerClockBoard } from './components/PrayerClockBoard';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SholatJournalForm } from './components/SholatJournalForm';
import { SubmissionHistory } from './components/SubmissionHistory';
import type { JournalHistoryEntry, JournalTab } from './types/journal';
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
  isValidAppsScriptUrl,
  loadAppsScriptUrl,
  loadJournalHistory,
  removeJournalHistoryEntry,
  saveAppsScriptUrl,
} from './utils/storageAndApi';

export default function App() {
  const [activeTab, setActiveTab] = useState<JournalTab>('kamera');
  const [scriptUrl, setScriptUrl] = useState<string>(() => loadAppsScriptUrl());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [queuedCameraFiles, setQueuedCameraFiles] = useState<File[]>([]);
  const [history, setHistory] = useState<JournalHistoryEntry[]>(() =>
    loadJournalHistory()
  );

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
        onUnlock={handleUnlockApp}
        onSkipWithoutLock={handleSkipLockForNow}
        onCancelEnroll={() => setIsEnrollingFace(false)}
      />
    );
  }

  return (
    <div className="min-h-dvh pb-24">
      {/* Compact Native Sticky Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between gap-2 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <Camera className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold leading-tight text-slate-900 sm:text-base">
                Jurnal Ibadah PKL
              </h1>
              <p className="truncate text-[11px] font-medium leading-tight text-slate-500">
                MAK Negeri Ende · Hajra, S.Pd
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <PWAInstallButton compact />

            <button
              type="button"
              onClick={handleManualLockNow}
              aria-label="Kunci aplikasi dengan verifikasi wajah"
              title="Kunci dengan Wajah"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 cursor-pointer"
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
                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-emerald-700'
                  : 'border-emerald-700/40 bg-emerald-50 text-emerald-800'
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

        {activeTab === 'kamera' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <LiveCameraPanel
              mode="standalone"
              onSendToSholat={handleSendCameraFilesToSholat}
            />
          </section>
        )}

        {activeTab === 'sholat' && (
          <SholatJournalForm
            scriptUrl={scriptUrl}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onSuccessSubmit={handleSuccessSubmit}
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
            {/* Pengaturan Keamanan Verifikasi Wajah & Aplikasi */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Verifikasi Wajah saat Buka Aplikasi
                    </h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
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
                    faceConfig.enabled ? 'bg-emerald-700' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      faceConfig.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-3.5">
                <button
                  type="button"
                  onClick={() => setIsEnrollingFace(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 cursor-pointer whitespace-nowrap"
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
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 cursor-pointer whitespace-nowrap"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kunci Sekarang</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-emerald-700 cursor-pointer whitespace-nowrap"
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
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
                <p className="text-sm font-semibold text-slate-900">
                  Belum ada riwayat pengiriman
                </p>
                <p className="mt-1 text-xs text-slate-500">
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
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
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
                ? 'text-emerald-700'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            {activeTab === 'kamera' && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-10 rounded-full bg-emerald-700"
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
                ? 'text-emerald-700'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            {activeTab === 'sholat' && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-10 rounded-full bg-emerald-700"
              />
            )}
            <CheckSquare className="h-5 w-5" aria-hidden="true" />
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
                ? 'text-emerald-700'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            {activeTab === 'keagamaan' && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-10 rounded-full bg-emerald-700"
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
                ? 'text-emerald-700'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            {activeTab === 'riwayat' && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-10 rounded-full bg-emerald-700"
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
