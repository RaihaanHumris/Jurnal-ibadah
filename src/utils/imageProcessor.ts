import imageCompression from 'browser-image-compression';

export interface CompressedImageResult {
  file: File;
  base64: string;
  mimeType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

function fileToPureBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Gagal mengonversi gambar ke Base64.'));
        return;
      }
      const commaIndex = reader.result.indexOf(',');
      const pureBase64 =
        commaIndex >= 0 ? reader.result.slice(commaIndex + 1) : reader.result;
      resolve(pureBase64);
    };
    reader.onerror = () => {
      reject(new Error('Gagal membaca file gambar setelah kompresi.'));
    };
    reader.readAsDataURL(file);
  });
}

export async function compressImageToBase64(
  file: File
): Promise<CompressedImageResult> {
  const compressed = await imageCompression(file, {
    maxSizeMB: 0.6,
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: 'image/jpeg',
    initialQuality: 0.85,
  });

  const mimeType = compressed.type || 'image/jpeg';
  const base64 = await fileToPureBase64(compressed);

  return {
    file: compressed,
    base64,
    mimeType,
    originalSizeBytes: file.size,
    compressedSizeBytes: compressed.size,
  };
}
