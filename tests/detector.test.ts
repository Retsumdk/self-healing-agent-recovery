import { describe, test, expect } from "bun:test";
import { detectFaults, compareSeverity, primaryDetection, DEFAULT_DETECTOR_CONFIG } from "../src/detector.js";
import type { VitalsSample } from "../src/types.js";

const STEP = 10_000;
let t = 0;
const sample = (over: Partial<VitalsSample> = {}): VitalsSample => {
  const s: VitalsSample = { t, errorRate: 0.01, latencyMs: 100, cpuPct: 20, memPct: 30, ...over };
  t += STEP;
  return s;
};

describe("detectFaults", () => {
  test("quiet agent produces no detections", () => {
    const samples = [sample(), sample(), sample()];
    expect(detectFaults("a", samples, t)).toEqual([]);
  });

  test("heartbeat loss fires on silence beyond the budget", () => {
    const samples = [sample()];
    const now = samples[0]!.t + DEFAULT_DETECTOR_CONFIG.heartbeatLossMs + 1;
    const d = detectFaults("a", samples, now);
    expect(d).toHaveLength(1);
    expect(d[0]!.type).toBe("heartbeat_loss");
    expect(d[0]!.severity).toBe("critical");
    expect(d[0]!.confidence).toBe(1);
  });

  test("empty window reports heartbeat loss immediately", () => {
    const d = detectFaults("a", [], 1000);
    expect(d[0]!.type).toBe("heartbeat_loss");
    expect(d[0]!.evidence[0]).toContain("no vitals ever recorded");
  });

  test("error spike crosses the absolute floor", () => {
    const samples = [sample(), sample(), sample({ errorRate: 0.4 })];
    const d = detectFaults("a", samples, samples[2]!.t);
    const spike = d.find((x) => x.type === "error_rate_spike")!;
    expect(spike).toBeDefined();
    expect(spike.severity).toBe("high");
    expect(spike.evidence.join(" ")).toContain("0.40");
  });

  test("error spike fires on acceleration below the floor", () => {
    const samples = [
      sample({ errorRate: 0.01 }),
      sample({ errorRate: 0.01 }),
      sample({ errorRate: 0.25 }),
      sample({ errorRate: 0.25 }),
    ];
    const d = detectFaults("a", samples, samples[3]!.t);
    expect(d.some((x) => x.type === "error_rate_spike")).toBe(true);
  });

  test("latency degradation needs 2x baseline AND the floor", () => {
    // 3x baseline but below the 1200ms floor: no detection.
    const quiet = [sample({ latencyMs: 100 }), sample({ latencyMs: 100 }), sample({ latencyMs: 300 })];
    expect(detectFaults("a", quiet, quiet[2]!.t)).toEqual([]);
    // Above the floor: fires.
    const loud = [sample({ latencyMs: 500 }), sample({ latencyMs: 500 }), sample({ latencyMs: 2400 })];
    const d = detectFaults("a", loud, loud[2]!.t);
    expect(d.some((x) => x.type === "latency_degradation")).toBe(true);
  });

  test("resource exhaustion escalates to critical at 95%", () => {
    const hot = [sample(), sample({ cpuPct: 90 })];
    const d = detectFaults("a", hot, hot[1]!.t);
    expect(d[0]!.type).toBe("resource_exhaustion");
    expect(d[0]!.severity).toBe("high");

    const hotter = [sample(), sample({ memPct: 96 })];
    const d2 = detectFaults("a", hotter, hotter[1]!.t);
    expect(d2[0]!.severity).toBe("critical");
  });

  test("several faults can fire at once", () => {
    const samples = [sample(), sample({ errorRate: 0.5, latencyMs: 3000, cpuPct: 95 })];
    const d = detectFaults("a", samples, samples[1]!.t);
    expect(d.map((x) => x.type).sort()).toEqual(["error_rate_spike", "latency_degradation", "resource_exhaustion"]);
  });
});

describe("severity helpers", () => {
  test("compareSeverity orders low < medium < high < critical", () => {
    expect(compareSeverity("low", "critical")).toBeLessThan(0);
    expect(compareSeverity("critical", "low")).toBeGreaterThan(0);
    expect(compareSeverity("high", "high")).toBe(0);
  });

  test("primaryDetection picks highest severity then confidence", () => {
    const a = { agentId: "a", type: "latency_degradation" as const, severity: "medium" as const, confidence: 0.9, evidence: [], detectedAt: 0 };
    const b = { agentId: "a", type: "error_rate_spike" as const, severity: "high" as const, confidence: 0.2, evidence: [], detectedAt: 0 };
    expect(primaryDetection([a, b])!.type).toBe("error_rate_spike");
  });
});
