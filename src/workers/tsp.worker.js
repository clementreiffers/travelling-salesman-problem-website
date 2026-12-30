import { createPop } from "genetic-travelling-salesman-problem/App/Genetics/population";
import nextGeneration from "genetic-travelling-salesman-problem/App/Genetics/next-gen";

let cancelled = false;

self.onmessage = (event) => {
  const { type, payload } = event.data;

  if (type === "stop") {
    cancelled = true;
    return;
  }

  if (type === "start") {
    cancelled = false;
    const { map, parameters } = payload;
    const { maxIterations = 100 } = parameters;
    let population = createPop(parameters);
    const batchSize = 5;
    let generation = 0;

    const step = () => {
      if (cancelled) {
        self.postMessage({ type: "stopped", generation });
        return;
      }

      const end = Math.min(generation + batchSize, maxIterations);
      while (generation < end) {
        population = nextGeneration(map, parameters, population);
        generation += 1;
      }

      const best = population[0];
      const done = generation >= maxIterations;

      self.postMessage({
        type: done ? "done" : "progress",
        generation,
        bestPath: best?.path || [],
        bestScore: best?.score ?? 0,
      });

      if (!done) {
        setTimeout(step, 0);
      }
    };

    step();
  }
};
