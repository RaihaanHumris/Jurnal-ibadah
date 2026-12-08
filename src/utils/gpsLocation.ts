export interface GpsLocationInfo {
  lat: number;
  lng: number;
  regionLine: string; // Contoh: "Kabupaten Ende, Nusa Tenggara Timur"
  addressLine: string; // Contoh: "Jalan Soekarno, Ende Selatan, Kabupaten Ende, Nusa Tenggara Timur, Indonesia"
  accuracyMeters?: number;
  source: 'gps' | 'default' | 'manual';
}

// Koordinat default area MAK Negeri Ende sebagai fallback awal sebelum GPS terkunci
export const DEFAULT_GPS_LOCATION: GpsLocationInfo = {
  lat: -8.843215,
  lng: 121.662348,
  regionLine: 'Kabupaten Ende, Nusa Tenggara Timur',
  addressLine:
    'Ende, Kabupaten Ende, Nusa Tenggara Timur, Indonesia',
  source: 'default',
};

export interface SatelliteTileData {
  centerImage: HTMLImageElement | null;
  tileUrl: string;
  offsetXRatio: number; // posisi titik GPS di dalam tile (0..1)
  offsetYRatio: number;
}

/**
 * Konversi koordinat (lat, lng) ke koordinat tile Web Mercator (x, y) beserta posisi fraksional.
 */
export function latLngToTileCoords(lat: number, lng: number, zoom: number) {
  const latRad = (lat * Math.PI) / 180;
  const n = Math.pow(2, zoom);
  const xFloat = ((lng + 180) / 360) * n;
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const offsetXRatio = xFloat - tileX;
  const offsetYRatio = yFloat - tileY;

  return { tileX, tileY, offsetXRatio, offsetYRatio };
}

export function getSatelliteTileUrl(
  lat: number,
  lng: number,
  zoom = 17
): { url: string; offsetXRatio: number; offsetYRatio: number } {
  const { tileX, tileY, offsetXRatio, offsetYRatio } = latLngToTileCoords(
    lat,
    lng,
    zoom
  );
  // Esri World Imagery mendukung CORS (Access-Control-Allow-Origin: *) sehingga aman untuk canvas.toBlob()
  const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${tileY}/${tileX}`;
  return { url, offsetXRatio, offsetYRatio };
}

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => {
      resolve(null);
    }, 6000);

    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Memuat grid 3x3 tile satelit di sekitar koordinat agar titik GPS selalu tepat di tengah
 * tanpa terpotong di tepi tile, lalu menggabungkannya ke offscreen canvas.
 */
export async function loadCenteredSatelliteMapCanvas(
  lat: number,
  lng: number,
  zoom = 17
): Promise<HTMLCanvasElement | null> {
  const { tileX, tileY, offsetXRatio, offsetYRatio } = latLngToTileCoords(
    lat,
    lng,
    zoom
  );
  const tileSize = 256;

  // Muat 3x3 tile di sekitar (tileX, tileY) agar crop selalu terpusat pada pin GPS
  const offsets = [-1, 0, 1];
  const jobs: Promise<{ dx: number; dy: number; img: HTMLImageElement | null }>[] =
    [];

  for (const dy of offsets) {
    for (const dx of offsets) {
      const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${
        tileY + dy
      }/${tileX + dx}`;
      jobs.push(loadCorsImage(url).then((img) => ({ dx, dy, img })));
    }
  }

  const results = await Promise.all(jobs);
  const hasCenter = results.some((r) => r.dx === 0 && r.dy === 0 && r.img);
  if (!hasCenter) {
    return null;
  }

  const outputSize = 384;
  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Posisi GPS pada grid 3x3: pusat berada di tile (1, 1) + offset
  const gpsPxX = (1 + offsetXRatio) * tileSize;
  const gpsPxY = (1 + offsetYRatio) * tileSize;
  const originX = outputSize / 2 - gpsPxX;
  const originY = outputSize / 2 - gpsPxY;

  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 0, outputSize, outputSize);

  for (const { dx, dy, img } of results) {
    if (!img) continue;
    const drawX = originX + (dx + 1) * tileSize;
    const drawY = originY + (dy + 1) * tileSize;
    ctx.drawImage(img, drawX, drawY, tileSize, tileSize);
  }

  return canvas;
}

