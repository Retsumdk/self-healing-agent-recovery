import type { HealthStatus, VitalsSample } from "./types.js";
import { mean } from "./math.js";

export interface ScoreWeights {
  reliability: number;
  performance: number;
  resources: number;
}

export const DEFAULT_WEIGHTS: ScoreWeights = {
  reliability: 0.4,
  performance: 0.3,
  resources: 0.3,
};

export interface ComponentScore {
  label: string;
  value: number;
}

export interface HealthScore {
  overall: number;
  components: ComponentScore[];
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Score one vitals sample on a 0..100 scale.
 * - reliability: error rate 0.25+ collapses to 0
 * - performance: latency 5000ms+ collapses to 0
 * - resources: utilization headroom (0-60% is free, collapses to 0 at 100%)
 */
export function scoreVitals(
  sample: VitalsSample,
  weights: ScoreWeights = DEFAULT_WEIGHTS,
): HealthScore {
  const reliability = clamp(1 - sample.errorRate / 0.25, 0, 1) * 100;
  const performance = clamp(1 - Math.max(0, sample.latencyMs - 200) / 4800, 0, 1) * 100;
  const util = Math.max(sample.cpuPct, sample.memPct);
  const resources = clamp(1 - Math.max(0, util - 60) / 40, 0, 1) * 100;
  const overall =
    reliability * weights.reliability +
    performance * weights.performance +
    resources * weights.resources;
  return {
    overall: round1(overall),
    components: [
      { label: "reliability", value: round1(reliability) },
      { label: "performance", value: round1(performance) },
      { label: "resources", value: round1(resources) },
    ],
  };
}

export function statusForScore(score: number): HealthStatus {
  return score >= 70 ? "healthy" : score >= 40 ? "degraded" : "failing";
}

/** Mean score across a window of samples (empty window is perfect health). */
export function meanScore(samples: readonly VitalsSample[]): number {
  if (samples.length === 0) return 100;
  return round1(mean(samples.map((s) => scoreVitals(s).overall)));
}
