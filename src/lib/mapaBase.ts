import Feature from 'ol/Feature';
import type { Coordinate } from 'ol/coordinate';
import { LineString, MultiPoint, Point, Polygon } from 'ol/geom';
import TileLayer from 'ol/layer/Tile';
import { fromLonLat, toLonLat } from 'ol/proj';
import OSM from 'ol/source/OSM';
import XYZ from 'ol/source/XYZ';
import { Circle as CircleStyle, Fill, Stroke, Style, Text } from 'ol/style';
import {
  calcularAreaMetrosQuadrados,
  calcularCentroide,
  calcularLados,
  CORES_DEMARCACAO,
  gerarArranjoPlacas,
  type DemarcacaoMapa,
} from '@/domain/geometria';
import { formatarNumero } from '@/domain/formatadores';

export type CamadaBaseId = 'hibrido' | 'satelite' | 'esri' | 'ruas' | 'osm';

export interface CamadaBaseConfig {
  id: CamadaBaseId;
  nome: string;
}

export const ZOOM_NATIVO_IMAGEM = 18;

export const CAMADAS_BASE: CamadaBaseConfig[] = [
  { id: 'hibrido', nome: 'Híbrido (Satélite + Ruas)' },
  { id: 'satelite', nome: 'Satélite puro' },
  { id: 'esri', nome: 'Satélite Esri (Alternativo)' },
  { id: 'ruas', nome: 'Mapa convencional (Ruas)' },
  { id: 'osm', nome: 'OpenStreetMap' },
];

export function criarCamadasBaseOl(
  camadaInicial: CamadaBaseId = 'hibrido',
): Record<CamadaBaseId, TileLayer<XYZ | OSM>> {
  return {
    hibrido: new TileLayer({
      visible: camadaInicial === 'hibrido',
      source: new XYZ({
        url: 'https://mt{0-3}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
        maxZoom: ZOOM_NATIVO_IMAGEM,
        attributions: '© Google',
      }),
    }),
    satelite: new TileLayer({
      visible: camadaInicial === 'satelite',
      source: new XYZ({
        url: 'https://mt{0-3}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
        maxZoom: ZOOM_NATIVO_IMAGEM,
        attributions: '© Google',
      }),
    }),
    esri: new TileLayer({
      visible: camadaInicial === 'esri',
      source: new XYZ({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        maxZoom: ZOOM_NATIVO_IMAGEM,
        attributions: '© Esri',
      }),
    }),
    ruas: new TileLayer({
      visible: camadaInicial === 'ruas',
      source: new XYZ({
        url: 'https://mt{0-3}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
        maxZoom: ZOOM_NATIVO_IMAGEM,
        attributions: '© Google',
      }),
    }),
    osm: new TileLayer({
      visible: camadaInicial === 'osm',
      source: new OSM({
        maxZoom: 19,
      }),
    }),
  };
}

export function latLngParaOl([lat, lng]: [number, number]): Coordinate {
  return fromLonLat([lng, lat]);
}

export function olParaLatLng(coord: Coordinate): [number, number] {
  const [lng, lat] = toLonLat(coord);
  return [Number((lat ?? 0).toFixed(6)), Number((lng ?? 0).toFixed(6))];
}

