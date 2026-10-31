import { describe, test, expect } from "bun:test";
import { scoreVitals, statusForScore, meanScore, DEFAULT_WEIGHTS } from "../src/scorer.js";
import type { VitalsSample } from "../src/types.js";

const sample = (over: Partial<VitalsSample> = {}): VitalsSample => ({
  t: 0,
  errorRate: 0,
  latencyMs: 100,
  cpuPct: 20,
  memPct: 30,
  ...over,
});

describe("scoreVitals", () => {
  test("perfect vitals score 100 and healthy", () => {
    const r = scoreVitals(sample());
    expect(r.overall).toBe(100);
    expect(statusForScore(r.overall)).toBe("healthy");
  });

  test("error rate 0.25 collapses reliability to 0", () => {
    const r = scoreVitals(sample({ errorRate: 0.25 }));
    const reliability = r.components.find((c) => c.label === "reliability")!;
    expect(reliability.value).toBe(0);
    // 0.4*0 + 0.3*100 + 0.3*100 = 60, but reliability=0 caps it at degraded
    expect(statusForScore(r.overall)).toBe("degraded");
  });

  test("latency 5000ms collapses performance to 0", () => {
    const r = scoreVitals(sample({ latencyMs: 5000 }));
    const perf = r.components.find((c) => c.label === "performance")!;
    expect(perf.value).toBe(0);
  });

  test("resource score tracks the worse of cpu/mem", () => {
    const r = scoreVitals(sample({ cpuPct: 10, memPct: 90 }));
    const resources = r.components.find((c) => c.label === "resources")!;
    // util 90 sits 30 points past the 60% comfort floor: 1 - 30/40 = 25
    expect(resources.value).toBe(25);
  });

  test("failing threshold at score < 40", () => {
    // errorRate 1.0 -> reliability 0; latency 5000 -> perf 0; cpu 100 -> resources 0
    const r = scoreVitals(sample({ errorRate: 1, latencyMs: 5000, cpuPct: 100, memPct: 100 }));
    expect(r.overall).toBe(0);
    expect(statusForScore(r.overall)).toBe("failing");
  });

  test("custom weights change the blend", () => {
    const weights = { reliability: 1, performance: 0, resources: 0 };
    const r = scoreVitals(sample({ errorRate: 0.125 }), weights);
    // reliability = 1 - 0.125/0.25 = 0.5 -> 50
    expect(r.overall).toBe(50);
  });

  test("DEFAULT_WEIGHTS sum to 1", () => {
    const sum = DEFAULT_WEIGHTS.reliability + DEFAULT_WEIGHTS.performance + DEFAULT_WEIGHTS.resources;
    expect(sum).toBeCloseTo(1);
  });
});

describe("meanScore", () => {
  test("empty window is perfect health", () => {
    expect(meanScore([])).toBe(100);
  });

  test("averages component overalls", () => {
    expect(meanScore([sample(), sample({ errorRate: 0.25 })])).toBeCloseTo((100 + 60) / 2, 1);
  });
});
