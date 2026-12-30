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

const generateRandomFranceCities = (count = 50) =>
  Array.from({ length: count }, (_, idx) => ({
    name: `Ville ${idx + 1}`,
    lat: Number((42.5 + Math.random() * 8.0).toFixed(4)),
    lng: Number((-4.2 + Math.random() * 11.4).toFixed(4)),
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
    generateRandomFranceCities(50).map(makeWaypoint)
  );
  const [metric, setMetric] = useState("duration");
  const [closedLoop, setClosedLoop] = useState(true);
  const [fixedStart, setFixedStart] = useState(true);
  const [budgetEnabled, setBudgetEnabled] = useState(false);
  const [budgetValue, setBudgetValue] = useState(300);
  const [maxPopulation, setMaxPopulation] = useState(200);
  const [maxIterations, setMaxIterations] = useState(150);
  const [elitismCount, setElitismCount] = useState(5);
  const [stepDelayMs, setStepDelayMs] = useState(60);
  const [isPaused, setIsPaused] = useState(false);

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
    setWaypoints(generateRandomFranceCities(50).map(makeWaypoint));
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
      <main className="map-wrapper">
        <MapView
          waypoints={waypoints}
          bestPath={bestPath}
          closedLoop={closedLoop}
          routeGeoJson={routeInfo?.geometry || null}
          onAddWaypoint={handleAddWaypoint}
          onMoveWaypoint={handleMoveWaypoint}
          onRemoveWaypoint={handleRemoveWaypoint}
        />
      </main>
    </div>
  );
};

export default App;
