import "leaflet/dist/leaflet.css";
import "./App.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MapView from "./components/MapView";
import ControlPanel from "./components/ControlPanel";
import {
  buildGpx,
  fetchDistanceMatrix,
  fetchRouteGeometry,
} from "./services/osrm";

const FRENCH_CITIES = [
  { name: "Paris", lat: 48.8566, lng: 2.3522 },
  { name: "Lyon", lat: 45.764, lng: 4.8357 },
  { name: "Marseille", lat: 43.2965, lng: 5.3698 },
  { name: "Toulouse", lat: 43.6047, lng: 1.4442 },
  { name: "Nice", lat: 43.7102, lng: 7.262 },
  { name: "Nantes", lat: 47.2184, lng: -1.5536 },
  { name: "Montpellier", lat: 43.6108, lng: 3.8767 },
  { name: "Strasbourg", lat: 48.5734, lng: 7.7521 },
  { name: "Bordeaux", lat: 44.8378, lng: -0.5792 },
  { name: "Lille", lat: 50.6292, lng: 3.0573 },
  { name: "Rennes", lat: 48.1173, lng: -1.6778 },
  { name: "Reims", lat: 49.2583, lng: 4.0317 },
  { name: "Toulon", lat: 43.1242, lng: 5.928 },
  { name: "Saint-Étienne", lat: 45.4397, lng: 4.3872 },
  { name: "Le Havre", lat: 49.4944, lng: 0.1079 },
  { name: "Grenoble", lat: 45.1885, lng: 5.7245 },
  { name: "Dijon", lat: 47.322, lng: 5.0415 },
  { name: "Angers", lat: 47.4784, lng: -0.5632 },
  { name: "Nîmes", lat: 43.8367, lng: 4.3601 },
  { name: "Clermont-Ferrand", lat: 45.7772, lng: 3.087 },
  { name: "Aix-en-Provence", lat: 43.5297, lng: 5.4474 },
  { name: "Brest", lat: 48.3904, lng: -4.4861 },
  { name: "Limoges", lat: 45.8336, lng: 1.2611 },
  { name: "Tours", lat: 47.3941, lng: 0.6848 },
  { name: "Amiens", lat: 49.8941, lng: 2.2958 },
  { name: "Perpignan", lat: 42.6887, lng: 2.8948 },
  { name: "Metz", lat: 49.1193, lng: 6.1757 },
  { name: "Besançon", lat: 47.2378, lng: 6.0241 },
  { name: "Orléans", lat: 47.9029, lng: 1.9093 },
  { name: "Rouen", lat: 49.4432, lng: 1.0999 },
  { name: "Mulhouse", lat: 47.7508, lng: 7.3359 },
  { name: "Caen", lat: 49.1829, lng: -0.3707 },
  { name: "Nancy", lat: 48.6921, lng: 6.1844 },
  { name: "Avignon", lat: 43.9493, lng: 4.8055 },
  { name: "Poitiers", lat: 46.5802, lng: 0.3404 },
  { name: "Pau", lat: 43.2951, lng: -0.3708 },
  { name: "La Rochelle", lat: 46.1603, lng: -1.1511 },
  { name: "Calais", lat: 50.9513, lng: 1.8587 },
  { name: "Annecy", lat: 45.8992, lng: 6.1294 },
  { name: "Bayonne", lat: 43.4929, lng: -1.4748 },
];

const generateRandomFranceCities = (count = 20) =>
  [...FRENCH_CITIES]
    .sort(() => Math.random() - 0.5)
    .slice(0, count)
    .map((city) => ({
      ...city,
      value: Math.floor(20 + Math.random() * 80),
    }));

let nextId = 1;
const makeWaypoint = ({ name, lat, lng, value = 50 }) => ({
  id: `wp-${nextId++}`,
  name: name || `Étape ${nextId - 1}`,
  lat,
  lng,
  value,
});

