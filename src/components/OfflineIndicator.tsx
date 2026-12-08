import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-200"
    >
      <WifiOff
        className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400"
        aria-hidden="true"
      />
      <span>
        Mode Offline — Kamera tetap aktif, pengiriman ke Spreadsheet menunggu
        koneksi.
      </span>
    </div>
  );
}
