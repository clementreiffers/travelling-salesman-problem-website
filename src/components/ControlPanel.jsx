/* eslint-disable react/prop-types */
import { useEffect, useState } from "react";
import { searchAddress } from "../services/geocoding";
import { formatDistance, formatDuration } from "../services/osrm";

const ControlPanel = ({
  waypoints,
  orderedWaypoints,
  metric,
  setMetric,
  closedLoop,
  setClosedLoop,
  fixedStart,
  setFixedStart,
  budgetEnabled,
  setBudgetEnabled,
  budgetValue,
  setBudgetValue,
  maxIterations,
  setMaxIterations,
  maxPopulation,
  setMaxPopulation,
  elitismCount,
  setElitismCount,
  status,
  generation,
  bestScore,
  routeInfo,
  steps,
  error,
  onAddWaypoint,
  onUpdateWaypointValue,
  onRemoveWaypoint,
  onLoadPreset,
  onClear,
  onLocateMe,
  onOptimize,
  onStop,
  onExportGpx,
}) => {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const items = await searchAddress(query, { signal: controller.signal });
        setResults(items);
      } catch (err) {
        if (err.name !== "AbortError") {
          setResults([]);
        }
      } finally {
        setSearching(false);
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const isRunning = status === "fetching-matrix" || status === "optimizing" || status === "fetching-route";

  return (
    <aside className="control-panel">
      <header className="panel-header">
        <h1>TSP + OpenStreetMap</h1>
        <p className="subtitle">Optimiseur de tournée routière (OSRM + algo génétique)</p>
      </header>

      <section className="panel-section">
        <div className="search-box">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une adresse ou ville..."
          />
          {searching && <span className="hint">Recherche...</span>}
          {results.length > 0 && (
            <ul className="search-results">
              {results.map((item, idx) => (
                <li key={`${item.lat}-${item.lng}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onAddWaypoint(item);
                      setQuery("");
                      setResults([]);
                    }}
                  >
                    {item.fullName}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="btn-row">
          <button type="button" onClick={onLocateMe} disabled={isRunning}>
            Ma position
          </button>
          <button type="button" onClick={onLoadPreset} disabled={isRunning}>
            Démo France
          </button>
          <button type="button" onClick={onClear} disabled={isRunning || waypoints.length === 0}>
            Vider
          </button>
        </div>
      </section>

      <section className="panel-section">
        <h2>Paramètres</h2>
        <div className="field-row">
          <label htmlFor="metric-select">Métrique</label>
          <select
            id="metric-select"
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
            disabled={isRunning}
          >
            <option value="duration">Durée (trajet le plus rapide)</option>
            <option value="distance">Distance (trajet le plus court)</option>
          </select>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={closedLoop}
            onChange={(e) => setClosedLoop(e.target.checked)}
            disabled={isRunning}
          />
          Boucle fermée (retour au départ)
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={fixedStart}
            onChange={(e) => setFixedStart(e.target.checked)}
            disabled={isRunning}
          />
          Départ fixe (étape #1 verrouillée)
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={budgetEnabled}
            onChange={(e) => setBudgetEnabled(e.target.checked)}
            disabled={isRunning}
          />
          Mode budget max (Orienteering)
        </label>

        {budgetEnabled && (
          <div className="field-row">
            <label htmlFor="budget-input">
              Budget ({metric === "duration" ? "minutes" : "km"})
            </label>
            <input
              id="budget-input"
              type="number"
              min="1"
              value={budgetValue}
              onChange={(e) => setBudgetValue(Math.max(1, Number(e.target.value)))}
              disabled={isRunning}
            />
          </div>
        )}

        <div className="grid-3">
          <label>
            Pop.
            <input
              type="number"
              min="10"
              max="2000"
              value={maxPopulation}
              onChange={(e) => setMaxPopulation(Math.max(10, Number(e.target.value)))}
              disabled={isRunning}
            />
          </label>
          <label>
            Gén.
            <input
              type="number"
              min="10"
              max="2000"
              value={maxIterations}
              onChange={(e) => setMaxIterations(Math.max(10, Number(e.target.value)))}
              disabled={isRunning}
            />
          </label>
          <label>
            Élitisme
            <input
              type="number"
              min="0"
              max="50"
              value={elitismCount}
              onChange={(e) => setElitismCount(Math.max(0, Number(e.target.value)))}
              disabled={isRunning}
            />
          </label>
        </div>
      </section>

      <section className="panel-section">
        <div className="btn-row">
          {!isRunning ? (
            <button
              type="button"
              className="btn-primary"
              onClick={onOptimize}
              disabled={waypoints.length < 2}
            >
              Optimiser ({waypoints.length} étapes)
            </button>
          ) : (
            <button type="button" className="btn-danger" onClick={onStop}>
              Stop
            </button>
          )}
          <button
            type="button"
            onClick={onExportGpx}
            disabled={!routeInfo?.geometry}
          >
            Export GPX
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {status !== "idle" && (
          <div className="status-box">
            <div>
              Statut : <strong>{status}</strong> | Gén. {generation}/{maxIterations}
            </div>
            {bestScore !== null && (
              <div>
                Score algo :{" "}
                <strong>
                  {budgetEnabled
                    ? `${Math.round(bestScore)} pts`
                    : metric === "duration"
                      ? formatDuration(bestScore)
                      : formatDistance(bestScore)}
                </strong>
              </div>
            )}
            {routeInfo && (
              <div>
                Route OSRM :{" "}
                <strong>
                  {formatDuration(routeInfo.duration)} · {formatDistance(routeInfo.distance)}
                </strong>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="panel-section">
        <h2>Étapes ({orderedWaypoints.length})</h2>
        <p className="hint">Cliquez sur la carte pour ajouter une étape ou glissez un marqueur.</p>
        <ul className="waypoint-list">
          {orderedWaypoints.map((wp, idx) => (
            <li key={wp.id} className="waypoint-item">
              <span className="wp-badge">{idx + 1}</span>
              <span className="wp-name" title={wp.name}>
                {wp.name}
              </span>
              {budgetEnabled && (
                <input
                  type="number"
                  className="wp-value"
                  min="1"
                  value={wp.value}
                  title="Valeur de l'étape"
                  onChange={(e) =>
                    onUpdateWaypointValue(wp.id, Math.max(1, Number(e.target.value)))
                  }
                  disabled={isRunning}
                />
              )}
              <button
                type="button"
                className="btn-icon"
                onClick={() => onRemoveWaypoint(wp.id)}
                disabled={isRunning}
                title="Supprimer"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      </section>

      {steps.length > 0 && (
        <section className="panel-section">
          <button
            type="button"
            className="btn-link"
            onClick={() => setShowSteps((v) => !v)}
          >
            {showSteps ? "Masquer" : "Afficher"} les instructions ({steps.length})
          </button>
          {showSteps && (
            <ol className="steps-list">
              {steps.map((s, idx) => (
                <li key={`${idx}-${s.instruction}`}>
                  <span>{s.instruction}</span>
                  <small>{formatDistance(s.distance)}</small>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </aside>
  );
};

export default ControlPanel;
