import { detectWaktuSholatFromDate } from './exifAndTime';

export interface GeoLocationInfo {
  lat: number;
  lng: number;
  accuracy?: number;
  cityLine: string;
  addressLine: string;
  status: 'locating' | 'ready' | 'denied' | 'unavailable';
}

export interface WatermarkOptions {
  capturedAt: Date;
  geo: GeoLocationInfo;
  reportLabel: string; // e.g. "Jurnal Ibadah MAKN • Maghrib"
  brandTitle?: string; // default "JURNAL IBADAH"
  brandSubtitle?: string; // default "MAKN"
}

const HARI_SINGKAT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;
const BULAN_SINGKAT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export function formatWatermarkDate(date: Date): string {
  return `${date.getDate()} ${BULAN_SINGKAT[date.getMonth()]}, ${date.getFullYear()}`;
}

export function formatWatermarkDayTime(date: Date): string {
  const day = HARI_SINGKAT[date.getDay()];
  const hours24 = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${day}, ${hours12}:${minutes} ${suffix}`;
}

export function formatWatermarkTime24(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function getDefaultReportLabel(
  mode: 'sholat' | 'keagamaan',
  date: Date,
  jenisKegiatan?: string
): string {
  if (mode === 'sholat') {
    const sholat = detectWaktuSholatFromDate(date);
    return `Report: Sholat ${sholat}`;
  }
  return `Report: ${jenisKegiatan || 'Kegiatan Keagamaan'}`;
}

/**
 * Konversi koordinat (lat, lng) ke koordinat slippy tile (x, y) beserta posisi fraksional.
 */
export function latLngToTileCoords(lat: number, lng: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const exactX = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const exactY =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const tileX = Math.floor(exactX);
  const tileY = Math.floor(exactY);
  return {
    tileX,
    tileY,
    fracX: exactX - tileX,
    fracY: exactY - tileY,
  };
}

export function getSatelliteTileUrl(lat: number, lng: number, zoom = 16): string {
  const { tileX, tileY } = latLngToTileCoords(lat, lng, zoom);
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${tileY}/${tileX}`;
}

export async function reverseGeocodeIndonesia(
  lat: number,
  lng: number
): Promise<{ cityLine: string; addressLine: string }> {
  const fallback = {
    cityLine: 'Lokasi GPS Terdeteksi',
    addressLine: `Koordinat ${lat.toFixed(6)}°, ${lng.toFixed(6)}°`,
  };

  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 6500);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1&accept-language=id`;

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });
    window.clearTimeout(timeoutId);

    if (!res.ok) return fallback;

    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };

    const addr = data.address || {};
    const regencyOrCity =
      addr.county ||
      addr.city ||
      addr.town ||
      addr.municipality ||
      addr.village ||
      '';
    const province = addr.state || addr.region || '';

    const cityParts = [regencyOrCity, province].filter(Boolean);
    const cityLine =
      cityParts.length > 0 ? cityParts.join(', ') : fallback.cityLine;

    const streetParts = [
      addr.road || addr.pedestrian || addr.residential || addr.amenity,
      addr.suburb || addr.village || addr.neighbourhood || addr.hamlet,
      addr.city_district || addr.district,
      regencyOrCity,
      province,
      addr.country || 'Indonesia',
    ].filter((part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx);

    const addressLine =
      streetParts.length > 0
        ? streetParts.join(', ')
        : data.display_name || fallback.addressLine;

    return { cityLine, addressLine };
  } catch {
    return fallback;
  }
}

async function fetchCorsSafeImage(url: string): Promise<HTMLImageElement | null> {
  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 4500);
    const res = await fetch(url, { mode: 'cors', signal: controller.signal });
    window.clearTimeout(timeoutId);
    if (!res.ok) return null;

    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);

    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      };
      img.src = objectUrl;
    });
  } catch {
    return null;
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        // Sisa kata untuk baris terakhir dengan ellipsis bila terlalu panjang
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (
          clipped.length > 3 &&
          ctx.measureText(`${clipped}...`).width > maxWidth
        ) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(
          clipped.length < rest.length ? `${clipped.trim()}...` : clipped
        );
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function truncateSingleLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (
    clipped.length > 3 &&
    ctx.measureText(`${clipped}...`).width > maxWidth
  ) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped.trim()}...`;
}

