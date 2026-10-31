import type { Prediction, TrackedMetric, VitalsSample } from "./types.js";
import { fitTrend } from "./trend.js";

export interface MetricTarget {
  metric: TrackedMetric;
  /** Value that constitutes failure. */
  breachAt: number;
}

export const DEFAULT_TARGETS: readonly MetricTarget[] = [
  { metric: "latencyMs", breachAt: 5000 },
  { metric: "cpuPct", breachAt: 100 },
  { metric: "memPct", breachAt: 100 },
  { metric: "errorRate", breachAt: 1 },
];

export interface PredictionConfig {
  /** Only report breaches within this many ms of `now`. */
  horizonMs: number;
  /** Min samples before any trend is trusted. */
  minSamples: number;
  /** Min R2 before a trend is trusted. */
  minR2: number;
}

export const DEFAULT_PREDICTION_CONFIG: PredictionConfig = {
  horizonMs: 300_000,
  minSamples: 4,
  minR2: 0.5,
};

/**
 * Project each tracked metric forward from the vitals window and report
 * breaches of its failure threshold that fall inside the horizon.
 * Pure function of (samples, now): deterministic and side-effect free.
 */
export function predictBreaches(
  agentId: string,
  samples: readonly VitalsSample[],
  now: number,
  horizonMs: number = DEFAULT_PREDICTION_CONFIG.horizonMs,
  targets: readonly MetricTarget[] = DEFAULT_TARGETS,
): Prediction[] {
  if (samples.length < DEFAULT_PREDICTION_CONFIG.minSamples) return [];
  const predictions: Prediction[] = [];
  for (const target of targets) {
    const points = samples.map((s) => ({ t: s.t, value: s[target.metric] }));
    const fit = fitTrend(points);
    if (fit.slope <= 0 || fit.r2 < DEFAULT_PREDICTION_CONFIG.minR2) continue;

    // Solve latest + slope * dt == breachAt for dt.
    const latest = points[points.length - 1]!.value;
    const dt = (target.breachAt - latest) / fit.slope;
    if (dt <= 0) continue; // already at/over threshold — detection's job
    const breachAt = now + dt;
    if (breachAt > now + horizonMs) continue;
    const adequacy = Math.min(1, samples.length / DEFAULT_PREDICTION_CONFIG.minSamples);
    predictions.push({
      agentId,
      metric: target.metric,
      threshold: target.breachAt,
      breachAt: Math.round(breachAt),
      confidence: Math.round(fit.r2 * adequacy * 100) / 100,
      evidence: `slope ${fit.slope.toExponential(2)}/ms, r2 ${fit.r2.toFixed(2)}, latest ${latest}`,
    });
  }
  return predictions.sort((a, b) => a.breachAt - b.breachAt);
}
