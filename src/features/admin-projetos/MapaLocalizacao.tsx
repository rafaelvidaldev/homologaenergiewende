import { useEffect, useMemo, useState } from 'react';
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
  MapPin,
  Pentagon,
  Ruler,
  Trash2,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import { extrairCoordenadasDeTexto } from '@/domain/coordenadas';
import { formatarCoordenada, formatarNumero } from '@/domain/formatadores';
import {
  calcularAreaMetrosQuadrados,
  calcularDistanciaMetros,
  CORES_DEMARCACAO,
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

const ICONE_PINO = L.divIcon({
  className: 'ew-map-pin',
  html: `<div style="width:20px;height:20px;border-radius:9999px;background:#0B1E6D;border:3px solid #FFC400;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

type ModoMapa =
  | 'marcador'
  | 'poligono_modulos'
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
  onClickMapa,
}: {
  latitude: number | null;
  longitude: number | null;
  modo: ModoMapa;
  onClickMapa: (latlng: [number, number]) => void;
}) {
  const map = useMap();

  useEffect(() => {
    if (latitude != null && longitude != null && modo === 'marcador') {
      map.setView([latitude, longitude], Math.max(map.getZoom(), 18), { animate: true });
    }
  }, [latitude, longitude, modo, map]);

  useMapEvents({
    click(e) {
      onClickMapa([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]);
    },
  });

  return null;
}

function obterMetaModo(modo: Exclude<ModoMapa, 'marcador'>): {
  tipo: TipoDemarcacao;
  categoria: CategoriaDemarcacao;
  rotuloPadrao: string;
} {
  if (modo === 'poligono_modulos') {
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
  const [copiadoBtn, setCopiadoBtn] = useState<string | null>(null);

  const posicao = useMemo<[number, number] | null>(() => {
    if (latitude != null && longitude != null) return [latitude, longitude];
    return null;
  }, [latitude, longitude]);

  const utm = useMemo(() => {
    if (latitude == null || longitude == null) return null;
    return converterLatLngParaUtm(latitude, longitude);
  }, [latitude, longitude]);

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

  function handleClickMapa(latlng: [number, number]) {
    if (modo === 'marcador') {
      onChange({ latitude: latlng[0], longitude: latlng[1] });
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
      onChangeDemarcacoes([...demarcacoes, nova]);
      setModo('marcador');
      toast.success('Ponto adicionado ao mapa.');
      return;
    }

    setVerticesAtuais((prev) => [...prev, latlng]);
  }

  function concluirDesenho() {
    if (modo === 'marcador' || modo === 'ponto') return;
    const meta = obterMetaModo(modo);

    if (meta.tipo === 'poligono' && verticesAtuais.length < 3) {
      toast.error('Clique em pelo menos 3 pontos no mapa para fechar a área.');
      return;
    }
    if (meta.tipo === 'linha' && verticesAtuais.length < 2) {
      toast.error('Clique em pelo menos 2 pontos no mapa para medir a distância.');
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

    onChangeDemarcacoes([...demarcacoes, nova]);
    setVerticesAtuais([]);
    setModo('marcador');
    toast.success('Demarcação salva no projeto.');
  }

  function removerDemarcacao(idDem: string) {
    if (!window.confirm('Remover esta demarcação do mapa?')) return;
    onChangeDemarcacoes(demarcacoes.filter((d) => d.id !== idDem));
  }

  function renomearDemarcacao(idDem: string, novoRotulo: string) {
    onChangeDemarcacoes(
      demarcacoes.map((d) => (d.id === idDem ? { ...d, rotulo: novoRotulo } : d)),
    );
  }

  const latStr = latitude != null ? formatarCoordenada(latitude) : null;
  const lngStr = longitude != null ? formatarCoordenada(longitude) : null;
  const linkGoogleMaps = latStr && lngStr ? `https://maps.google.com/?q=${latStr},${lngStr}` : null;

  const areaPreview =
    modo.startsWith('poligono_') && verticesAtuais.length >= 3
      ? calcularAreaMetrosQuadrados(verticesAtuais)
      : null;
  const distPreview =
    modo === 'linha' && verticesAtuais.length >= 2
      ? calcularDistanciaMetros(verticesAtuais)
      : null;

  return (
    <div id="coordenadas" className="space-y-4">
      {/* Busca por endereço, coordenadas ou link do Google Maps */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="colar-coords" className="mb-1.5 block text-xs font-semibold text-texto">
            Buscar endereço, colar coordenadas ou link do Google Maps
          </label>
          <div className="flex gap-2">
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
              className="min-h-[42px] flex-1 rounded-[12px] border border-linha bg-white px-3.5 text-sm text-texto placeholder:text-texto/40 focus:border-azul focus:outline-none"
            />
            <Botao
              variante="secundario"
              onClick={() => void handleCentralizarEndereco()}
              carregando={buscandoEndereco}
            >
              <Crosshair className="h-4 w-4" />
              Localizar
            </Botao>
          </div>
        </div>

        <Botao
          variante="contorno"
          onClick={() => setFerramentasAbertas((prev) => !prev)}
        >
          <Pentagon className="h-4 w-4" />
          {ferramentasAbertas ? 'Ocultar demarcações' : 'Demarcar telhado / terreno (opcional)'}
        </Botao>
      </div>

      {/* Barra opcional de desenho e medição sobre o mapa */}
      {ferramentasAbertas && (
        <div className="space-y-3 rounded-[12px] border border-linha bg-nevoa p-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'marcador' as ModoMapa, label: 'Mover marcador', icon: MapPin },
                { id: 'poligono_modulos' as ModoMapa, label: 'Área dos módulos', icon: Pentagon },
                { id: 'poligono_terreno' as ModoMapa, label: 'Limite do terreno', icon: Pentagon },
                { id: 'poligono_instalacao' as ModoMapa, label: 'Outra área', icon: Pentagon },
                { id: 'linha' as ModoMapa, label: 'Medir distância (m)', icon: Ruler },
                { id: 'ponto' as ModoMapa, label: 'Marcar ponto', icon: MapPin },
              ]
            ).map(({ id: m, label, icon: Icon }) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setModo(m);
                  setVerticesAtuais([]);
                }}
                className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors ${
                  modo === m
                    ? 'border-azul bg-azul text-white'
                    : 'border-linha bg-white text-texto hover:bg-nevoa'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {modo !== 'marcador' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-azul/20 bg-white px-3 py-2 text-xs">
              <span className="text-texto">
                {modo === 'ponto'
                  ? 'Clique no mapa para adicionar um ponto de referência.'
                  : `Clique no mapa para adicionar vértices (${verticesAtuais.length} marcado${verticesAtuais.length === 1 ? '' : 's'}).`}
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

              {modo !== 'ponto' && (
                <div className="flex items-center gap-1.5">
                  <Botao
                    variante="fantasma"
                    tamanho="sm"
                    disabled={verticesAtuais.length === 0}
                    onClick={() => setVerticesAtuais((prev) => prev.slice(0, -1))}
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    Desfazer
                  </Botao>
                  <Botao tamanho="sm" onClick={concluirDesenho}>
                    Concluir desenho
                  </Botao>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mapa de alta resolução (Google Híbrido / Satélite / Mapa + Esri/OSM) com zoom até 22 */}
      <div className="relative z-0 isolate overflow-hidden rounded-[12px] border border-linha">
        <MapContainer
          center={posicao ?? CENTRO_PADRAO}
          zoom={posicao ? 19 : 14}
          maxZoom={22}
          scrollWheelZoom
          className="h-[340px] w-full sm:h-[400px]"
        >
          <LayersControl position="topright">
            <LayersControl.BaseLayer checked name="Híbrido (Satélite + Ruas)">
              <TileLayer
                url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"
                attribution="Map data &copy; Google"
                maxNativeZoom={20}
                maxZoom={22}
              />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="Satélite puro">
              <TileLayer
                url="https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"
                attribution="Imagery &copy; Google"
                maxNativeZoom={20}
                maxZoom={22}
              />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="Mapa convencional (Ruas)">
              <TileLayer
                url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
                attribution="Map data &copy; Google"
                maxNativeZoom={20}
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
            const cor = CORES_DEMARCACAO[dem.categoria];
            if (dem.tipo === 'poligono' && dem.coordenadas.length >= 3) {
              return (
                <Polygon
                  key={dem.id}
                  positions={dem.coordenadas}
                  pathOptions={{ color: cor.stroke, fillColor: cor.fill, fillOpacity: 0.3, weight: 2.5 }}
                >
                  <Tooltip sticky>
                    {dem.rotulo}
                    {dem.areaM2 != null ? ` (${formatarNumero(dem.areaM2, 2)} m²)` : ''}
                  </Tooltip>
                </Polygon>
              );
            }
            if (dem.tipo === 'linha' && dem.coordenadas.length >= 2) {
              return (
                <Polyline
                  key={dem.id}
                  positions={dem.coordenadas}
                  pathOptions={{ color: cor.stroke, weight: 3 }}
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
                  pathOptions={{ color: cor.stroke, fillColor: cor.fill, fillOpacity: 0.9, weight: 2 }}
                >
                  <Tooltip>{dem.rotulo}</Tooltip>
                </CircleMarker>
              );
            }
            return null;
          })}

          {/* Prévia do desenho em andamento */}
          {verticesAtuais.length > 0 && modo !== 'marcador' && (
            <>
              {modo.startsWith('poligono_') && verticesAtuais.length >= 3 ? (
                <Polygon
                  positions={verticesAtuais}
                  pathOptions={{ color: '#0B1E6D', fillColor: '#FFC400', fillOpacity: 0.25, dashArray: '6 4' }}
                />
              ) : (
                <Polyline
                  positions={verticesAtuais}
                  pathOptions={{ color: '#0B1E6D', weight: 2.5, dashArray: '6 4' }}
                />
              )}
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

      {/* Lista de demarcações salvas com legenda e áreas/distâncias */}
      {demarcacoes.length > 0 && (
        <div className="space-y-2 rounded-[12px] border border-linha bg-white p-3.5">
          <p className="text-xs font-bold text-azul">
            Demarcações no mapa ({demarcacoes.length})
          </p>
          <ul className="space-y-2">
            {demarcacoes.map((dem) => {
              const cor = CORES_DEMARCACAO[dem.categoria];
              return (
                <li
                  key={dem.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-linha/80 bg-nevoa/50 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border"
                      style={{ backgroundColor: cor.fill, borderColor: cor.stroke }}
                    />
                    <input
                      type="text"
                      value={dem.rotulo}
                      onChange={(e) => renomearDemarcacao(dem.id, e.target.value)}
                      aria-label="Nome da demarcação"
                      className="min-w-0 flex-1 rounded-[8px] border border-transparent bg-transparent px-1.5 py-0.5 font-semibold text-texto focus:border-azul focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-texto/70">{cor.label}</span>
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
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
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
              <p className="text-[11px] font-medium text-texto/65">Latitude (GD)</p>
              <p className="font-mono text-xs font-bold text-azul">{latStr}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-texto/65">Latitude (GMS)</p>
              <p className="font-mono text-xs font-bold text-azul">
                {converterGdParaGms(latitude!, 'lat')}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-texto/65">Longitude (GD)</p>
              <p className="font-mono text-xs font-bold text-azul">{lngStr}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-texto/65">Longitude (GMS)</p>
              <p className="font-mono text-xs font-bold text-azul">
                {converterGdParaGms(longitude!, 'lng')}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-texto/65">Coord X UTM (metros)</p>
              <p className="font-mono text-xs font-bold text-azul">
                {formatarMetrosUtm(utm.easting)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-texto/65">Coord Y UTM (metros)</p>
              <p className="font-mono text-xs font-bold text-azul">
                {formatarMetrosUtm(utm.northing)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-texto/65">Fuso / Hemisfério</p>
              <p className="text-xs font-bold text-azul">
                Fuso {utm.fuso} · {utm.hemisferio}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-texto/65">Referência geodésica</p>
              <p className="text-xs font-bold text-azul">{utm.datum}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-linha/70 pt-3">
            <Botao
              variante="secundario"
              tamanho="sm"
              onClick={() => void copiarComFeedback('maps', linkGoogleMaps)}
            >
              {copiadoBtn === 'maps' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              Copiar link Google Maps
            </Botao>
            <Botao
              variante="secundario"
              tamanho="sm"
              onClick={() => void copiarComFeedback('latlng', `${latStr}, ${lngStr}`)}
            >
              {copiadoBtn === 'latlng' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              Copiar lat, long
            </Botao>
            <Botao
              variante="secundario"
              tamanho="sm"
              onClick={() => void copiarComFeedback('utm', formatarUtmCompleto(utm))}
            >
              {copiadoBtn === 'utm' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              Copiar UTM
            </Botao>
            <a
              href={linkGoogleMaps}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[12px] border border-azul bg-white px-3 py-1.5 text-xs font-semibold text-azul hover:bg-nevoa"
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