function drawRedLocationPin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number
) {
  ctx.save();
  // Drop shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = size * 0.28;
  ctx.shadowOffsetY = size * 0.12;

  // Teardrop pin body (tip at cx, cy)
  const r = size * 0.36;
  const circleY = cy - size * 0.56;

  ctx.beginPath();
  ctx.arc(cx, circleY, r, Math.PI * 0.85, Math.PI * 0.15, false);
  ctx.quadraticCurveTo(cx + r * 0.72, cy - size * 0.24, cx, cy);
  ctx.quadraticCurveTo(cx - r * 0.72, cy - size * 0.24, cx - r * Math.cos(Math.PI * 0.15), circleY + r * Math.sin(Math.PI * 0.15));
  ctx.closePath();
  ctx.fillStyle = '#E11D48';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.05);
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  // Inner dark dot
  ctx.shadowColor = 'transparent';
  ctx.beginPath();
  ctx.arc(cx, circleY, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  ctx.restore();
}

function drawFallbackMapTexture(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  // Tekstur peta satelit/topografi sederhana jika tile offline
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#364938');
  grad.addColorStop(0.5, '#465845');
  grad.addColorStop(1, '#2B3A2E');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Garis jalan & grid blok halus
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(1, w * 0.012);
  for (let i = 1; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x + (w * i) / 5, y);
    ctx.lineTo(x + (w * i) / 5, y + h);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x, y + (h * i) / 5);
    ctx.lineTo(x + w, y + (h * i) / 5);
    ctx.stroke();
  }

  // Jalan utama diagonal tipis
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.35)';
  ctx.lineWidth = Math.max(2, w * 0.025);
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.68);
  ctx.lineTo(x + w, y + h * 0.34);
  ctx.stroke();
}

function drawBrandEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, size * 0.22);
  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, '#047857');
  grad.addColorStop(1, '#0F766E');
  ctx.fillStyle = grad;
  ctx.fill();

  // Garis aksen grid peta di dalam ikon
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = Math.max(1, size * 0.05);
  ctx.beginPath();
  ctx.moveTo(x + size * 0.2, y + size * 0.75);
  ctx.lineTo(x + size * 0.82, y + size * 0.45);
  ctx.stroke();

  // Pin lokasi kecil di tengah emblem
  drawRedLocationPin(ctx, x + size * 0.5, y + size * 0.8, size * 0.62);
  ctx.restore();
}

/**
 * Menggambar watermark bergaya GPS Map Camera bertajuk "Jurnal Ibadah MAKN"
 * langsung di atas canvas gambar hasil kamera.
 */
