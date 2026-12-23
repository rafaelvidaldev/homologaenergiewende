import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Copy,
  Crosshair,
  ExternalLink,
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
  calcularAreaMetrosQuadrados,
  calcularDistanciaMetros,
  calcularLados,
  CORES_DEMARCACAO,
  criarRetanguloDeDoisPontos,
  duplicarDemarcacao,
  encontrarVerticeProximo,
  rotacionarPontos,
  type CategoriaDemarcacao,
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

const ICONE_PINO = L.divIcon({
  className: 'ew-map-pin',
  html: `<div style="width:20px;height:20px;border-radius:9999px;background:#0B1E6D;border:3px solid #FFC400;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

const ICONE_VERTICE = L.divIcon({
  className: 'ew-map-vertex',
  html: `<div style="width:14px;height:14px;border-radius:9999px;background:#FFC400;border:2.5px solid #0B1E6D;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></div>`,
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

type ModoMapa =
  | 'marcador'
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
  onZoomChange,
  onClickMapa,
}: {
  latitude: number | null;
  longitude: number | null;
  modo: ModoMapa;
  telaCheia: boolean;
  onZoomChange: (zoom: number) => void;
  onClickMapa: (latlng: [number, number]) => void;
}) {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [telaCheia, map]);

  useEffect(() => {
    if (latitude != null && longitude != null && modo === 'marcador') {
      map.setView([latitude, longitude], Math.max(map.getZoom(), 18), { animate: true });
    }
  }, [latitude, longitude, modo, map]);

  useMapEvents({
    click(e) {
      onClickMapa([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]);
    },
    zoomend() {
      onZoomChange(map.getZoom());
    },
  });

  return null;
}

