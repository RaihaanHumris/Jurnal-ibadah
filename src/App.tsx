import { useState } from 'react';
import { Settings2 } from 'lucide-react';
import { AppsScriptSettingsModal } from './components/AppsScriptSettingsModal';
import { KeagamaanJournalForm } from './components/KeagamaanJournalForm';
import { SholatJournalForm } from './components/SholatJournalForm';
import { SubmissionHistory } from './components/SubmissionHistory';
import type { JournalHistoryEntry, JournalTab } from './types/journal';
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
  const [activeTab, setActiveTab] = useState<JournalTab>('sholat');
  const [scriptUrl, setScriptUrl] = useState<string>(() => loadAppsScriptUrl());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [history, setHistory] = useState<JournalHistoryEntry[]>(() =>
    loadJournalHistory()
  );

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

  return (
    <div className="min-h-dvh px-4 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-xl space-y-5">
        {/* Header Aplikasi */}
        <header className="rounded-2xl border border-slate-200 bg-white px-5 py-4 sm:px-6 sm:py-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl [text-wrap:balance]">
                Jurnal Ibadah &amp; Keagamaan PKL
              </h1>
              <p className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">
                MAK Negeri Ende &bull; Pembimbing: Hajra, S.Pd
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Atur URL Web App Google Apps Script"
              title="Pengaturan URL Google Apps Script"
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 cursor-pointer whitespace-nowrap ${
                urlConfigured
                  ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  : 'border-emerald-700/30 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>URL Script</span>
            </button>
          </div>
        </header>

        {/* Navigasi Tab Pill */}
        <nav
          aria-label="Jenis Jurnal"
          className="rounded-full border border-slate-200 bg-white p-1"
        >
          <div className="grid grid-cols-2 gap-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'sholat'}
              onClick={() => setActiveTab('sholat')}
              className={`min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 cursor-pointer whitespace-nowrap ${
                activeTab === 'sholat'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              Jurnal Sholat
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'keagamaan'}
              onClick={() => setActiveTab('keagamaan')}
              className={`min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 cursor-pointer whitespace-nowrap ${
                activeTab === 'keagamaan'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              Jurnal Keagamaan
            </button>
          </div>
        </nav>

        {/* Konten Tab Aktif */}
        <main>
          {activeTab === 'sholat' ? (
            <SholatJournalForm
              scriptUrl={scriptUrl}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onSuccessSubmit={handleSuccessSubmit}
            />
          ) : (
            <KeagamaanJournalForm
              scriptUrl={scriptUrl}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onSuccessSubmit={handleSuccessSubmit}
            />
          )}
        </main>

        {/* Riwayat Lokal */}
        <SubmissionHistory
          entries={history}
          onDeleteEntry={handleDeleteHistory}
          onClearAll={handleClearHistory}
        />

        {/* Footer Ringkas */}
        <footer className="pb-4 pt-1 text-center text-xs text-slate-400">
          Peserta PKL MAK Negeri Ende &middot; Kompresi foto otomatis maks. 0,6 MB
        </footer>
      </div>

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
