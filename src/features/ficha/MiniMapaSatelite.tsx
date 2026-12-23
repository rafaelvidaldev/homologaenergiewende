import { useEffect, useRef, useState } from 'react';
import Feature from 'ol/Feature';
import OlMap from 'ol/Map';
import View from 'ol/View';
import { defaults as defaultControls } from 'ol/control';
import { Point } from 'ol/geom';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import 'ol/ol.css';
import { Layers } from 'lucide-react';
import { formatarNumero } from '@/domain/formatadores';
import { CORES_DEMARCACAO, type DemarcacaoMapa } from '@/domain/geometria';
import {
  CAMADAS_BASE,
  criarCamadasBaseOl,
  criarEstiloPinoOl,
  criarFuncaoEstiloFormaOl,
  criarFuncaoEstiloPlacaOl,
  demarcacoesParaFeaturesOl,
  latLngParaOl,
  type CamadaBaseId,
} from '@/lib/mapaBase';

interface MiniMapaSateliteProps {
  latitude: number;
  longitude: number;
  demarcacoes?: DemarcacaoMapa[];
}

export function MiniMapaSatelite({
  latitude,
  longitude,
  demarcacoes = [],
}: MiniMapaSateliteProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OlMap | null>(null);
  const baseLayersRef = useRef<ReturnType<typeof criarCamadasBaseOl> | null>(null);
  const formasSourceRef = useRef<VectorSource | null>(null);
  const placasSourceRef = useRef<VectorSource | null>(null);
  const pinoFeatureRef = useRef<Feature<Point> | null>(null);

  const [camadaAtiva, setCamadaAtiva] = useState<CamadaBaseId>('hibrido');
  const [menuCamadasAberto, setMenuCamadasAberto] = useState(false);
  const [tooltipTexto, setTooltipTexto] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const baseLayers = criarCamadasBaseOl('hibrido');
    const formasSource = new VectorSource();
    const placasSource = new VectorSource();
    const pinoSource = new VectorSource();

    const pino = new Feature({
      geometry: new Point(latLngParaOl([latitude, longitude])),
    });
    pino.setStyle(criarEstiloPinoOl());
    pinoSource.addFeature(pino);

    const formasLayer = new VectorLayer({
      source: formasSource,
      style: (f) =>
        criarFuncaoEstiloFormaOl(() => ({ selecionadaId: null, mostrarTodasMedidas: true }))(
          f as Feature,
        ),
    });
    const placasLayer = new VectorLayer({
      source: placasSource,
      style: (f) =>
        criarFuncaoEstiloPlacaOl(() => ({ selecionadaId: null }))(f as Feature),
    });
    const pinoLayer = new VectorLayer({
      source: pinoSource,
      zIndex: 50,
    });

    const map = new OlMap({
      target: el,
      layers: [
        baseLayers.hibrido,
        baseLayers.satelite,
        baseLayers.esri,
        baseLayers.ruas,
        baseLayers.osm,
        formasLayer,
        placasLayer,
        pinoLayer,
      ],
      view: new View({
        center: latLngParaOl([latitude, longitude]),
        zoom: 18,
        maxZoom: 22,
      }),
      controls: defaultControls({ attribution: true, rotate: false, zoom: true }),
    });

    map.on('pointermove', (e) => {
      if (e.dragging) return;
      let texto: string | null = null;
      map.forEachFeatureAtPixel(e.pixel, (f) => {
        const t = f.get('tooltip') as string | undefined;
        if (t) {
          texto = t;
          return true;
        }
        return false;
      });
      setTooltipTexto(texto);
      const targetEl = map.getTargetElement();
      if (targetEl) targetEl.style.cursor = texto ? 'pointer' : '';
    });

    const ro = new ResizeObserver(() => {
      map.updateSize();
    });
    ro.observe(el);

    baseLayersRef.current = baseLayers;
    formasSourceRef.current = formasSource;
    placasSourceRef.current = placasSource;
    pinoFeatureRef.current = pino;
    mapRef.current = map;

    return () => {
      ro.disconnect();
      map.setTarget(undefined);
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const pino = pinoFeatureRef.current;
    if (!map || !pino) return;
    const coord = latLngParaOl([latitude, longitude]);
    pino.getGeometry()?.setCoordinates(coord);
    map.getView().setCenter(coord);
  }, [latitude, longitude]);

  useEffect(() => {
    const formasSource = formasSourceRef.current;
    const placasSource = placasSourceRef.current;
    if (!formasSource || !placasSource) return;
    const { formas, placas } = demarcacoesParaFeaturesOl(demarcacoes);
    formasSource.clear();
    placasSource.clear();
    formasSource.addFeatures(formas);
    placasSource.addFeatures(placas);
  }, [demarcacoes]);

  useEffect(() => {
    const base = baseLayersRef.current;
    if (!base) return;
    for (const c of CAMADAS_BASE) {
      base[c.id].setVisible(c.id === camadaAtiva);
    }
  }, [camadaAtiva]);

  return (
    <div className="no-print mt-3 space-y-2.5">
      <div className="relative z-0 isolate overflow-hidden rounded-[12px] border border-linha">
        <div ref={containerRef} className="h-[260px] w-full" />

        {tooltipTexto && (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 rounded-[8px] border border-linha bg-white/95 px-2.5 py-1 text-xs font-semibold text-azul shadow-sm">
            {tooltipTexto}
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
            <div className="w-52 rounded-[12px] border border-linha bg-white p-1.5 shadow-md">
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
      </div>

      {demarcacoes.length > 0 && (
        <div className="rounded-[12px] border border-linha bg-nevoa p-3">
          <p className="text-xs font-bold text-azul">
            Demarcações da instalação ({demarcacoes.length})
          </p>
          <ul className="mt-2 space-y-1.5 text-xs">
            {demarcacoes.map((dem) => {
              const cor = CORES_DEMARCACAO[dem.categoria];
              return (
                <li key={dem.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-medium text-texto">
                    <span
                      className="h-2.5 w-2.5 rounded-full border"
                      style={{ backgroundColor: cor.fill, borderColor: cor.stroke }}
                    />
                    {dem.rotulo}{' '}
                    <span className="text-texto/60">({cor.label})</span>
                  </span>
                  {dem.areaM2 != null && (
                    <strong className="text-azul">{formatarNumero(dem.areaM2, 2)} m²</strong>
                  )}
                  {dem.distanciaM != null && (
                    <strong className="text-azul">{formatarNumero(dem.distanciaM, 2)} m</strong>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
