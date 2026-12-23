import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  CircleMarker,
  LayersControl,
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import {
  Check,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Grid2x2,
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
import { geocodificarEnderecoNominatim } from '@/services/projetos';
import { Botao } from '@/components/ui/Botao';

// Centro padrão: Videira / SC
const CENTRO_PADRAO: [number, number] = [-27.0086, -51.1518];

const ZOOM_NATIVO_IMAGEM = 18;

const PALETA_CORES_AREA = ['#0B1E6D', '#FFC400', '#15803D', '#7C3AED', '#EA580C', '#0284C7'];

const PRESETS_PLACA: { label: string; larguraM: number; alturaM: number }[] = [
  { label: '550–620 Wp (1,13 × 2,28 m)', larguraM: 1.13, alturaM: 2.28 },
  { label: '450 Wp (1,13 × 1,76 m)', larguraM: 1.13, alturaM: 1.76 },
  { label: '700 Wp (1,30 × 2,38 m)', larguraM: 1.3, alturaM: 2.38 },
];

const ICONE_PINO = L.divIcon({
  className: 'ew-map-pin',
  html: `<div style="width:22px;height:22px;border-radius:9999px;background:#0B1E6D;border:3px solid #FFC400;box-shadow:0 2px 8px rgba(0,0,0,0.45);cursor:grab;"></div>`,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

const ICONE_VERTICE = L.divIcon({
  className: 'ew-map-vertex',
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#ffffff;border:3px solid #0B1E6D;box-shadow:0 2px 6px rgba(0,0,0,0.45);cursor:grab;"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const ICONE_VERTICE_SELECIONADO = L.divIcon({
  className: 'ew-map-vertex-selected',
  html: `<div style="width:20px;height:20px;border-radius:9999px;background:#FFC400;border:3px solid #0B1E6D;box-shadow:0 2px 8px rgba(0,0,0,0.5);cursor:grab;"></div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

const ICONE_MEIO_ARESTA = L.divIcon({
  className: 'ew-map-midpoint',
  html: `<div style="width:20px;height:20px;border-radius:9999px;background:rgba(255,255,255,0.95);color:#0B1E6D;border:2px solid #0B1E6D;box-shadow:0 1px 4px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;line-height:1;cursor:grab;">+</div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

const ICONE_MOVER_CENTRO = L.divIcon({
  className: 'ew-map-move-center',
  html: `<div style="width:24px;height:24px;border-radius:9999px;background:#0B1E6D;color:#FFC400;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;cursor:move;">✥</div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

type ModoMapa =
  | 'navegar'
  | 'marcador'
  | 'placas'
  | 'poligono_modulos'
  | 'retangulo_modulos'
  | 'poligono_terreno'
  | 'poligono_instalacao'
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

function ControladorMapa({
  latitude,
  longitude,
  modo,
  telaCheia,
  centralizarTrigger,
  onZoomChange,
  onMouseMoveMapa,
  onClickMapa,
}: {
  latitude: number | null;
  longitude: number | null;
  modo: ModoMapa;
  telaCheia: boolean;
  centralizarTrigger: number;
  onZoomChange: (zoom: number) => void;
  onMouseMoveMapa: (latlng: [number, number]) => void;
  onClickMapa: (latlng: [number, number]) => void;
}) {
  const map = useMap();
  const jaCentralizouInicialRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [telaCheia, map]);

  useEffect(() => {
    const container = map.getContainer();
    container.style.cursor = modo === 'navegar' ? '' : 'crosshair';
    if (modo === 'navegar' || modo === 'marcador') {
      map.doubleClickZoom.enable();
    } else {
      map.doubleClickZoom.disable();
    }
  }, [modo, map]);

  // Centraliza automaticamente na primeira carga das coordenadas salvas (inclusive após fetch assíncrono)
  useEffect(() => {
    if (!jaCentralizouInicialRef.current && latitude != null && longitude != null) {
      jaCentralizouInicialRef.current = true;
      map.setView([latitude, longitude], 19, { animate: false });
      onZoomChange(19);
    }
  }, [latitude, longitude, map, onZoomChange]);

  useEffect(() => {
    if (centralizarTrigger > 0 && latitude != null && longitude != null) {
      map.setView([latitude, longitude], Math.max(map.getZoom(), 18), { animate: true });
    }
  }, [centralizarTrigger, latitude, longitude, map]);

  useMapEvents({
    click(e) {
      onClickMapa([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]);
    },
    mousemove(e) {
      onMouseMoveMapa([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]);
    },
    zoomend() {
      onZoomChange(map.getZoom());
    },
  });

  return null;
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
  if (modo === 'poligono_instalacao') {
    return { tipo: 'poligono', categoria: 'area_instalacao', rotuloPadrao: 'Área de instalação' };
  }
  if (modo === 'linha') {
    return { tipo: 'linha', categoria: 'outro', rotuloPadrao: 'Medição de distância' };
  }
  return { tipo: 'ponto', categoria: 'outro', rotuloPadrao: 'Ponto de referência' };
}

function instrucaoModo(modo: ModoMapa, qtdVertices: number, configPlacas: ConfigArranjoPlacas): string {
  switch (modo) {
    case 'navegar':
      return 'Navegação: clique em uma área/arranjo para editar vértices, mover e girar, ou arraste o pino azul.';
    case 'marcador':
      return 'Posicionar pino: clique no local exato da instalação para definir as coordenadas.';
    case 'placas':
      return `Adicionar placas (${configPlacas.linhas}×${configPlacas.colunas} = ${configPlacas.linhas * configPlacas.colunas} placas): clique no telhado para posicionar o arranjo.`;
    case 'retangulo_modulos':
      return qtdVertices === 0
        ? 'Retângulo: clique no 1º canto da área.'
        : 'Retângulo: mova o cursor e clique no canto oposto para fechar.';
    case 'poligono_modulos':
    case 'poligono_terreno':
    case 'poligono_instalacao':
      return `Polígono: clique para marcar vértices (${qtdVertices} marcado${qtdVertices === 1 ? '' : 's'}). Enter ou "Concluir" para fechar.`;
    case 'linha':
      return `Régua: marque 2 ou mais pontos (${qtdVertices} marcado${qtdVertices === 1 ? '' : 's'}) e clique em "Concluir".`;
    case 'ponto':
      return 'Ponto: clique no mapa para adicionar um ponto de referência.';
  }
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
  const [cursorMapa, setCursorMapa] = useState<[number, number] | null>(null);
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [verticeSelecionadoIdx, setVerticeSelecionadoIdx] = useState<number | null>(null);
  const [previewCoordsEdicao, setPreviewCoordsEdicao] = useState<[number, number][] | null>(null);
  const [snapAtivo, setSnapAtivo] = useState(true);
  const [telaCheia, setTelaCheia] = useState(false);
  const [centralizarTrigger, setCentralizarTrigger] = useState(0);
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

  const posicao = useMemo<[number, number] | null>(() => {
    if (latitude != null && longitude != null) return [latitude, longitude];
    return null;
  }, [latitude, longitude]);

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
      setHistoricoUndo((prev) => [...prev.slice(-24), demarcacoes]);
      setHistoricoRedo([]);
      onChangeDemarcacoes(novas);
    },
    [demarcacoes, onChangeDemarcacoes],
  );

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

  const resolverPontoComSnap = useCallback(
    (latlng: [number, number], ignorarId?: string): [number, number] => {
      if (!snapAtivo) return latlng;
      const toleranciaM = Math.max(0.8, 12 / Math.pow(2, Math.max(0, zoomAtual - 16)));
      const proximo = encontrarVerticeProximo(latlng, demarcacoes, toleranciaM, ignorarId);
      return proximo ?? latlng;
    },
    [snapAtivo, zoomAtual, demarcacoes],
  );

  const concluirDesenho = useCallback(() => {
    if (
      modo === 'navegar' ||
      modo === 'marcador' ||
      modo === 'ponto' ||
      modo === 'retangulo_modulos' ||
      modo === 'placas'
    ) {
      return;
    }
    const meta = obterMetaModo(modo);

    if (meta.tipo === 'poligono' && verticesAtuais.length < 3) {
      toast.error('Marque pelo menos 3 pontos no mapa para fechar a área.');
      return;
    }
    if (meta.tipo === 'linha' && verticesAtuais.length < 2) {
      toast.error('Marque pelo menos 2 pontos no mapa para medir a distância.');
      return;
    }

    const nova: DemarcacaoMapa = {
      id: crypto.randomUUID(),
      tipo: meta.tipo,
      categoria: meta.categoria,
      rotulo: `${meta.rotuloPadrao} ${demarcacoes.length + 1}`,
      coordenadas: verticesAtuais,
      areaM2: meta.tipo === 'poligono' ? calcularAreaMetrosQuadrados(verticesAtuais) : undefined,
      distanciaM: meta.tipo === 'linha' ? calcularDistanciaMetros(verticesAtuais) : undefined,
    };

    aplicarDemarcacoesComHistorico([...demarcacoes, nova]);
    setVerticesAtuais([]);
    setSelecionadaId(nova.id);
    setVerticeSelecionadoIdx(null);
    setModo('navegar');
    toast.success('Demarcação salva no projeto.');
  }, [modo, verticesAtuais, demarcacoes, aplicarDemarcacoesComHistorico]);

  const removerVerticeDemarcacao = useCallback(
    (demId: string, indice: number) => {
      const alvo = demarcacoes.find((d) => d.id === demId);
      if (!alvo || alvo.placas) return;
      const min = alvo.tipo === 'poligono' ? 3 : 2;
      if (alvo.coordenadas.length <= min) {
        toast.error(`Mínimo de ${min} vértices para este tipo de demarcação.`);
        return;
      }
      const coords = alvo.coordenadas.filter((_, idx) => idx !== indice);
      aplicarDemarcacoesComHistorico(
        demarcacoes.map((d) =>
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
      setVerticeSelecionadoIdx(null);
    },
    [demarcacoes, aplicarDemarcacoesComHistorico],
  );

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
          setVerticeSelecionadoIdx(null);
        } else if (telaCheia) {
          setTelaCheia(false);
        }
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selecionadaId &&
        verticeSelecionadoIdx != null
      ) {
        e.preventDefault();
        removerVerticeDemarcacao(selecionadaId, verticeSelecionadoIdx);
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
    verticeSelecionadoIdx,
    removerVerticeDemarcacao,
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
      onChange({
        latitude: Number(coordsDiretas.latitude.toFixed(6)),
        longitude: Number(coordsDiretas.longitude.toFixed(6)),
      });
      setCentralizarTrigger((c) => c + 1);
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
      onChange({
        latitude: Number(coords.latitude.toFixed(6)),
        longitude: Number(coords.longitude.toFixed(6)),
      });
      setCentralizarTrigger((c) => c + 1);
      toast.success('Mapa centralizado. Arraste o pino para ajuste fino sobre o telhado.');
    } catch {
      toast.error('Não foi possível consultar o endereço agora.');
    } finally {
      setBuscandoEndereco(false);
    }
  }

  function handleClickMapa(latlngRaw: [number, number]) {
    if (modo === 'navegar') {
      setSelecionadaId(null);
      setVerticeSelecionadoIdx(null);
      return;
    }

    if (modo === 'marcador') {
      onChange({ latitude: latlngRaw[0], longitude: latlngRaw[1] });
      setModo('navegar');
      toast.success('Pino posicionado.');
      return;
    }

    const latlng = resolverPontoComSnap(latlngRaw);

    if (modo === 'placas') {
      const arranjo = gerarArranjoPlacas(latlng, configPlacas);
      const nova: DemarcacaoMapa = {
        id: crypto.randomUUID(),
        tipo: 'poligono',
        categoria: 'area_modulos',
        rotulo: `Arranjo ${arranjo.totalPlacas} placas`,
        coordenadas: arranjo.contorno,
        areaM2: arranjo.areaTotalM2,
        placas: { ...configPlacas },
      };
      aplicarDemarcacoesComHistorico([...demarcacoes, nova]);
      setSelecionadaId(nova.id);
      setVerticeSelecionadoIdx(null);
      setModo('navegar');
      toast.success(`${arranjo.totalPlacas} placas adicionadas ao mapa.`);
      return;
    }

    if (modo === 'ponto') {
      const meta = obterMetaModo('ponto');
      const nova: DemarcacaoMapa = {
        id: crypto.randomUUID(),
        tipo: 'ponto',
        categoria: meta.categoria,
        rotulo: `${meta.rotuloPadrao} ${demarcacoes.length + 1}`,
        coordenadas: [latlng],
      };
      aplicarDemarcacoesComHistorico([...demarcacoes, nova]);
      setSelecionadaId(nova.id);
      toast.success('Ponto adicionado. Clique para outro ou em "Selecionar" para encerrar.');
      return;
    }

    if (modo === 'retangulo_modulos') {
      if (verticesAtuais.length === 0) {
        setVerticesAtuais([latlng]);
        return;
      }
      const coordsRect = criarRetanguloDeDoisPontos(verticesAtuais[0]!, latlng);
      const nova: DemarcacaoMapa = {
        id: crypto.randomUUID(),
        tipo: 'poligono',
        categoria: 'area_modulos',
        rotulo: `Área dos módulos ${demarcacoes.length + 1}`,
        coordenadas: coordsRect,
        areaM2: calcularAreaMetrosQuadrados(coordsRect),
      };
      aplicarDemarcacoesComHistorico([...demarcacoes, nova]);
      setVerticesAtuais([]);
      setSelecionadaId(nova.id);
      setVerticeSelecionadoIdx(null);
      setModo('navegar');
      toast.success('Retângulo salvo no projeto.');
      return;
    }

    setVerticesAtuais((prev) => [...prev, latlng]);
  }

  function cancelarDesenho() {
    setVerticesAtuais([]);
    setModo('navegar');
  }

  function atualizarVerticeDemarcacao(
    demId: string,
    indice: number,
    novaPosRaw: [number, number],
  ) {
    const novaPos = resolverPontoComSnap(novaPosRaw, demId);
    const novas = demarcacoes.map((d) => {
      if (d.id !== demId) return d;
      const coords = d.coordenadas.map((c, idx) => (idx === indice ? novaPos : c));
      return {
        ...d,
        coordenadas: coords,
        areaM2: d.tipo === 'poligono' ? calcularAreaMetrosQuadrados(coords) : undefined,
        distanciaM: d.tipo === 'linha' ? calcularDistanciaMetros(coords) : undefined,
      };
    });
    setPreviewCoordsEdicao(null);
    aplicarDemarcacoesComHistorico(novas);
  }

  function moverDemarcacaoParaCentro(demId: string, novoCentro: [number, number]) {
    const alvo = demarcacoes.find((d) => d.id === demId);
    if (!alvo) return;
    const centroAtual = calcularCentroide(alvo.coordenadas);
    const dLat = novoCentro[0] - centroAtual[0];
    const dLng = novoCentro[1] - centroAtual[1];
    const coords = transladarPontos(alvo.coordenadas, dLat, dLng);
    setPreviewCoordsEdicao(null);
    aplicarDemarcacoesComHistorico(
      demarcacoes.map((d) => (d.id === demId ? { ...d, coordenadas: coords } : d)),
    );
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
    setVerticeSelecionadoIdx(null);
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
      setVerticeSelecionadoIdx(null);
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

  const ehPoligonoDesenho =
    modo === 'poligono_modulos' || modo === 'poligono_terreno' || modo === 'poligono_instalacao';

  // Pontos ao vivo incluindo o cursor para prévia em tempo real ("rubber-band")
  const verticesComCursor = useMemo(() => {
    if (!cursorMapa || verticesAtuais.length === 0) return verticesAtuais;
    if (modo === 'retangulo_modulos' && verticesAtuais.length === 1) {
      return criarRetanguloDeDoisPontos(verticesAtuais[0]!, cursorMapa);
    }
    if (ehPoligonoDesenho || modo === 'linha') {
      return [...verticesAtuais, cursorMapa];
    }
    return verticesAtuais;
  }, [cursorMapa, verticesAtuais, modo, ehPoligonoDesenho]);

  const areaPreview =
    (ehPoligonoDesenho || modo === 'retangulo_modulos') && verticesComCursor.length >= 3
      ? calcularAreaMetrosQuadrados(verticesComCursor)
      : null;
  const distPreview =
    modo === 'linha' && verticesComCursor.length >= 2
      ? calcularDistanciaMetros(verticesComCursor)
      : null;

  const ladosPreview = useMemo(() => {
    if (verticesComCursor.length < 2) return [];
    return calcularLados(
      verticesComCursor,
      (ehPoligonoDesenho || modo === 'retangulo_modulos') && verticesComCursor.length >= 3,
    );
  }, [verticesComCursor, ehPoligonoDesenho, modo]);

  const placasPreview = useMemo(() => {
    if (modo !== 'placas' || !cursorMapa) return null;
    return gerarArranjoPlacas(cursorMapa, configPlacas);
  }, [modo, cursorMapa, configPlacas]);

  const cfgPlacasAtiva = selecionada?.placas ?? configPlacas;

  return (
    <div id="coordenadas" className="space-y-4">
      {/* Busca por endereço, coordenadas ou link do Google Maps */}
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

      {/* Wrapper normal ou tela cheia */}
      <div
        className={
          telaCheia
            ? 'fixed inset-0 z-50 flex flex-col gap-3 bg-white p-3 sm:p-5'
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

        {/* Barra de desenho, placas e edição CAD */}
        {(ferramentasAbertas || telaCheia) && (
          <div className="space-y-2.5 rounded-[14px] border border-linha bg-nevoa p-3">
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
                      setVerticeSelecionadoIdx(null);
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
                aria-label="Desfazer última alteração no mapa"
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-[10px] border border-linha bg-white px-2.5 text-xs font-semibold text-texto disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[36px]"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Desfazer
              </button>
              <button
                type="button"
                disabled={historicoRedo.length === 0}
                onClick={refazerDemarcacao}
                aria-label="Refazer alteração no mapa"
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-[10px] border border-linha bg-white px-2.5 text-xs font-semibold text-texto disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[36px]"
              >
                <Redo2 className="h-3.5 w-3.5" />
                Refazer
              </button>
            </div>

            {/* Configurador do Arranjo de Placas (visível no modo 'placas' ou ao editar arranjo) */}
            {(modo === 'placas' || selecionada?.placas) && (
              <div className="space-y-2.5 rounded-[12px] border border-azul/30 bg-white p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-azul">
                    Configuração das placas fotovoltaicas ({cfgPlacasAtiva.linhas * cfgPlacasAtiva.colunas}{' '}
                    placas ·{' '}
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
                    <span className="font-semibold text-texto/75">Linhas (fileiras)</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={cfgPlacasAtiva.linhas}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                        if (selecionada?.placas) atualizarPlacasSelecionada(selecionada.id, { linhas: val });
                        else setConfigPlacas((prev) => ({ ...prev, linhas: val }));
                      }}
                      className="min-h-[38px] rounded-[8px] border border-linha px-2.5 text-sm font-semibold text-texto"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-texto/75">Colunas (por fileira)</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={cfgPlacasAtiva.colunas}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(50, Number(e.target.value) || 1));
                        if (selecionada?.placas) atualizarPlacasSelecionada(selecionada.id, { colunas: val });
                        else setConfigPlacas((prev) => ({ ...prev, colunas: val }));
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
                        if (selecionada?.placas) atualizarPlacasSelecionada(selecionada.id, { orientacao });
                        else setConfigPlacas((prev) => ({ ...prev, orientacao }));
                      }}
                      className="min-h-[38px] rounded-[8px] border border-linha bg-white px-2 text-sm font-semibold text-texto"
                    >
                      <option value="retrato">Retrato (vertical)</option>
                      <option value="paisagem">Paisagem (deitada)</option>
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

            {/* Barra de instrução ativa + Concluir / Cancelar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-azul/20 bg-white px-3 py-2 text-xs">
              <span className="text-texto">
                {instrucaoModo(modo, verticesAtuais.length, configPlacas)}
                {areaPreview != null && (
                  <strong className="ml-2 text-azul">
                    Área: {formatarNumero(areaPreview, 2)} m²
                  </strong>
                )}
                {distPreview != null && (
                  <strong className="ml-2 text-azul">
                    Distância: {formatarNumero(distPreview, 2)} m
                  </strong>
                )}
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
                  <Botao type="button" variante="secundario" tamanho="sm" onClick={cancelarDesenho}>
                    <X className="h-3.5 w-3.5" />
                    {modo === 'ponto' ? 'Encerrar' : 'Cancelar'}
                  </Botao>
                </div>
              )}
            </div>

            {/* Controles da demarcação selecionada (arrastar centro, vértice, girar, duplicar, cor) */}
            {selecionada && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-azul/30 bg-white px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-azul">Selecionada: {selecionada.rotulo}</span>
                  <span className="text-texto/75">
                    {selecionada.placas
                      ? 'Arraste o ícone central ✥ para mover o arranjo.'
                      : 'Arraste vértices, clique nos pontos tracejados (+) para adicionar ou clique direito para excluir.'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {verticeSelecionadoIdx != null && !selecionada.placas && (
                    <Botao
                      type="button"
                      variante="perigo"
                      tamanho="sm"
                      onClick={() => removerVerticeDemarcacao(selecionada.id, verticeSelecionadoIdx)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Excluir vértice #{verticeSelecionadoIdx + 1}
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

        {/* Contêiner do mapa com camadas + zoom digital suave até 22 */}
        <div
          className={`relative z-0 isolate overflow-hidden rounded-[12px] border border-linha ${
            telaCheia ? 'flex-1' : ''
          }`}
        >
          {zoomAtual > ZOOM_NATIVO_IMAGEM && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-[8px] border border-linha bg-white/95 px-2.5 py-1 text-xs font-medium text-texto">
              Zoom digital ({zoomAtual}x) além da resolução original da imagem — traços vetoriais
              seguem nítidos.
            </div>
          )}

          <MapContainer
            center={posicao ?? CENTRO_PADRAO}
            zoom={posicao ? 18 : 14}
            maxZoom={22}
            scrollWheelZoom
            className={telaCheia ? 'h-full w-full' : 'h-[420px] w-full sm:h-[520px]'}
          >
            <LayersControl position="topright">
              <LayersControl.BaseLayer checked name="Híbrido (Satélite + Ruas)">
                <TileLayer
                  url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"
                  attribution="Map data &copy; Google"
                  maxNativeZoom={ZOOM_NATIVO_IMAGEM}
                  maxZoom={22}
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="Satélite puro">
                <TileLayer
                  url="https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"
                  attribution="Imagery &copy; Google"
                  maxNativeZoom={ZOOM_NATIVO_IMAGEM}
                  maxZoom={22}
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="Satélite Esri (Alternativo)">
                <TileLayer
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                  attribution="Tiles &copy; Esri"
                  maxNativeZoom={18}
                  maxZoom={22}
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="Mapa convencional (Ruas)">
                <TileLayer
                  url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
                  attribution="Map data &copy; Google"
                  maxNativeZoom={ZOOM_NATIVO_IMAGEM}
                  maxZoom={22}
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="OpenStreetMap">
                <TileLayer
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution="&copy; OpenStreetMap contributors"
                  maxNativeZoom={19}
                  maxZoom={22}
                />
              </LayersControl.BaseLayer>
            </LayersControl>

            <ControladorMapa
              latitude={latitude}
              longitude={longitude}
              modo={modo}
              telaCheia={telaCheia}
              centralizarTrigger={centralizarTrigger}
              onZoomChange={setZoomAtual}
              onMouseMoveMapa={setCursorMapa}
              onClickMapa={handleClickMapa}
            />

            {/* Marcador principal arrastável (sempre ativo em navegar/marcador) */}
            {posicao && (
              <Marker
                position={posicao}
                icon={ICONE_PINO}
                draggable={modo === 'navegar' || modo === 'marcador'}
                eventHandlers={{
                  dragend(e) {
                    const marker = e.target as L.Marker;
                    const pos = marker.getLatLng();
                    onChange({
                      latitude: Number(pos.lat.toFixed(6)),
                      longitude: Number(pos.lng.toFixed(6)),
                    });
                  },
                }}
              />
            )}

            {/* Demarcações salvas (incluindo arranjos de placas fotovoltaicas) */}
            {demarcacoes.map((dem) => {
              const corBase = CORES_DEMARCACAO[dem.categoria];
              const stroke = dem.cor ?? corBase.stroke;
              const fill = dem.cor ?? corBase.fill;
              const selecionadaAtual = selecionadaId === dem.id;
              const coordsRender =
                selecionadaAtual && previewCoordsEdicao ? previewCoordsEdicao : dem.coordenadas;
              const podeSelecionar = modo === 'navegar';

              if (dem.placas && coordsRender.length >= 3) {
                const centro = calcularCentroide(coordsRender);
                const arranjo = gerarArranjoPlacas(centro, dem.placas);
                return (
                  <Fragment key={dem.id}>
                    <Polygon
                      positions={arranjo.contorno}
                      interactive={podeSelecionar}
                      pathOptions={{
                        color: selecionadaAtual ? '#FFC400' : '#0B1E6D',
                        fillColor: '#0B1E6D',
                        fillOpacity: 0.12,
                        weight: selecionadaAtual ? 3 : 2,
                      }}
                      eventHandlers={{
                        click(e) {
                          L.DomEvent.stopPropagation(e);
                          setSelecionadaId(dem.id);
                          setVerticeSelecionadoIdx(null);
                        },
                      }}
                    >
                      <Tooltip sticky>
                        {dem.rotulo} ({arranjo.totalPlacas} placas ·{' '}
                        {formatarNumero(arranjo.areaTotalM2, 1)} m²)
                      </Tooltip>
                    </Polygon>
                    {arranjo.placas.map((placa, idx) => (
                      <Polygon
                        key={`${dem.id}-p-${idx}`}
                        positions={placa}
                        interactive={podeSelecionar}
                        pathOptions={{
                          color: selecionadaAtual ? '#FFC400' : '#93C5FD',
                          fillColor: '#0B1E6D',
                          fillOpacity: 0.72,
                          weight: 1,
                        }}
                        eventHandlers={{
                          click(e) {
                            L.DomEvent.stopPropagation(e);
                            setSelecionadaId(dem.id);
                            setVerticeSelecionadoIdx(null);
                          },
                        }}
                      />
                    ))}
                  </Fragment>
                );
              }

              const lados =
                dem.tipo === 'poligono' || dem.tipo === 'linha'
                  ? calcularLados(coordsRender, dem.tipo === 'poligono')
                  : [];

              if (dem.tipo === 'poligono' && coordsRender.length >= 3) {
                return (
                  <Polygon
                    key={dem.id}
                    positions={coordsRender}
                    interactive={podeSelecionar}
                    pathOptions={{
                      color: stroke,
                      fillColor: fill,
                      fillOpacity: selecionadaAtual ? 0.36 : 0.24,
                      weight: selecionadaAtual ? 3.5 : 2.5,
                    }}
                    eventHandlers={{
                      click(e) {
                        L.DomEvent.stopPropagation(e);
                        setSelecionadaId(dem.id);
                        setVerticeSelecionadoIdx(null);
                      },
                    }}
                  >
                    <Tooltip sticky>
                      {dem.rotulo}
                      {dem.areaM2 != null ? ` (${formatarNumero(dem.areaM2, 2)} m²)` : ''}
                    </Tooltip>
                    {selecionadaAtual &&
                      lados.map((lado, idx) => (
                        <CircleMarker
                          key={`${dem.id}-lado-${idx}`}
                          center={lado.meio}
                          radius={1}
                          interactive={false}
                          pathOptions={{ opacity: 0, fillOpacity: 0 }}
                        >
                          <Tooltip permanent direction="center">
                            {formatarNumero(lado.metros, 1)} m
                          </Tooltip>
                        </CircleMarker>
                      ))}
                  </Polygon>
                );
              }
              if (dem.tipo === 'linha' && coordsRender.length >= 2) {
                return (
                  <Polyline
                    key={dem.id}
                    positions={coordsRender}
                    interactive={podeSelecionar}
                    pathOptions={{ color: stroke, weight: selecionadaAtual ? 4 : 3 }}
                    eventHandlers={{
                      click(e) {
                        L.DomEvent.stopPropagation(e);
                        setSelecionadaId(dem.id);
                        setVerticeSelecionadoIdx(null);
                      },
                    }}
                  >
                    <Tooltip sticky>
                      {dem.rotulo}
                      {dem.distanciaM != null ? ` (${formatarNumero(dem.distanciaM, 2)} m)` : ''}
                    </Tooltip>
                  </Polyline>
                );
              }
              if (dem.tipo === 'ponto' && coordsRender[0]) {
                return (
                  <CircleMarker
                    key={dem.id}
                    center={coordsRender[0]}
                    radius={8}
                    interactive={podeSelecionar}
                    pathOptions={{ color: stroke, fillColor: fill, fillOpacity: 0.9, weight: 2 }}
                    eventHandlers={{
                      click(e) {
                        L.DomEvent.stopPropagation(e);
                        setSelecionadaId(dem.id);
                        setVerticeSelecionadoIdx(null);
                      },
                    }}
                  >
                    <Tooltip>{dem.rotulo}</Tooltip>
                  </CircleMarker>
                );
              }
              return null;
            })}

            {/* Alça central de mover toda a forma (position fixa durante drag para o Leaflet não perder o arraste) */}
            {selecionada && selecionada.coordenadas.length >= 2 && (
              <Marker
                key={`move-${selecionada.id}`}
                position={calcularCentroide(selecionada.coordenadas)}
                icon={ICONE_MOVER_CENTRO}
                draggable
                eventHandlers={{
                  drag(e) {
                    const pos = (e.target as L.Marker).getLatLng();
                    const centroAtual = calcularCentroide(selecionada.coordenadas);
                    setPreviewCoordsEdicao(
                      transladarPontos(
                        selecionada.coordenadas,
                        pos.lat - centroAtual[0],
                        pos.lng - centroAtual[1],
                      ),
                    );
                  },
                  dragend(e) {
                    const pos = (e.target as L.Marker).getLatLng();
                    moverDemarcacaoParaCentro(selecionada.id, [pos.lat, pos.lng]);
                  },
                }}
              />
            )}

            {/* Alças de vértices com ícones constantes e position estável durante drag */}
            {selecionada &&
              !selecionada.placas &&
              (selecionada.tipo === 'poligono' || selecionada.tipo === 'linha') && (
                <>
                  {selecionada.coordenadas.map((coord, idx) => (
                    <Marker
                      key={`${selecionada.id}-v-${idx}`}
                      position={coord}
                      icon={
                        verticeSelecionadoIdx === idx
                          ? ICONE_VERTICE_SELECIONADO
                          : ICONE_VERTICE
                      }
                      draggable
                      eventHandlers={{
                        click(e) {
                          L.DomEvent.stopPropagation(e);
                          setVerticeSelecionadoIdx(idx);
                        },
                        drag(e) {
                          const pos = (e.target as L.Marker).getLatLng();
                          setPreviewCoordsEdicao(
                            selecionada.coordenadas.map((c, i) =>
                              i === idx
                                ? [Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))]
                                : c,
                            ),
                          );
                        },
                        dragend(e) {
                          const pos = (e.target as L.Marker).getLatLng();
                          atualizarVerticeDemarcacao(selecionada.id, idx, [
                            Number(pos.lat.toFixed(6)),
                            Number(pos.lng.toFixed(6)),
                          ]);
                        },
                        contextmenu(e) {
                          L.DomEvent.stopPropagation(e);
                          removerVerticeDemarcacao(selecionada.id, idx);
                        },
                      }}
                    />
                  ))}

                  {calcularLados(
                    selecionada.coordenadas,
                    selecionada.tipo === 'poligono',
                  ).map((lado, idx) => (
                    <Marker
                      key={`${selecionada.id}-mid-${idx}`}
                      position={lado.meio}
                      icon={ICONE_MEIO_ARESTA}
                      draggable
                      eventHandlers={{
                        click(e) {
                          L.DomEvent.stopPropagation(e);
                          const novasCoords = inserirVerticeEmAresta(
                            selecionada.coordenadas,
                            idx,
                            [
                              Number(lado.meio[0].toFixed(6)),
                              Number(lado.meio[1].toFixed(6)),
                            ],
                          );
                          aplicarDemarcacoesComHistorico(
                            demarcacoes.map((d) =>
                              d.id === selecionada.id
                                ? {
                                    ...d,
                                    coordenadas: novasCoords,
                                    areaM2:
                                      d.tipo === 'poligono'
                                        ? calcularAreaMetrosQuadrados(novasCoords)
                                        : undefined,
                                    distanciaM:
                                      d.tipo === 'linha'
                                        ? calcularDistanciaMetros(novasCoords)
                                        : undefined,
                                  }
                                : d,
                            ),
                          );
                          setVerticeSelecionadoIdx(idx + 1);
                        },
                        drag(e) {
                          const pos = (e.target as L.Marker).getLatLng();
                          setPreviewCoordsEdicao(
                            inserirVerticeEmAresta(selecionada.coordenadas, idx, [
                              Number(pos.lat.toFixed(6)),
                              Number(pos.lng.toFixed(6)),
                            ]),
                          );
                        },
                        dragend(e) {
                          const pos = (e.target as L.Marker).getLatLng();
                          const pontoFinal = resolverPontoComSnap(
                            [Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))],
                            selecionada.id,
                          );
                          const novasCoords = inserirVerticeEmAresta(
                            selecionada.coordenadas,
                            idx,
                            pontoFinal,
                          );
                          setPreviewCoordsEdicao(null);
                          aplicarDemarcacoesComHistorico(
                            demarcacoes.map((d) =>
                              d.id === selecionada.id
                                ? {
                                    ...d,
                                    coordenadas: novasCoords,
                                    areaM2:
                                      d.tipo === 'poligono'
                                        ? calcularAreaMetrosQuadrados(novasCoords)
                                        : undefined,
                                    distanciaM:
                                      d.tipo === 'linha'
                                        ? calcularDistanciaMetros(novasCoords)
                                        : undefined,
                                  }
                                : d,
                            ),
                          );
                          setVerticeSelecionadoIdx(idx + 1);
                        },
                      }}
                    />
                  ))}
                </>
              )}

            {/* Prévia fantasma do arranjo de placas seguindo o cursor (não intercepta cliques) */}
            {placasPreview && (
              <>
                <Polygon
                  positions={placasPreview.contorno}
                  interactive={false}
                  pathOptions={{
                    color: '#FFC400',
                    fillColor: '#0B1E6D',
                    fillOpacity: 0.15,
                    dashArray: '5 4',
                    weight: 2,
                  }}
                />
                {placasPreview.placas.map((pl, idx) => (
                  <Polygon
                    key={`ghost-pl-${idx}`}
                    positions={pl}
                    interactive={false}
                    pathOptions={{
                      color: '#93C5FD',
                      fillColor: '#0B1E6D',
                      fillOpacity: 0.45,
                      weight: 1,
                    }}
                  />
                ))}
              </>
            )}

            {/* Prévia ao vivo ("rubber-band") do desenho em andamento (não intercepta cliques) */}
            {verticesComCursor.length > 0 &&
              modo !== 'navegar' &&
              modo !== 'marcador' &&
              modo !== 'placas' && (
              <>
                {(ehPoligonoDesenho || modo === 'retangulo_modulos') &&
                verticesComCursor.length >= 3 ? (
                  <Polygon
                    positions={verticesComCursor}
                    interactive={false}
                    pathOptions={{
                      color: '#0B1E6D',
                      fillColor: '#FFC400',
                      fillOpacity: 0.25,
                      dashArray: '6 4',
                    }}
                  />
                ) : (
                  <Polyline
                    positions={verticesComCursor}
                    interactive={false}
                    pathOptions={{ color: '#0B1E6D', weight: 2.5, dashArray: '6 4' }}
                  />
                )}
                {ladosPreview.map((lado, idx) => (
                  <CircleMarker
                    key={`preview-lado-${idx}`}
                    center={lado.meio}
                    radius={1}
                    interactive={false}
                    pathOptions={{ opacity: 0, fillOpacity: 0 }}
                  >
                    <Tooltip permanent direction="center">
                      {formatarNumero(lado.metros, 1)} m
                    </Tooltip>
                  </CircleMarker>
                ))}
                {verticesAtuais.map((v, idx) => (
                  <CircleMarker
                    key={`${v[0]}-${v[1]}-${idx}`}
                    center={v}
                    radius={5}
                    interactive={false}
                    pathOptions={{ color: '#0B1E6D', fillColor: '#FFC400', fillOpacity: 1 }}
                  />
                ))}
              </>
            )}
          </MapContainer>
        </div>
      </div>

      {/* Lista de demarcações salvas */}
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
                        setVerticeSelecionadoIdx(null);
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

      {/* Painel automático de coordenadas Geográficas + UTM (SIRGAS 2000) e compartilhamento */}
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