function hexParaRgba(hex: string, alpha: number): string {
  const limpo = hex.replace('#', '');
  if (limpo.length !== 6) return `rgba(11, 30, 109, ${alpha})`;
  const r = parseInt(limpo.slice(0, 2), 16);
  const g = parseInt(limpo.slice(2, 4), 16);
  const b = parseInt(limpo.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function criarEstiloPinoOl(): Style {
  return new Style({
    image: new CircleStyle({
      radius: 10,
      fill: new Fill({ color: '#0B1E6D' }),
      stroke: new Stroke({ color: '#FFC400', width: 3 }),
    }),
    zIndex: 100,
  });
}

export function demarcacoesParaFeaturesOl(demarcacoes: DemarcacaoMapa[]): {
  formas: Feature[];
  placas: Feature[];
} {
  const formas: Feature[] = [];
  const placas: Feature[] = [];

  for (const dem of demarcacoes) {
    if (dem.placas && dem.coordenadas.length >= 3) {
      const centroLat = dem.coordenadas.reduce((s, p) => s + p[0], 0) / dem.coordenadas.length;
      const centroLng = dem.coordenadas.reduce((s, p) => s + p[1], 0) / dem.coordenadas.length;
      const arranjo = gerarArranjoPlacas([centroLat, centroLng], dem.placas);
      const anel = [...arranjo.contorno.map(latLngParaOl), latLngParaOl(arranjo.contorno[0]!)];
      const f = new Feature({
        geometry: new Polygon([anel]),
        demId: dem.id,
        dem,
        tooltip: `${dem.rotulo} (${arranjo.totalPlacas} placas · ${formatarNumero(arranjo.areaTotalM2, 1)} m²)`,
      });
      f.setId(dem.id);
      formas.push(f);

      for (const placaCoords of arranjo.placas) {
        const anelPlaca = [...placaCoords.map(latLngParaOl), latLngParaOl(placaCoords[0]!)];
        placas.push(
          new Feature({
            geometry: new Polygon([anelPlaca]),
            demId: dem.id,
            dem,
            tooltip: `${dem.rotulo} (${arranjo.totalPlacas} placas)`,
          }),
        );
      }
      continue;
    }

    if (dem.tipo === 'poligono' && dem.coordenadas.length >= 3) {
      const anel = [...dem.coordenadas.map(latLngParaOl), latLngParaOl(dem.coordenadas[0]!)];
      const f = new Feature({
        geometry: new Polygon([anel]),
        demId: dem.id,
        dem,
        tooltip: `${dem.rotulo}${dem.areaM2 != null ? ` (${formatarNumero(dem.areaM2, 2)} m²)` : ''}`,
      });
      f.setId(dem.id);
      formas.push(f);
      continue;
    }

    if (dem.tipo === 'linha' && dem.coordenadas.length >= 2) {
      const f = new Feature({
        geometry: new LineString(dem.coordenadas.map(latLngParaOl)),
        demId: dem.id,
        dem,
        tooltip: `${dem.rotulo}${dem.distanciaM != null ? ` (${formatarNumero(dem.distanciaM, 2)} m)` : ''}`,
      });
      f.setId(dem.id);
      formas.push(f);
      continue;
    }

    if (dem.tipo === 'ponto' && dem.coordenadas[0]) {
      const f = new Feature({
        geometry: new Point(latLngParaOl(dem.coordenadas[0])),
        demId: dem.id,
        dem,
        tooltip: dem.rotulo,
      });
      f.setId(dem.id);
      formas.push(f);
    }
  }

  return { formas, placas };
}

export interface OpcoesEstiloFormaOl {
  selecionadaId: string | null;
  mostrarTodasMedidas?: boolean;
  modoExcluirVertice?: boolean;
  modoApagar?: boolean;
}

export function criarFuncaoEstiloFormaOl(getOpcoes: () => OpcoesEstiloFormaOl) {
  return (feature: Feature): Style | Style[] => {
    const dem = feature.get('dem') as DemarcacaoMapa | undefined;
    const geom = feature.getGeometry();
    if (!dem || !geom) {
      return new Style({
        fill: new Fill({ color: 'rgba(255, 196, 0, 0.22)' }),
        stroke: new Stroke({ color: '#0B1E6D', width: 2.5, lineDash: [6, 6] }),
        image: new CircleStyle({
          radius: 6,
          fill: new Fill({ color: '#ffffff' }),
          stroke: new Stroke({ color: '#0B1E6D', width: 2.5 }),
        }),
      });
    }

    const opcoes = getOpcoes();
    const corBase = CORES_DEMARCACAO[dem.categoria];
    const stroke = opcoes.modoApagar ? '#DC2626' : (dem.cor ?? corBase.stroke);
    const fill = opcoes.modoApagar ? '#FCA5A5' : (dem.cor ?? corBase.fill);
    const sel = dem.id === opcoes.selecionadaId;
    const exibirMedidas = sel || Boolean(opcoes.mostrarTodasMedidas);

    if (dem.placas) {
      const styles: Style[] = [
        new Style({
          fill: new Fill({ color: hexParaRgba(opcoes.modoApagar ? '#DC2626' : '#0B1E6D', sel ? 0.25 : 0.14) }),
          stroke: new Stroke({
            color: opcoes.modoApagar ? '#DC2626' : sel ? '#FFC400' : '#0B1E6D',
            width: sel ? 3 : 2,
          }),
        }),
      ];
      if (exibirMedidas && geom instanceof Polygon) {
        const ring = geom.getCoordinates()[0] ?? [];
        const verts = ring.length > 1 ? ring.slice(0, -1).map(olParaLatLng) : [];
        if (verts.length >= 3) {
          const centro = calcularCentroide(verts);
          const total = dem.placas.linhas * dem.placas.colunas;
          styles.push(
            new Style({
              geometry: new Point(latLngParaOl(centro)),
              text: new Text({
                text: `${total} placas`,
                font: '700 11px "Plus Jakarta Sans", system-ui, sans-serif',
                fill: new Fill({ color: '#ffffff' }),
                backgroundFill: new Fill({ color: 'rgba(11, 30, 109, 0.92)' }),
                backgroundStroke: new Stroke({ color: '#FFC400', width: 1.2 }),
                padding: [2, 6, 2, 6],
              }),
              zIndex: 55,
            }),
          );
        }
      }
      return styles;
    }

    if (geom instanceof Polygon) {
      const styles: Style[] = [
        new Style({
          fill: new Fill({ color: hexParaRgba(fill, sel ? 0.34 : 0.22) }),
          stroke: new Stroke({ color: stroke, width: sel ? 3.5 : 2.5 }),
        }),
      ];

      const ring = geom.getCoordinates()[0] ?? [];
      const vertices = ring.length > 1 ? ring.slice(0, -1) : ring;
      const latLngs = vertices.map(olParaLatLng);

      if (sel && vertices.length > 0) {
        styles.push(
          new Style({
            geometry: new MultiPoint(vertices),
            image: new CircleStyle({
              radius: opcoes.modoExcluirVertice ? 8.5 : 6.5,
              fill: new Fill({ color: opcoes.modoExcluirVertice ? '#FEE2E2' : '#ffffff' }),
              stroke: new Stroke({
                color: opcoes.modoExcluirVertice ? '#DC2626' : '#0B1E6D',
                width: 2.5,
              }),
            }),
            zIndex: 45,
          }),
        );
      }

      if (exibirMedidas && latLngs.length >= 3) {
        for (const lado of calcularLados(latLngs, true)) {
          styles.push(
            new Style({
              geometry: new Point(latLngParaOl(lado.meio)),
              text: new Text({
                text: `${formatarNumero(lado.metros, 1)} m`,
                font: '700 11px "Plus Jakarta Sans", system-ui, sans-serif',
                fill: new Fill({ color: '#0B1E6D' }),
                backgroundFill: new Fill({ color: 'rgba(255, 255, 255, 0.94)' }),
                backgroundStroke: new Stroke({ color: '#C9D0DE', width: 1 }),
                padding: [2, 5, 2, 5],
                offsetY: -12,
              }),
              zIndex: 50,
            }),
          );
        }

        const areaAtual = calcularAreaMetrosQuadrados(latLngs);
        const centro = calcularCentroide(latLngs);
        styles.push(
          new Style({
            geometry: new Point(latLngParaOl(centro)),
            text: new Text({
              text: `${formatarNumero(areaAtual, 1)} m²`,
              font: '700 11px "Plus Jakarta Sans", system-ui, sans-serif',
              fill: new Fill({ color: '#ffffff' }),
              backgroundFill: new Fill({ color: 'rgba(11, 30, 109, 0.88)' }),
              padding: [2, 6, 2, 6],
            }),
            zIndex: 52,
          }),
        );
      }

      return styles;
    }

    if (geom instanceof LineString) {
      const styles: Style[] = [
        new Style({
          stroke: new Stroke({ color: stroke, width: sel ? 4.5 : 3 }),
        }),
      ];
      const pts = geom.getCoordinates();
      if (sel) {
        styles.push(
          new Style({
            geometry: new MultiPoint(pts),
            image: new CircleStyle({
              radius: opcoes.modoExcluirVertice ? 8.5 : 6,
              fill: new Fill({ color: opcoes.modoExcluirVertice ? '#FEE2E2' : '#ffffff' }),
              stroke: new Stroke({
                color: opcoes.modoExcluirVertice ? '#DC2626' : '#0B1E6D',
                width: 2.5,
              }),
            }),
            zIndex: 45,
          }),
        );
      }
      if (exibirMedidas) {
        const latLngs = pts.map(olParaLatLng);
        for (const lado of calcularLados(latLngs, false)) {
          styles.push(
            new Style({
              geometry: new Point(latLngParaOl(lado.meio)),
              text: new Text({
                text: `${formatarNumero(lado.metros, 1)} m`,
                font: '700 11px "Plus Jakarta Sans", system-ui, sans-serif',
                fill: new Fill({ color: '#0B1E6D' }),
                backgroundFill: new Fill({ color: 'rgba(255, 255, 255, 0.94)' }),
                backgroundStroke: new Stroke({ color: '#C9D0DE', width: 1 }),
                padding: [2, 5, 2, 5],
                offsetY: -12,
              }),
              zIndex: 50,
            }),
          );
        }
      }
      return styles;
    }

    return new Style({
      image: new CircleStyle({
        radius: sel ? 9 : 7,
        fill: new Fill({ color: fill }),
        stroke: new Stroke({ color: stroke, width: sel ? 3 : 2 }),
      }),
      text: exibirMedidas
        ? new Text({
            text: dem.rotulo,
            font: '700 11px "Plus Jakarta Sans", system-ui, sans-serif',
            fill: new Fill({ color: '#0B1E6D' }),
            backgroundFill: new Fill({ color: 'rgba(255, 255, 255, 0.94)' }),
            backgroundStroke: new Stroke({ color: '#C9D0DE', width: 1 }),
            padding: [2, 5, 2, 5],
            offsetY: -16,
          })
        : undefined,
    });
  };
}

export function criarFuncaoEstiloPlacaOl(getOpcoes: () => OpcoesEstiloFormaOl) {
  return (feature: Feature): Style => {
    const opcoes = getOpcoes();
    const demId = feature.get('demId') as string | undefined;
    const sel = demId != null && demId === opcoes.selecionadaId;
    return new Style({
      fill: new Fill({
        color: hexParaRgba(opcoes.modoApagar ? '#DC2626' : '#0B1E6D', sel ? 0.85 : 0.72),
      }),
      stroke: new Stroke({
        color: opcoes.modoApagar ? '#FCA5A5' : sel ? '#FFC400' : '#93C5FD',
        width: sel ? 1.5 : 1,
      }),
    });
  };
}
