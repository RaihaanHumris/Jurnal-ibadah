import type {
  JournalHistoryEntry,
  JournalSubmissionPayload,
} from '../types/journal';

const STORAGE_KEYS = {
  APPS_SCRIPT_URL: 'jurnal_pkl_makn_ende_apps_script_url_v3',
  HISTORY: 'jurnal_pkl_makn_ende_history',
} as const;

const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwpcT5rQh6Hw8se2Oqv7InoTyTbPFKght7lgTn9FaErLRW_WmV4hC8LKXLm-6iNmxyK2g/exec';

const MAX_HISTORY_ITEMS = 25;

export function getDefaultAppsScriptUrl(): string {
  const env = import.meta.env as Record<string, string | undefined>;
  return (
    env.NEXT_PUBLIC_APPS_SCRIPT_URL?.trim() ||
    env.VITE_APPS_SCRIPT_URL?.trim() ||
    DEFAULT_APPS_SCRIPT_URL
  );
}

export function loadAppsScriptUrl(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEYS.APPS_SCRIPT_URL);
    if (saved !== null && saved.trim() !== '') {
      return saved.trim();
    }
  } catch {
    // Ignore storage access failures in private/restricted browsers
  }
  return getDefaultAppsScriptUrl();
}

export function saveAppsScriptUrl(url: string): void {
  const trimmed = url.trim();
  try {
    if (trimmed) {
      window.localStorage.setItem(STORAGE_KEYS.APPS_SCRIPT_URL, trimmed);
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.APPS_SCRIPT_URL);
    }
  } catch {
    // Ignore storage access failures
  }
}

export function isValidAppsScriptUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function loadJournalHistory(): JournalHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addJournalHistoryEntry(
  entry: JournalHistoryEntry
): JournalHistoryEntry[] {
  const current = loadJournalHistory();
  const updated = [entry, ...current].slice(0, MAX_HISTORY_ITEMS);
  try {
    window.localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(updated));
  } catch {
    // Ignore quota errors
  }
  return updated;
}

export function removeJournalHistoryEntry(id: string): JournalHistoryEntry[] {
  const updated = loadJournalHistory().filter((item) => item.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
  return updated;
}

export function clearJournalHistory(): JournalHistoryEntry[] {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.HISTORY);
  } catch {
    // Ignore storage errors
  }
  return [];
}

export interface SubmitJournalResponse {
  ok: boolean;
  message: string;
}

/**
 * Mengirim payload JSON ke Web App Google Apps Script.
 * Menggunakan Content-Type `text/plain;charset=utf-8` agar terhindar dari
 * CORS preflight OPTIONS yang tidak didukung oleh endpoint Google Apps Script,
 * namun tetap dapat dibaca langsung oleh `JSON.parse(e.postData.contents)`.
 */
export async function submitJournalToAppsScript(
  scriptUrl: string,
  payload: JournalSubmissionPayload
): Promise<SubmitJournalResponse> {
  if (!isValidAppsScriptUrl(scriptUrl)) {
    throw new Error(
      'URL Web App Google Apps Script belum valid. Silakan atur URL terlebih dahulu di tombol pengaturan pojok kanan atas.'
    );
  }

  let response: Response;
  try {
    response = await fetch(scriptUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });
  } catch {
    throw new Error(
      'Gagal terhubung ke URL Google Apps Script. Periksa koneksi internet dan pastikan Web App di-deploy dengan akses "Siapa saja (Anyone)".'
    );
  }

  if (!response.ok) {
    throw new Error(
      `Server Google Apps Script menolak permintaan (HTTP ${response.status}). Pastikan URL Web App sudah benar dan aktif.`
    );
  }

  const rawText = await response.text();
  if (!rawText) {
    return {
      ok: true,
      message: 'Jurnal berhasil dikirim ke Google Apps Script.',
    };
  }

  try {
    const data = JSON.parse(rawText) as {
      status?: string;
      success?: boolean;
      ok?: boolean;
      message?: string;
      error?: string;
    };

    if (data.success === false || data.ok === false || data.status === 'error') {
      throw new Error(
        data.error ||
          data.message ||
          'Google Apps Script melaporkan kegagalan saat menyimpan data.'
      );
    }

    return {
      ok: true,
      message: data.message || 'Jurnal berhasil tersimpan ke Spreadsheet.',
    };
  } catch (err) {
    if (err instanceof Error && err.message && !(err instanceof SyntaxError)) {
      throw err;
    }

    // Jika Apps Script mengembalikan HTML halaman login Google, beri pesan jelas
    if (
      rawText.includes('accounts.google.com') ||
      rawText.includes('Sign in - Google Accounts')
    ) {
      throw new Error(
        'Web App memerlukan login Google. Ubah pengaturan deploy Apps Script menjadi "Who has access: Anyone".'
      );
    }

    return {
      ok: true,
      message: 'Jurnal berhasil dikirim ke Google Apps Script.',
    };
  }
}

export const APPS_SCRIPT_TEMPLATE = `function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetName = data.mode === 'sholat' ? 'Jurnal Sholat' : 'Jurnal Keagamaan';
    var sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);

    var fileUrl = '';
    if (data.imageBase64) {
      var folderName = 'Dokumentasi Jurnal PKL MAK Negeri Ende';
      var folders = DriveApp.getFoldersByName(folderName);
      var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
      var bytes = Utilities.base64Decode(data.imageBase64);
      var filename = data.tanggalISO + '_' + data.jam.replace(':', '') + '_' + (data.waktuSholat || data.jenisKegiatan || 'kegiatan') + '.jpg';
      var blob = Utilities.newBlob(bytes, data.mimeType || 'image/jpeg', filename);
      var file = folder.createFile(blob);
      fileUrl = file.getUrl();
    }

    if (data.mode === 'sholat') {
      if (sheet.getLastRow() === 0) {
        sheet.appendRow(['Timestamp', 'Hari/Tanggal', 'Tanggal ISO', 'Jam', 'Waktu Sholat', 'Catatan', 'Link Foto']);
      }
      sheet.appendRow([new Date(), data.hariTanggal, data.tanggalISO, data.jam, data.waktuSholat, data.catatan || '', fileUrl]);
    } else {
      if (sheet.getLastRow() === 0) {
        sheet.appendRow(['Timestamp', 'Hari/Tanggal', 'Tanggal ISO', 'Jam', 'Jenis Kegiatan', 'Judul/Materi', 'Catatan', 'Link Foto']);
      }
      sheet.appendRow([new Date(), data.hariTanggal, data.tanggalISO, data.jam, data.jenisKegiatan, data.judulMateri || '', data.catatan || '', fileUrl]);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok', message: 'Data jurnal berhasil disimpan.' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;
