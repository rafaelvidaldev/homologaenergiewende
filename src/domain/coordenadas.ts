export interface Coordenadas {
  latitude: number;
  longitude: number;
}

export function extrairCoordenadasDeTexto(texto: string): Coordenadas | null {
  const limpo = texto.trim();
  if (!limpo) return null;

  // Links do Google Maps com !3d<lat>!4d<lng>
  const match3d4d = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(limpo);
  if (match3d4d) {
    const lat = Number(match3d4d[1]);
    const lng = Number(match3d4d[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { latitude: lat, longitude: lng };
    }
  }

  // Par de coordenadas (-27.0080, -51.1520) ou URL ?q=-27.008,-51.152 / @-27.008,-51.152
  const matchPar = /(-?\d{1,2}[.,]\d{3,})[\s,;]+(-?\d{1,3}[.,]\d{3,})/.exec(limpo);
  if (matchPar) {
    const lat = Number((matchPar[1] ?? '').replace(',', '.'));
    const lng = Number((matchPar[2] ?? '').replace(',', '.'));
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return { latitude: lat, longitude: lng };
    }
  }

  return null;
}
