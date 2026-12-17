import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  LayersControl,
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { Crosshair, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { extrairCoordenadasDeTexto } from '@/domain/coordenadas';
import { formatarCoordenada } from '@/domain/formatadores';
import { geocodificarEnderecoNominatim } from '@/services/projetos';
import { Botao } from '@/components/ui/Botao';

// Centro padrão: Videira / SC
const CENTRO_PADRAO: [number, number] = [-27.0086, -51.1518];

const ICONE_PINO = L.divIcon({
  className: 'ew-map-pin',
  html: `<div style="width:20px;height:20px;border-radius:9999px;background:#0B1E6D;border:3px solid #FFC400;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

interface MapaLocalizacaoProps {
  latitude: number | null;
  longitude: number | null;
  enderecoParaBusca: string;
  onChange: (coords: { latitude: number; longitude: number }) => void;
}

function ControladorMapa({
  latitude,
  longitude,
  onSelect,
}: {
  latitude: number | null;
  longitude: number | null;
  onSelect: (coords: { latitude: number; longitude: number }) => void;
}) {
  const map = useMap();

  useEffect(() => {
    if (latitude != null && longitude != null) {
      map.setView([latitude, longitude], Math.max(map.getZoom(), 16), { animate: true });
    }
  }, [latitude, longitude, map]);

  useMapEvents({
    click(e) {
      onSelect({
        latitude: Number(e.latlng.lat.toFixed(6)),
        longitude: Number(e.latlng.lng.toFixed(6)),
      });
    },
  });

  return null;
}

export function MapaLocalizacao({
  latitude,
  longitude,
  enderecoParaBusca,
  onChange,
}: MapaLocalizacaoProps) {
  const [entradaColar, setEntradaColar] = useState('');
  const [buscandoEndereco, setBuscandoEndereco] = useState(false);

  const posicao = useMemo<[number, number] | null>(() => {
    if (latitude != null && longitude != null) {
      return [latitude, longitude];
    }
    return null;
  }, [latitude, longitude]);

  async function handleCentralizarEndereco() {
    if (!enderecoParaBusca.trim()) {
      toast.error('Preencha logradouro e cidade antes de centralizar no endereço.');
      return;
    }

    setBuscandoEndereco(true);
    try {
      const coords = await geocodificarEnderecoNominatim(enderecoParaBusca);
      if (!coords) {
        toast.error('Endereço não localizado. Clique no mapa ou cole as coordenadas.');
        return;
      }
      onChange({
        latitude: Number(coords.latitude.toFixed(6)),
        longitude: Number(coords.longitude.toFixed(6)),
      });
      toast.success('Mapa centralizado no endereço. Arraste o pino para ajuste fino.');
    } catch {
      toast.error('Não foi possível consultar o endereço agora.');
    } finally {
      setBuscandoEndereco(false);
    }
  }

  function handleAplicarColar() {
    const coords = extrairCoordenadasDeTexto(entradaColar);
    if (!coords) {
      toast.error('Formato inválido. Cole coordenadas (ex.: -27.0080, -51.1520) ou link do Google Maps.');
      return;
    }
    onChange({
      latitude: Number(coords.latitude.toFixed(6)),
      longitude: Number(coords.longitude.toFixed(6)),
    });
    setEntradaColar('');
    toast.success('Pino posicionado pelas coordenadas.');
  }

  return (
    <div id="coordenadas" className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="colar-coords" className="mb-1.5 block text-xs font-semibold text-texto">
            Colar coordenadas ou link do Google Maps
          </label>
          <div className="flex gap-2">
            <input
              id="colar-coords"
              type="text"
              value={entradaColar}
              onChange={(e) => setEntradaColar(e.target.value)}
              placeholder="-27.008000, -51.152000 ou link do Maps"
              className="min-h-[42px] flex-1 rounded-[12px] border border-linha bg-white px-3.5 text-sm text-texto placeholder:text-texto/40 focus:border-azul focus:outline-none"
            />
            <Botao variante="secundario" onClick={handleAplicarColar}>
              <MapPin className="h-4 w-4" />
              Aplicar
            </Botao>
          </div>
        </div>

        <Botao
          variante="contorno"
          onClick={handleCentralizarEndereco}
          carregando={buscandoEndereco}
        >
          <Crosshair className="h-4 w-4" />
          Centralizar no endereço
        </Botao>
      </div>

      <div className="overflow-hidden rounded-[12px] border border-linha">
        <MapContainer
          center={posicao ?? CENTRO_PADRAO}
          zoom={posicao ? 17 : 13}
          scrollWheelZoom
          className="h-[300px] w-full sm:h-[340px]"
        >
          <LayersControl position="topright">
            <LayersControl.BaseLayer checked name="Satélite (Esri)">
              <TileLayer
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                attribution="Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics"
                maxZoom={19}
              />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="Ruas (OpenStreetMap)">
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution="&copy; OpenStreetMap contributors"
                maxZoom={19}
              />
            </LayersControl.BaseLayer>
          </LayersControl>

          <ControladorMapa latitude={latitude} longitude={longitude} onSelect={onChange} />

          {posicao && (
            <Marker
              position={posicao}
              icon={ICONE_PINO}
              draggable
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
        </MapContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-texto/75">
        <span>Clique no mapa para posicionar o pino ou arraste para ajustar sobre o telhado.</span>
        {latitude != null && longitude != null ? (
          <span className="font-mono font-semibold text-azul">
            {formatarCoordenada(latitude)}, {formatarCoordenada(longitude)}
          </span>
        ) : (
          <span className="font-medium text-texto/60">Nenhuma coordenada marcada</span>
        )}
      </div>
    </div>
  );
}
