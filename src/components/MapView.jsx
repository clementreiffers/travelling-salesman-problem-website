/* eslint-disable react/prop-types */
import { useEffect, useMemo } from "react";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";

const createNumberedIcon = (label, isStart) =>
  L.divIcon({
    className: "custom-marker-wrapper",
    html: `<div class="custom-marker ${isStart ? "is-start" : ""}">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });

const MapClickHandler = ({ onAddWaypoint }) => {
  useMapEvents({
    click(e) {
      onAddWaypoint({
        lat: e.latlng.lat,
        lng: e.latlng.lng,
      });
    },
  });
  return null;
};

const FitBoundsHelper = ({ waypoints, routeGeoJson, panelOpen }) => {
  const map = useMap();

  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 180);
    return () => clearTimeout(timer);
  }, [map, panelOpen]);

  useEffect(() => {
    if (routeGeoJson?.coordinates?.length) {
      const latLngs = routeGeoJson.coordinates.map(([lng, lat]) => [lat, lng]);
      map.fitBounds(latLngs, { padding: [40, 40] });
    } else if (waypoints.length >= 2) {
      const latLngs = waypoints.map((w) => [w.lat, w.lng]);
      map.fitBounds(latLngs, { padding: [40, 40] });
    }
  }, [map, routeGeoJson, waypoints]);

  return null;
};

const MapView = ({
  waypoints,
  bestPath,
  closedLoop,
  routeGeoJson,
  panelOpen,
  onTogglePanel,
  onAddWaypoint,
  onMoveWaypoint,
  onRemoveWaypoint,
}) => {
  const orderByIndex = useMemo(() => {
    const map = new Map();
    bestPath.forEach((wpIdx, orderIdx) => {
      map.set(wpIdx, orderIdx + 1);
    });
    return map;
  }, [bestPath]);

  const previewPositions = useMemo(() => {
    if (!bestPath.length || routeGeoJson) return [];
    const pts = bestPath
      .map((idx) => waypoints[idx])
      .filter(Boolean)
      .map((w) => [w.lat, w.lng]);
    if (closedLoop && pts.length > 1) {
      pts.push(pts[0]);
    }
    return pts;
  }, [bestPath, waypoints, closedLoop, routeGeoJson]);

  const routePositions = useMemo(() => {
    if (!routeGeoJson?.coordinates?.length) return [];
    return routeGeoJson.coordinates.map(([lng, lat]) => [lat, lng]);
  }, [routeGeoJson]);

  return (
    <div className="map-inner">
      <button
        type="button"
        className="panel-toggle-btn"
        onClick={onTogglePanel}
        title={panelOpen ? "Masquer le panneau" : "Afficher le panneau"}
      >
        {panelOpen ? "← masquer" : "→ panneau"}
      </button>
      <MapContainer
        center={[46.603354, 1.888334]}
        zoom={6}
        className="map-container"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapClickHandler onAddWaypoint={onAddWaypoint} />
        <FitBoundsHelper
          waypoints={waypoints}
          routeGeoJson={routeGeoJson}
          panelOpen={panelOpen}
        />

      {waypoints.map((wp, idx) => {
        const order = orderByIndex.get(idx);
        const label = order ?? idx + 1;
        const isStart = order ? order === 1 : idx === 0;
        return (
          <Marker
            key={wp.id}
            position={[wp.lat, wp.lng]}
            icon={createNumberedIcon(label, isStart)}
            draggable
            eventHandlers={{
              dragend(e) {
                const { lat, lng } = e.target.getLatLng();
                onMoveWaypoint(wp.id, { lat, lng });
              },
            }}
          >
            <Popup>
              <div className="popup-content">
                <strong>
                  {label}. {wp.name}
                </strong>
                <div>Valeur : {wp.value}</div>
                <button
                  type="button"
                  className="btn-danger-sm"
                  onClick={() => onRemoveWaypoint(wp.id)}
                >
                  Supprimer
                </button>
              </div>
            </Popup>
          </Marker>
        );
      })}

      {previewPositions.length > 1 && (
        <>
          <Polyline
            positions={previewPositions}
            pathOptions={{
              color: "#e3e1dd",
              weight: 2,
              opacity: 0.2,
            }}
          />
          <Polyline
            positions={previewPositions}
            pathOptions={{
              color: "#f2f2f2",
              weight: 3,
              opacity: 0.85,
              lineCap: "round",
              dashArray: "24 96",
              className: "flow-preview",
            }}
          />
        </>
      )}

      {routePositions.length > 1 && (
        <>
          <Polyline
            positions={routePositions}
            pathOptions={{
              color: "#dc1f3a",
              weight: 5,
              opacity: 0.28,
            }}
          />
          <Polyline
            positions={routePositions}
            pathOptions={{
              color: "#f4475f",
              weight: 4,
              opacity: 0.95,
              lineCap: "round",
              dashArray: "44 116",
              className: "flow-route",
            }}
          />
        </>
      )}
      </MapContainer>
    </div>
  );
};

export default MapView;
