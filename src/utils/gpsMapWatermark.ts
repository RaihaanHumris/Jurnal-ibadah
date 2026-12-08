import type { GpsLocationInfo } from './gpsLocation';

const HARI_SINGKAT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;
const BULAN_SINGKAT_ID = [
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

/**
 * Format tanggal persis seperti contoh GPS MAP CAMERA: "25 Nov, 2026"
 */
export function formatGpsDateLine(date: Date): string {
  const day = date.getDate();
  const month = BULAN_SINGKAT_ID[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month}, ${year}`;
}

/**
 * Format hari & jam persis seperti contoh GPS MAP CAMERA: "Rab, 6:09 PM"
 */
export function formatGpsDayTimeLine(date: Date): string {
  const dayName = HARI_SINGKAT_ID[date.getDay()];
  const rawHours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = rawHours >= 12 ? 'PM' : 'AM';
  const hours12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
  return `${dayName}, ${hours12}:${minutes} ${suffix}`;
}

export function formatLatLine(lat: number): string {
  return `Lat ${lat.toFixed(6)}°`;
}

export function formatLongLine(lng: number): string {
  return `Long ${lng.toFixed(6)}°`;
}

function drawRoundedRectPath(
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
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}...`;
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
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        lines.push(truncateLine(ctx, rest, maxWidth));
        return lines;
      }
    }
  }
  lines.push(truncateLine(ctx, current, maxWidth));
  return lines.slice(0, maxLines);
}

/**
 * Fallback visual peta satelit apabila sedang offline atau tile eksternal terblokir.
 */
function drawStylizedSatelliteFallback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#364a38');
  grad.addColorStop(0.5, '#4c5942');
  grad.addColorStop(1, '#313d34');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Pola blok bangunan & lahan
  ctx.fillStyle = 'rgba(186, 174, 152, 0.25)';
  const cell = Math.max(10, w * 0.14);
  for (let gx = x + cell * 0.4; gx < x + w; gx += cell * 1.4) {
    for (let gy = y + cell * 0.3; gy < y + h * 0.72; gy += cell * 1.25) {
      ctx.fillRect(gx, gy, cell * 0.85, cell * 0.65);
    }
  }

  // Garis jalan samar
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
  ctx.lineWidth = Math.max(2, w * 0.025);
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.42);
  ctx.lineTo(x + w, y + h * 0.36);
  ctx.moveTo(x + w * 0.46, y);
  ctx.lineTo(x + w * 0.56, y + h);
  ctx.stroke();
}

/**
 * Menggambar pin lokasi merah khas GPS MAP CAMERA persis di tengah peta satelit.
 */
function drawRedMapPin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  tipY: number,
  pinHeight: number
) {
  const headRadius = pinHeight * 0.36;
  const headCy = tipY - pinHeight + headRadius;

  ctx.save();
  // Bayangan lembut pin
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = pinHeight * 0.18;
  ctx.shadowOffsetY = pinHeight * 0.06;

  // Bentuk tetesan merah
  ctx.beginPath();
  ctx.arc(cx, headCy, headRadius, Math.PI * 0.82, Math.PI * 0.18, false);
  ctx.lineTo(cx, tipY);
  ctx.closePath();

  const pinGrad = ctx.createRadialGradient(
    cx - headRadius * 0.25,
    headCy - headRadius * 0.25,
    headRadius * 0.1,
    cx,
    headCy,
    headRadius * 1.15
  );
  pinGrad.addColorStop(0, '#ef4444');
  pinGrad.addColorStop(0.65, '#dc2626');
  pinGrad.addColorStop(1, '#991b1b');
  ctx.fillStyle = pinGrad;
  ctx.fill();

  ctx.restore();

  // Lingkaran hitam dengan pinggiran tipis di tengah kepala pin (seperti contoh foto)
  ctx.beginPath();
  ctx.arc(cx, headCy, headRadius * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, pinHeight * 0.045);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, headCy, headRadius * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = '#dc2626';
  ctx.fill();
}

/**
 * Menggambar ikon peta lipat kecil + pin pada badge "GPS MAP CAMERA".
 */
function drawBadgeMapIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
) {
  ctx.save();
  drawRoundedRectPath(ctx, x, y, size, size, size * 0.18);
  ctx.clip();

  // Latar biru muda & hijau peta
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(x, y, size, size);

  ctx.fillStyle = '#86efac';
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.35);
  ctx.lineTo(x + size * 0.55, y + size * 0.15);
  ctx.lineTo(x + size, y + size * 0.55);
  ctx.lineTo(x + size, y + size);
  ctx.lineTo(x, y + size);
  ctx.closePath();
  ctx.fill();

  // Jalan diagonal kuning
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = Math.max(1.5, size * 0.14);
  ctx.beginPath();
  ctx.moveTo(x - size * 0.1, y + size * 0.85);
  ctx.lineTo(x + size * 1.1, y + size * 0.22);
  ctx.stroke();

  // Pin oranye-kuning mini di tengah ikon
  const cx = x + size * 0.52;
  const cy = y + size * 0.42;
  const r = size * 0.2;
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.85, Math.PI * 0.15, false);
  ctx.lineTo(cx, y + size * 0.82);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export interface DrawGpsMapWatermarkOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  date: Date;
  location: GpsLocationInfo;
  reportText: string;
  satelliteCanvas: HTMLCanvasElement | null;
}

