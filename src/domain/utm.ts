export interface CoordenadasUtm {
  easting: number; // UTM X (metros)
  northing: number; // UTM Y (metros)
  fuso: number; // 1..60
  hemisferio: 'Sul' | 'Norte';
  zonaCompleta: string; // ex.: 22S
  datum: 'SIRGAS 2000';
}

// Parâmetros oficiais do elipsoide GRS80 (SIRGAS 2000)
const A = 6378137.0;
const F = 1 / 298.257222101;
const K0 = 0.9996;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);

export function converterLatLngParaUtm(latitude: number, longitude: number): CoordenadasUtm {
  const latRad = (latitude * Math.PI) / 180;
  const lngRad = (longitude * Math.PI) / 180;

  const fuso = Math.floor((longitude + 180) / 6) + 1;
  const meridianoCentral = ((fuso - 1) * 6 - 180 + 3) * (Math.PI / 180);

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const tanLat = Math.tan(latRad);

  const N = A / Math.sqrt(1 - E2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = EP2 * cosLat * cosLat;
  const Aterm = cosLat * (lngRad - meridianoCentral);

  const M =
    A *
    ((1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 * E2 * E2) / 256) * latRad -
      ((3 * E2) / 8 + (3 * E2 * E2) / 32 + (45 * E2 * E2 * E2) / 1024) * Math.sin(2 * latRad) +
      ((15 * E2 * E2) / 256 + (45 * E2 * E2 * E2) / 1024) * Math.sin(4 * latRad) -
      ((35 * E2 * E2 * E2) / 3072) * Math.sin(6 * latRad));

  const eastingRaw =
    K0 *
      N *
      (Aterm +
        ((1 - T + C) * Aterm ** 3) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aterm ** 5) / 120) +
    500000.0;

  let northingRaw =
    K0 *
    (M +
      N *
        tanLat *
        ((Aterm * Aterm) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Aterm ** 4) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aterm ** 6) / 720));

  const hemisferio: 'Sul' | 'Norte' = latitude < 0 ? 'Sul' : 'Norte';
  if (latitude < 0) {
    northingRaw += 10000000.0;
  }

  return {
    easting: Math.round(eastingRaw * 100) / 100,
    northing: Math.round(northingRaw * 100) / 100,
    fuso,
    hemisferio,
    zonaCompleta: `${fuso}${hemisferio === 'Sul' ? 'S' : 'N'}`,
    datum: 'SIRGAS 2000',
  };
}

export function formatarMetrosUtm(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(valor);
}

export function formatarUtmCompleto(utm: CoordenadasUtm): string {
  return `UTM X: ${formatarMetrosUtm(utm.easting)} m | UTM Y: ${formatarMetrosUtm(utm.northing)} m | Fuso ${utm.fuso} (${utm.hemisferio}) | ${utm.datum}`;
}
