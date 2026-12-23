import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Collection from 'ol/Collection';
import Feature from 'ol/Feature';
import OlMap from 'ol/Map';
import View from 'ol/View';
import { defaults as defaultControls } from 'ol/control';
import { altKeyOnly, singleClick } from 'ol/events/condition';
import { LineString, Point, Polygon } from 'ol/geom';
import Draw, { createBox } from 'ol/interaction/Draw';
import type Interaction from 'ol/interaction/Interaction';
import Modify from 'ol/interaction/Modify';
import Snap from 'ol/interaction/Snap';
import Translate from 'ol/interaction/Translate';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import 'ol/ol.css';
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
  Move,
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
  CORES_DEMARCACAO,
  duplicarDemarcacao,
  gerarArranjoPlacas,
  rotacionarPontos,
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
  criarCamadasBaseOl,
  criarEstiloPinoOl,
  criarFuncaoEstiloFormaOl,
  criarFuncaoEstiloPlacaOl,
  demarcacoesParaFeaturesOl,
  latLngParaOl,
  olParaLatLng,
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

type ModoMapa =
  | 'navegar'
  | 'mover_forma'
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

function obterMetaModo(
  modo: 'poligono_modulos' | 'retangulo_modulos' | 'poligono_terreno' | 'linha' | 'ponto',
): {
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

function instrucaoModo(modo: ModoMapa, cfg: ConfigArranjoPlacas): string {
  switch (modo) {
    case 'navegar':
      return 'Editar: clique em uma área para arrastar vértices, puxar qualquer aresta para criar vértice ou Alt+clique para remover. O pino azul pode ser arrastado.';
    case 'mover_forma':
      return 'Mover área: clique e arraste a área selecionada para reposicioná-la inteira no mapa.';
    case 'marcador':
      return 'Posicionar pino: clique no local exato da instalação para definir as coordenadas.';
    case 'placas':
      return `Adicionar placas (${cfg.linhas}×${cfg.colunas} = ${cfg.linhas * cfg.colunas} placas): clique no telhado para posicionar.`;
    case 'retangulo_modulos':
      return 'Retângulo: clique no 1º canto e depois no canto oposto para fechar.';
    case 'poligono_modulos':
    case 'poligono_terreno':
      return 'Polígono: clique para marcar vértices. Dê duplo clique, clique no 1º ponto ou clique em Concluir.';
    case 'linha':
      return 'Medir (m): clique em 2 ou mais pontos e dê duplo clique ou clique em Concluir.';
    case 'ponto':
      return 'Ponto: clique no mapa para marcar pontos de referência.';
  }
}

function extrairCoordsDeFeature(feature: Feature): [number, number][] {
  const geom = feature.getGeometry();
  if (geom instanceof Polygon) {
    const ring = geom.getCoordinates()[0] ?? [];
    const semFechamento = ring.length > 1 ? ring.slice(0, -1) : ring;
    return semFechamento.map(olParaLatLng);
  }
  if (geom instanceof LineString) {
    return geom.getCoordinates().map(olParaLatLng);
  }
  if (geom instanceof Point) {
    return [olParaLatLng(geom.getCoordinates())];
  }
  return [];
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
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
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

  // Dois containers possíveis: inline ou portal tela cheia (OpenLayers move o mapa com setTarget sem recriar!)
  const inlineContainerRef = useRef<HTMLDivElement | null>(null);
  const fullscreenContainerRef = useRef<HTMLDivElement | null>(null);

  const mapRef = useRef<OlMap | null>(null);
  const baseLayersRef = useRef<ReturnType<typeof criarCamadasBaseOl> | null>(null);
  const formasSourceRef = useRef<VectorSource | null>(null);
  const placasSourceRef = useRef<VectorSource | null>(null);
  const pinoSourceRef = useRef<VectorSource | null>(null);
  const pinoLayerRef = useRef<VectorLayer<VectorSource> | null>(null);
  const drawTempSourceRef = useRef<VectorSource | null>(null);
  const activeInteractionsRef = useRef<Interaction[]>([]);
  const activeDrawRef = useRef<Draw | null>(null);
  const jaCentralizouInicialRef = useRef(false);

  const stateRef = useRef({
    modo,
    demarcacoes,
    selecionadaId,
    snapAtivo,
    configPlacas,
  });
  stateRef.current = {
    modo,
    demarcacoes,
    selecionadaId,
    snapAtivo,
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

  // 1. Inicialização única do OpenLayers (Canvas 2D nativo)
  useEffect(() => {
    if (mapRef.current) return;

    const baseLayers = criarCamadasBaseOl('hibrido');
    const formasSource = new VectorSource();
    const placasSource = new VectorSource();
    const pinoSource = new VectorSource();
    const drawTempSource = new VectorSource();

    const formasLayer = new VectorLayer({
      source: formasSource,
      style: (f) => criarFuncaoEstiloFormaOl(() => stateRef.current.selecionadaId)(f as Feature),
      zIndex: 20,
    });
    const placasLayer = new VectorLayer({
      source: placasSource,
      style: (f) => criarFuncaoEstiloPlacaOl(() => stateRef.current.selecionadaId)(f as Feature),
      zIndex: 30,
    });
    const drawTempLayer = new VectorLayer({
      source: drawTempSource,
      style: (f) => criarFuncaoEstiloFormaOl(() => null)(f as Feature),
      zIndex: 40,
    });
    const pinoLayer = new VectorLayer({
      source: pinoSource,
      zIndex: 60,
    });

    const view = new View({
      center:
        latitude != null && longitude != null
          ? latLngParaOl([latitude, longitude])
          : latLngParaOl(CENTRO_PADRAO),
      zoom: latitude != null && longitude != null ? 18 : 14,
      maxZoom: 22,
    });

    const map = new OlMap({
      target: inlineContainerRef.current ?? undefined,
      layers: [
        baseLayers.hibrido,
        baseLayers.satelite,
        baseLayers.esri,
        baseLayers.ruas,
        baseLayers.osm,
        formasLayer,
        placasLayer,
        drawTempLayer,
        pinoLayer,
      ],
      view,
      controls: defaultControls({ attribution: true, rotate: false, zoom: true }),
    });

    if (latitude != null && longitude != null) {
      jaCentralizouInicialRef.current = true;
    }

    view.on('change:resolution', () => {
      const z = view.getZoom();
      if (z != null) setZoomAtual(Math.round(z * 10) / 10);
    });

    map.on('singleclick', (e) => {
      const st = stateRef.current;
      const latlng = olParaLatLng(e.coordinate);

      if (st.modo === 'marcador') {
        onChangeRef.current({ latitude: latlng[0], longitude: latlng[1] });
        setModo('navegar');
        toast.success('Pino posicionado.');
        return;
      }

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
        setModo('navegar');
        toast.success(`${arranjo.totalPlacas} placas adicionadas.`);
        return;
      }

      if (st.modo === 'navegar' || st.modo === 'mover_forma') {
        let hitDemId: string | null = null;
        map.forEachFeatureAtPixel(
          e.pixel,
          (f) => {
            const demId = f.get('demId') as string | undefined;
            if (demId) {
              hitDemId = demId;
              return true;
            }
            return false;
          },
          { hitTolerance: 6 },
        );
        if (hitDemId) {
          setSelecionadaId(hitDemId);
        } else if (st.modo === 'navegar') {
          setSelecionadaId(null);
        }
      }
    });

    map.on('pointermove', (e) => {
      if (e.dragging) return;
      const targetEl = map.getTargetElement();
      if (!targetEl) return;
      const st = stateRef.current;
      if (st.modo === 'navegar' || st.modo === 'mover_forma') {
        const hit = map.hasFeatureAtPixel(e.pixel, { hitTolerance: 6 });
        targetEl.style.cursor = hit
          ? st.modo === 'mover_forma'
            ? 'move'
            : 'pointer'
          : '';
      } else {
        targetEl.style.cursor = 'crosshair';
      }
    });

    baseLayersRef.current = baseLayers;
    formasSourceRef.current = formasSource;
    placasSourceRef.current = placasSource;
    pinoSourceRef.current = pinoSource;
    pinoLayerRef.current = pinoLayer;
    drawTempSourceRef.current = drawTempSource;
    mapRef.current = map;

    return () => {
      map.setTarget(undefined);
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Move o mapa entre o container inline e o Portal de Tela Cheia sem recriar!
  useEffect(() => {
    const map = mapRef.current;
    const alvo = telaCheia ? fullscreenContainerRef.current : inlineContainerRef.current;
    document.body.style.overflow = telaCheia ? 'hidden' : '';

    if (map && alvo) {
      map.setTarget(alvo);
      requestAnimationFrame(() => map.updateSize());
      const t = window.setTimeout(() => map.updateSize(), 80);

      const ro = new ResizeObserver(() => {
        map.updateSize();
      });
      ro.observe(alvo);

      return () => {
        window.clearTimeout(t);
        ro.disconnect();
      };
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [telaCheia]);

  // Garante restauração do scroll ao desmontar o componente
  useEffect(() => {
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  // 3. Troca de camada base instantânea
  useEffect(() => {
    const base = baseLayersRef.current;
    if (!base) return;
    for (const c of CAMADAS_BASE) {
      base[c.id].setVisible(c.id === camadaAtiva);
    }
  }, [camadaAtiva]);

  // 4. Sincroniza pino principal
  useEffect(() => {
    const map = mapRef.current;
    const pinoSource = pinoSourceRef.current;
    if (!map || !pinoSource) return;

    pinoSource.clear();
    if (latitude == null || longitude == null) return;

    const coord = latLngParaOl([latitude, longitude]);
    const pino = new Feature({
      geometry: new Point(coord),
      isPino: true,
    });
    pino.setStyle(criarEstiloPinoOl());
    pinoSource.addFeature(pino);

    if (!jaCentralizouInicialRef.current) {
      jaCentralizouInicialRef.current = true;
      map.getView().setCenter(coord);
      map.getView().setZoom(18);
    }
  }, [latitude, longitude]);

  // 5. Sincroniza features de demarcações e placas + força redesenho de seleção
  useEffect(() => {
    const formasSource = formasSourceRef.current;
    const placasSource = placasSourceRef.current;
    if (!formasSource || !placasSource) return;

    const { formas, placas } = demarcacoesParaFeaturesOl(demarcacoes);
    formasSource.clear();
    placasSource.clear();
    formasSource.addFeatures(formas);
    placasSource.addFeatures(placas);
  }, [demarcacoes, selecionadaId]);

  // 6. Interações nativas do OpenLayers (Modify, Translate, Draw, Snap)
  useEffect(() => {
    const map = mapRef.current;
    const formasSource = formasSourceRef.current;
    const pinoLayer = pinoLayerRef.current;
    const drawTempSource = drawTempSourceRef.current;
    if (!map || !formasSource || !pinoLayer || !drawTempSource) return;

    // Limpa interações anteriores
    for (const inter of activeInteractionsRef.current) {
      map.removeInteraction(inter);
    }
    activeInteractionsRef.current = [];
    activeDrawRef.current = null;
    drawTempSource.clear();

    const adicionar = (inter: Interaction) => {
      map.addInteraction(inter);
      activeInteractionsRef.current.push(inter);
    };

    // Em navegar: pino sempre arrastável + Modify ou Translate na forma selecionada
    if (modo === 'navegar') {
      const translatePino = new Translate({
        layers: [pinoLayer],
        hitTolerance: 8,
      });
      translatePino.on('translateend', (ev) => {
        const feat = ev.features.item(0);
        const geom = feat?.getGeometry();
        if (geom instanceof Point) {
          const [lat, lng] = olParaLatLng(geom.getCoordinates());
          onChangeRef.current({ latitude: lat, longitude: lng });
        }
      });
      adicionar(translatePino);

      const selFeature = selecionadaId ? formasSource.getFeatureById(selecionadaId) : null;
      const selDem = demarcacoes.find((d) => d.id === selecionadaId);

      if (selFeature && selDem) {
        const col = new Collection([selFeature]);

        if (selDem.placas || selDem.tipo === 'ponto') {
          const translateSel = new Translate({
            features: col,
            hitTolerance: 8,
          });
          translateSel.on('translateend', () => {
            const coords = extrairCoordsDeFeature(selFeature);
            if (selDem.placas && coords.length >= 3) {
              const centro = calcularCentroide(coords);
              const arranjo = gerarArranjoPlacas(centro, selDem.placas);
              aplicarRef.current(
                stateRef.current.demarcacoes.map((d) =>
                  d.id === selDem.id
                    ? { ...d, coordenadas: arranjo.contorno, areaM2: arranjo.areaTotalM2 }
                    : d,
                ),
              );
            } else if (selDem.tipo === 'ponto' && coords[0]) {
              aplicarRef.current(
                stateRef.current.demarcacoes.map((d) =>
                  d.id === selDem.id ? { ...d, coordenadas: [coords[0]!] } : d,
                ),
              );
            }
          });
          adicionar(translateSel);
        } else {
          const modify = new Modify({
            features: col,
            deleteCondition: (ev) => altKeyOnly(ev) && singleClick(ev),
            pixelTolerance: 12,
          });
          modify.on('modifyend', () => {
            const coords = extrairCoordsDeFeature(selFeature);
            if (selDem.tipo === 'poligono' && coords.length < 3) return;
            if (selDem.tipo === 'linha' && coords.length < 2) return;
            aplicarRef.current(
              stateRef.current.demarcacoes.map((d) =>
                d.id === selDem.id
                  ? {
                      ...d,
                      coordenadas: coords,
                      areaM2:
                        d.tipo === 'poligono' ? calcularAreaMetrosQuadrados(coords) : undefined,
                      distanciaM:
                        d.tipo === 'linha' ? calcularDistanciaMetros(coords) : undefined,
                    }
                  : d,
              ),
            );
          });
          adicionar(modify);
        }
      }

      if (snapAtivo) {
        adicionar(new Snap({ source: formasSource, pixelTolerance: 12 }));
      }
      return;
    }

    // Mover forma inteira (polígono, linha ou placas)
    if (modo === 'mover_forma') {
      const selFeature = selecionadaId ? formasSource.getFeatureById(selecionadaId) : null;
      const selDem = demarcacoes.find((d) => d.id === selecionadaId);
      if (selFeature && selDem) {
        const translateSel = new Translate({
          features: new Collection([selFeature]),
          hitTolerance: 10,
        });
        translateSel.on('translateend', () => {
          const coords = extrairCoordsDeFeature(selFeature);
          if (selDem.placas && coords.length >= 3) {
            const centro = calcularCentroide(coords);
            const arranjo = gerarArranjoPlacas(centro, selDem.placas);
            aplicarRef.current(
              stateRef.current.demarcacoes.map((d) =>
                d.id === selDem.id
                  ? { ...d, coordenadas: arranjo.contorno, areaM2: arranjo.areaTotalM2 }
                  : d,
              ),
            );
          } else {
            aplicarRef.current(
              stateRef.current.demarcacoes.map((d) =>
                d.id === selDem.id ? { ...d, coordenadas: coords } : d,
              ),
            );
          }
        });
        adicionar(translateSel);
      }
      return;
    }

    // Modos de desenho nativo (Draw)
    if (
      modo === 'retangulo_modulos' ||
      modo === 'poligono_modulos' ||
      modo === 'poligono_terreno' ||
      modo === 'linha' ||
      modo === 'ponto'
    ) {
      const meta = obterMetaModo(modo);
      const draw =
        modo === 'retangulo_modulos'
          ? new Draw({
              source: drawTempSource,
              type: 'Circle',
              geometryFunction: createBox(),
            })
          : new Draw({
              source: drawTempSource,
              type:
                modo === 'linha' ? 'LineString' : modo === 'ponto' ? 'Point' : 'Polygon',
            });

      draw.on('drawend', (ev) => {
        const coords = extrairCoordsDeFeature(ev.feature);
        drawTempSource.clear();

        if (meta.tipo === 'poligono' && coords.length < 3) {
          toast.error('Marque pelo menos 3 pontos para fechar a área.');
          return;
        }
        if (meta.tipo === 'linha' && coords.length < 2) {
          toast.error('Marque pelo menos 2 pontos para medir a distância.');
          return;
        }

        const nova: DemarcacaoMapa = {
          id: crypto.randomUUID(),
          tipo: meta.tipo,
          categoria: meta.categoria,
          rotulo: `${meta.rotuloPadrao} ${stateRef.current.demarcacoes.length + 1}`,
          coordenadas: coords,
          areaM2: meta.tipo === 'poligono' ? calcularAreaMetrosQuadrados(coords) : undefined,
          distanciaM: meta.tipo === 'linha' ? calcularDistanciaMetros(coords) : undefined,
        };
        aplicarRef.current([...stateRef.current.demarcacoes, nova]);
        setSelecionadaId(nova.id);
        if (modo !== 'ponto') {
          setModo('navegar');
        }
        toast.success('Demarcação salva no projeto.');
      });

      adicionar(draw);
      activeDrawRef.current = draw;

      if (snapAtivo) {
        adicionar(new Snap({ source: formasSource, pixelTolerance: 12 }));
      }
    }
  }, [modo, selecionadaId, snapAtivo, demarcacoes]);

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
      } else if (e.key === 'Enter' && activeDrawRef.current) {
        e.preventDefault();
        activeDrawRef.current.finishDrawing();
      } else if (e.key === 'Escape') {
        if (activeDrawRef.current) {
          activeDrawRef.current.abortDrawing();
          setModo('navegar');
        } else if (modo !== 'navegar') {
          setModo('navegar');
        } else if (selecionadaId) {
          setSelecionadaId(null);
        } else if (telaCheia) {
          setTelaCheia(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    ferramentasAbertas,
    telaCheia,
    desfazerDemarcacao,
    refazerDemarcacao,
    modo,
    selecionadaId,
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
      mapRef.current?.getView().animate({
        center: latLngParaOl([lat, lng]),
        zoom: 18,
        duration: 450,
      });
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
      mapRef.current?.getView().animate({
        center: latLngParaOl([lat, lng]),
        zoom: 18,
        duration: 450,
      });
      toast.success('Mapa centralizado. Arraste o pino para ajuste fino sobre o telhado.');
    } catch {
      toast.error('Não foi possível consultar o endereço agora.');
    } finally {
      setBuscandoEndereco(false);
    }
  }

  function centralizarNoPino() {
    if (latitude == null || longitude == null || !mapRef.current) return;
    const view = mapRef.current.getView();
    view.animate({
      center: latLngParaOl([latitude, longitude]),
      zoom: Math.max(view.getZoom() ?? 18, 18),
      duration: 400,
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
      if (modo === 'mover_forma') setModo('navegar');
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

  const barraFerramentas = (ferramentasAbertas || telaCheia) && (
    <div className="max-h-[38vh] space-y-2.5 overflow-y-auto rounded-[14px] border border-linha bg-nevoa p-3 sm:max-h-none">
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'navegar' as ModoMapa, label: 'Editar vértices', icon: Crosshair },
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
              if (m !== 'navegar' && m !== 'mover_forma') {
                setSelecionadaId(null);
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
              Configuração das placas ({cfgPlacasAtiva.linhas * cfgPlacasAtiva.colunas} placas ·{' '}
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
        <span className="text-texto">{instrucaoModo(modo, configPlacas)}</span>

        {modo !== 'navegar' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(modo === 'poligono_modulos' || modo === 'poligono_terreno' || modo === 'linha') && (
              <>
                <Botao
                  type="button"
                  variante="fantasma"
                  tamanho="sm"
                  onClick={() => activeDrawRef.current?.removeLastPoint()}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Voltar ponto
                </Botao>
                <Botao
                  type="button"
                  tamanho="sm"
                  onClick={() => activeDrawRef.current?.finishDrawing()}
                >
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
                activeDrawRef.current?.abortDrawing();
                setModo('navegar');
              }}
            >
              <X className="h-3.5 w-3.5" />
              {modo === 'ponto' || modo === 'mover_forma' ? 'Voltar' : 'Cancelar'}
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
                ? 'Clique e arraste o arranjo diretamente no mapa para mover.'
                : modo === 'mover_forma'
                  ? 'Arraste a área para mover.'
                  : 'Arraste vértices, puxe qualquer aresta para adicionar vértice ou Alt+clique para remover.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {!selecionada.placas && selecionada.tipo !== 'ponto' && (
              <Botao
                type="button"
                variante={modo === 'mover_forma' ? 'primario' : 'secundario'}
                tamanho="sm"
                onClick={() => setModo((m) => (m === 'mover_forma' ? 'navegar' : 'mover_forma'))}
              >
                <Move className="h-3.5 w-3.5" />
                {modo === 'mover_forma' ? 'Editando posição' : 'Mover área'}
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
  );

  const seletorCamadas = (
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
                camadaAtiva === c.id ? 'bg-azul text-white' : 'text-texto hover:bg-nevoa'
              }`}
            >
              {c.nome}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const avisoZoomDigital = zoomAtual > ZOOM_NATIVO_IMAGEM && (
    <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-[8px] border border-linha bg-white/95 px-2.5 py-1 text-xs font-medium text-texto shadow-sm">
      Zoom digital ({zoomAtual}x) além da resolução original da imagem — traços vetoriais seguem
      nítidos.
    </div>
  );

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
            onClick={() => setTelaCheia(true)}
            aria-label="Abrir mapa em tela cheia"
          >
            <Maximize2 className="h-4 w-4" />
            <span>Tela cheia</span>
          </Botao>
        </div>
      </div>

      {/* Modo inline normal */}
      {!telaCheia && (
        <div className="space-y-3">
          {barraFerramentas}
          <div className="relative z-0 isolate overflow-hidden rounded-[12px] border border-linha">
            {avisoZoomDigital}
            {seletorCamadas}
            <div ref={inlineContainerRef} className="h-[420px] w-full sm:h-[520px]" />
          </div>
        </div>
      )}

      {/* Placeholder discreto enquanto o mapa está no Portal de tela cheia */}
      {telaCheia && (
        <div className="flex h-[420px] items-center justify-center rounded-[12px] border border-dashed border-linha bg-nevoa text-xs font-medium text-texto/70 sm:h-[520px]">
          Mapa aberto em tela cheia.
        </div>
      )}

      {/* Portal em document.body: 100% imune a transform/filter/z-index de elementos pais */}
      {telaCheia &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Editor de mapa em tela cheia"
            className="fixed inset-0 z-[9999] flex flex-col gap-3 bg-white p-3 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linha pb-2">
              <p className="text-sm font-bold text-azul">Editor de mapa e arranjo fotovoltaico</p>
              <div className="flex items-center gap-2">
                {latitude != null && longitude != null && (
                  <Botao type="button" variante="secundario" tamanho="sm" onClick={centralizarNoPino}>
                    <LocateFixed className="h-4 w-4" />
                    Ir para o pino
                  </Botao>
                )}
                <Botao type="button" tamanho="sm" onClick={() => setTelaCheia(false)}>
                  <Minimize2 className="h-4 w-4" />
                  Concluir tela cheia
                </Botao>
              </div>
            </div>

            {barraFerramentas}

            <div className="relative min-h-0 flex-1 overflow-hidden rounded-[12px] border border-linha">
              {avisoZoomDigital}
              {seletorCamadas}
              <div ref={fullscreenContainerRef} className="h-full w-full" />
            </div>
          </div>,
          document.body,
        )}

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
