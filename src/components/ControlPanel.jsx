/* eslint-disable react/prop-types */
import { useEffect, useState } from "react";
import { searchAddress } from "../services/geocoding";
import { formatDistance, formatDuration } from "../services/osrm";

const AccordionSection = ({ title, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="panel-section">
      <button
        type="button"
        className="accordion-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span>{open ? "▾" : "▸"} {title}</span>
      </button>
      {open && <div className="accordion-body">{children}</div>}
    </section>
  );
};

const ConvergenceChart = ({ history }) => {
  if (!history || history.length < 2) return null;

  const width = 300;
  const height = 72;
  const pad = 6;
  const scores = history.map((h) => h.score);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);
  const span = maxScore - minScore || 1;

  const points = history
    .map((h, i) => {
      const x =
        pad + (i / Math.max(1, history.length - 1)) * (width - pad * 2);
      const y =
        height - pad - ((h.score - minScore) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="convergence-chart">
      <div className="chart-header">
        <span>convergence</span>
        <small>
          {Math.round(scores[0])} → {Math.round(scores[scores.length - 1])}
        </small>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg">
        <defs>
          <linearGradient id="tsp-chart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#dc1f3a" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#dc1f3a" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="#1f1f1f" strokeWidth="1" />
        <polyline
          fill="none"
          stroke="#dc1f3a"
          strokeWidth="2"
          points={points}
        />
      </svg>
    </div>
  );
};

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
  stepDelayMs,
  onDelayChange,
  isPaused,
  scoreHistory,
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
  onPause,
  onResume,
  onStepOnce,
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
      <svg width="0" height="0" className="ink-defs" aria-hidden="true">
        <filter id="ink-stamp" x="-10%" y="-20%" width="120%" height="140%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.05 0.08"
            numOctaves="2"
            seed="7"
            result="n"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="2.2"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      <header className="panel-header">
        <div className="wordmark-row">
          <h1 className="wordmark">TSP</h1>
          <span className="ink-stamp-badge">osm + osrm</span>
        </div>
        <p className="subtitle">optimiseur de tournée routière · algo génétique</p>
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
            Démo 20 villes
          </button>
          <button type="button" onClick={onClear} disabled={isRunning || waypoints.length === 0}>
            Vider
          </button>
        </div>
      </section>

      <AccordionSection title="paramètres de route" defaultOpen={false}>
        <div className="field-row">
          <span>métrique</span>
          <div className="bs-tabs" role="tablist" aria-label="Métrique">
            <button
              type="button"
              role="tab"
              aria-selected={metric === "duration"}
              className={metric === "duration" ? "is-active" : ""}
              onClick={() => setMetric("duration")}
              disabled={isRunning}
            >
              durée
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={metric === "distance"}
              className={metric === "distance" ? "is-active" : ""}
              onClick={() => setMetric("distance")}
              disabled={isRunning}
            >
              distance
            </button>
          </div>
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
      </AccordionSection>

      <AccordionSection title="algorithme génétique" defaultOpen={false}>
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

        <div className="field-row">
          <label htmlFor="delay-range">
            Vitesse démo : {stepDelayMs === 0 ? "Max (0 ms)" : `${stepDelayMs} ms / gén.`}
          </label>
          <input
            id="delay-range"
            type="range"
            min="0"
            max="300"
            step="10"
            value={stepDelayMs}
            onChange={(e) => onDelayChange(Number(e.target.value))}
          />
        </div>
      </AccordionSection>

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

        {status === "optimizing" && (
          <div className="btn-row">
            {!isPaused ? (
              <button type="button" onClick={onPause}>
                Pause
              </button>
            ) : (
              <button type="button" className="btn-primary" onClick={onResume}>
                Reprendre
              </button>
            )}
            <button type="button" onClick={onStepOnce} disabled={!isPaused}>
              +1 gén.
            </button>
          </div>
        )}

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
            <ConvergenceChart history={scoreHistory} />
          </div>
        )}
      </section>

      <AccordionSection title={`étapes (${orderedWaypoints.length})`} defaultOpen={true}>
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
      </AccordionSection>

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
