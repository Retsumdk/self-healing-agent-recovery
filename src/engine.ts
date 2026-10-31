import type { AgentId, Detection, Prediction, VitalsSample } from "./types.js";
import { SharError } from "./errors.js";
import { scoreVitals, statusForScore } from "./scorer.js";
import { detectFaults, DEFAULT_DETECTOR_CONFIG } from "./detector.js";
import { predictBreaches } from "./predictor.js";
import { leastSquares } from "./math.js";

export const WINDOW_SIZE = 64;

export interface EngineConfig {
  windowSize: number;
  heartbeatLossMs: number;
  predictionHorizonMs: number;
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  windowSize: WINDOW_SIZE,
  heartbeatLossMs: DEFAULT_DETECTOR_CONFIG.heartbeatLossMs,
  predictionHorizonMs: 300_000,
};

export interface Assessment {
  agentId: AgentId;
  at: number;
  score: ReturnType<typeof scoreVitals>;
  errorRate: number;
  latencyMs: number;
  cpuPct: number;
  memPct: number;
  status: ReturnType<typeof statusForScore>;
  detections: Detection[];
  predictions: Prediction[];
}

function round(n: number, places: number): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

/**
 * Stateful analysis core: per-agent sliding vitals windows, health
 * scoring, rule-based fault detection, and trend prediction.
 */
export class SelfHealingEngine {
  private readonly windows = new Map<AgentId, VitalsSample[]>();
  private readonly config: EngineConfig;
  private nowFn: () => number;

  constructor(config: Partial<EngineConfig> = {}, now: () => number = Date.now) {
    this.config = { ...DEFAULT_ENGINE_CONFIG, ...config };
    this.nowFn = now;
  }

  /** Swap the clock (tests, deterministic demos). */
  setClock(now: () => number): void {
    this.nowFn = now;
  }

  registerAgent(agentId: AgentId): void {
    if (!this.windows.has(agentId)) this.windows.set(agentId, []);
  }

  hasAgent(agentId: AgentId): boolean {
    return this.windows.has(agentId);
  }

  listAgents(): AgentId[] {
    return [...this.windows.keys()].sort();
  }

  /** Record a vitals sample and return the resulting assessment. */
  ingest(agentId: AgentId, sample: VitalsSample): Assessment {
    this.validateSample(sample);
    this.registerAgent(agentId);
    const samples = this.windows.get(agentId)!;
    const latest = samples[samples.length - 1];
    if (latest && sample.t < latest.t) {
      throw new SharError("VALIDATION", `sample timestamp ${sample.t} is older than the latest sample for ${agentId}`);
    }
    samples.push(sample);
    if (samples.length > this.config.windowSize) {
      samples.splice(0, samples.length - this.config.windowSize);
    }
    return this.assess(agentId);
  }

  assess(agentId: AgentId): Assessment {
    const samples = this.windows.get(agentId);
    if (!samples) {
      throw new SharError("UNKNOWN_AGENT", `agent ${agentId} is not registered`);
    }
    if (samples.length === 0) {
      // Registered but reset (e.g. right after a restart action): report
      // the reset state with the heartbeat-loss detection the empty
      // window legitimately produces.
      const now = this.nowFn();
      return {
        agentId,
        at: now,
        score: { overall: 0, components: [] },
        errorRate: 0,
        latencyMs: 0,
        cpuPct: 0,
        memPct: 0,
        status: "failing",
        detections: detectFaults(agentId, samples, now, {
          ...DEFAULT_DETECTOR_CONFIG,
          heartbeatLossMs: this.config.heartbeatLossMs,
        }),
        predictions: [],
      };
    }
    const now = this.nowFn();
    const latest = samples[samples.length - 1]!;
    const score = scoreVitals(latest);
    const detections = detectFaults(agentId, samples, now, {
      ...DEFAULT_DETECTOR_CONFIG,
      heartbeatLossMs: this.config.heartbeatLossMs,
    });
    const predictions = predictBreaches(
      agentId,
      samples,
      now,
      this.config.predictionHorizonMs,
    );
    return {
      agentId,
      at: now,
      score,
      errorRate: latest.errorRate,
      latencyMs: latest.latencyMs,
      cpuPct: latest.cpuPct,
      memPct: latest.memPct,
      status: statusForScore(score.overall),
      detections,
      predictions,
    };
  }

  window(agentId: AgentId): readonly VitalsSample[] {
    const samples = this.windows.get(agentId);
    if (!samples) throw new SharError("UNKNOWN_AGENT", `agent ${agentId} is not registered`);
    return samples;
  }

  /** Drop the vitals window (used after restart-style recovery actions). */
  resetWindow(agentId: AgentId): void {
    if (!this.windows.has(agentId)) {
      throw new SharError("UNKNOWN_AGENT", `agent ${agentId} is not registered`);
    }
    this.windows.set(agentId, []);
  }

  /** Slope summaries (per minute) for the headline metrics. */
  trendSummary(agentId: AgentId): { errorRate: string; latencyMs: string; cpuPct: string; memPct: string } {
    const samples = [...this.window(agentId)];
    const series = (pick: (s: VitalsSample) => number): string => {
      const fit = leastSquares(samples.map((s) => s.t), samples.map(pick));
      const perMinute = fit.slope * 60_000;
      return `${perMinute >= 0 ? "+" : ""}${round(perMinute, 2)}/min (r2 ${round(fit.r2, 2)})`;
    };
    return {
      errorRate: series((s) => s.errorRate),
      latencyMs: series((s) => s.latencyMs),
      cpuPct: series((s) => s.cpuPct),
      memPct: series((s) => s.memPct),
    };
  }

  private validateSample(sample: VitalsSample): void {
    const fail = (msg: string): never => {
      throw new SharError("VALIDATION", msg);
    };
    if (!Number.isFinite(sample.t)) fail("sample.t must be a finite number");
    if (!(sample.errorRate >= 0 && sample.errorRate <= 1)) fail("sample.errorRate must be within [0, 1]");
    if (!Number.isFinite(sample.latencyMs) || sample.latencyMs < 0) {
      fail("sample.latencyMs must be a finite non-negative number");
    }
    if (!(sample.cpuPct >= 0 && sample.cpuPct <= 100)) fail("sample.cpuPct must be within [0, 100]");
    if (!(sample.memPct >= 0 && sample.memPct <= 100)) fail("sample.memPct must be within [0, 100]");
  }
}
