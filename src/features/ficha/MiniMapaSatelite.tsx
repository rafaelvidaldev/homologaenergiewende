import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Layers } from 'lucide-react';
import { formatarNumero } from '@/domain/formatadores';
import { CORES_DEMARCACAO, type DemarcacaoMapa } from '@/domain/geometria';
import {
  CAMADAS_BASE,
  construirGeoJsonDemarcacoes,
  criarEstiloMapLibre,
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
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const [camadaAtiva, setCamadaAtiva] = useState<CamadaBaseId>('hibrido');
  const [menuCamadasAberto, setMenuCamadasAberto] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = new maplibregl.Map({
      container: el,
      style: criarEstiloMapLibre('hibrido'),
      center: [longitude, latitude],
      zoom: 18,
      maxZoom: 22,
      attributionControl: { compact: true },
    });

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false, showZoom: true }),
      'top-left',
    );

    const pinEl = document.createElement('div');
    pinEl.style.cssText =
      'width:18px;height:18px;border-radius:9999px;background:#0B1E6D;border:3px solid #FFC400;box-shadow:0 2px 6px rgba(0,0,0,0.45);';

    const marker = new maplibregl.Marker({ element: pinEl })
      .setLngLat([longitude, latitude])
      .addTo(map);

    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
    });

    map.on('style.load', () => {
      if (map.getSource('formas-src')) return;
      const geo = construirGeoJsonDemarcacoes(demarcacoes);

      map.addSource('formas-src', { type: 'geojson', data: geo.formas });
      map.addSource('placas-src', { type: 'geojson', data: geo.placas });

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
          'circle-radius': 7,
          'circle-color': ['get', 'fill'],
          'circle-stroke-color': ['get', 'stroke'],
          'circle-stroke-width': ['get', 'weight'],
          'circle-opacity': 0.9,
        },
      });

      const mostrarTooltip = (e: maplibregl.MapLayerMouseEvent) => {
        const feat = e.features?.[0];
        const texto = feat?.properties?.tooltip as string | undefined;
        if (!texto) return;
        map.getCanvas().style.cursor = 'pointer';
        popup.setLngLat(e.lngLat).setText(texto).addTo(map);
      };
      const esconderTooltip = () => {
        map.getCanvas().style.cursor = '';
        popup.remove();
      };

      for (const layerId of ['formas-fill', 'formas-line', 'formas-point', 'placas-fill']) {
        map.on('mousemove', layerId, mostrarTooltip);
        map.on('mouseleave', layerId, esconderTooltip);
      }
    });

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(el);

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      ro.disconnect();
      popup.remove();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markerRef.current?.setLngLat([longitude, latitude]);
    map.setCenter([longitude, latitude]);
  }, [latitude, longitude]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const geo = construirGeoJsonDemarcacoes(demarcacoes);
    (map.getSource('formas-src') as maplibregl.GeoJSONSource | undefined)?.setData(geo.formas);
    (map.getSource('placas-src') as maplibregl.GeoJSONSource | undefined)?.setData(geo.placas);
  }, [demarcacoes]);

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

  return (
    <div className="no-print mt-3 space-y-2.5">
      <div className="relative z-0 isolate overflow-hidden rounded-[12px] border border-linha">
        <div ref={containerRef} className="h-[260px] w-full" />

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
