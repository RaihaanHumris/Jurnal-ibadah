const FACE_AUTH_STORAGE_KEY = 'jurnal_pkl_face_auth_v1';
const SESSION_UNLOCK_KEY = 'jurnal_pkl_session_unlocked';

export interface FaceAuthConfig {
  enabled: boolean;
  enrolledAt: string | null;
  faceDescriptor: number[] | null;
  pinHash: string | null;
  webAuthnCredId: string | null;
}

const DEFAULT_FACE_AUTH_CONFIG: FaceAuthConfig = {
  enabled: true,
  enrolledAt: null,
  faceDescriptor: null,
  pinHash: null,
  webAuthnCredId: null,
};

export function loadFaceAuthConfig(): FaceAuthConfig {
  try {
    const raw = window.localStorage.getItem(FACE_AUTH_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FACE_AUTH_CONFIG };
    const parsed = JSON.parse(raw) as Partial<FaceAuthConfig>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      enrolledAt: parsed.enrolledAt ?? null,
      faceDescriptor: Array.isArray(parsed.faceDescriptor)
        ? parsed.faceDescriptor
        : null,
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : null,
      webAuthnCredId:
        typeof parsed.webAuthnCredId === 'string' ? parsed.webAuthnCredId : null,
    };
  } catch {
    return { ...DEFAULT_FACE_AUTH_CONFIG };
  }
}

export function saveFaceAuthConfig(config: FaceAuthConfig): void {
  try {
    window.localStorage.setItem(FACE_AUTH_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

export function isSessionUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSessionUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      window.sessionStorage.setItem(SESSION_UNLOCK_KEY, '1');
    } else {
      window.sessionStorage.removeItem(SESSION_UNLOCK_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`makn-ende-pkl:${pin}`);
  if (window.crypto?.subtle) {
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministik jika WebCrypto tidak tersedia pada origin non-HTTPS
  let hash = 0;
  for (let i = 0; i < data.length; i++) {
    hash = (hash * 31 + data[i]) >>> 0;
  }
  return hash.toString(16);
}

export interface FaceFrameSample {
  vector: number[];
  meanBrightness: number;
  contrast: number;
}

/**
 * Mengambil deskriptor visual 16x16 dari area wajah di tengah viewfinder kamera depan.
 * Bekerja 100% lokal dan offline di dalam PWA tanpa unduh model berat.
 */
export function extractFaceSample(
  video: HTMLVideoElement,
  scratchCanvas: HTMLCanvasElement
): FaceFrameSample | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const grid = 16;
  scratchCanvas.width = grid;
  scratchCanvas.height = grid;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Potong area oval wajah di tengah (55% dari sisi pendek)
  const cropSize = Math.min(vw, vh) * 0.56;
  const sx = (vw - cropSize) / 2;
  const sy = (vh - cropSize) / 2;

  ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, grid, grid);
  const { data } = ctx.getImageData(0, 0, grid, grid);

  const luma: number[] = [];
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const y = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    luma.push(y);
    sum += y;
  }

  const mean = sum / luma.length;
  let varianceSum = 0;
  for (let i = 0; i < luma.length; i++) {
    const diff = luma[i] - mean;
    varianceSum += diff * diff;
  }
  const stdDev = Math.sqrt(varianceSum / luma.length);

  // Zero-mean unit-variance normalization agar tahan perubahan pencahayaan ruangan
  const denom = stdDev > 1 ? stdDev : 1;
  const vector = luma.map((val) => Number(((val - mean) / denom).toFixed(4)));

  return {
    vector,
    meanBrightness: mean,
    contrast: stdDev,
  };
}

export function averageFaceVectors(vectors: number[][]): number[] {
  if (vectors.length === 0) return [];
  const len = vectors[0].length;
  const avg = new Array<number>(len).fill(0);
  for (const vec of vectors) {
    for (let i = 0; i < len; i++) {
      avg[i] += vec[i] / vectors.length;
    }
  }
  return avg.map((v) => Number(v.toFixed(4)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

interface NativeFaceDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
}

declare global {
  interface Window {
    FaceDetector?: new (options?: {
      fastMode?: boolean;
      maxDetectedFaces?: number;
    }) => NativeFaceDetector;
  }
}

export async function detectNativeHumanFace(
  video: HTMLVideoElement
): Promise<'found' | 'not-found' | 'unsupported'> {
  if (typeof window === 'undefined' || !window.FaceDetector) {
    return 'unsupported';
  }
  try {
    const detector = new window.FaceDetector({
      fastMode: true,
      maxDetectedFaces: 1,
    });
    const faces = await detector.detect(video);
    return faces.length > 0 ? 'found' : 'not-found';
  } catch {
    return 'unsupported';
  }
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function checkPlatformBiometricAvailable(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !==
        'function'
    ) {
      return false;
    }
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function registerPlatformBiometric(): Promise<string> {
  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  window.crypto.getRandomValues(userId);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'Jurnal Ibadah PKL MAK Negeri Ende' },
      user: {
        id: userId,
        name: 'peserta-pkl@makn-ende.sch.id',
        displayName: 'Peserta PKL MAK Negeri Ende',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 45000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Pendaftaran biometrik dibatalkan.');
  }
  return bufferToBase64Url(credential.rawId);
}

export async function verifyPlatformBiometric(credId: string): Promise<boolean> {
  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          id: base64UrlToBuffer(credId),
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      userVerification: 'required',
      timeout: 45000,
    },
  });

  return Boolean(assertion);
}
