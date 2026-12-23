import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Check,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Grid2x2,
  Layers,
  LocateFixed,
  Magnet,
  MapPin,
  Maximize2,
  Minimize2,
  Pentagon,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { extrairCoordenadasDeTexto } from '@/domain/coordenadas';
import { formatarCoordenada, formatarNumero } from '@/domain/formatadores';
import {
  calcularAnguloMaiorAresta,
  calcularAreaMetrosQuadrados,
  calcularCentroide,
  calcularDistanciaMetros,
  calcularLados,
  CORES_DEMARCACAO,
  criarRetanguloDeDoisPontos,
  duplicarDemarcacao,
  encontrarVerticeProximo,
  gerarArranjoPlacas,
  inserirVerticeEmAresta,
  rotacionarPontos,
  transladarPontos,
  type CategoriaDemarcacao,
  type ConfigArranjoPlacas,
  type DemarcacaoMapa,
  type TipoDemarcacao,
} from '@/domain/geometria';
import {
  converterGdParaGms,
  converterLatLngParaUtm,
  formatarMetrosUtm,
  formatarUtmCompleto,
} from '@/domain/utm';
import {
  CAMADAS_BASE,
  construirGeoJsonDemarcacoes,
  criarEstiloMapLibre,
  fecharAnelLngLat,
  toLngLat,
  ZOOM_NATIVO_IMAGEM,
  type CamadaBaseId,
} from '@/lib/mapaBase';
import { geocodificarEnderecoNominatim } from '@/services/projetos';
import { Botao } from '@/components/ui/Botao';

// Centro padrão: Videira / SC
const CENTRO_PADRAO: [number, number] = [-27.0086, -51.1518];
const PALETA_CORES_AREA = ['#0B1E6D', '#FFC400', '#15803D', '#7C3AED', '#EA580C', '#0284C7'];

const PRESETS_PLACA: { label: string; larguraM: number; alturaM: number }[] = [
  { label: '550–620 Wp (1,13 × 2,28 m)', larguraM: 1.13, alturaM: 2.28 },
  { label: '450 Wp (1,13 × 1,76 m)', larguraM: 1.13, alturaM: 1.76 },
  { label: '700 Wp (1,30 × 2,38 m)', larguraM: 1.3, alturaM: 2.38 },
];

function criarElPino(): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText =
    'width:22px;height:22px;border-radius:9999px;background:#0B1E6D;border:3px solid #FFC400;box-shadow:0 2px 8px rgba(0,0,0,0.45);cursor:grab;';
  return el;
}

function criarElVertice(selecionado: boolean): HTMLElement {
  const el = document.createElement('div');
  const size = selecionado ? 20 : 18;
  const bg = selecionado ? '#FFC400' : '#ffffff';
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:3px solid #0B1E6D;box-shadow:0 2px 6px rgba(0,0,0,0.45);cursor:grab;`;
  return el;
}

function criarElMeio(): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText =
    'width:20px;height:20px;border-radius:9999px;background:rgba(255,255,255,0.96);color:#0B1E6D;border:2px solid #0B1E6D;box-shadow:0 1px 4px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;line-height:1;cursor:grab;user-select:none;';
  el.textContent = '+';
  return el;
}

function criarElMover(): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText =
    'width:24px;height:24px;border-radius:9999px;background:#0B1E6D;color:#FFC400;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;cursor:move;user-select:none;';
  el.textContent = '✥';
  return el;
}

function criarElEtiquetaLado(texto: string): HTMLElement {
  const el = document.createElement('div');
  el.className =
    'pointer-events-none whitespace-nowrap rounded border border-linha bg-white/95 px-1.5 py-0.5 text-[11px] font-bold text-azul shadow-sm';
  el.textContent = texto;
  return el;
}

type ModoMapa =
  | 'navegar'
  | 'marcador'
  | 'placas'
  | 'poligono_modulos'
  | 'retangulo_modulos'
  | 'poligono_terreno'
  | 'linha'
  | 'ponto';

interface MapaLocalizacaoProps {
  latitude: number | null;
  longitude: number | null;
  enderecoParaBusca: string;
  demarcacoes: DemarcacaoMapa[];
  onChange: (coords: { latitude: number; longitude: number }) => void;
  onChangeDemarcacoes: (demarcacoes: DemarcacaoMapa[]) => void;
}

function obterMetaModo(modo: Exclude<ModoMapa, 'navegar' | 'marcador' | 'placas'>): {
  tipo: TipoDemarcacao;
  categoria: CategoriaDemarcacao;
  rotuloPadrao: string;
} {
  if (modo === 'poligono_modulos' || modo === 'retangulo_modulos') {
    return { tipo: 'poligono', categoria: 'area_modulos', rotuloPadrao: 'Área dos módulos' };
  }
  if (modo === 'poligono_terreno') {
    return { tipo: 'poligono', categoria: 'limite_terreno', rotuloPadrao: 'Limite do terreno' };
  }
  if (modo === 'linha') {
    return { tipo: 'linha', categoria: 'outro', rotuloPadrao: 'Medição de distância' };
  }
  return { tipo: 'ponto', categoria: 'outro', rotuloPadrao: 'Ponto de referência' };
}

function instrucaoModo(modo: ModoMapa, qtdVertices: number, cfg: ConfigArranjoPlacas): string {
  switch (modo) {
    case 'navegar':
      return 'Selecionar: clique em uma área/arranjo para editar vértices, mover e girar, ou arraste o pino azul.';
    case 'marcador':
      return 'Posicionar pino: clique no local exato da instalação para definir as coordenadas.';
    case 'placas':
      return `Adicionar placas (${cfg.linhas}×${cfg.colunas} = ${cfg.linhas * cfg.colunas} placas): clique no telhado para posicionar.`;
    case 'retangulo_modulos':
      return qtdVertices === 0
        ? 'Retângulo: clique no 1º canto da área.'
        : 'Retângulo: clique no canto oposto para fechar.';
    case 'poligono_modulos':
    case 'poligono_terreno':
      return `Polígono: clique para marcar vértices (${qtdVertices} marcado${qtdVertices === 1 ? '' : 's'}). Enter ou Concluir para fechar.`;
    case 'linha':
      return `Régua: clique em 2 ou mais pontos (${qtdVertices} marcado${qtdVertices === 1 ? '' : 's'}) e clique em Concluir.`;
    case 'ponto':
      return 'Ponto: clique no mapa para marcar pontos de referência.';
  }
}

function construirGeoJsonPreview(
  modo: ModoMapa,
  vertices: [number, number][],
  cursor?: [number, number],
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  if (vertices.length === 0) {
    return { type: 'FeatureCollection', features };
  }

  for (const pt of vertices) {
    features.push({
      type: 'Feature',
      properties: { kind: 'pt' },
      geometry: { type: 'Point', coordinates: toLngLat(pt) },
    });
  }

  const pts = cursor ? [...vertices, cursor] : [...vertices];
  if (modo === 'retangulo_modulos' && vertices.length === 1 && cursor) {
    const rect = criarRetanguloDeDoisPontos(vertices[0]!, cursor);
    features.push({
      type: 'Feature',
      properties: { kind: 'poly' },
      geometry: { type: 'Polygon', coordinates: [fecharAnelLngLat(rect)] },
    });
  } else if (
    (modo === 'poligono_modulos' || modo === 'poligono_terreno') &&
    pts.length >= 3
  ) {
    features.push({
      type: 'Feature',
      properties: { kind: 'poly' },
      geometry: { type: 'Polygon', coordinates: [fecharAnelLngLat(pts)] },
    });
  } else if (pts.length >= 2) {
    features.push({
      type: 'Feature',
      properties: { kind: 'line' },
      geometry: { type: 'LineString', coordinates: pts.map((p) => toLngLat(p)) },
    });
  }

  return { type: 'FeatureCollection', features };
}

