const OSRM_BASE_URL =
  import.meta.env.VITE_OSRM_BASE_URL || "https://router.project-osrm.org";

const toCoordPair = ({ lng, lat }) => `${lng},${lat}`;

export const fetchDistanceMatrix = async (
  waypoints,
  { metric = "duration", signal } = {}
) => {
  if (waypoints.length < 2) {
    return [];
  }
  const coords = waypoints.map(toCoordPair).join(";");
  const url = `${OSRM_BASE_URL}/table/v1/driving/${coords}?annotations=${metric}`;
  const res = await fetch(url, { signal });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message || data?.code || `OSRM table error (${res.status})`);
  }
  if (data.code !== "Ok") {
    throw new Error(data.message || "OSRM table failed");
  }
  const raw = metric === "distance" ? data.distances : data.durations;
  return raw.map((row) => row.map((v) => (v === null ? Infinity : v)));
};

export const fetchRouteGeometry = async (
  orderedWaypoints,
  { closedLoop = false, signal } = {}
) => {
  if (orderedWaypoints.length < 2) {
    return null;
  }
  const points = closedLoop
    ? [...orderedWaypoints, orderedWaypoints[0]]
    : orderedWaypoints;
  const coords = points.map(toCoordPair).join(";");
  const url = `${OSRM_BASE_URL}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`;
  const res = await fetch(url, { signal });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 400 && points.length > 2) {
      return fetchRouteLegByLeg(points, { signal });
    }
    throw new Error(data?.message || data?.code || `OSRM route error (${res.status})`);
  }
  if (data.code !== "Ok" || !data.routes?.length) {
    throw new Error(data.message || "OSRM route failed");
  }
  const route = data.routes[0];
  const steps = route.legs.flatMap((leg, legIndex) =>
    leg.steps.map((step) => ({
      legIndex,
      instruction:
        step.maneuver?.instruction ||
        `${step.maneuver?.type || "continue"} ${step.name || ""}`.trim(),
      name: step.name || "",
      distance: step.distance,
      duration: step.duration,
      type: step.maneuver?.type || "",
      modifier: step.maneuver?.modifier || "",
    }))
  );

  return {
    geometry: route.geometry,
    distance: route.distance,
    duration: route.duration,
    steps,
  };
};

const fetchRouteLegByLeg = async (points, { signal } = {}) => {
  const coordinates = [];
  let distance = 0;
  let duration = 0;
  const steps = [];

  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const coords = `${toCoordPair(from)};${toCoordPair(to)}`;
    const url = `${OSRM_BASE_URL}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`;
    const res = await fetch(url, { signal });
    const data = await res.json().catch(() => null);

    if (res.ok && data?.code === "Ok" && data.routes?.length) {
      const route = data.routes[0];
      coordinates.push(...route.geometry.coordinates);
      distance += route.distance;
      duration += route.duration;
      for (const leg of route.legs) {
        for (const step of leg.steps) {
          steps.push({
            legIndex: i,
            instruction:
              step.maneuver?.instruction ||
              `${step.maneuver?.type || "continue"} ${step.name || ""}`.trim(),
            name: step.name || "",
            distance: step.distance,
            duration: step.duration,
            type: step.maneuver?.type || "",
            modifier: step.maneuver?.modifier || "",
          });
        }
      }
    } else {
      coordinates.push([from.lng, from.lat], [to.lng, to.lat]);
    }
  }

  return {
    geometry: {
      type: "LineString",
      coordinates,
    },
    distance,
    duration,
    steps,
  };
};

export const formatDuration = (seconds) => {
  if (!Number.isFinite(seconds)) return "—";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m.toString().padStart(2, "0")}`;
};

export const formatDistance = (meters) => {
  if (!Number.isFinite(meters)) return "—";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
};

export const buildGpx = (orderedWaypoints, routeGeometry) => {
  const wpts = orderedWaypoints
    .map(
      (w, idx) =>
        `  <wpt lat="${w.lat}" lon="${w.lng}"><name>${idx + 1}. ${w.name}</name></wpt>`
    )
    .join("\n");
  const trkpts = (routeGeometry?.coordinates || [])
    .map(([lng, lat]) => `      <trkpt lat="${lat}" lon="${lng}"></trkpt>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TSP-OSM">
${wpts}
  <trk>
    <name>Optimized Route</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
};
