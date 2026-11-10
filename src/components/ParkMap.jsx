import { useEffect, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Tooltip, CircleMarker, Polygon, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
// Adds L.markerClusterGroup. It attaches to Leaflet's global L, so it must come after Leaflet.
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet/dist/leaflet.css';
import './ParkMap.css';

const RICHMOND = [37.5407, -77.436];

// Icons are reused: every park with the same color shares one icon object,
// instead of building 329 separate ones each time the map updates.
const SIZES = { normal: 16, hover: 22, active: 26 };
const iconCache = new Map();
function markerIcon(color, variant = 'normal') {
  const key = `${color}-${variant}`;
  if (!iconCache.has(key)) {
    const size = SIZES[variant];
    iconCache.set(
      key,
      L.divIcon({
        className: '',
        html: `<span class="park-pin${variant === 'normal' ? '' : ` is-${variant}`}" style="--pin:${color}"></span>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      })
    );
  }
  return iconCache.get(key);
}

// Groups nearby parks into a numbered circle when zoomed out.
function clusterIcon(cluster) {
  const count = cluster.getChildCount();
  const size = count < 10 ? 34 : count < 50 ? 42 : 50;
  return L.divIcon({
    className: '',
    html: `<span class="park-cluster" style="width:${size}px;height:${size}px">${count}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

// Moves the map when a park is selected or the user shares their location.
function MapFocus({ park, userLocation }) {
  const map = useMap();

  useEffect(() => {
    if (park) {
      map.flyToBounds(park.bounds, { maxZoom: 16, padding: [40, 40], duration: 0.8 });
    }
  }, [map, park]);

  useEffect(() => {
    if (userLocation && !park) map.flyTo([userLocation.lat, userLocation.lon], 13, { duration: 0.8 });
    // Only react to new locations.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, userLocation]);

  return null;
}

// Tells the app which area the map is showing, once at the start and after every pan or zoom.
function MapViewWatcher({ onChange }) {
  const map = useMapEvents({ moveend: () => onChange(viewOf(map)) });
  useEffect(() => onChange(viewOf(map)), [map, onChange]);
  return null;
}

function viewOf(map) {
  const b = map.getBounds();
  return { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() };
}

// Draws every park except the selected one as a clustered marker. The markers are
// added in one bulk call, which lets the cluster plugin spread the work out instead
// of recalculating after each of the 300+ markers.
function ParkMarkers({ parks, selectedSlug, hoveredSlug, onSelect }) {
  const map = useMap();
  const groupRef = useRef(null);
  // Each park's marker by slug, so the list can highlight one on hover.
  const markersRef = useRef(new Map());

  // Clicks always call the latest onSelect without rebuilding every marker.
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });

  // Create the cluster layer once.
  useEffect(() => {
    const group = L.markerClusterGroup({
      chunkedLoading: true,
      maxClusterRadius: 60,
      showCoverageOnHover: false,
      iconCreateFunction: clusterIcon,
    });
    map.addLayer(group);
    groupRef.current = group;
    return () => map.removeLayer(group);
  }, [map]);

  // Replace the markers whenever the matching parks change.
  useEffect(() => {
    const group = groupRef.current;
    const markers = new Map();
    for (const p of parks) {
      if (p.slug === selectedSlug) continue;
      const marker = L.marker([p.lat, p.lon], {
        icon: markerIcon(p.color),
        keyboard: false,
        // The browser's built-in hover label; much lighter than a tooltip per park.
        title: p.name,
      }).on('click', () => onSelectRef.current(p.slug));
      markers.set(p.slug, { marker, color: p.color });
    }
    group.clearLayers();
    group.addLayers([...markers.values()].map((m) => m.marker));
    markersRef.current = markers;
  }, [parks, selectedSlug]);

  // Highlight the park being hovered in the list. If its pin is grouped into a
  // cluster, light up the cluster instead. Undo it when the hover moves on.
  useEffect(() => {
    const group = groupRef.current;
    const entry = markersRef.current.get(hoveredSlug);
    if (!group || !entry) return undefined;
    const { marker, color } = entry;
    const shown = group.getVisibleParent(marker); // the pin, its cluster, or null if off-screen
    if (!shown) return undefined;
    if (shown === marker) {
      marker.setIcon(markerIcon(color, 'hover')).setZIndexOffset(500);
      return () => marker.setIcon(markerIcon(color)).setZIndexOffset(0);
    }
    const el = shown.getElement();
    el?.classList.add('is-hovered');
    return () => el?.classList.remove('is-hovered');
  }, [hoveredSlug, parks, selectedSlug]);

  return null;
}

function ParkMap({ parks, selectedSlug, hoveredSlug, onSelect, onViewChange, userLocation }) {
  const selected = parks.find((p) => p.slug === selectedSlug) || null;

  return (
    <div className="park-map" role="region" aria-label="Map of matching parks">
      <MapContainer center={RICHMOND} zoom={11} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
          maxZoom={19}
          attribution='Tiles &copy; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        {selected?.outline && (
          <Polygon
            key={`outline-${selected.slug}`}
            positions={selected.outline}
            interactive={false}
            pathOptions={{ color: selected.color, weight: 3, fillColor: selected.color, fillOpacity: 0.12 }}
          />
        )}
        {/* The selected park is drawn separately, outside the clusters, so it's never hidden inside one. */}
        <ParkMarkers parks={parks} selectedSlug={selectedSlug} hoveredSlug={hoveredSlug} onSelect={onSelect} />
        {selected && (
          <Marker
            key={`selected-${selected.slug}`}
            position={[selected.lat, selected.lon]}
            icon={markerIcon(selected.color, 'active')}
            zIndexOffset={1000}
            keyboard={false}
          >
            <Tooltip direction="top" offset={[0, -14]}>{selected.name}</Tooltip>
          </Marker>
        )}
        {userLocation && (
          <CircleMarker
            center={[userLocation.lat, userLocation.lon]}
            radius={8}
            pathOptions={{ color: '#fff', weight: 3, fillColor: '#1E2A22', fillOpacity: 1 }}
          >
            <Tooltip>You are here</Tooltip>
          </CircleMarker>
        )}
        <MapFocus park={selected} userLocation={userLocation} />
        {onViewChange && <MapViewWatcher onChange={onViewChange} />}
      </MapContainer>
    </div>
  );
}

export default ParkMap;