export function MapaLocalizacao({
  latitude,
  longitude,
  enderecoParaBusca,
  demarcacoes,
  onChange,
  onChangeDemarcacoes,
}: MapaLocalizacaoProps) {
  const [entradaColar, setEntradaColar] = useState('');
  const [buscandoEndereco, setBuscandoEndereco] = useState(false);
  const [ferramentasAbertas, setFerramentasAbertas] = useState(demarcacoes.length > 0);
  const [modo, setModo] = useState<ModoMapa>(() => (latitude == null ? 'marcador' : 'navegar'));
  const [verticesAtuais, setVerticesAtuais] = useState<[number, number][]>([]);
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [verticeSelIdx, setVerticeSelIdx] = useState<number | null>(null);
  const [snapAtivo, setSnapAtivo] = useState(true);
  const [telaCheia, setTelaCheia] = useState(false);
  const [camadaAtiva, setCamadaAtiva] = useState<CamadaBaseId>('hibrido');
  const [menuCamadasAberto, setMenuCamadasAberto] = useState(false);
  const [zoomAtual, setZoomAtual] = useState(latitude != null ? 18 : 14);
  const [historicoUndo, setHistoricoUndo] = useState<DemarcacaoMapa[][]>([]);
  const [historicoRedo, setHistoricoRedo] = useState<DemarcacaoMapa[][]>([]);
  const [copiadoBtn, setCopiadoBtn] = useState<string | null>(null);

  const [configPlacas, setConfigPlacas] = useState<ConfigArranjoPlacas>({
    linhas: 2,
    colunas: 6,
    larguraM: 1.13,
    alturaM: 2.28,
    espacamentoM: 0.02,
    anguloGraus: 0,
    orientacao: 'retrato',
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapReadyRef = useRef(false);
  const pinMarkerRef = useRef<maplibregl.Marker | null>(null);
  const editMarkersRef = useRef<maplibregl.Marker[]>([]);
  const jaCentralizouInicialRef = useRef(false);

  const stateRef = useRef({
    modo,
    verticesAtuais,
    demarcacoes,
    selecionadaId,
    verticeSelIdx,
    snapAtivo,
    zoomAtual,
    configPlacas,
  });
  stateRef.current = {
    modo,
    verticesAtuais,
    demarcacoes,
    selecionadaId,
    verticeSelIdx,
    snapAtivo,
    zoomAtual,
    configPlacas,
  };

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const utm = useMemo(() => {
    if (latitude == null || longitude == null) return null;
    return converterLatLngParaUtm(latitude, longitude);
  }, [latitude, longitude]);

  const selecionada = useMemo(
    () => demarcacoes.find((d) => d.id === selecionadaId) ?? null,
    [demarcacoes, selecionadaId],
  );

  const aplicarDemarcacoesComHistorico = useCallback(
    (novas: DemarcacaoMapa[]) => {
      setHistoricoUndo((prev) => [...prev.slice(-24), stateRef.current.demarcacoes]);
      setHistoricoRedo([]);
      onChangeDemarcacoes(novas);
    },
    [onChangeDemarcacoes],
  );
  const aplicarRef = useRef(aplicarDemarcacoesComHistorico);
  aplicarRef.current = aplicarDemarcacoesComHistorico;

  const desfazerDemarcacao = useCallback(() => {
    if (historicoUndo.length === 0) return;
    const anterior = historicoUndo[historicoUndo.length - 1]!;
    setHistoricoUndo((prev) => prev.slice(0, -1));
    setHistoricoRedo((prev) => [...prev, demarcacoes]);
    onChangeDemarcacoes(anterior);
  }, [demarcacoes, historicoUndo, onChangeDemarcacoes]);

  const refazerDemarcacao = useCallback(() => {
    if (historicoRedo.length === 0) return;
    const proximo = historicoRedo[historicoRedo.length - 1]!;
    setHistoricoRedo((prev) => prev.slice(0, -1));
    setHistoricoUndo((prev) => [...prev, demarcacoes]);
    onChangeDemarcacoes(proximo);
  }, [demarcacoes, historicoRedo, onChangeDemarcacoes]);

  const resolverSnap = useCallback(
    (latlng: [number, number], ignorarId?: string): [number, number] => {
      const { snapAtivo: snap, zoomAtual: z, demarcacoes: dems } = stateRef.current;
      if (!snap) return latlng;
      const tol = Math.max(0.8, 12 / Math.pow(2, Math.max(0, z - 16)));
      return encontrarVerticeProximo(latlng, dems, tol, ignorarId) ?? latlng;
    },
    [],
  );

  const removerVertice = useCallback((demId: string, indice: number) => {
    const alvo = stateRef.current.demarcacoes.find((d) => d.id === demId);
    if (!alvo || alvo.placas) return;
    const min = alvo.tipo === 'poligono' ? 3 : 2;
    if (alvo.coordenadas.length <= min) {
      toast.error(`Mínimo de ${min} vértices para este tipo de demarcação.`);
      return;
    }
    const coords = alvo.coordenadas.filter((_, i) => i !== indice);
    aplicarRef.current(
      stateRef.current.demarcacoes.map((d) =>
        d.id === demId
          ? {
              ...d,
              coordenadas: coords,
              areaM2: d.tipo === 'poligono' ? calcularAreaMetrosQuadrados(coords) : undefined,
              distanciaM: d.tipo === 'linha' ? calcularDistanciaMetros(coords) : undefined,
            }
          : d,
      ),
    );
    setVerticeSelIdx(null);
  }, []);

  const concluirDesenho = useCallback(() => {
    const { modo: m, verticesAtuais: verts, demarcacoes: dems } = stateRef.current;
    if (
      m === 'navegar' ||
      m === 'marcador' ||
      m === 'ponto' ||
      m === 'retangulo_modulos' ||
      m === 'placas'
    ) {
      return;
    }
    const meta = obterMetaModo(m);
    if (meta.tipo === 'poligono' && verts.length < 3) {
      toast.error('Marque pelo menos 3 pontos no mapa para fechar a área.');
      return;
    }
    if (meta.tipo === 'linha' && verts.length < 2) {
      toast.error('Marque pelo menos 2 pontos no mapa para medir a distância.');
      return;
    }
    const nova: DemarcacaoMapa = {
      id: crypto.randomUUID(),
      tipo: meta.tipo,
      categoria: meta.categoria,
      rotulo: `${meta.rotuloPadrao} ${dems.length + 1}`,
      coordenadas: verts,
      areaM2: meta.tipo === 'poligono' ? calcularAreaMetrosQuadrados(verts) : undefined,
      distanciaM: meta.tipo === 'linha' ? calcularDistanciaMetros(verts) : undefined,
    };
    aplicarRef.current([...dems, nova]);
    setVerticesAtuais([]);
    setSelecionadaId(nova.id);
    setVerticeSelIdx(null);
    setModo('navegar');
    toast.success('Demarcação salva no projeto.');
  }, []);

  // Sincroniza camadas GeoJSON com as demarcações atuais
  const sincronizarGeoJson = useCallback(
    (dems: DemarcacaoMapa[], selId: string | null) => {
      const map = mapRef.current;
      if (!map || !mapReadyRef.current) return;
      const geo = construirGeoJsonDemarcacoes(dems, selId);
      (map.getSource('formas-src') as maplibregl.GeoJSONSource | undefined)?.setData(geo.formas);
      (map.getSource('placas-src') as maplibregl.GeoJSONSource | undefined)?.setData(geo.placas);
    },
    [],
  );

  // 1. Inicialização única do mapa MapLibre GL JS (WebGL 60fps + ResizeObserver)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = new maplibregl.Map({
      container: el,
      style: criarEstiloMapLibre('hibrido'),
      center:
        latitude != null && longitude != null
          ? [longitude, latitude]
          : [CENTRO_PADRAO[1], CENTRO_PADRAO[0]],
      zoom: latitude != null && longitude != null ? 18 : 14,
      maxZoom: 22,
      attributionControl: { compact: true },
    });

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, showZoom: true }),
      'top-left',
    );

    if (latitude != null && longitude != null) {
      jaCentralizouInicialRef.current = true;
    }

    map.on('style.load', () => {
      if (map.getSource('formas-src')) return;
      const geo = construirGeoJsonDemarcacoes(
        stateRef.current.demarcacoes,
        stateRef.current.selecionadaId,
      );

      map.addSource('formas-src', { type: 'geojson', data: geo.formas });
      map.addSource('placas-src', { type: 'geojson', data: geo.placas });
      map.addSource('preview-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'formas-fill',
        type: 'fill',
        source: 'formas-src',
        filter: ['==', ['get', 'tipo'], 'poligono'],
        paint: {
          'fill-color': ['get', 'fill'],
          'fill-opacity': ['get', 'fillOpacity'],
        },
      });

      map.addLayer({
        id: 'formas-outline',
        type: 'line',
        source: 'formas-src',
        filter: ['==', ['get', 'tipo'], 'poligono'],
        paint: {
          'line-color': ['get', 'stroke'],
          'line-width': ['get', 'weight'],
        },
      });

      map.addLayer({
        id: 'placas-fill',
        type: 'fill',
        source: 'placas-src',
        paint: {
          'fill-color': ['get', 'fill'],
          'fill-opacity': ['get', 'fillOpacity'],
        },
      });

      map.addLayer({
        id: 'placas-outline',
        type: 'line',
        source: 'placas-src',
        paint: {
          'line-color': ['get', 'stroke'],
          'line-width': ['get', 'weight'],
        },
      });

      map.addLayer({
        id: 'formas-line',
        type: 'line',
        source: 'formas-src',
        filter: ['==', ['get', 'tipo'], 'linha'],
        paint: {
          'line-color': ['get', 'stroke'],
          'line-width': ['get', 'weight'],
        },
      });

      map.addLayer({
        id: 'formas-point',
        type: 'circle',
        source: 'formas-src',
        filter: ['==', ['get', 'tipo'], 'ponto'],
        paint: {
          'circle-radius': 8,
          'circle-color': ['get', 'fill'],
          'circle-stroke-color': ['get', 'stroke'],
          'circle-stroke-width': ['get', 'weight'],
          'circle-opacity': 0.9,
        },
      });

      map.addLayer({
        id: 'preview-fill',
        type: 'fill',
        source: 'preview-src',
        filter: ['==', ['get', 'kind'], 'poly'],
        paint: {
          'fill-color': '#FFC400',
          'fill-opacity': 0.22,
        },
      });

      map.addLayer({
        id: 'preview-line',
        type: 'line',
        source: 'preview-src',
        paint: {
          'line-color': '#0B1E6D',
          'line-width': 2.5,
          'line-dasharray': [2, 2],
        },
      });

      map.addLayer({
        id: 'preview-pts',
        type: 'circle',
        source: 'preview-src',
        filter: ['==', ['get', 'kind'], 'pt'],
        paint: {
          'circle-radius': 5,
          'circle-color': '#ffffff',
          'circle-stroke-color': '#0B1E6D',
          'circle-stroke-width': 2.5,
        },
      });

      mapReadyRef.current = true;
      sincronizarGeoJson(stateRef.current.demarcacoes, stateRef.current.selecionadaId);
    });

    map.on('zoomend', () => {
      setZoomAtual(Math.round(map.getZoom() * 10) / 10);
    });

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      const latlngRaw: [number, number] = [
        Number(e.lngLat.lat.toFixed(6)),
        Number(e.lngLat.lng.toFixed(6)),
      ];
      const st = stateRef.current;

      if (st.modo === 'navegar') {
        const layers = ['placas-fill', 'formas-fill', 'formas-line', 'formas-point'].filter((id) =>
          Boolean(map.getLayer(id)),
        );
        const hits = layers.length > 0 ? map.queryRenderedFeatures(e.point, { layers }) : [];
        const demId = hits[0]?.properties?.demId as string | undefined;
        if (demId) {
          setSelecionadaId(demId);
          setVerticeSelIdx(null);
        } else {
          setSelecionadaId(null);
          setVerticeSelIdx(null);
        }
        return;
      }

      if (st.modo === 'marcador') {
        onChangeRef.current({ latitude: latlngRaw[0], longitude: latlngRaw[1] });
        setModo('navegar');
        toast.success('Pino posicionado.');
        return;
      }

      const latlng = resolverSnap(latlngRaw);

      if (st.modo === 'placas') {
        const arranjo = gerarArranjoPlacas(latlng, st.configPlacas);
        const nova: DemarcacaoMapa = {
          id: crypto.randomUUID(),
          tipo: 'poligono',
          categoria: 'area_modulos',
          rotulo: `Arranjo ${arranjo.totalPlacas} placas`,
          coordenadas: arranjo.contorno,
          areaM2: arranjo.areaTotalM2,
          placas: { ...st.configPlacas },
        };
        aplicarRef.current([...st.demarcacoes, nova]);
        setSelecionadaId(nova.id);
        setVerticeSelIdx(null);
        setModo('navegar');
        toast.success(`${arranjo.totalPlacas} placas adicionadas.`);
        return;
      }

      if (st.modo === 'ponto') {
        const meta = obterMetaModo('ponto');
        const nova: DemarcacaoMapa = {
          id: crypto.randomUUID(),
          tipo: 'ponto',
          categoria: meta.categoria,
          rotulo: `${meta.rotuloPadrao} ${st.demarcacoes.length + 1}`,
          coordenadas: [latlng],
        };
        aplicarRef.current([...st.demarcacoes, nova]);
        setSelecionadaId(nova.id);
        toast.success('Ponto marcado.');
        return;
      }

      if (st.modo === 'retangulo_modulos') {
        if (st.verticesAtuais.length === 0) {
          setVerticesAtuais([latlng]);
          return;
        }
        const coordsRect = criarRetanguloDeDoisPontos(st.verticesAtuais[0]!, latlng);
        const nova: DemarcacaoMapa = {
          id: crypto.randomUUID(),
          tipo: 'poligono',
          categoria: 'area_modulos',
          rotulo: `Área dos módulos ${st.demarcacoes.length + 1}`,
          coordenadas: coordsRect,
          areaM2: calcularAreaMetrosQuadrados(coordsRect),
        };
        aplicarRef.current([...st.demarcacoes, nova]);
        setVerticesAtuais([]);
        setSelecionadaId(nova.id);
        setVerticeSelIdx(null);
        setModo('navegar');
        toast.success('Retângulo salvo.');
        return;
      }

      setVerticesAtuais((prev) => [...prev, latlng]);
    });

    // Prévia ao vivo ("rubber-band") puramente na GPU — ZERO re-renders React
    map.on('mousemove', (e: maplibregl.MapMouseEvent) => {
      const st = stateRef.current;

      if (st.modo === 'navegar') {
        const layers = ['placas-fill', 'formas-fill', 'formas-line', 'formas-point'].filter((id) =>
          Boolean(map.getLayer(id)),
        );
        const hits = layers.length > 0 ? map.queryRenderedFeatures(e.point, { layers }) : [];
        map.getCanvas().style.cursor = hits.length > 0 ? 'pointer' : '';
        return;
      }

      map.getCanvas().style.cursor = 'crosshair';
      if (!mapReadyRef.current || st.verticesAtuais.length === 0) return;
      if (
        st.modo !== 'poligono_modulos' &&
        st.modo !== 'poligono_terreno' &&
        st.modo !== 'linha' &&
        st.modo !== 'retangulo_modulos'
      ) {
        return;
      }

      const cursor = resolverSnap([
        Number(e.lngLat.lat.toFixed(6)),
        Number(e.lngLat.lng.toFixed(6)),
      ]);
      const src = map.getSource('preview-src') as maplibregl.GeoJSONSource | undefined;
      src?.setData(construirGeoJsonPreview(st.modo, st.verticesAtuais, cursor));
    });

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(el);

    mapRef.current = map;

    return () => {
      ro.disconnect();
      pinMarkerRef.current?.remove();
      pinMarkerRef.current = null;
      editMarkersRef.current.forEach((m) => m.remove());
      editMarkersRef.current = [];
      mapReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Sincroniza camada base escolhida sem recriar o mapa
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const c of CAMADAS_BASE) {
      if (map.getLayer(`base-${c.id}`)) {
        map.setLayoutProperty(
          `base-${c.id}`,
          'visibility',
          c.id === camadaAtiva ? 'visible' : 'none',
        );
      }
    }
  }, [camadaAtiva]);

  // 3. Tela cheia: trava scroll do body e força resize imediato do WebGL
  useEffect(() => {
    document.body.style.overflow = telaCheia ? 'hidden' : '';
    const map = mapRef.current;
    if (map) {
      requestAnimationFrame(() => map.resize());
      const t = window.setTimeout(() => map.resize(), 80);
      return () => {
        window.clearTimeout(t);
        document.body.style.overflow = '';
      };
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [telaCheia]);

  // 4. Sincroniza pino principal (centraliza apenas na primeira carga)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (latitude == null || longitude == null) {
      pinMarkerRef.current?.remove();
      pinMarkerRef.current = null;
      return;
    }

    if (!pinMarkerRef.current) {
      const marker = new maplibregl.Marker({
        element: criarElPino(),
        draggable: true,
      })
        .setLngLat([longitude, latitude])
        .addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLngLat();
        onChangeRef.current({
          latitude: Number(pos.lat.toFixed(6)),
          longitude: Number(pos.lng.toFixed(6)),
        });
      });

      pinMarkerRef.current = marker;
    } else {
      pinMarkerRef.current.setLngLat([longitude, latitude]);
    }

    if (!jaCentralizouInicialRef.current) {
      jaCentralizouInicialRef.current = true;
      map.jumpTo({ center: [longitude, latitude], zoom: 18 });
    }
  }, [latitude, longitude]);

  // 5. Sincroniza prévia ao mudar vértices ou modo
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource('preview-src') as maplibregl.GeoJSONSource | undefined;
    src?.setData(construirGeoJsonPreview(modo, verticesAtuais));
  }, [modo, verticesAtuais]);

  // 6. Sincroniza formas GeoJSON + marcadores de edição (vértices, +, mover, medidas)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    sincronizarGeoJson(demarcacoes, selecionadaId);

    editMarkersRef.current.forEach((m) => m.remove());
    editMarkersRef.current = [];

    const selDem = demarcacoes.find((d) => d.id === selecionadaId);
    if (!selDem) return;

    if (selDem.placas && selDem.coordenadas.length >= 3) {
      const centro = calcularCentroide(selDem.coordenadas);
      const moverMarker = new maplibregl.Marker({
        element: criarElMover(),
        draggable: true,
      })
        .setLngLat(toLngLat(centro))
        .addTo(map);

      moverMarker.on('drag', () => {
        const pos = moverMarker.getLngLat();
        const novoCentro: [number, number] = [pos.lat, pos.lng];
        const movidas = transladarPontos(
          selDem.coordenadas,
          novoCentro[0] - centro[0],
          novoCentro[1] - centro[1],
        );
        sincronizarGeoJson(
          stateRef.current.demarcacoes.map((d) =>
            d.id === selDem.id ? { ...d, coordenadas: movidas } : d,
          ),
          selDem.id,
        );
      });

      moverMarker.on('dragend', () => {
        const pos = moverMarker.getLngLat();
        const novoCentro: [number, number] = [
          Number(pos.lat.toFixed(6)),
          Number(pos.lng.toFixed(6)),
        ];
        const arranjo = gerarArranjoPlacas(novoCentro, selDem.placas!);
        aplicarRef.current(
          stateRef.current.demarcacoes.map((d) =>
            d.id === selDem.id
              ? { ...d, coordenadas: arranjo.contorno, areaM2: arranjo.areaTotalM2 }
              : d,
          ),
        );
      });

      editMarkersRef.current.push(moverMarker);
      return;
    }

    if (selDem.tipo === 'poligono' && selDem.coordenadas.length >= 3) {
      let ladosMarkers: maplibregl.Marker[] = [];

      const atualizarEtiquetasLados = (coords: [number, number][]) => {
        ladosMarkers.forEach((m) => m.remove());
        ladosMarkers = calcularLados(coords, true).map((lado) =>
          new maplibregl.Marker({
            element: criarElEtiquetaLado(`${formatarNumero(lado.metros, 1)} m`),
            offset: [0, -22],
          })
            .setLngLat(toLngLat(lado.meio))
            .addTo(map),
        );
        editMarkersRef.current.push(...ladosMarkers);
      };

      atualizarEtiquetasLados(selDem.coordenadas);

      // Alça central de mover
      const centro = calcularCentroide(selDem.coordenadas);
      const moverMarker = new maplibregl.Marker({
        element: criarElMover(),
        draggable: true,
      })
        .setLngLat(toLngLat(centro))
        .addTo(map);

      moverMarker.on('drag', () => {
        const pos = moverMarker.getLngLat();
        const movidas = transladarPontos(
          selDem.coordenadas,
          pos.lat - centro[0],
          pos.lng - centro[1],
        );
        sincronizarGeoJson(
          stateRef.current.demarcacoes.map((d) =>
            d.id === selDem.id ? { ...d, coordenadas: movidas } : d,
          ),
          selDem.id,
        );
        atualizarEtiquetasLados(movidas);
      });

      moverMarker.on('dragend', () => {
        const pos = moverMarker.getLngLat();
        const movidas = transladarPontos(
          selDem.coordenadas,
          pos.lat - centro[0],
          pos.lng - centro[1],
        );
        aplicarRef.current(
          stateRef.current.demarcacoes.map((d) =>
            d.id === selDem.id ? { ...d, coordenadas: movidas } : d,
          ),
        );
      });
      editMarkersRef.current.push(moverMarker);

      // Vértices arrastáveis
      selDem.coordenadas.forEach((coord, idx) => {
        const elV = criarElVertice(verticeSelIdx === idx);
        elV.addEventListener('click', (ev) => {
          ev.stopPropagation();
          setVerticeSelIdx(idx);
        });
        elV.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          removerVertice(selDem.id, idx);
        });

        const vMarker = new maplibregl.Marker({
          element: elV,
          draggable: true,
        })
          .setLngLat(toLngLat(coord))
          .addTo(map);

        vMarker.on('drag', () => {
          const pos = vMarker.getLngLat();
          const temp = selDem.coordenadas.map((c, i) =>
            i === idx ? ([pos.lat, pos.lng] as [number, number]) : c,
          );
          sincronizarGeoJson(
            stateRef.current.demarcacoes.map((d) =>
              d.id === selDem.id ? { ...d, coordenadas: temp } : d,
            ),
            selDem.id,
          );
          atualizarEtiquetasLados(temp);
        });

        vMarker.on('dragend', () => {
          const pos = vMarker.getLngLat();
          const snapped = resolverSnap(
            [Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))],
            selDem.id,
          );
          const novasCoords = selDem.coordenadas.map((c, i) => (i === idx ? snapped : c));
          aplicarRef.current(
            stateRef.current.demarcacoes.map((d) =>
              d.id === selDem.id
                ? {
                    ...d,
                    coordenadas: novasCoords,
                    areaM2: calcularAreaMetrosQuadrados(novasCoords),
                  }
                : d,
            ),
          );
        });

        editMarkersRef.current.push(vMarker);
      });

      // Pontos médios (+) para inserir novo vértice clicando ou arrastando
      calcularLados(selDem.coordenadas, true).forEach((lado, idx) => {
        const elM = criarElMeio();
        elM.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const novasCoords = inserirVerticeEmAresta(selDem.coordenadas, idx, [
            Number(lado.meio[0].toFixed(6)),
            Number(lado.meio[1].toFixed(6)),
          ]);
          aplicarRef.current(
            stateRef.current.demarcacoes.map((d) =>
              d.id === selDem.id
                ? {
                    ...d,
                    coordenadas: novasCoords,
                    areaM2: calcularAreaMetrosQuadrados(novasCoords),
                  }
                : d,
            ),
          );
          setVerticeSelIdx(idx + 1);
        });

        const midMarker = new maplibregl.Marker({
          element: elM,
          draggable: true,
        })
          .setLngLat(toLngLat(lado.meio))
          .addTo(map);

        midMarker.on('drag', () => {
          const pos = midMarker.getLngLat();
          const temp = inserirVerticeEmAresta(selDem.coordenadas, idx, [pos.lat, pos.lng]);
          sincronizarGeoJson(
            stateRef.current.demarcacoes.map((d) =>
              d.id === selDem.id ? { ...d, coordenadas: temp } : d,
            ),
            selDem.id,
          );
          atualizarEtiquetasLados(temp);
        });

        midMarker.on('dragend', () => {
          const pos = midMarker.getLngLat();
          const snapped = resolverSnap(
            [Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))],
            selDem.id,
          );
          const novasCoords = inserirVerticeEmAresta(selDem.coordenadas, idx, snapped);
          aplicarRef.current(
            stateRef.current.demarcacoes.map((d) =>
              d.id === selDem.id
                ? {
                    ...d,
                    coordenadas: novasCoords,
                    areaM2: calcularAreaMetrosQuadrados(novasCoords),
                  }
                : d,
            ),
          );
          setVerticeSelIdx(idx + 1);
        });

        editMarkersRef.current.push(midMarker);
      });
      return;
    }

    if (selDem.tipo === 'linha' && selDem.coordenadas.length >= 2) {
      selDem.coordenadas.forEach((coord, idx) => {
        const elV = criarElVertice(verticeSelIdx === idx);
        elV.addEventListener('click', (ev) => {
          ev.stopPropagation();
          setVerticeSelIdx(idx);
        });
        elV.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          removerVertice(selDem.id, idx);
        });

        const vMarker = new maplibregl.Marker({
          element: elV,
          draggable: true,
        })
          .setLngLat(toLngLat(coord))
          .addTo(map);

        vMarker.on('drag', () => {
          const pos = vMarker.getLngLat();
          const temp = selDem.coordenadas.map((c, i) =>
            i === idx ? ([pos.lat, pos.lng] as [number, number]) : c,
          );
          sincronizarGeoJson(
            stateRef.current.demarcacoes.map((d) =>
              d.id === selDem.id ? { ...d, coordenadas: temp } : d,
            ),
            selDem.id,
          );
        });

        vMarker.on('dragend', () => {
          const pos = vMarker.getLngLat();
          const snapped = resolverSnap(
            [Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))],
            selDem.id,
          );
          const novasCoords = selDem.coordenadas.map((c, i) => (i === idx ? snapped : c));
          aplicarRef.current(
            stateRef.current.demarcacoes.map((d) =>
              d.id === selDem.id
                ? {
                    ...d,
                    coordenadas: novasCoords,
                    distanciaM: calcularDistanciaMetros(novasCoords),
                  }
                : d,
            ),
          );
        });

        editMarkersRef.current.push(vMarker);
      });
    }
  }, [demarcacoes, selecionadaId, verticeSelIdx, resolverSnap, removerVertice, sincronizarGeoJson]);

  // Atalhos de teclado
  useEffect(() => {
    if (!ferramentasAbertas && !telaCheia) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) refazerDemarcacao();
        else desfazerDemarcacao();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        refazerDemarcacao();
      } else if (e.key === 'Enter' && modo !== 'navegar' && modo !== 'marcador') {
        e.preventDefault();
        concluirDesenho();
      } else if (e.key === 'Escape') {
        if (modo !== 'navegar') {
          setVerticesAtuais([]);
          setModo('navegar');
        } else if (selecionadaId) {
          setSelecionadaId(null);
          setVerticeSelIdx(null);
        } else if (telaCheia) {
          setTelaCheia(false);
        }
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selecionadaId &&
        verticeSelIdx != null
      ) {
        e.preventDefault();
        removerVertice(selecionadaId, verticeSelIdx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    ferramentasAbertas,
    telaCheia,
    desfazerDemarcacao,
    refazerDemarcacao,
    concluirDesenho,
    modo,
    selecionadaId,
    verticeSelIdx,
    removerVertice,
  ]);

  async function copiarComFeedback(chave: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadoBtn(chave);
      toast.success('Copiado');
      window.setTimeout(() => setCopiadoBtn(null), 1500);
    } catch {
      toast.error('Não foi possível copiar.');
    }
  }

  async function handleCentralizarEndereco() {
    const alvo = entradaColar.trim() || enderecoParaBusca.trim();
    if (!alvo) {
      toast.error('Preencha o endereço ou digite um local para buscar.');
      return;
    }

    const coordsDiretas = extrairCoordenadasDeTexto(alvo);
    if (coordsDiretas) {
      const lat = Number(coordsDiretas.latitude.toFixed(6));
      const lng = Number(coordsDiretas.longitude.toFixed(6));
      onChange({ latitude: lat, longitude: lng });
      mapRef.current?.flyTo({ center: [lng, lat], zoom: 18, duration: 500 });
      setEntradaColar('');
      toast.success('Pino posicionado pelas coordenadas.');
      return;
    }

    setBuscandoEndereco(true);
    try {
      const coords = await geocodificarEnderecoNominatim(alvo);
      if (!coords) {
        toast.error('Endereço não localizado. Clique no mapa ou cole as coordenadas.');
        return;
      }
      const lat = Number(coords.latitude.toFixed(6));
      const lng = Number(coords.longitude.toFixed(6));
      onChange({ latitude: lat, longitude: lng });
      mapRef.current?.flyTo({ center: [lng, lat], zoom: 18, duration: 500 });
      toast.success('Mapa centralizado. Arraste o pino para ajuste fino sobre o telhado.');
    } catch {
      toast.error('Não foi possível consultar o endereço agora.');
    } finally {
      setBuscandoEndereco(false);
    }
  }

  function centralizarNoPino() {
    if (latitude == null || longitude == null || !mapRef.current) return;
    mapRef.current.flyTo({
      center: [longitude, latitude],
      zoom: Math.max(mapRef.current.getZoom(), 18),
      duration: 450,
    });
  }

  function atualizarPlacasSelecionada(demId: string, parcial: Partial<ConfigArranjoPlacas>) {
    aplicarDemarcacoesComHistorico(
      demarcacoes.map((d) => {
        if (d.id !== demId || !d.placas) return d;
        const novaCfg = { ...d.placas, ...parcial };
        const centro = calcularCentroide(d.coordenadas);
        const arranjo = gerarArranjoPlacas(centro, novaCfg);
        return {
          ...d,
          rotulo: `Arranjo ${arranjo.totalPlacas} placas`,
          coordenadas: arranjo.contorno,
          areaM2: arranjo.areaTotalM2,
          placas: novaCfg,
        };
      }),
    );
  }

  function alinharAoTelhado() {
    const telhado = demarcacoes.find(
      (d) => d.tipo === 'poligono' && !d.placas && d.coordenadas.length >= 3,
    );
    if (!telhado) {
      toast.info('Desenhe primeiro um polígono de telhado ou área para alinhar automaticamente.');
      return;
    }
    const ang = calcularAnguloMaiorAresta(telhado.coordenadas);
    if (selecionada?.placas) {
      atualizarPlacasSelecionada(selecionada.id, { anguloGraus: ang });
    } else {
      setConfigPlacas((prev) => ({ ...prev, anguloGraus: ang }));
    }
    toast.success(`Ângulo alinhado com o telhado (${ang}°).`);
  }

  function girarDemarcacao(demId: string, graus: number) {
    aplicarDemarcacoesComHistorico(
      demarcacoes.map((d) => {
        if (d.id !== demId) return d;
        if (d.placas) {
          const novaCfg = { ...d.placas, anguloGraus: d.placas.anguloGraus + graus };
          const centro = calcularCentroide(d.coordenadas);
          const arranjo = gerarArranjoPlacas(centro, novaCfg);
          return {
            ...d,
            coordenadas: arranjo.contorno,
            areaM2: arranjo.areaTotalM2,
            placas: novaCfg,
          };
        }
        const coords = rotacionarPontos(d.coordenadas, graus);
        return {
          ...d,
          coordenadas: coords,
          areaM2: d.tipo === 'poligono' ? calcularAreaMetrosQuadrados(coords) : undefined,
          distanciaM: d.tipo === 'linha' ? calcularDistanciaMetros(coords) : undefined,
        };
      }),
    );
  }

  function handleDuplicar(dem: DemarcacaoMapa) {
    const copia = duplicarDemarcacao(dem, crypto.randomUUID());
    aplicarDemarcacoesComHistorico([...demarcacoes, copia]);
    setSelecionadaId(copia.id);
    setVerticeSelIdx(null);
    toast.success('Demarcação duplicada.');
  }

  function alterarCorDemarcacao(demId: string, cor: string) {
    aplicarDemarcacoesComHistorico(
      demarcacoes.map((d) => (d.id === demId ? { ...d, cor } : d)),
    );
  }

  function removerDemarcacao(idDem: string) {
    if (!window.confirm('Remover esta demarcação do mapa?')) return;
    if (selecionadaId === idDem) {
      setSelecionadaId(null);
      setVerticeSelIdx(null);
    }
    aplicarDemarcacoesComHistorico(demarcacoes.filter((d) => d.id !== idDem));
  }

  function renomearDemarcacao(idDem: string, novoRotulo: string) {
    onChangeDemarcacoes(
      demarcacoes.map((d) => (d.id === idDem ? { ...d, rotulo: novoRotulo } : d)),
    );
  }

  const latStr = latitude != null ? formatarCoordenada(latitude) : null;
  const lngStr = longitude != null ? formatarCoordenada(longitude) : null;
  const linkGoogleMaps = latStr && lngStr ? `https://maps.google.com/?q=${latStr},${lngStr}` : null;
  const cfgPlacasAtiva = selecionada?.placas ?? configPlacas;

  return (
    <div id="coordenadas" className="space-y-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-end">
        <div className="flex-1">
          <label htmlFor="colar-coords" className="mb-1.5 block text-xs font-semibold text-texto">
            Buscar endereço, colar coordenadas ou link do Google Maps
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="colar-coords"
              type="text"
              value={entradaColar}
              onChange={(e) => setEntradaColar(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleCentralizarEndereco();
                }
              }}
              placeholder="-27.008000, -51.152000, link do Maps ou endereço"
              className="min-h-[44px] flex-1 rounded-[12px] border border-linha bg-white px-3.5 text-sm text-texto placeholder:text-texto/40 focus:border-azul focus:outline-none"
            />
            <Botao
              type="button"
              variante="secundario"
              onClick={() => void handleCentralizarEndereco()}
              carregando={buscandoEndereco}
            >
              <Crosshair className="h-4 w-4" />
              Localizar
            </Botao>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {latitude != null && longitude != null && (
            <Botao type="button" variante="secundario" onClick={centralizarNoPino}>
              <LocateFixed className="h-4 w-4" />
              Ir para o pino
            </Botao>
          )}
          <Botao
            type="button"
            variante="contorno"
            onClick={() => setFerramentasAbertas((prev) => !prev)}
          >
            <Grid2x2 className="h-4 w-4" />
            {ferramentasAbertas ? 'Ocultar ferramentas' : 'Desenhar / Adicionar placas'}
          </Botao>
          <Botao
            type="button"
            variante="secundario"
            onClick={() => setTelaCheia((prev) => !prev)}
            aria-label={telaCheia ? 'Sair da tela cheia do mapa' : 'Abrir mapa em tela cheia'}
          >
            {telaCheia ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span>{telaCheia ? 'Fechar tela cheia' : 'Tela cheia'}</span>
          </Botao>
        </div>
      </div>

      <div
        className={
          telaCheia
            ? 'fixed inset-0 z-[9999] flex flex-col gap-3 bg-white p-3 sm:p-5'
            : 'space-y-3'
        }
      >
        {telaCheia && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linha pb-2">
            <p className="text-sm font-bold text-azul">Editor de mapa e arranjo fotovoltaico</p>
            <Botao type="button" tamanho="sm" onClick={() => setTelaCheia(false)}>
              <Minimize2 className="h-4 w-4" />
              Concluir tela cheia
            </Botao>
          </div>
        )}

        {(ferramentasAbertas || telaCheia) && (
          <div className="max-h-[38vh] space-y-2.5 overflow-y-auto rounded-[14px] border border-linha bg-nevoa p-3 sm:max-h-none">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'navegar' as ModoMapa, label: 'Selecionar', icon: Crosshair },
                  { id: 'marcador' as ModoMapa, label: 'Posicionar pino', icon: MapPin },
                  { id: 'placas' as ModoMapa, label: 'Adicionar placas', icon: Grid2x2 },
                  { id: 'retangulo_modulos' as ModoMapa, label: 'Retângulo', icon: Square },
                  { id: 'poligono_modulos' as ModoMapa, label: 'Polígono telhado', icon: Pentagon },
                  { id: 'poligono_terreno' as ModoMapa, label: 'Terreno', icon: Pentagon },
                  { id: 'linha' as ModoMapa, label: 'Medir (m)', icon: Ruler },
                  { id: 'ponto' as ModoMapa, label: 'Ponto', icon: MapPin },
                ]
              ).map(({ id: m, label, icon: Icon }) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setModo(m);
                    setVerticesAtuais([]);
                    if (m !== 'navegar') {
                      setSelecionadaId(null);
                      setVerticeSelIdx(null);
                    }
                  }}
                  className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors active:scale-[0.97] sm:min-h-[36px] ${
                    modo === m
                      ? 'border-azul bg-azul text-white'
                      : 'border-linha bg-white text-texto hover:bg-nevoa'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setSnapAtivo((prev) => !prev)}
                aria-pressed={snapAtivo}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold sm:min-h-[36px] ${
                  snapAtivo
                    ? 'border-azul/40 bg-white text-azul'
                    : 'border-linha bg-white text-texto/60'
                }`}
              >
                <Magnet className="h-3.5 w-3.5" />
                Encaixe: {snapAtivo ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                disabled={historicoUndo.length === 0}
                onClick={desfazerDemarcacao}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-[10px] border border-linha bg-white px-2.5 text-xs font-semibold text-texto disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[36px]"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Desfazer
              </button>
              <button
                type="button"
                disabled={historicoRedo.length === 0}
                onClick={refazerDemarcacao}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-[10px] border border-linha bg-white px-2.5 text-xs font-semibold text-texto disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[36px]"
              >
                <Redo2 className="h-3.5 w-3.5" />
                Refazer
              </button>
            </div>

            {(modo === 'placas' || selecionada?.placas) && (
              <div className="space-y-2.5 rounded-[12px] border border-azul/30 bg-white p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-azul">
                    Configuração das placas ({cfgPlacasAtiva.linhas * cfgPlacasAtiva.colunas} placas
                    ·{' '}
                    {formatarNumero(
                      cfgPlacasAtiva.linhas *
                        cfgPlacasAtiva.colunas *
                        cfgPlacasAtiva.larguraM *
                        cfgPlacasAtiva.alturaM,
                      1,
                    )}{' '}
                    m²)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESETS_PLACA.map((pr) => (
                      <button
                        key={pr.label}
                        type="button"
                        onClick={() => {
                          if (selecionada?.placas) {
                            atualizarPlacasSelecionada(selecionada.id, {
                              larguraM: pr.larguraM,
                              alturaM: pr.alturaM,
                            });
                          } else {
                            setConfigPlacas((prev) => ({
                              ...prev,
                              larguraM: pr.larguraM,
                              alturaM: pr.alturaM,
                            }));
                          }
                        }}
                        className={`cursor-pointer rounded-[8px] border px-2 py-1 text-[11px] font-semibold ${
                          cfgPlacasAtiva.larguraM === pr.larguraM &&
                          cfgPlacasAtiva.alturaM === pr.alturaM
                            ? 'border-azul bg-nevoa text-azul'
                            : 'border-linha bg-white text-texto/75'
                        }`}
                      >
                        {pr.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-texto/75">Linhas</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={cfgPlacasAtiva.linhas}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                        if (selecionada?.placas) {
                          atualizarPlacasSelecionada(selecionada.id, { linhas: val });
                        } else setConfigPlacas((prev) => ({ ...prev, linhas: val }));
                      }}
                      className="min-h-[38px] rounded-[8px] border border-linha px-2.5 text-sm font-semibold text-texto"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-texto/75">Colunas</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={cfgPlacasAtiva.colunas}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(50, Number(e.target.value) || 1));
                        if (selecionada?.placas) {
                          atualizarPlacasSelecionada(selecionada.id, { colunas: val });
                        } else setConfigPlacas((prev) => ({ ...prev, colunas: val }));
                      }}
                      className="min-h-[38px] rounded-[8px] border border-linha px-2.5 text-sm font-semibold text-texto"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-texto/75">Orientação</span>
                    <select
                      value={cfgPlacasAtiva.orientacao}
                      onChange={(e) => {
                        const orientacao = e.target.value as 'retrato' | 'paisagem';
                        if (selecionada?.placas) {
                          atualizarPlacasSelecionada(selecionada.id, { orientacao });
                        } else setConfigPlacas((prev) => ({ ...prev, orientacao }));
                      }}
                      className="min-h-[38px] rounded-[8px] border border-linha bg-white px-2 text-sm font-semibold text-texto"
                    >
                      <option value="retrato">Retrato</option>
                      <option value="paisagem">Paisagem</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 sm:col-span-2">
                    <span className="font-semibold text-texto/75">
                      Ângulo ({cfgPlacasAtiva.anguloGraus}°)
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={cfgPlacasAtiva.anguloGraus}
                        onChange={(e) => {
                          const anguloGraus = Number(e.target.value);
                          if (selecionada?.placas) {
                            atualizarPlacasSelecionada(selecionada.id, { anguloGraus });
                          } else {
                            setConfigPlacas((prev) => ({ ...prev, anguloGraus }));
                          }
                        }}
                        className="flex-1 accent-azul"
                      />
                      <Botao
                        type="button"
                        variante="secundario"
                        tamanho="sm"
                        onClick={alinharAoTelhado}
                      >
                        <Compass className="h-3.5 w-3.5" />
                        Alinhar ao telhado
                      </Botao>
                    </div>
                  </label>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-azul/20 bg-white px-3 py-2 text-xs">
              <span className="text-texto">
                {instrucaoModo(modo, verticesAtuais.length, configPlacas)}
              </span>

              {modo !== 'navegar' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {modo !== 'marcador' &&
                    modo !== 'ponto' &&
                    modo !== 'retangulo_modulos' &&
                    modo !== 'placas' && (
                      <>
                        <Botao
                          type="button"
                          variante="fantasma"
                          tamanho="sm"
                          disabled={verticesAtuais.length === 0}
                          onClick={() => setVerticesAtuais((prev) => prev.slice(0, -1))}
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          Voltar ponto
                        </Botao>
                        <Botao type="button" tamanho="sm" onClick={concluirDesenho}>
                          <Check className="h-3.5 w-3.5" />
                          Concluir
                        </Botao>
                      </>
                    )}
                  <Botao
                    type="button"
                    variante="secundario"
                    tamanho="sm"
                    onClick={() => {
                      setVerticesAtuais([]);
                      setModo('navegar');
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                    {modo === 'ponto' ? 'Encerrar' : 'Cancelar'}
                  </Botao>
                </div>
              )}
            </div>

            {selecionada && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-azul/30 bg-white px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-azul">Selecionada: {selecionada.rotulo}</span>
                  <span className="text-texto/75">
                    {selecionada.placas
                      ? 'Arraste ✥ para mover o arranjo.'
                      : 'Arraste vértices, clique/arraste (+) para criar vértice ou clique direito para excluir.'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {verticeSelIdx != null && !selecionada.placas && (
                    <Botao
                      type="button"
                      variante="perigo"
                      tamanho="sm"
                      onClick={() => removerVertice(selecionada.id, verticeSelIdx)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Excluir vértice #{verticeSelIdx + 1}
                    </Botao>
                  )}
                  {selecionada.tipo === 'poligono' && (
                    <>
                      <Botao
                        type="button"
                        variante="secundario"
                        tamanho="sm"
                        onClick={() => girarDemarcacao(selecionada.id, -15)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        -15°
                      </Botao>
                      <Botao
                        type="button"
                        variante="secundario"
                        tamanho="sm"
                        onClick={() => girarDemarcacao(selecionada.id, 15)}
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        +15°
                      </Botao>
                    </>
                  )}
                  <Botao
                    type="button"
                    variante="secundario"
                    tamanho="sm"
                    onClick={() => handleDuplicar(selecionada)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Duplicar
                  </Botao>
                  {!selecionada.placas && (
                    <div className="flex items-center gap-1 pl-1">
                      {PALETA_CORES_AREA.map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-label={`Cor ${c}`}
                          onClick={() => alterarCorDemarcacao(selecionada.id, c)}
                          className={`h-6 w-6 cursor-pointer rounded-full border-2 ${
                            selecionada.cor === c ? 'scale-110 border-texto' : 'border-white'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div
          className={`relative z-0 isolate overflow-hidden rounded-[12px] border border-linha ${
            telaCheia ? 'min-h-0 flex-1' : ''
          }`}
        >
          {zoomAtual > ZOOM_NATIVO_IMAGEM && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-[8px] border border-linha bg-white/95 px-2.5 py-1 text-xs font-medium text-texto shadow-sm">
              Zoom digital ({zoomAtual}x) além da resolução original da imagem — traços vetoriais
              seguem nítidos.
            </div>
          )}

          <div className="absolute right-2.5 top-2.5 z-10 flex flex-col items-end gap-1.5">
            <button
              type="button"
              onClick={() => setMenuCamadasAberto((prev) => !prev)}
              aria-label="Selecionar camada do mapa"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-linha bg-white/95 text-azul shadow-sm hover:bg-nevoa"
            >
              <Layers className="h-4 w-4" />
            </button>

            {menuCamadasAberto && (
              <div className="w-56 rounded-[12px] border border-linha bg-white p-1.5 shadow-md">
                {CAMADAS_BASE.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCamadaAtiva(c.id);
                      setMenuCamadasAberto(false);
                    }}
                    className={`flex w-full cursor-pointer items-center rounded-[8px] px-2.5 py-2 text-left text-xs font-medium ${
                      camadaAtiva === c.id
                        ? 'bg-azul text-white'
                        : 'text-texto hover:bg-nevoa'
                    }`}
                  >
                    {c.nome}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            ref={containerRef}
            className={telaCheia ? 'h-full w-full' : 'h-[420px] w-full sm:h-[520px]'}
          />
        </div>
      </div>

      {demarcacoes.length > 0 && (
        <div className="space-y-2 rounded-[12px] border border-linha bg-white p-3.5">
          <p className="text-xs font-bold text-azul">
            Demarcações e placas no mapa ({demarcacoes.length})
          </p>
          <ul className="space-y-2">
            {demarcacoes.map((dem) => {
              const corBase = CORES_DEMARCACAO[dem.categoria];
              const corStroke = dem.cor ?? corBase.stroke;
              const corFill = dem.cor ?? corBase.fill;
              return (
                <li
                  key={dem.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-xs ${
                    selecionadaId === dem.id
                      ? 'border-azul bg-nevoa'
                      : 'border-linha/80 bg-nevoa/40'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border"
                      style={{ backgroundColor: corFill, borderColor: corStroke }}
                    />
                    <input
                      type="text"
                      value={dem.rotulo}
                      onChange={(e) => renomearDemarcacao(dem.id, e.target.value)}
                      onFocus={() => setSelecionadaId(dem.id)}
                      aria-label="Nome da demarcação"
                      className="min-w-0 flex-1 rounded-[8px] border border-transparent bg-transparent px-1.5 py-1 font-semibold text-texto focus:border-azul focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelecionadaId(dem.id);
                        setVerticeSelIdx(null);
                        setModo('navegar');
                      }}
                      className="min-h-[36px] cursor-pointer rounded-[8px] border border-linha bg-white px-2.5 text-xs font-semibold text-azul hover:bg-nevoa"
                    >
                      {selecionadaId === dem.id ? 'Editando' : 'Editar'}
                    </button>
                    {dem.placas && (
                      <span className="rounded-full bg-azul/10 px-2 py-0.5 font-bold text-azul">
                        {dem.placas.linhas * dem.placas.colunas} placas
                      </span>
                    )}
                    {dem.areaM2 != null && (
                      <span className="font-bold text-azul">
                        {formatarNumero(dem.areaM2, 2)} m²
                      </span>
                    )}
                    {dem.distanciaM != null && (
                      <span className="font-bold text-azul">
                        {formatarNumero(dem.distanciaM, 2)} m
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removerDemarcacao(dem.id)}
                      aria-label="Remover demarcação"
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[8px] text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {latStr && lngStr && utm && linkGoogleMaps ? (
        <div className="space-y-3 rounded-[12px] border border-linha bg-nevoa p-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <div>
              <p className="text-xs font-medium text-texto/65">Latitude (GD)</p>
              <p className="font-mono text-xs font-bold text-azul">{latStr}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-texto/65">Latitude (GMS)</p>
              <p className="font-mono text-xs font-bold text-azul">
                {converterGdParaGms(latitude!, 'lat')}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-texto/65">Longitude (GD)</p>
              <p className="font-mono text-xs font-bold text-azul">{lngStr}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-texto/65">Longitude (GMS)</p>
              <p className="font-mono text-xs font-bold text-azul">
                {converterGdParaGms(longitude!, 'lng')}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-texto/65">Coord X UTM (metros)</p>
              <p className="font-mono text-xs font-bold text-azul">
                {formatarMetrosUtm(utm.easting)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-texto/65">Coord Y UTM (metros)</p>
              <p className="font-mono text-xs font-bold text-azul">
                {formatarMetrosUtm(utm.northing)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-texto/65">Fuso / Hemisfério</p>
              <p className="text-xs font-bold text-azul">
                Fuso {utm.fuso} · {utm.hemisferio}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-texto/65">Referência geodésica</p>
              <p className="text-xs font-bold text-azul">{utm.datum}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-linha/70 pt-3">
            <Botao
              type="button"
              variante="secundario"
              tamanho="sm"
              onClick={() => void copiarComFeedback('maps', linkGoogleMaps)}
            >
              {copiadoBtn === 'maps' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copiar link Google Maps
            </Botao>
            <Botao
              type="button"
              variante="secundario"
              tamanho="sm"
              onClick={() => void copiarComFeedback('latlng', `${latStr}, ${lngStr}`)}
            >
              {copiadoBtn === 'latlng' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copiar lat, long
            </Botao>
            <Botao
              type="button"
              variante="secundario"
              tamanho="sm"
              onClick={() => void copiarComFeedback('utm', formatarUtmCompleto(utm))}
            >
              {copiadoBtn === 'utm' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copiar UTM
            </Botao>
            <a
              href={linkGoogleMaps}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-azul bg-white px-3 py-1.5 text-xs font-semibold text-azul hover:bg-nevoa sm:min-h-[36px]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir no Google Maps
            </a>
          </div>
        </div>
      ) : (
        <p className="text-xs text-texto/65">
          Clique no mapa para marcar o local da instalação. As coordenadas geográficas e UTM
          (SIRGAS 2000) serão calculadas automaticamente.
        </p>
      )}
    </div>
  );
}
