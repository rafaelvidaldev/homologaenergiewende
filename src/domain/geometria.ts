export type TipoDemarcacao = 'poligono' | 'linha' | 'ponto';

export type CategoriaDemarcacao =
  | 'area_modulos'
  | 'limite_terreno'
  | 'area_instalacao'
  | 'outro';

export interface DemarcacaoMapa {
  id: string;
  tipo: TipoDemarcacao;
  categoria: CategoriaDemarcacao;
  rotulo: string;
  coordenadas: [number, number][]; // [lat, lng]
  areaM2?: number;
  distanciaM?: number;
}

export const CORES_DEMARCACAO: Record<
  CategoriaDemarcacao,
  { stroke: string; fill: string; label: string }
> = {
  area_modulos: {
    stroke: '#0B1E6D',
    fill: '#FFC400',
    label: 'Área dos módulos fotovoltaicos',
  },
  limite_terreno: {
    stroke: '#15803D',
    fill: '#22C55E',
    label: 'Limites do terreno',
  },
  area_instalacao: {
    stroke: '#7C3AED',
    fill: '#A78BFA',
    label: 'Outra área de instalação',
  },
  outro: {
    stroke: '#EA580C',
    fill: '#FB923C',
    label: 'Outras demarcações',
  },
};

const RAIO_TERRA_M = 6371008.8;

function paraRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calcularDistanciaEntrePontos(
  p1: [number, number],
  p2: [number, number],
): number {
  const dLat = paraRad(p2[0] - p1[0]);
  const dLng = paraRad(p2[1] - p1[1]);
  const lat1 = paraRad(p1[0]);
  const lat2 = paraRad(p2[0]);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return RAIO_TERRA_M * c;
}

export function calcularDistanciaMetros(pontos: readonly [number, number][]): number {
  if (pontos.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < pontos.length; i++) {
    const anterior = pontos[i - 1];
    const atual = pontos[i];
    if (anterior && atual) {
      total += calcularDistanciaEntrePontos(anterior, atual);
    }
  }
  return Math.round(total * 100) / 100;
}

/**
 * Calcula a área de um polígono em metros quadrados usando projeção local tangente
 * (precisão sub-centimétrica para telhados e terrenos).
 */
export function calcularAreaMetrosQuadrados(pontos: readonly [number, number][]): number {
  if (pontos.length < 3) return 0;

  let latMedia = 0;
  let lngMedia = 0;
  for (const [lat, lng] of pontos) {
    latMedia += lat;
    lngMedia += lng;
  }
  latMedia /= pontos.length;
  lngMedia /= pontos.length;

  const cosLat0 = Math.cos(paraRad(latMedia));
  const projetados = pontos.map(([lat, lng]) => ({
    x: paraRad(lng - lngMedia) * RAIO_TERRA_M * cosLat0,
    y: paraRad(lat - latMedia) * RAIO_TERRA_M,
  }));

  let soma = 0;
  for (let i = 0; i < projetados.length; i++) {
    const p1 = projetados[i]!;
    const p2 = projetados[(i + 1) % projetados.length]!;
    soma += p1.x * p2.y - p2.x * p1.y;
  }

  return Math.round((Math.abs(soma) / 2) * 100) / 100;
}
