import { useEffect } from 'react';
import { X } from 'lucide-react';
import { LiveCameraPanel } from './LiveCameraPanel';

interface CameraModalProps {
  isOpen: boolean;
  onConfirmShots: (files: File[]) => void;
  onClose: () => void;
}

export function CameraModal({
  isOpen,
  onConfirmShots,
  onClose,
}: CameraModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[94dvh] overflow-y-auto rounded-t-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2
              id="camera-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Kamera Langsung
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ambil satu atau banyak foto lalu tekan Gunakan Foto
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kamera"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 sm:p-5">
          <LiveCameraPanel
            mode="modal"
            onConfirmModalShots={(files) => {
              onConfirmShots(files);
              onClose();
            }}
            onCancelModal={onClose}
          />
        </div>
      </div>
    </div>
  );
}
