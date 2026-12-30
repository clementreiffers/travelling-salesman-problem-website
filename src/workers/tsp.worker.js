import { createPop } from "genetic-travelling-salesman-problem/App/Genetics/population";
import nextGeneration from "genetic-travelling-salesman-problem/App/Genetics/next-gen";

let cancelled = false;
let paused = false;
let stepDelayMs = 60;
let timerId = null;

let currentMap = null;
let currentParameters = null;
let currentPopulation = [];
let currentGeneration = 0;

const clearTimer = () => {
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
};

const runBatch = (singleStep = false) => {
  if (cancelled || !currentMap || !currentParameters) return;

  const { maxIterations = 100 } = currentParameters;
  const batchSize = singleStep || stepDelayMs > 0 ? 1 : 5;
  const end = Math.min(currentGeneration + batchSize, maxIterations);

  while (currentGeneration < end) {
    currentPopulation = nextGeneration(
      currentMap,
      currentParameters,
      currentPopulation
    );
    currentGeneration += 1;
  }

  const best = currentPopulation[0];
  const done = currentGeneration >= maxIterations;

  self.postMessage({
    type: done ? "done" : "progress",
    generation: currentGeneration,
    bestPath: best?.path || [],
    bestScore: best?.score ?? 0,
  });

  if (!done && !paused && !singleStep) {
    timerId = setTimeout(() => runBatch(false), stepDelayMs);
  }
};

self.onmessage = (event) => {
  const { type, payload } = event.data;

  if (type === "stop") {
    cancelled = true;
    paused = false;
    clearTimer();
    return;
  }

  if (type === "pause") {
    paused = true;
    clearTimer();
    return;
  }

  if (type === "resume") {
    if (paused && !cancelled) {
      paused = false;
      runBatch(false);
    }
    return;
  }

  if (type === "step") {
    if (!cancelled) {
      paused = true;
      clearTimer();
      runBatch(true);
    }
    return;
  }

  if (type === "setDelay") {
    stepDelayMs = Math.max(0, Number(payload?.stepDelayMs ?? 60));
    return;
  }

  if (type === "start") {
    cancelled = false;
    paused = false;
    clearTimer();
    currentMap = payload.map;
    currentParameters = payload.parameters;
    stepDelayMs = Math.max(0, Number(payload.stepDelayMs ?? 60));
    currentPopulation = createPop(currentParameters);
    currentGeneration = 0;

    runBatch(false);
  }
};
