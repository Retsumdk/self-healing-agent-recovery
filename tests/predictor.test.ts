import { describe, test, expect } from "bun:test";
import { predictBreaches, DEFAULT_TARGETS } from "../src/predictor.js";
import { fitTrend } from "../src/trend.js";
import type { VitalsSample } from "../src/types.js";

const series = (latencies: number[]): VitalsSample[] =>
  latencies.map((latencyMs, i) => ({
    t: i * 10_000,
    errorRate: 0.01,
    latencyMs,
    cpuPct: 20,
    memPct: 30,
  }));

describe("fitTrend", () => {
  test("perfect line has r2 = 1 and exact slope", () => {
    const fit = fitTrend([0, 10_000, 20_000, 30_000].map((t, i) => ({ t, value: 100 * i })));
    expect(fit.slope).toBeCloseTo(100 / 10_000);
    expect(fit.r2).toBeCloseTo(1);
  });

  test("flat series has zero slope", () => {
    const fit = fitTrend([0, 1000, 2000].map((t) => ({ t, value: 5 })));
    expect(fit.slope).toBe(0);
  });
});

describe("predictBreaches", () => {
  test("projects a latency breach inside the horizon", () => {
    // 100 -> 4600 linearly over 4 steps of 10s: slope = 1500/10000 per ms.
    const samples = series([100, 1600, 3100, 4600]);
    const preds = predictBreaches("a", samples, samples[3]!.t, 60_000);
    const latency = preds.find((p) => p.metric === "latencyMs")!;
    expect(latency).toBeDefined();
    expect(latency.threshold).toBe(5000);
    const dt = latency.breachAt - samples[3]!.t;
    expect(dt).toBeGreaterThan(0);
    expect(dt).toBeCloseTo((5000 - 4600) / (1500 / 10_000), -2);
    expect(latency.confidence).toBeGreaterThan(0.5);
  });

  test("declining metrics produce no predictions", () => {
    const samples = series([4600, 3100, 1600, 100]);
    expect(predictBreaches("a", samples, 40_000, 60_000)).toEqual([]);
  });

  test("breaches beyond the horizon are dropped", () => {
    const samples = series([100, 1100, 2100, 3100]); // slow climb
    expect(predictBreaches("a", samples, 30_000, 1_000)).toEqual([]);
  });

  test("too few samples are not trusted", () => {
    expect(predictBreaches("a", series([100, 4000]), 10_000, 60_000)).toEqual([]);
  });

  test("noisy series below the r2 floor are not trusted", () => {
    const samples = series([100, 4000, 100, 4000, 100]);
    expect(predictBreaches("a", samples, 40_000, 60_000)).toEqual([]);
  });

  test("default targets cover all tracked metrics", () => {
    expect(DEFAULT_TARGETS.map((t) => t.metric).sort()).toEqual(["cpuPct", "errorRate", "latencyMs", "memPct"]);
  });
});