const App = () => {
  const [waypoints, setWaypoints] = useState(() =>
    generateRandomFranceCities(20).map(makeWaypoint)
  );
  const [metric, setMetric] = useState("duration");
  const [closedLoop, setClosedLoop] = useState(true);
  const [fixedStart, setFixedStart] = useState(true);
  const [budgetEnabled, setBudgetEnabled] = useState(false);
  const [budgetValue, setBudgetValue] = useState(300);
  const [maxPopulation, setMaxPopulation] = useState(400);
  const [maxIterations, setMaxIterations] = useState(500);
  const [elitismCount, setElitismCount] = useState(10);
  const [stepDelayMs, setStepDelayMs] = useState(20);
  const [isPaused, setIsPaused] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);

  const [status, setStatus] = useState("idle");
  const [generation, setGeneration] = useState(0);
  const [bestPath, setBestPath] = useState([]);
  const [bestScore, setBestScore] = useState(null);
  const [scoreHistory, setScoreHistory] = useState([]);
  const [routeInfo, setRouteInfo] = useState(null);
  const [error, setError] = useState(null);

  const workerRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      abortRef.current?.abort();
    };
  }, []);

  const resetResults = useCallback(() => {
    setBestPath([]);
    setBestScore(null);
    setScoreHistory([]);
    setRouteInfo(null);
    setGeneration(0);
    setIsPaused(false);
    setStatus("idle");
    setError(null);
  }, []);

  const handleAddWaypoint = useCallback(
    (wp) => {
      setWaypoints((prev) => [...prev, makeWaypoint(wp)]);
      resetResults();
    },
    [resetResults]
  );

  const handleMoveWaypoint = useCallback(
    (id, { lat, lng }) => {
      setWaypoints((prev) =>
        prev.map((w) => (w.id === id ? { ...w, lat, lng } : w))
      );
      resetResults();
    },
    [resetResults]
  );

  const handleUpdateWaypointValue = useCallback((id, value) => {
    setWaypoints((prev) =>
      prev.map((w) => (w.id === id ? { ...w, value } : w))
    );
  }, []);

  const handleRemoveWaypoint = useCallback(
    (id) => {
      setWaypoints((prev) => prev.filter((w) => w.id !== id));
      resetResults();
    },
    [resetResults]
  );

  const handleLoadPreset = useCallback(() => {
    setWaypoints(generateRandomFranceCities(20).map(makeWaypoint));
    resetResults();
  }, [resetResults]);

  const handleClear = useCallback(() => {
    setWaypoints([]);
    resetResults();
  }, [resetResults]);

  const handleLocateMe = useCallback(() => {
    if (!navigator.geolocation) {
      setError("Géolocalisation non supportée par ce navigateur.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const current = makeWaypoint({
          name: "Ma position",
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          value: 100,
        });
        setWaypoints((prev) => [current, ...prev]);
        resetResults();
      },
      (err) => {
        setError(`Géolocalisation impossible : ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [resetResults]);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    workerRef.current?.postMessage({ type: "stop" });
    workerRef.current?.terminate();
    workerRef.current = null;
    setIsPaused(false);
    setStatus("stopped");
  }, []);

  const handlePause = useCallback(() => {
    workerRef.current?.postMessage({ type: "pause" });
    setIsPaused(true);
  }, []);

  const handleResume = useCallback(() => {
    workerRef.current?.postMessage({ type: "resume" });
    setIsPaused(false);
  }, []);

  const handleStepOnce = useCallback(() => {
    workerRef.current?.postMessage({ type: "step" });
  }, []);

  const handleDelayChange = useCallback((delay) => {
    setStepDelayMs(delay);
    workerRef.current?.postMessage({
      type: "setDelay",
      payload: { stepDelayMs: delay },
    });
  }, []);

  const handleOptimize = useCallback(async () => {
    if (waypoints.length < 2) return;

    abortRef.current?.abort();
    workerRef.current?.terminate();

    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setRouteInfo(null);
    setBestPath([]);
    setBestScore(null);
    setScoreHistory([]);
    setGeneration(0);
    setIsPaused(false);
    setStatus("fetching-matrix");

    try {
      const distanceMatrix = await fetchDistanceMatrix(waypoints, {
        metric,
        signal: controller.signal,
      });

      const map = Object.fromEntries(
        waypoints.map((w, idx) => [idx, { x: w.lng, y: w.lat, value: w.value }])
      );

      const maxDistance = budgetEnabled
        ? metric === "duration"
          ? budgetValue * 60
          : budgetValue * 1000
        : undefined;

      const parameters = {
        maxCities: waypoints.length,
        maxPopulation,
        maxIterations,
        maxDistance,
        distanceMatrix,
        closedLoop,
        fixedStart,
        elitismCount,
      };

      setStatus("optimizing");

      const worker = new Worker(
        new URL("./workers/tsp.worker.js", import.meta.url),
        { type: "module" }
      );
      workerRef.current = worker;

      worker.onmessage = async (event) => {
        const { type, generation: gen, bestPath: path, bestScore: score } =
          event.data;

        if (type === "progress" || type === "done") {
          setGeneration(gen);
          setBestPath(path);
          setBestScore(score);
          setScoreHistory((prev) => [...prev, { generation: gen, score }]);
        }

        if (type === "done") {
          worker.terminate();
          workerRef.current = null;
          setStatus("fetching-route");

          try {
            const ordered = path.map((idx) => waypoints[idx]).filter(Boolean);
            const route = await fetchRouteGeometry(ordered, {
              closedLoop,
              signal: controller.signal,
            });
            setRouteInfo(route);
            setStatus("done");
          } catch (routeErr) {
            if (routeErr.name !== "AbortError") {
              setError(routeErr.message);
              setStatus("error");
            }
          }
        }
      };

      worker.onerror = (err) => {
        setError(err.message || "Erreur dans le Web Worker");
        setStatus("error");
        worker.terminate();
      };

      worker.postMessage({
        type: "start",
        payload: { map, parameters, stepDelayMs },
      });
    } catch (err) {
      if (err.name !== "AbortError") {
        setError(err.message);
        setStatus("error");
      }
    }
  }, [
    waypoints,
    metric,
    budgetEnabled,
    budgetValue,
    maxPopulation,
    maxIterations,
    closedLoop,
    fixedStart,
    elitismCount,
    stepDelayMs,
  ]);

  const orderedWaypoints = useMemo(() => {
    if (!bestPath.length) return waypoints;
    return bestPath.map((idx) => waypoints[idx]).filter(Boolean);
  }, [bestPath, waypoints]);

  const handleExportGpx = useCallback(() => {
    if (!routeInfo?.geometry) return;
    const gpx = buildGpx(orderedWaypoints, routeInfo.geometry);
    const blob = new Blob([gpx], { type: "application/gpx+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "route-optimisee.gpx";
    a.click();
    URL.revokeObjectURL(url);
  }, [orderedWaypoints, routeInfo]);

  return (
    <div className="app-layout">
      {panelOpen && (
        <ControlPanel
          waypoints={waypoints}
          orderedWaypoints={orderedWaypoints}
          metric={metric}
          setMetric={setMetric}
          closedLoop={closedLoop}
          setClosedLoop={setClosedLoop}
          fixedStart={fixedStart}
          setFixedStart={setFixedStart}
          budgetEnabled={budgetEnabled}
          setBudgetEnabled={setBudgetEnabled}
          budgetValue={budgetValue}
          setBudgetValue={setBudgetValue}
          maxIterations={maxIterations}
          setMaxIterations={setMaxIterations}
          maxPopulation={maxPopulation}
          setMaxPopulation={setMaxPopulation}
          elitismCount={elitismCount}
          setElitismCount={setElitismCount}
          stepDelayMs={stepDelayMs}
          onDelayChange={handleDelayChange}
          isPaused={isPaused}
          scoreHistory={scoreHistory}
          status={status}
          generation={generation}
          bestScore={bestScore}
          routeInfo={routeInfo}
          steps={routeInfo?.steps || []}
          error={error}
          onAddWaypoint={handleAddWaypoint}
          onUpdateWaypointValue={handleUpdateWaypointValue}
          onRemoveWaypoint={handleRemoveWaypoint}
          onLoadPreset={handleLoadPreset}
          onClear={handleClear}
          onLocateMe={handleLocateMe}
          onOptimize={handleOptimize}
          onPause={handlePause}
          onResume={handleResume}
          onStepOnce={handleStepOnce}
          onStop={handleStop}
          onExportGpx={handleExportGpx}
        />
      )}
      <main className="map-wrapper">
        <MapView
          waypoints={waypoints}
          bestPath={bestPath}
          closedLoop={closedLoop}
          routeGeoJson={routeInfo?.geometry || null}
          panelOpen={panelOpen}
          onTogglePanel={() => setPanelOpen((v) => !v)}
          onAddWaypoint={handleAddWaypoint}
          onMoveWaypoint={handleMoveWaypoint}
          onRemoveWaypoint={handleRemoveWaypoint}
        />
      </main>
    </div>
  );
};

export default App;
