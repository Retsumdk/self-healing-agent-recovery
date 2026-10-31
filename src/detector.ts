import type { Detection, FaultType, Severity, VitalsSample } from "./types.js";
import { mean } from "./math.js";

export interface DetectorConfig {
  /** Max ms since the last sample before heartbeat_loss fires. */
  heartbeatLossMs: number;
  /** Min error rate that counts as a spike regardless of baseline. */
  errorSpikeFloor: number;
  /** Latency (ms) that counts as degraded regardless of baseline. */
  latencyFloorMs: number;
  /** Resource utilization pct that fires the exhaustion detector. */
  resourceFloorPct: number;
}

export const DEFAULT_DETECTOR_CONFIG: DetectorConfig = {
  heartbeatLossMs: 30_000,
  errorSpikeFloor: 0.3,
  latencyFloorMs: 1200,
  resourceFloorPct: 88,
};

/**
 * Rule-based fault detection over a sliding vitals window.
 * Pure function of (samples, now): deterministic and side-effect free.
 */
export function detectFaults(
  agentId: string,
  samples: readonly VitalsSample[],
  now: number,
  config: DetectorConfig = DEFAULT_DETECTOR_CONFIG,
): Detection[] {
  const detections: Detection[] = [];
  const last = samples[samples.length - 1];

  // 1. Heartbeat loss — no vitals for too long.
  const silence = now - (last?.t ?? 0);
  if (!last || silence > config.heartbeatLossMs) {
    detections.push({
      agentId,
      type: "heartbeat_loss",
      severity: "critical",
      confidence: 1,
      evidence: [
        last
          ? `no vitals for ${Math.round(silence / 1000)}s (budget ${Math.round(config.heartbeatLossMs / 1000)}s)`
          : "no vitals ever recorded",
      ],
      detectedAt: now,
    });
    return detections;
  }

  // 2. Error-rate spike: latest crosses the floor, or recent acceleration:
  //    last-3 mean >= 2x pre-spike baseline while latest >= 0.10.
  const recentError = mean(samples.slice(-3).map((s) => s.errorRate));
  const baselineError = samples.length >= 4 ? mean(samples.slice(0, -3).map((s) => s.errorRate)) : recentError;
  if (last.errorRate >= config.errorSpikeFloor || (recentError >= 2 * baselineError && recentError >= 0.1)) {
    detections.push({
      agentId,
      type: "error_rate_spike",
      severity: "high",
      confidence: Math.min(1, last.errorRate / 0.5),
      evidence: [
        `latest errorRate ${last.errorRate.toFixed(2)} (floor ${config.errorSpikeFloor})`,
        `recent mean ${recentError.toFixed(2)} vs baseline ${baselineError.toFixed(2)}`,
      ],
      detectedAt: now,
    });
  }

  // 3. Latency degradation: latest >= 2x baseline and above the floor.
  const baselineLatency = mean(samples.slice(0, -1).map((s) => s.latencyMs));
  if (last.latencyMs >= 2 * baselineLatency && last.latencyMs >= config.latencyFloorMs) {
    detections.push({
      agentId,
      type: "latency_degradation",
      severity: "medium",
      confidence: Math.min(1, last.latencyMs / (4 * config.latencyFloorMs)),
      evidence: [
        `latest latency ${Math.round(last.latencyMs)}ms vs baseline ${Math.round(baselineLatency)}ms`,
      ],
      detectedAt: now,
    });
  }

  // 4. Resource exhaustion: worst-of cpu/mem above the floor.
  const util = Math.max(last.cpuPct, last.memPct);
  if (util >= config.resourceFloorPct) {
    const severity: Severity = util >= 95 ? "critical" : "high";
    detections.push({
      agentId,
      type: "resource_exhaustion",
      severity,
      confidence: Math.min(1, (util - 60) / 40),
      evidence: [`cpu ${last.cpuPct}% / mem ${last.memPct}% (floor ${config.resourceFloorPct}%)`],
      detectedAt: now,
    });
  }

  return detections;
}

const SEVERITY_RANK: Readonly<Record<Severity, number>> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export function compareSeverity(a: Severity, b: Severity): number {
  return SEVERITY_RANK[a] - SEVERITY_RANK[b];
}

/** The detection a recovery plan should address (highest severity, then confidence). */
export function primaryDetection(detections: readonly Detection[]): Detection | undefined {
  return [...detections].sort(
    (a, b) =>
      compareSeverity(b.severity, a.severity) || b.confidence - a.confidence,
  )[0];
}

export type { FaultType };