/**
 * Menggambar overlay GPS MAP CAMERA ke canvas dengan tata letak, tipografi,
 * peta satelit + pin merah, koordinat Lat/Long, tanggal/jam, wilayah kuning emas,
 * alamat lengkap, dan label Report persis seperti foto referensi.
 */
export function drawGpsMapWatermark({
  ctx,
  width,
  height,
  date,
  location,
  reportText,
  satelliteCanvas,
}: DrawGpsMapWatermarkOptions) {
  // Skala proporsional berbasis sisi pendek agar tetap rapi di portrait maupun landscape
  const refWidth = Math.min(width, height * 0.82);
  const marginX = Math.round(width * 0.018);
  const marginBottom = Math.round(height * 0.02);
  const gap = Math.round(width * 0.015);
  const radius = Math.round(refWidth * 0.02);

  const usableWidth = width - marginX * 2;
  const mapWidth = Math.round(usableWidth * 0.285);
  const cardWidth = usableWidth - mapWidth - gap;

  // Ukuran tipografi yang seimbang seperti contoh foto
  const dateFontSize = Math.max(15, Math.round(refWidth * 0.036));
  const dayTimeFontSize = Math.max(12, Math.round(refWidth * 0.025));
  const regionFontSize = Math.max(13, Math.round(refWidth * 0.031));
  const addressFontSize = Math.max(12, Math.round(refWidth * 0.029));
  const reportFontSize = Math.max(12, Math.round(refWidth * 0.029));
  const latLongFontSize = Math.max(11, Math.round(refWidth * 0.026));

  const cardPadX = Math.round(refWidth * 0.026);
  const cardPadY = Math.round(refWidth * 0.022);
  const textMaxWidth = cardWidth - cardPadX * 2;

  const fontFamily = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  // Hitung tinggi konten teks pada kartu kanan
  ctx.font = `500 ${addressFontSize}px ${fontFamily}`;
  const addressLines = wrapTextLines(ctx, location.addressLine || '-', textMaxWidth, 2);

  const lineGapSmall = Math.round(refWidth * 0.009);
  const sectionGap = Math.round(refWidth * 0.02);

  const trimmedReport = reportText.trim();
  const contentHeight =
    cardPadY +
    dateFontSize +
    lineGapSmall +
    dayTimeFontSize +
    sectionGap +
    regionFontSize +
    lineGapSmall * 1.1 +
    addressLines.length * (addressFontSize * 1.24) +
    (trimmedReport ? lineGapSmall * 1.2 + reportFontSize : 0) +
    cardPadY;

  const boxHeight = Math.max(Math.round(mapWidth * 0.96), Math.round(contentHeight));
  const boxTopY = height - marginBottom - boxHeight;

  // =========================================================================
  // 1. BADGE "GPS MAP CAMERA" DI KANAN ATAS KARTU INFO
  // =========================================================================
  const badgeIconSize = Math.max(20, Math.round(refWidth * 0.044));
  const badgeTopFontSize = Math.max(11, Math.round(refWidth * 0.025));
  const badgeSubFontSize = Math.max(10, Math.round(refWidth * 0.021));
  const badgePadX = Math.round(refWidth * 0.016);
  const badgePadY = Math.round(refWidth * 0.011);
  const badgeGap = Math.round(refWidth * 0.014);

  ctx.font = `700 ${badgeTopFontSize}px ${fontFamily}`;
  const topLabelWidth = ctx.measureText('GPS MAP').width;
  ctx.font = `600 ${badgeSubFontSize}px ${fontFamily}`;
  const subLabelWidth = ctx.measureText('CAMERA').width;
  const badgeTextWidth = Math.max(topLabelWidth, subLabelWidth);

  const badgeWidth = badgePadX * 2 + badgeIconSize + badgeGap + badgeTextWidth;
  const badgeHeight = Math.max(
    badgeIconSize + badgePadY * 2,
    badgeTopFontSize + badgeSubFontSize + badgePadY * 2 + 2
  );
  const badgeX = width - marginX - badgeWidth;
  const badgeY = boxTopY - Math.round(refWidth * 0.016) - badgeHeight;

  ctx.save();
  drawRoundedRectPath(ctx, badgeX, badgeY, badgeWidth, badgeHeight, radius * 0.7);
  ctx.fillStyle = 'rgba(15, 20, 26, 0.58)';
  ctx.fill();

  drawBadgeMapIcon(
    ctx,
    badgeX + badgePadX,
    badgeY + (badgeHeight - badgeIconSize) / 2,
    badgeIconSize
  );

  const badgeTextX = badgeX + badgePadX + badgeIconSize + badgeGap;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${badgeTopFontSize}px ${fontFamily}`;
  ctx.fillText('GPS MAP', badgeTextX, badgeY + badgePadY - 1);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = `500 ${badgeSubFontSize}px ${fontFamily}`;
  ctx.fillText(
    'CAMERA',
    badgeTextX,
    badgeY + badgePadY + badgeTopFontSize + 1
  );
  ctx.restore();

  // =========================================================================
  // 2. KOTAK PETA SATELIT KIRI + PIN MERAH + LAT/LONG
  // =========================================================================
  const mapX = marginX;
  const mapY = boxTopY;

  ctx.save();
  drawRoundedRectPath(ctx, mapX, mapY, mapWidth, boxHeight, radius);
  ctx.clip();

  if (satelliteCanvas) {
    // Cover-crop agar peta satelit penuh dan tetap terpusat di pin
    const srcW = satelliteCanvas.width;
    const srcH = satelliteCanvas.height;
    const scale = Math.max(mapWidth / srcW, boxHeight / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const drawX = mapX + (mapWidth - drawW) / 2;
    const drawY = mapY + (boxHeight - drawH) / 2;
    ctx.drawImage(satelliteCanvas, drawX, drawY, drawW, drawH);
  } else {
    drawStylizedSatelliteFallback(ctx, mapX, mapY, mapWidth, boxHeight);
  }

  // Strip gelap bawah untuk Lat & Long
  const latBarHeight = Math.round(latLongFontSize * 2.85 + refWidth * 0.016);
  const latBarY = mapY + boxHeight - latBarHeight;

  ctx.fillStyle = 'rgba(10, 12, 16, 0.78)';
  ctx.fillRect(mapX, latBarY, mapWidth, latBarHeight);

  // Pin merah di pusat area peta di atas strip Lat/Long
  const visibleMapH = boxHeight - latBarHeight;
  const pinHeight = Math.max(22, Math.round(mapWidth * 0.25));
  drawRedMapPin(
    ctx,
    mapX + mapWidth / 2,
    mapY + visibleMapH * 0.58 + pinHeight * 0.35,
    pinHeight
  );

  // Teks Lat & Long
  const latPadX = Math.round(mapWidth * 0.06);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `500 ${latLongFontSize}px ${fontFamily}`;

  const latText = truncateLine(
    ctx,
    formatLatLine(location.lat),
    mapWidth - latPadX * 2
  );
  const longText = truncateLine(
    ctx,
    formatLongLine(location.lng),
    mapWidth - latPadX * 2
  );

  const latTextStartY =
    latBarY + (latBarHeight - (latLongFontSize * 2 + latLongFontSize * 0.32)) / 2;
  ctx.fillText(latText, mapX + latPadX, latTextStartY);
  ctx.fillText(
    longText,
    mapX + latPadX,
    latTextStartY + latLongFontSize * 1.3
  );

  ctx.restore();

  // =========================================================================
  // 3. KARTU INFORMASI KANAN (TANGGAL, JAM, WILAYAH EMAS, ALAMAT, REPORT)
  // =========================================================================
  const cardX = mapX + mapWidth + gap;
  const cardY = boxTopY;

  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardWidth, boxHeight, radius);
  ctx.fillStyle = 'rgba(12, 15, 20, 0.72)';
  ctx.fill();

  let cursorY = cardY + cardPadY;
  const textX = cardX + cardPadX;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Baris 1: Tanggal ("25 Nov, 2026")
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 ${dateFontSize}px ${fontFamily}`;
  ctx.fillText(formatGpsDateLine(date), textX, cursorY);
  cursorY += dateFontSize + lineGapSmall;

  // Baris 2: Hari & Jam ("Rab, 6:09 PM")
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = `500 ${dayTimeFontSize}px ${fontFamily}`;
  ctx.fillText(formatGpsDayTimeLine(date), textX, cursorY);
  cursorY += dayTimeFontSize + sectionGap;

  // Baris 3: Kabupaten/Kota & Provinsi (Warna Kuning Emas seperti contoh)
  ctx.fillStyle = '#FACC15';
  ctx.font = `700 ${regionFontSize}px ${fontFamily}`;
  const regionText = truncateLine(
    ctx,
    location.regionLine || 'Lokasi GPS Aktif',
    textMaxWidth
  );
  ctx.fillText(regionText, textX, cursorY);
  cursorY += regionFontSize + lineGapSmall * 1.1;

  // Baris 4-5: Alamat Jalan Lengkap (maks. 2 baris putih)
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `500 ${addressFontSize}px ${fontFamily}`;
  for (const line of addressLines) {
    ctx.fillText(line, textX, cursorY);
    cursorY += addressFontSize * 1.24;
  }

  // Baris Bawah Kanan: "Report: Work Progress"
  if (trimmedReport) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `500 ${reportFontSize}px ${fontFamily}`;
    const reportDisplay = truncateLine(ctx, trimmedReport, textMaxWidth);
    ctx.fillText(
      reportDisplay,
      cardX + cardWidth - cardPadX,
      cardY + boxHeight - cardPadY * 0.85
    );
  }

  ctx.restore();
}