function obterMetaModo(modo: Exclude<ModoMapa, 'marcador'>): {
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

function instrucaoModo(modo: ModoMapa, qtdVertices: number): string {
  switch (modo) {
    case 'marcador':
      return 'Clique ou arraste o pino azul para marcar o local da instalação.';
    case 'retangulo_modulos':
      return qtdVertices === 0
        ? 'Retângulo: clique no primeiro canto da área dos módulos.'
        : 'Retângulo: clique no canto oposto para fechar o retângulo.';
    case 'poligono_modulos':
    case 'poligono_terreno':
    case 'poligono_instalacao':
      return `Polígono: toque no mapa para adicionar vértices (${qtdVertices} marcado${qtdVertices === 1 ? '' : 's'}) e clique em Concluir.`;
    case 'linha':
      return `Régua: marque 2 ou mais pontos (${qtdVertices} marcado${qtdVertices === 1 ? '' : 's'}) e clique em Concluir.`;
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
  const [modo, setModo] = useState<ModoMapa>('marcador');
  const [verticesAtuais, setVerticesAtuais] = useState<[number, number][]>([]);
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [snapAtivo, setSnapAtivo] = useState(true);
  const [telaCheia, setTelaCheia] = useState(false);
  const [zoomAtual, setZoomAtual] = useState(latitude != null ? 18 : 14);
  const [historicoUndo, setHistoricoUndo] = useState<DemarcacaoMapa[][]>([]);
  const [historicoRedo, setHistoricoRedo] = useState<DemarcacaoMapa[][]>([]);
  const [copiadoBtn, setCopiadoBtn] = useState<string | null>(null);

  const posicao = useMemo<[number, number] | null>(() => {
    if (latitude != null && longitude != null) return [latitude, longitude];
    return null;
  }, [latitude, longitude]);

  const utm = useMemo(() => {
    if (latitude == null || longitude == null) return null;
    return converterLatLngParaUtm(latitude, longitude);
  }, [latitude, longitude]);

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

  useEffect(() => {
    if (!ferramentasAbertas) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          refazerDemarcacao();
        } else {
          desfazerDemarcacao();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        refazerDemarcacao();
      } else if (e.key === 'Escape' && telaCheia) {
        setTelaCheia(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ferramentasAbertas, desfazerDemarcacao, refazerDemarcacao, telaCheia]);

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
      toast.success('Mapa centralizado. Arraste o pino para ajuste fino sobre o telhado.');
    } catch {
      toast.error('Não foi possível consultar o endereço agora.');
    } finally {
      setBuscandoEndereco(false);
    }
  }

  function resolverPontoComSnap(latlng: [number, number], ignorarId?: string): [number, number] {
    if (!snapAtivo) return latlng;
    const toleranciaM = Math.max(0.8, 12 / Math.pow(2, Math.max(0, zoomAtual - 16)));
    const proximo = encontrarVerticeProximo(latlng, demarcacoes, toleranciaM, ignorarId);
    return proximo ?? latlng;
  }

  function handleClickMapa(latlngRaw: [number, number]) {
    if (modo === 'marcador') {
      onChange({ latitude: latlngRaw[0], longitude: latlngRaw[1] });
      return;
    }

    const latlng = resolverPontoComSnap(latlngRaw);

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
      setModo('marcador');
      toast.success('Ponto adicionado ao mapa.');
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
      setModo('marcador');
      toast.success('Retângulo salvo no projeto.');
      return;
    }

    setVerticesAtuais((prev) => [...prev, latlng]);
  }

  function concluirDesenho() {
    if (modo === 'marcador' || modo === 'ponto' || modo === 'retangulo_modulos') return;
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
    setModo('marcador');
    toast.success('Demarcação salva no projeto.');
  }

  function cancelarDesenho() {
    setVerticesAtuais([]);
    setModo('marcador');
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
    aplicarDemarcacoesComHistorico(novas);
  }

  function removerVerticeDemarcacao(demId: string, indice: number) {
    const alvo = demarcacoes.find((d) => d.id === demId);
    if (!alvo) return;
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
  }

  function girarDemarcacao(demId: string, graus: number) {
    aplicarDemarcacoesComHistorico(
      demarcacoes.map((d) => {
        if (d.id !== demId) return d;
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
    if (selecionadaId === idDem) setSelecionadaId(null);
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

  const areaPreview =
    ehPoligonoDesenho && verticesAtuais.length >= 3
      ? calcularAreaMetrosQuadrados(verticesAtuais)
      : null;
  const distPreview =
    modo === 'linha' && verticesAtuais.length >= 2
      ? calcularDistanciaMetros(verticesAtuais)
      : null;

  const ladosPreview = useMemo(() => {
    if (verticesAtuais.length < 2) return [];
    return calcularLados(verticesAtuais, ehPoligonoDesenho && verticesAtuais.length >= 3);
  }, [verticesAtuais, ehPoligonoDesenho]);

  const selecionada = useMemo(
    () => demarcacoes.find((d) => d.id === selecionadaId) ?? null,
    [demarcacoes, selecionadaId],
  );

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
            <Pentagon className="h-4 w-4" />
            {ferramentasAbertas ? 'Ocultar demarcações' : 'Demarcar telhado / terreno'}
          </Botao>
          <Botao
            type="button"
            variante="secundario"
            onClick={() => setTelaCheia((prev) => !prev)}
            aria-label={telaCheia ? 'Sair da tela cheia do mapa' : 'Abrir mapa em tela cheia'}
          >
            {telaCheia ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span className="sm:inline">{telaCheia ? 'Fechar tela cheia' : 'Tela cheia'}</span>
          </Botao>
        </div>
      </div>

      {/* Wrapper que suporta modo normal e tela cheia sem pulo de página */}
      <div
        className={
          telaCheia
            ? 'fixed inset-0 z-50 flex flex-col gap-3 bg-white p-3 sm:p-5'
            : 'space-y-3'
        }
      >
        {telaCheia && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linha pb-2">
            <p className="text-sm font-bold text-azul">Mapa de localização e demarcação</p>
            <Botao type="button" tamanho="sm" onClick={() => setTelaCheia(false)}>
              <Minimize2 className="h-4 w-4" />
              Concluir tela cheia
            </Botao>
          </div>
        )}

        {/* Barra de desenho e edição sobre o mapa */}
        {(ferramentasAbertas || telaCheia) && (
          <div className="space-y-2.5 rounded-[12px] border border-linha bg-nevoa p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'marcador' as ModoMapa, label: 'Mover pino', icon: MapPin },
                  { id: 'retangulo_modulos' as ModoMapa, label: 'Retângulo módulos', icon: Square },
                  { id: 'poligono_modulos' as ModoMapa, label: 'Polígono módulos', icon: Pentagon },
                  { id: 'poligono_terreno' as ModoMapa, label: 'Terreno', icon: Pentagon },
                  { id: 'poligono_instalacao' as ModoMapa, label: 'Outra área', icon: Pentagon },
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
                  }}
                  className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors sm:min-h-[36px] ${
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
                Encaixe: {snapAtivo ? 'Ativo' : 'Desligado'}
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

            {/* Barra de instrução ativa + Concluir / Cancelar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-azul/20 bg-white px-3 py-2 text-xs">
              <span className="text-texto">
                {instrucaoModo(modo, verticesAtuais.length)}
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

              {modo !== 'marcador' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {modo !== 'ponto' && modo !== 'retangulo_modulos' && (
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
                    Cancelar
                  </Botao>
                </div>
              )}
            </div>

            {/* Controles da demarcação selecionada (girar, duplicar, cor) */}
            {selecionada && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-azul/30 bg-white px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-azul">Selecionada: {selecionada.rotulo}</span>
                  <span className="text-texto/70">
                    (Arraste os vértices amarelos ou clique neles para remover)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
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
                  <div className="flex items-center gap-1 pl-1">
                    {PALETA_CORES_AREA.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Cor ${c}`}
                        onClick={() => alterarCorDemarcacao(selecionada.id, c)}
                        className={`h-6 w-6 cursor-pointer rounded-full border-2 ${
                          selecionada.cor === c ? 'border-texto scale-110' : 'border-white'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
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
            <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-[8px] border border-linha bg-white/95 px-2.5 py-1 text-[11px] font-medium text-texto">
              Zoom digital ({zoomAtual}x) além da resolução original da imagem — traços vetoriais
              seguem nítidos.
            </div>
          )}

          <MapContainer
            center={posicao ?? CENTRO_PADRAO}
            zoom={posicao ? 18 : 14}
            maxZoom={22}
            scrollWheelZoom={telaCheia}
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
              onZoomChange={setZoomAtual}
              onClickMapa={handleClickMapa}
            />

            {/* Marcador principal arrastável */}
            {posicao && (
              <Marker
                position={posicao}
                icon={ICONE_PINO}
                draggable={modo === 'marcador'}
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

            {/* Demarcações salvas */}
            {demarcacoes.map((dem) => {
              const corBase = CORES_DEMARCACAO[dem.categoria];
              const stroke = dem.cor ?? corBase.stroke;
              const fill = dem.cor ?? corBase.fill;
              const selecionadaAtual = selecionadaId === dem.id;
              const lados =
                dem.tipo === 'poligono' || dem.tipo === 'linha'
                  ? calcularLados(dem.coordenadas, dem.tipo === 'poligono')
                  : [];

              if (dem.tipo === 'poligono' && dem.coordenadas.length >= 3) {
                return (
                  <Polygon
                    key={dem.id}
                    positions={dem.coordenadas}
                    pathOptions={{
                      color: stroke,
                      fillColor: fill,
                      fillOpacity: selecionadaAtual ? 0.38 : 0.26,
                      weight: selecionadaAtual ? 3.5 : 2.5,
                    }}
                    eventHandlers={{
                      click() {
                        setSelecionadaId(dem.id);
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
                          pathOptions={{ opacity: 0, fillOpacity: 0 }}
                        >
                          <Tooltip permanent direction="center" className="ew-lado-tooltip">
                            {formatarNumero(lado.metros, 1)} m
                          </Tooltip>
                        </CircleMarker>
                      ))}
                  </Polygon>
                );
              }
              if (dem.tipo === 'linha' && dem.coordenadas.length >= 2) {
                return (
                  <Polyline
                    key={dem.id}
                    positions={dem.coordenadas}
                    pathOptions={{ color: stroke, weight: selecionadaAtual ? 4 : 3 }}
                    eventHandlers={{
                      click() {
                        setSelecionadaId(dem.id);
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
              if (dem.tipo === 'ponto' && dem.coordenadas[0]) {
                return (
                  <CircleMarker
                    key={dem.id}
                    center={dem.coordenadas[0]}
                    radius={7}
                    pathOptions={{ color: stroke, fillColor: fill, fillOpacity: 0.9, weight: 2 }}
                    eventHandlers={{
                      click() {
                        setSelecionadaId(dem.id);
                      },
                    }}
                  >
                    <Tooltip>{dem.rotulo}</Tooltip>
                  </CircleMarker>
                );
              }
              return null;
            })}

            {/* Alças arrastáveis dos vértices da demarcação selecionada */}
            {selecionada &&
              (selecionada.tipo === 'poligono' || selecionada.tipo === 'linha') &&
              selecionada.coordenadas.map((coord, idx) => (
                <Marker
                  key={`${selecionada.id}-v-${idx}`}
                  position={coord}
                  icon={ICONE_VERTICE}
                  draggable
                  eventHandlers={{
                    dragend(e) {
                      const pos = (e.target as L.Marker).getLatLng();
                      atualizarVerticeDemarcacao(selecionada.id, idx, [
                        Number(pos.lat.toFixed(6)),
                        Number(pos.lng.toFixed(6)),
                      ]);
                    },
                    click() {
                      removerVerticeDemarcacao(selecionada.id, idx);
                    },
                  }}
                />
              ))}

            {/* Prévia do desenho em andamento com medidas dos lados em tempo real */}
            {verticesAtuais.length > 0 && modo !== 'marcador' && (
              <>
                {ehPoligonoDesenho && verticesAtuais.length >= 3 ? (
                  <Polygon
                    positions={verticesAtuais}
                    pathOptions={{
                      color: '#0B1E6D',
                      fillColor: '#FFC400',
                      fillOpacity: 0.25,
                      dashArray: '6 4',
                    }}
                  />
                ) : (
                  <Polyline
                    positions={verticesAtuais}
                    pathOptions={{ color: '#0B1E6D', weight: 2.5, dashArray: '6 4' }}
                  />
                )}
                {ladosPreview.map((lado, idx) => (
                  <CircleMarker
                    key={`preview-lado-${idx}`}
                    center={lado.meio}
                    radius={1}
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
            Demarcações no mapa ({demarcacoes.length})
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
                      onClick={() => setSelecionadaId(dem.id)}
                      className="min-h-[36px] cursor-pointer rounded-[8px] border border-linha bg-white px-2.5 text-xs font-semibold text-azul hover:bg-nevoa"
                    >
                      {selecionadaId === dem.id ? 'Editando' : 'Editar'}
                    </button>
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