/**
 * Reverse geocode koordinat ke format alamat Indonesia:
 * - regionLine: "Kabupaten Sleman, Daerah Istimewa Yogyakarta"
 * - addressLine: "Jalan Utama, Depok, Kabupaten Sleman, Daerah Istimewa Yogyakarta, Indonesia"
 */
export async function reverseGeocodeIndonesia(
  lat: number,
  lng: number
): Promise<{ regionLine: string; addressLine: string }> {
  // 1. Coba OpenStreetMap Nominatim (detail jalan & kecamatan lengkap)
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=id&zoom=18`,
      {
        headers: {
          Accept: 'application/json',
        },
      }
    );

    if (res.ok) {
      const data = (await res.json()) as {
        display_name?: string;
        address?: {
          road?: string;
          pedestrian?: string;
          residential?: string;
          neighbourhood?: string;
          suburb?: string;
          village?: string;
          city_district?: string;
          county?: string;
          city?: string;
          town?: string;
          municipality?: string;
          state?: string;
          country?: string;
        };
      };

      const addr = data.address;
      if (addr) {
        const regencyOrCity =
          addr.county || addr.city || addr.town || addr.municipality || '';
        const province = addr.state || '';
        const regionParts = [regencyOrCity, province].filter(Boolean);
        const regionLine =
          regionParts.join(', ') ||
          data.display_name?.split(',').slice(0, 2).join(',').trim() ||
          'Lokasi Terdeteksi';

        const road =
          addr.road ||
          addr.pedestrian ||
          addr.residential ||
          addr.neighbourhood ||
          '';
        const district =
          addr.city_district || addr.suburb || addr.village || '';
        const country = addr.country || 'Indonesia';

        const addressParts = [
          road,
          district,
          regencyOrCity,
          province,
          country,
        ].filter((part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx);

        const addressLine =
          addressParts.join(', ') || data.display_name || regionLine;

        return { regionLine, addressLine };
      }
    }
  } catch {
    // Lanjut ke fallback BigDataCloud
  }

  // 2. Fallback BigDataCloud free client reverse geocoder
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=id`
    );
    if (res.ok) {
      const data = (await res.json()) as {
        locality?: string;
        city?: string;
        principalSubdivision?: string;
        countryName?: string;
      };
      const city = data.city || data.locality || '';
      const province = data.principalSubdivision || '';
      const country = data.countryName || 'Indonesia';
      const regionLine =
        [city, province].filter(Boolean).join(', ') || 'Lokasi GPS Aktif';
      const addressLine =
        [data.locality, city, province, country]
          .filter((p, i, a) => Boolean(p) && a.indexOf(p) === i)
          .join(', ') || regionLine;
      return { regionLine, addressLine };
    }
  } catch {
    // Abaikan jika offline
  }

  return {
    regionLine: 'Lokasi GPS Terdeteksi',
    addressLine: `Koordinat ${lat.toFixed(6)}, ${lng.toFixed(6)}`,
  };
}

export function requestCurrentGpsPosition(): Promise<{
  lat: number;
  lng: number;
  accuracy: number;
}> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Browser ini tidak mendukung GPS / Geolocation.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Izin lokasi ditolak. Izinkan akses lokasi di browser agar peta & alamat GPS muncul otomatis.'
            )
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(
            new Error(
              'Sinyal GPS belum tersedia. Pastikan layanan lokasi perangkat aktif.'
            )
          );
        } else {
          reject(
            new Error(
              'Waktu pencarian lokasi habis. Tekan Perbarui GPS atau ubah alamat manual.'
            )
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 30000,
      }
    );
  });
}
