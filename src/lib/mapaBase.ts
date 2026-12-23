import type { StyleSpecification } from 'maplibre-gl';
import {
  CORES_DEMARCACAO,
  gerarArranjoPlacas,
  type DemarcacaoMapa,
} from '@/domain/geometria';
import { formatarNumero } from '@/domain/formatadores';

export type CamadaBaseId = 'hibrido' | 'satelite' | 'esri' | 'ruas' | 'osm';

export interface CamadaBaseConfig {
  id: CamadaBaseId;
  nome: string;
  tiles: string[];
  maxzoom: number;
  attribution: string;
}

export const ZOOM_NATIVO_IMAGEM = 18;

export const CAMADAS_BASE: CamadaBaseConfig[] = [
  {
    id: 'hibrido',
    nome: 'Híbrido (Satélite + Ruas)',
    tiles: [
      'https://mt0.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
      'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
      'https://mt2.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
      'https://mt3.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
    ],
    maxzoom: ZOOM_NATIVO_IMAGEM,
    attribution: 'Map data &copy; Google',
  },
  {
    id: 'satelite',
    nome: 'Satélite puro',
    tiles: [
      'https://mt0.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
      'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
      'https://mt2.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
      'https://mt3.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
    ],
    maxzoom: ZOOM_NATIVO_IMAGEM,
    attribution: 'Imagery &copy; Google',
  },
  {
    id: 'esri',
    nome: 'Satélite Esri (Alternativo)',
    tiles: [
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    ],
    maxzoom: ZOOM_NATIVO_IMAGEM,
    attribution: 'Tiles &copy; Esri',
  },
  {
    id: 'ruas',
    nome: 'Mapa convencional (Ruas)',
    tiles: [
      'https://mt0.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
      'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
      'https://mt2.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
      'https://mt3.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
    ],
    maxzoom: ZOOM_NATIVO_IMAGEM,
    attribution: 'Map data &copy; Google',
  },
  {
    id: 'osm',
    nome: 'OpenStreetMap',
    tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    maxzoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  },
];

export function criarEstiloMapLibre(camadaInicial: CamadaBaseId = 'hibrido'): StyleSpecification {
  const sources: StyleSpecification['sources'] = {};
  const layers: StyleSpecification['layers'] = [];

  for (const c of CAMADAS_BASE) {
    sources[`base-${c.id}`] = {
      type: 'raster',
      tiles: c.tiles,
      tileSize: 256,
      maxzoom: c.maxzoom,
      attribution: c.attribution,
    };
    layers.push({
      id: `base-${c.id}`,
      type: 'raster',
      source: `base-${c.id}`,
      layout: {
        visibility: c.id === camadaInicial ? 'visible' : 'none',
      },
    });
  }

  return {
    version: 8,
    sources,
    layers,
  };
}

export function toLngLat([lat, lng]: [number, number]): [number, number] {
  return [lng, lat];
}

export function fecharAnelLngLat(coords: readonly [number, number][]): [number, number][] {
  const pts = coords.map((p) => toLngLat(p));
  if (pts.length > 0) {
    const primeiro = pts[0]!;
    const ultimo = pts[pts.length - 1]!;
    if (primeiro[0] !== ultimo[0] || primeiro[1] !== ultimo[1]) {
      pts.push([primeiro[0], primeiro[1]]);
    }
  }
  return pts;
}

export function construirGeoJsonDemarcacoes(
  demarcacoes: DemarcacaoMapa[],
  selecionadaId: string | null = null,
): {
  formas: GeoJSON.FeatureCollection;
  placas: GeoJSON.FeatureCollection;
} {
  const formasFeatures: GeoJSON.Feature[] = [];
  const placasFeatures: GeoJSON.Feature[] = [];

  for (const dem of demarcacoes) {
    const corBase = CORES_DEMARCACAO[dem.categoria];
    const stroke = dem.cor ?? corBase.stroke;
    const fill = dem.cor ?? corBase.fill;
    const sel = dem.id === selecionadaId;

    if (dem.placas && dem.coordenadas.length >= 3) {
      const centroLat = dem.coordenadas.reduce((s, p) => s + p[0], 0) / dem.coordenadas.length;
      const centroLng = dem.coordenadas.reduce((s, p) => s + p[1], 0) / dem.coordenadas.length;
      const arranjo = gerarArranjoPlacas([centroLat, centroLng], dem.placas);
      const tooltip = `${dem.rotulo} (${arranjo.totalPlacas} placas · ${formatarNumero(arranjo.areaTotalM2, 1)} m²)`;

      formasFeatures.push({
        type: 'Feature',
        properties: {
          demId: dem.id,
          tipo: 'poligono',
          tooltip,
          stroke: sel ? '#FFC400' : '#0B1E6D',
          fill: '#0B1E6D',
          fillOpacity: sel ? 0.28 : 0.18,
          weight: sel ? 3 : 2,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [fecharAnelLngLat(arranjo.contorno)],
        },
      });

      for (const placa of arranjo.placas) {
        placasFeatures.push({
          type: 'Feature',
          properties: {
            demId: dem.id,
            tooltip,
            stroke: sel ? '#FFC400' : '#93C5FD',
            fill: '#0B1E6D',
            fillOpacity: sel ? 0.88 : 0.72,
            weight: sel ? 1.5 : 1,
          },
          geometry: {
            type: 'Polygon',
            coordinates: [fecharAnelLngLat(placa)],
          },
        });
      }
      continue;
    }

    if (dem.tipo === 'poligono' && dem.coordenadas.length >= 3) {
      const tooltip = `${dem.rotulo}${dem.areaM2 != null ? ` (${formatarNumero(dem.areaM2, 2)} m²)` : ''}`;
      formasFeatures.push({
        type: 'Feature',
        properties: {
          demId: dem.id,
          tipo: 'poligono',
          tooltip,
          stroke,
          fill,
          fillOpacity: sel ? 0.36 : 0.24,
          weight: sel ? 3.5 : 2.5,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [fecharAnelLngLat(dem.coordenadas)],
        },
      });
      continue;
    }

    if (dem.tipo === 'linha' && dem.coordenadas.length >= 2) {
      const tooltip = `${dem.rotulo}${dem.distanciaM != null ? ` (${formatarNumero(dem.distanciaM, 2)} m)` : ''}`;
      formasFeatures.push({
        type: 'Feature',
        properties: {
          demId: dem.id,
          tipo: 'linha',
          tooltip,
          stroke,
          fill,
          fillOpacity: 1,
          weight: sel ? 4.5 : 3,
        },
        geometry: {
          type: 'LineString',
          coordinates: dem.coordenadas.map((p) => toLngLat(p)),
        },
      });
      continue;
    }

    if (dem.tipo === 'ponto' && dem.coordenadas[0]) {
      formasFeatures.push({
        type: 'Feature',
        properties: {
          demId: dem.id,
          tipo: 'ponto',
          tooltip: dem.rotulo,
          stroke,
          fill,
          fillOpacity: 0.9,
          weight: sel ? 3 : 2,
        },
        geometry: {
          type: 'Point',
          coordinates: toLngLat(dem.coordenadas[0]),
        },
      });
    }
  }

  return {
    formas: { type: 'FeatureCollection', features: formasFeatures },
    placas: { type: 'FeatureCollection', features: placasFeatures },
  };
}
