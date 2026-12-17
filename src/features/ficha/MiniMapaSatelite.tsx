import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, TileLayer } from 'react-leaflet';

const ICONE_PINO = L.divIcon({
  className: 'ew-map-pin',
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#0B1E6D;border:3px solid #FFC400;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

interface MiniMapaSateliteProps {
  latitude: number;
  longitude: number;
}

export function MiniMapaSatelite({ latitude, longitude }: MiniMapaSateliteProps) {
  return (
    <div className="no-print mt-3 overflow-hidden rounded-[12px] border border-linha">
      <MapContainer
        center={[latitude, longitude]}
        zoom={18}
        scrollWheelZoom={false}
        className="h-[200px] w-full"
      >
        <TileLayer
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          attribution="Tiles &copy; Esri"
          maxZoom={19}
        />
        <Marker position={[latitude, longitude]} icon={ICONE_PINO} />
      </MapContainer>
    </div>
  );
}