export async function drawJurnalWatermarkOnCanvas(
  canvas: HTMLCanvasElement,
  options: WatermarkOptions
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  // Skala adaptif berdasarkan sisi terpendek/lebar agar proporsional di portrait & landscape
  const refWidth = Math.min(W, H * 0.82);
  const s = refWidth / 1080;

  const outerPad = Math.round(22 * s);
  const gap = Math.round(16 * s);
  const radius = Math.round(18 * s);

  const totalBarWidth = W - outerPad * 2;
  const mapCardWidth = Math.round(
    Math.min(totalBarWidth * 0.285, Math.max(220 * s, totalBarWidth * 0.26))
  );
  const cardHeight = Math.round(mapCardWidth * 0.96);
  const infoCardWidth = totalBarWidth - mapCardWidth - gap;
  const cardY = H - outerPad - cardHeight;
  const mapX = outerPad;
  const infoX = mapX + mapCardWidth + gap;

  const fontSans = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  // 1. Badge kanan atas di atas kartu info: "JURNAL IBADAH / MAKN"
  const badgeTitle = options.brandTitle || 'JURNAL IBADAH';
  const badgeSub = options.brandSubtitle || 'MAKN';
  const badgeIconSize = Math.round(52 * s);
  const badgePadX = Math.round(16 * s);
  const badgePadY = Math.round(12 * s);

  ctx.font = `700 ${Math.round(28 * s)}px ${fontSans}`;
  const titleW = ctx.measureText(badgeTitle).width;
  ctx.font = `600 ${Math.round(22 * s)}px ${fontSans}`;
  const subW = ctx.measureText(badgeSub).width;
  const badgeTextW = Math.max(titleW, subW);
  const badgeW = badgePadX * 2 + badgeIconSize + Math.round(14 * s) + badgeTextW;
  const badgeH = badgeIconSize + badgePadY * 2;
  const badgeX = W - outerPad - badgeW;
  const badgeY = cardY - badgeH - Math.round(12 * s);

  ctx.save();
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, Math.round(14 * s));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fill();
  drawBrandEmblem(ctx, badgeX + badgePadX, badgeY + badgePadY, badgeIconSize);

  const badgeTextX = badgeX + badgePadX + badgeIconSize + Math.round(14 * s);
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(26 * s)}px ${fontSans}`;
  ctx.fillText(badgeTitle, badgeTextX, badgeY + badgePadY + Math.round(1 * s));

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `600 ${Math.round(21 * s)}px ${fontSans}`;
  ctx.fillText(badgeSub, badgeTextX, badgeY + badgePadY + Math.round(30 * s));
  ctx.restore();

  // 2. Kartu Kiri: Mini Peta Satelit + Pin Merah + Lat/Long
  ctx.save();
  drawRoundedRect(ctx, mapX, cardY, mapCardWidth, cardHeight, radius);
  ctx.clip();

  const coordStripH = Math.round(cardHeight * 0.31);
  const mapAreaH = cardHeight - coordStripH;

  let tileImg: HTMLImageElement | null = null;
  if (options.geo.status === 'ready') {
    const zoom = 16;
    const { tileX, tileY } = latLngToTileCoords(
      options.geo.lat,
      options.geo.lng,
      zoom
    );
    const esriUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${tileY}/${tileX}`;
    tileImg = await fetchCorsSafeImage(esriUrl);
    if (!tileImg) {
      const osmUrl = `https://tile.openstreetmap.org/${zoom}/${tileY}/${tileX}.png`;
      tileImg = await fetchCorsSafeImage(osmUrl);
    }
  }

  if (tileImg) {
    // Draw tile cover-fit inside mapArea
    const scaleCover = Math.max(
      mapCardWidth / tileImg.width,
      mapAreaH / tileImg.height
    );
    const drawW = tileImg.width * scaleCover;
    const drawH = tileImg.height * scaleCover;
    const drawX = mapX + (mapCardWidth - drawW) / 2;
    const drawY = cardY + (mapAreaH - drawH) / 2;
    ctx.drawImage(tileImg, drawX, drawY, drawW, drawH);
  } else {
    drawFallbackMapTexture(ctx, mapX, cardY, mapCardWidth, mapAreaH);
  }

  // Pin lokasi merah di tengah mini-map
  drawRedLocationPin(
    ctx,
    mapX + mapCardWidth / 2,
    cardY + mapAreaH * 0.58,
    Math.round(mapCardWidth * 0.28)
  );

  // Strip Lat/Long gelap di bawah mini-map
  const stripY = cardY + mapAreaH;
  ctx.fillStyle = 'rgba(10, 15, 24, 0.84)';
  ctx.fillRect(mapX, stripY, mapCardWidth, coordStripH);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = `500 ${Math.round(21 * s)}px ${fontMono}`;
  ctx.textBaseline = 'middle';
  const coordPadX = Math.round(12 * s);
  const latText =
    options.geo.status === 'ready'
      ? `Lat ${options.geo.lat.toFixed(6)}°`
      : 'Lat —';
  const lngText =
    options.geo.status === 'ready'
      ? `Long ${options.geo.lng.toFixed(6)}°`
      : 'Long —';

  ctx.fillText(
    truncateSingleLine(ctx, latText, mapCardWidth - coordPadX * 2),
    mapX + coordPadX,
    stripY + coordStripH * 0.33
  );
  ctx.fillText(
    truncateSingleLine(ctx, lngText, mapCardWidth - coordPadX * 2),
    mapX + coordPadX,
    stripY + coordStripH * 0.72
  );
  ctx.restore();

  // Garis tipis halus di sekeliling mini-map
  ctx.save();
  drawRoundedRect(ctx, mapX, cardY, mapCardWidth, cardHeight, radius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(1, Math.round(1.5 * s));
  ctx.stroke();
  ctx.restore();

  // 3. Kartu Kanan: Tanggal, Jam, Kota/Provinsi (Emas), Alamat Lengkap, & Label Report
  ctx.save();
  drawRoundedRect(ctx, infoX, cardY, infoCardWidth, cardHeight, radius);
  ctx.fillStyle = 'rgba(10, 15, 24, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = Math.max(1, Math.round(1.5 * s));
  ctx.stroke();

  const innerPadX = Math.round(24 * s);
  const innerPadY = Math.round(20 * s);
  const textMaxW = infoCardWidth - innerPadX * 2;
  let cursorY = cardY + innerPadY;

  ctx.textBaseline = 'top';

  // Tanggal (Putih Bold Besar): contoh "7 Des, 2026"
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(35 * s)}px ${fontSans}`;
  ctx.fillText(
    formatWatermarkDate(options.capturedAt),
    infoX + innerPadX,
    cursorY
  );
  cursorY += Math.round(42 * s);

  // Hari & Jam: contoh "Sen, 5:22 PM • 17:22"
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `500 ${Math.round(24 * s)}px ${fontSans}`;
  ctx.fillText(
    `${formatWatermarkDayTime(options.capturedAt)} (${formatWatermarkTime24(
      options.capturedAt
    )})`,
    infoX + innerPadX,
    cursorY
  );
  cursorY += Math.round(38 * s);

  // Kabupaten / Provinsi (Kuning Emas Bold — persis referensi)
  ctx.fillStyle = '#FACC15';
  ctx.font = `700 ${Math.round(28 * s)}px ${fontSans}`;
  const cityDisplay =
    options.geo.status === 'ready'
      ? options.geo.cityLine
      : 'MAK Negeri Ende, Nusa Tenggara Timur';
  ctx.fillText(
    truncateSingleLine(ctx, cityDisplay, textMaxW),
    infoX + innerPadX,
    cursorY
  );
  cursorY += Math.round(37 * s);

  // Alamat Lengkap (Putih, maks 2 baris)
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `400 ${Math.round(24 * s)}px ${fontSans}`;
  const addressDisplay =
    options.geo.status === 'ready'
      ? options.geo.addressLine
      : 'Lokasi PKL Peserta MAK Negeri Ende, Indonesia';
  const addressLines = wrapTextLines(ctx, addressDisplay, textMaxW, 2);
  const lineH = Math.round(30 * s);
  addressLines.forEach((line, idx) => {
    ctx.fillText(line, infoX + innerPadX, cursorY + idx * lineH);
  });

  // Footer kanan bawah di dalam kartu: "Report: Sholat Maghrib"
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 ${Math.round(24 * s)}px ${fontSans}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    truncateSingleLine(ctx, options.reportLabel, textMaxW),
    infoX + infoCardWidth - innerPadX,
    cardY + cardHeight - Math.round(14 * s)
  );
  ctx.restore();
}

export async function captureStampedPhotoFromVideo(
  video: HTMLVideoElement,
  options: WatermarkOptions,
  mirrorHorizontal = false
): Promise<{ file: File; previewUrl: string }> {
  const width = video.videoWidth || 1080;
  const height = video.videoHeight || 1440;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Perangkat tidak mendukung pemrosesan kamera canvas.');
  }

  ctx.save();
  if (mirrorHorizontal) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, width, height);
  ctx.restore();

  await drawJurnalWatermarkOnCanvas(canvas, options);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Gagal menyimpan hasil tangkapan kamera.'));
      },
      'image/jpeg',
      0.92
    );
  });

  const d = options.capturedAt;
  const pad = (n: number) => String(n).padStart(2, '0');
  const fileName = `Jurnal_Ibadah_MAKN_${d.getFullYear()}${pad(
    d.getMonth() + 1
  )}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(
    d.getSeconds()
  )}.jpg`;

  const file = new File([blob], fileName, {
    type: 'image/jpeg',
    lastModified: d.getTime(),
  });
  const previewUrl = URL.createObjectURL(blob);

  return { file, previewUrl };
}

/**
 * Menempelkan watermark Jurnal Ibadah MAKN pada file foto (fallback kamera bawaan HP).
 */
export async function stampFileWithWatermark(
  sourceFile: File,
  options: WatermarkOptions
): Promise<{ file: File; previewUrl: string }> {
  const sourceUrl = URL.createObjectURL(sourceFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat foto dari kamera.'));
      el.src = sourceUrl;
    });

    const maxDim = 1920;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.round(img.naturalWidth * scale);
    const height = Math.round(img.naturalHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia.');

    ctx.drawImage(img, 0, 0, width, height);
    await drawJurnalWatermarkOnCanvas(canvas, options);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (res) => (res ? resolve(res) : reject(new Error('Gagal menyimpan foto.'))),
        'image/jpeg',
        0.92
      );
    });

    const d = options.capturedAt;
    const pad = (n: number) => String(n).padStart(2, '0');
    const fileName = `Jurnal_Ibadah_MAKN_${d.getFullYear()}${pad(
      d.getMonth() + 1
    )}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(
      d.getSeconds()
    )}.jpg`;

    const stampedFile = new File([blob], fileName, {
      type: 'image/jpeg',
      lastModified: d.getTime(),
    });
    const previewUrl = URL.createObjectURL(blob);
    return { file: stampedFile, previewUrl };
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

