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
} from 'react-leaflet';
import { formatarNumero } from '@/domain/formatadores';
import {
  CORES_DEMARCACAO,
  gerarArranjoPlacas,
  type DemarcacaoMapa,
} from '@/domain/geometria';

const ICONE_PINO = L.divIcon({
  className: 'ew-map-pin',
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#0B1E6D;border:3px solid #FFC400;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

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
  return (
    <div className="no-print mt-3 space-y-2.5">
      <div className="relative z-0 isolate overflow-hidden rounded-[12px] border border-linha">
        <MapContainer
          center={[latitude, longitude]}
          zoom={19}
          maxZoom={22}
          scrollWheelZoom
          className="h-[260px] w-full"
        >
          <LayersControl position="topright">
            <LayersControl.BaseLayer checked name="Híbrido (Satélite + Ruas)">
              <TileLayer
                url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"
                attribution="Map data &copy; Google"
                maxNativeZoom={18}
                maxZoom={22}
              />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="Satélite puro">
              <TileLayer
                url="https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"
                attribution="Imagery &copy; Google"
                maxNativeZoom={18}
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
            <LayersControl.BaseLayer name="Mapa (Ruas)">
              <TileLayer
                url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
                attribution="Map data &copy; Google"
                maxNativeZoom={18}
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

          <Marker position={[latitude, longitude]} icon={ICONE_PINO} />

          {demarcacoes.map((dem) => {
            const cor = CORES_DEMARCACAO[dem.categoria];
            const stroke = dem.cor ?? cor.stroke;
            const fill = dem.cor ?? cor.fill;
            if (dem.placas && dem.coordenadas.length >= 3) {
              const centroLat =
                dem.coordenadas.reduce((s, p) => s + p[0], 0) / dem.coordenadas.length;
              const centroLng =
                dem.coordenadas.reduce((s, p) => s + p[1], 0) / dem.coordenadas.length;
              const arranjo = gerarArranjoPlacas([centroLat, centroLng], dem.placas);
              return (
                <Polygon
                  key={dem.id}
                  positions={arranjo.contorno}
                  pathOptions={{
                    color: '#FFC400',
                    fillColor: '#0B1E6D',
                    fillOpacity: 0.2,
                    weight: 2,
                  }}
                >
                  <Tooltip sticky>
                    {dem.rotulo} ({arranjo.totalPlacas} placas ·{' '}
                    {formatarNumero(arranjo.areaTotalM2, 1)} m²)
                  </Tooltip>
                  {arranjo.placas.map((placa, idx) => (
                    <Polygon
                      key={`${dem.id}-p-${idx}`}
                      positions={placa}
                      pathOptions={{
                        color: '#93C5FD',
                        fillColor: '#0B1E6D',
                        fillOpacity: 0.72,
                        weight: 1,
                      }}
                    />
                  ))}
                </Polygon>
              );
            }
            if (dem.tipo === 'poligono' && dem.coordenadas.length >= 3) {
              return (
                <Polygon
                  key={dem.id}
                  positions={dem.coordenadas}
                  pathOptions={{
                    color: stroke,
                    fillColor: fill,
                    fillOpacity: 0.3,
                    weight: 2.5,
                  }}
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
                  pathOptions={{
                    color: cor.stroke,
                    fillColor: cor.fill,
                    fillOpacity: 0.9,
                    weight: 2,
                  }}
                >
                  <Tooltip>{dem.rotulo}</Tooltip>
                </CircleMarker>
              );
            }
            return null;
          })}
        </MapContainer>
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
