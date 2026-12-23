export type TipoDemarcacao = 'poligono' | 'linha' | 'ponto';

export type CategoriaDemarcacao =
  | 'area_modulos'
  | 'limite_terreno'
  | 'area_instalacao'
  | 'outro';

export interface ConfigArranjoPlacas {
  linhas: number;
  colunas: number;
  larguraM: number;
  alturaM: number;
  espacamentoM: number;
  anguloGraus: number;
  orientacao: 'retrato' | 'paisagem';
}

export interface DemarcacaoMapa {
  id: string;
  tipo: TipoDemarcacao;
  categoria: CategoriaDemarcacao;
  rotulo: string;
  cor?: string;
  coordenadas: [number, number][]; // [lat, lng]
  areaM2?: number;
  distanciaM?: number;
  placas?: ConfigArranjoPlacas;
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

export function criarRetanguloDeDoisPontos(
  p1: [number, number],
  p2: [number, number],
): [number, number][] {
  return [
    [p1[0], p1[1]],
    [p1[0], p2[1]],
    [p2[0], p2[1]],
    [p2[0], p1[1]],
  ];
}

export function rotacionarPontos(
  pontos: readonly [number, number][],
  graus: number,
): [number, number][] {
  if (pontos.length < 2) return pontos.map((p) => [p[0], p[1]]);
  let latMedia = 0;
  let lngMedia = 0;
  for (const [lat, lng] of pontos) {
    latMedia += lat;
    lngMedia += lng;
  }
  latMedia /= pontos.length;
  lngMedia /= pontos.length;

  const cosLat0 = Math.cos(paraRad(latMedia));
  const rad = paraRad(graus);
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  return pontos.map(([lat, lng]) => {
    const x = paraRad(lng - lngMedia) * RAIO_TERRA_M * cosLat0;
    const y = paraRad(lat - latMedia) * RAIO_TERRA_M;
    const xr = x * cosA - y * sinA;
    const yr = x * sinA + y * cosA;
    const novoLat = latMedia + (yr / RAIO_TERRA_M) * (180 / Math.PI);
    const novoLng = lngMedia + (xr / (RAIO_TERRA_M * cosLat0)) * (180 / Math.PI);
    return [Number(novoLat.toFixed(6)), Number(novoLng.toFixed(6))];
  });
}

export function duplicarDemarcacao(
  dem: DemarcacaoMapa,
  novoId: string,
  offsetDeg = 0.00004,
): DemarcacaoMapa {
  return {
    ...dem,
    id: novoId,
    rotulo: `${dem.rotulo} (cópia)`,
    coordenadas: dem.coordenadas.map(([lat, lng]) => [
      Number((lat + offsetDeg).toFixed(6)),
      Number((lng + offsetDeg).toFixed(6)),
    ]),
  };
}

export function calcularLados(
  pontos: readonly [number, number][],
  fechado: boolean,
): { meio: [number, number]; metros: number }[] {
  if (pontos.length < 2) return [];
  const limite = fechado ? pontos.length : pontos.length - 1;
  const lados: { meio: [number, number]; metros: number }[] = [];
  for (let i = 0; i < limite; i++) {
    const p1 = pontos[i]!;
    const p2 = pontos[(i + 1) % pontos.length]!;
    if (!p1 || !p2) continue;
    lados.push({
      meio: [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2],
      metros: Math.round(calcularDistanciaEntrePontos(p1, p2) * 100) / 100,
    });
  }
  return lados;
}

export function encontrarVerticeProximo(
  ponto: [number, number],
  demarcacoes: readonly DemarcacaoMapa[],
  toleranciaMetros: number,
  ignorarDemId?: string,
): [number, number] | null {
  let melhor: [number, number] | null = null;
  let menorDist = toleranciaMetros;
  for (const dem of demarcacoes) {
    if (ignorarDemId && dem.id === ignorarDemId) continue;
    for (const v of dem.coordenadas) {
      const d = calcularDistanciaEntrePontos(ponto, v);
      if (d <= menorDist) {
        menorDist = d;
        melhor = v;
      }
    }
  }
  return melhor;
}

export function transladarPontos(
  pontos: readonly [number, number][],
  dLat: number,
  dLng: number,
): [number, number][] {
  return pontos.map(([lat, lng]) => [
    Number((lat + dLat).toFixed(6)),
    Number((lng + dLng).toFixed(6)),
  ]);
}

export function inserirVerticeEmAresta(
  pontos: readonly [number, number][],
  indiceAresta: number,
  novoPonto: [number, number],
): [number, number][] {
  const copia = pontos.map((p) => [p[0], p[1]] as [number, number]);
  copia.splice(indiceAresta + 1, 0, novoPonto);
  return copia;
}

export function calcularCentroide(pontos: readonly [number, number][]): [number, number] {
  if (pontos.length === 0) return [0, 0];
  let sLat = 0;
  let sLng = 0;
  for (const [lat, lng] of pontos) {
    sLat += lat;
    sLng += lng;
  }
  return [
    Number((sLat / pontos.length).toFixed(6)),
    Number((sLng / pontos.length).toFixed(6)),
  ];
}

/**
 * Calcula o ângulo (em graus, -180..180) da maior aresta de um polígono,
 * permitindo alinhar automaticamente fileiras de placas ao beiral do telhado.
 */
export function calcularAnguloMaiorAresta(pontos: readonly [number, number][]): number {
  if (pontos.length < 2) return 0;
  const [lat0] = calcularCentroide(pontos);
  const cosLat0 = Math.cos(paraRad(lat0));
  let maiorDist = -1;
  let melhorAngulo = 0;

  for (let i = 0; i < pontos.length; i++) {
    const p1 = pontos[i]!;
    const p2 = pontos[(i + 1) % pontos.length]!;
    const dx = paraRad(p2[1] - p1[1]) * RAIO_TERRA_M * cosLat0;
    const dy = paraRad(p2[0] - p1[0]) * RAIO_TERRA_M;
    const dist = Math.hypot(dx, dy);
    if (dist > maiorDist) {
      maiorDist = dist;
      melhorAngulo = (Math.atan2(dy, dx) * 180) / Math.PI;
    }
  }

  return Math.round(melhorAngulo);
}

/**
 * Gera os polígonos individuais de cada placa fotovoltaica e o contorno externo
 * do arranjo em escala métrica real ao redor de `centro`.
 */
export function gerarArranjoPlacas(
  centro: [number, number],
  config: ConfigArranjoPlacas,
): {
  contorno: [number, number][];
  placas: [number, number][][];
  areaTotalM2: number;
  totalPlacas: number;
} {
  const linhas = Math.max(1, Math.min(30, Math.round(config.linhas)));
  const colunas = Math.max(1, Math.min(50, Math.round(config.colunas)));
  const wBase = Math.max(0.4, config.larguraM);
  const hBase = Math.max(0.4, config.alturaM);
  const w = config.orientacao === 'paisagem' ? Math.max(wBase, hBase) : Math.min(wBase, hBase);
  const h = config.orientacao === 'paisagem' ? Math.min(wBase, hBase) : Math.max(wBase, hBase);
  const gap = Math.max(0, config.espacamentoM);

  const larguraTotal = colunas * w + (colunas - 1) * gap;
  const alturaTotal = linhas * h + (linhas - 1) * gap;

  const [lat0, lng0] = centro;
  const cosLat0 = Math.cos(paraRad(lat0));
  const rad = paraRad(config.anguloGraus);
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const paraLatLng = (x: number, y: number): [number, number] => {
    const xr = x * cosA - y * sinA;
    const yr = x * sinA + y * cosA;
    const lat = lat0 + (yr / RAIO_TERRA_M) * (180 / Math.PI);
    const lng = lng0 + (xr / (RAIO_TERRA_M * cosLat0)) * (180 / Math.PI);
    return [Number(lat.toFixed(7)), Number(lng.toFixed(7))];
  };

  const x0 = -larguraTotal / 2;
  const y0 = alturaTotal / 2;

  const contorno: [number, number][] = [
    paraLatLng(x0, y0),
    paraLatLng(x0 + larguraTotal, y0),
    paraLatLng(x0 + larguraTotal, y0 - alturaTotal),
    paraLatLng(x0, y0 - alturaTotal),
  ];

  const placas: [number, number][][] = [];
  for (let r = 0; r < linhas; r++) {
    for (let c = 0; c < colunas; c++) {
      const px = x0 + c * (w + gap);
      const py = y0 - r * (h + gap);
      placas.push([
        paraLatLng(px, py),
        paraLatLng(px + w, py),
        paraLatLng(px + w, py - h),
        paraLatLng(px, py - h),
      ]);
    }
  }

  return {
    contorno,
    placas,
    areaTotalM2: Math.round(linhas * colunas * w * h * 100) / 100,
    totalPlacas: linhas * colunas,
  };
}
