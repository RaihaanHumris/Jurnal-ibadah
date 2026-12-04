import React, { useId, useRef, useState } from 'react';
import { Camera, ImagePlus, Plus } from 'lucide-react';

interface MultiPhotoPickerProps {
  currentCount: number;
  maxFiles?: number;
  onSelectFiles: (files: File[]) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
}

export function PhotoDropzone({
  currentCount,
  maxFiles = 5,
  onSelectFiles,
  label = 'Foto Bukti Kegiatan',
  helperText = 'Pilih hingga 5 foto sekaligus dari galeri atau ambil langsung dengan kamera. Waktu tiap foto dibaca otomatis.',
  disabled = false,
}: MultiPhotoPickerProps) {
  const galleryInputId = useId();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const remaining = Math.max(0, maxFiles - currentCount);
  const isFull = remaining === 0;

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
    if (!disabled && !isFull) setIsDragging(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled || isFull) return;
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
          className="text-sm font-semibold text-slate-900"
        >
          {label}
        </label>
        <span className="text-xs font-mono tabular-nums text-slate-500">
          {currentCount}/{maxFiles} foto
        </span>
      </div>

      {/* Input Galeri / File (mendukung pilih banyak foto sekaligus) */}
      <input
        ref={galleryInputRef}
        id={galleryInputId}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileChange}
        disabled={disabled || isFull}
        className="sr-only"
      />

      {/* Input Kamera langsung untuk perangkat seluler */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        disabled={disabled || isFull}
        className="sr-only"
        aria-label="Ambil foto dengan kamera"
      />

      {currentCount === 0 ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed transition-colors ${
            isDragging
              ? 'border-emerald-700 bg-emerald-50/50'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
          } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
        >
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            disabled={disabled}
            className="w-full px-5 pt-7 pb-5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 rounded-t-xl cursor-pointer"
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-emerald-700">
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              Pilih Hingga {maxFiles} Foto Sekaligus
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
              {helperText}
            </p>
          </button>

          <div className="grid grid-cols-2 border-t border-slate-200/80 divide-x divide-slate-200/80">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={disabled}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-bl-xl px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700/30 cursor-pointer whitespace-nowrap"
            >
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Buka Kamera</span>
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={disabled}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-br-xl px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700/30 cursor-pointer whitespace-nowrap"
            >
              <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Pilih Galeri</span>
            </button>
          </div>
        </div>
      ) : !isFull ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`grid grid-cols-2 overflow-hidden rounded-xl border border-dashed transition-colors divide-x divide-slate-200 ${
            isDragging
              ? 'border-emerald-700 bg-emerald-50/50'
              : 'border-slate-300 bg-slate-50/60'
          } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
        >
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            disabled={disabled}
            className="flex min-h-[44px] items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700/30 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Tambah Foto ({remaining} lagi)</span>
          </button>
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            disabled={disabled}
            className="flex min-h-[44px] items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700/30 cursor-pointer whitespace-nowrap"
          >
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Ambil Kamera</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
