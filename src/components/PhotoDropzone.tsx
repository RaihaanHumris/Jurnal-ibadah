import React, { useId, useRef, useState } from 'react';
import { Camera, ImagePlus, Plus } from 'lucide-react';
import { CameraModal } from './CameraModal';

interface MultiPhotoPickerProps {
  currentCount: number;
  onSelectFiles: (files: File[]) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
}

export function PhotoDropzone({
  currentCount,
  onSelectFiles,
  label = 'Foto Bukti Kegiatan',
  helperText = 'Pilih satu atau banyak foto sekaligus dari galeri atau ambil langsung dengan kamera. Waktu tiap foto dibaca otomatis.',
  disabled = false,
}: MultiPhotoPickerProps) {
  const galleryInputId = useId();
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const extractValidImages = (fileList: FileList | null): File[] => {
    if (!fileList) return [];
    return Array.from(fileList).filter((file) =>
      file.type.startsWith('image/')
    );
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const valid = extractValidImages(event.target.files);
    if (valid.length > 0) {
      onSelectFiles(valid);
    }
    event.target.value = '';
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const valid = extractValidImages(event.dataTransfer.files);
    if (valid.length > 0) {
      onSelectFiles(valid);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={galleryInputId}
          className="text-sm font-semibold text-slate-900 dark:text-slate-100"
        >
          {label}
        </label>
        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {currentCount} foto dipilih
        </span>
      </div>

      {/* Input Galeri / File (mendukung pilih banyak foto tanpa batas) */}
      <input
        ref={galleryInputRef}
        id={galleryInputId}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileChange}
        disabled={disabled}
        className="sr-only"
      />

      {currentCount === 0 ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed transition-colors ${
            isDragging
              ? 'border-emerald-700 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/40'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-slate-600 dark:hover:bg-slate-800/80'
          } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
        >
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            disabled={disabled}
            className="w-full px-5 pt-7 pb-5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 rounded-t-xl cursor-pointer"
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400">
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pilih Satu atau Banyak Foto Sekaligus
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {helperText}
            </p>
          </button>

          <div className="grid grid-cols-2 border-t border-slate-200/80 divide-x divide-slate-200/80 dark:border-slate-700/80 dark:divide-slate-700/80">
            <button
              type="button"
              onClick={() => setIsCameraOpen(true)}
              disabled={disabled}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-bl-xl px-3 py-2.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700/30 dark:text-emerald-400 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Buka Kamera</span>
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={disabled}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-br-xl px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700/30 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
            >
              <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Pilih Galeri</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`grid grid-cols-2 overflow-hidden rounded-xl border border-dashed transition-colors divide-x divide-slate-200 dark:divide-slate-700 ${
            isDragging
              ? 'border-emerald-700 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/40'
              : 'border-slate-300 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/50'
          } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
        >
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            disabled={disabled}
            className="flex min-h-[44px] items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700/30 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Tambah Galeri</span>
          </button>
          <button
            type="button"
            onClick={() => setIsCameraOpen(true)}
            disabled={disabled}
            className="flex min-h-[44px] items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700/30 dark:text-emerald-400 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Buka Kamera</span>
          </button>
        </div>
      )}

      <CameraModal
        isOpen={isCameraOpen}
        onConfirmShots={(files) => onSelectFiles(files)}
        onClose={() => setIsCameraOpen(false)}
      />
    </div>
  );
}
