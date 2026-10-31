import type {
  DegradationLevel,
  Detection,
  RecoveryActionKind,
  RecoveryAttempt,
  RecoveryStep,
  Severity,
} from "./types.js";
import { SharError } from "./errors.js";
import { compareSeverity } from "./detector.js";

export type { RecoveryActionKind };

export interface RecoveryHost {
  restart(agentId: string): Promise<void>;
  reinitialize(agentId: string): Promise<void>;
  isolate(agentId: string): Promise<void>;
  degrade(agentId: string, level: DegradationLevel): Promise<void>;
  restore(agentId: string, level: DegradationLevel | null): Promise<void>;
  currentDegradeLevel(agentId: string): Promise<DegradationLevel | null>;
}

/** Ordered escalation ladders per fault type. */
export const LADDERS: Readonly<Record<Detection["type"], readonly RecoveryActionKind[]>> = {
  error_rate_spike: ["degrade", "restart", "isolate"],
  latency_degradation: ["degrade", "reinitialize"],
  resource_exhaustion: ["degrade", "restart", "isolate"],
  heartbeat_loss: ["restart", "isolate"],
};

/** Minimum severity a detection must reach before recovery is planned. */
export const SEVERITY_FLOOR: Readonly<Record<Detection["type"], Severity>> = {
  error_rate_spike: "high",
  latency_degradation: "medium",
  resource_exhaustion: "high",
  heartbeat_loss: "high",
};

export interface RecoveryPlan {
  agentId: string;
  detection: Detection;
  ladder: readonly RecoveryActionKind[];
}

/**
 * Build an escalation ladder for the agent's most severe detection.
 * Returns null when nothing is severe enough to act on.
 */
export function planRecovery(
  agentId: string,
  detections: readonly Detection[],
): RecoveryPlan | null {
  const detection = [...detections].sort(
    (a, b) => compareSeverity(b.severity, a.severity) || b.confidence - a.confidence,
  )[0];
  if (!detection) return null;
  if (compareSeverity(detection.severity, SEVERITY_FLOOR[detection.type]) < 0) return null;
  return { agentId, detection, ladder: LADDERS[detection.type] };
}

/**
 * Execute a recovery ladder against a RecoveryHost. Each action runs once;
 * the first success ends the attempt. When every action fails and
 * rollback is enabled, degradation is restored to the level recorded
 * before the attempt.
 */
export async function executeRecovery(
  plan: RecoveryPlan,
  host: RecoveryHost,
  clock: () => number,
  rollbackOnFailure = true,
): Promise<RecoveryAttempt> {
  const startedAt = clock();
  const previousLevel = await host.currentDegradeLevel(plan.agentId);
  const steps: RecoveryStep[] = [];
  let succeeded = false;
  let lastError = "";

  for (const kind of plan.ladder) {
    try {
      switch (kind) {
        case "degrade":
          await host.degrade(plan.agentId, "mild");
          break;
        case "restart":
          await host.restart(plan.agentId);
          break;
        case "reinitialize":
          await host.reinitialize(plan.agentId);
          break;
        case "isolate":
          await host.isolate(plan.agentId);
          break;
      }
      steps.push({ action: { kind }, ok: true });
      succeeded = true;
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      steps.push({ action: { kind }, ok: false, error: lastError });
    }
  }

  let rollbackPerformed = false;
  if (!succeeded && rollbackOnFailure) {
    await host.restore(plan.agentId, previousLevel);
    rollbackPerformed = true;
  }

  const attempt: RecoveryAttempt = {
    id: `ra-${plan.agentId}-${startedAt}`,
    agentId: plan.agentId,
    faultType: plan.detection.type,
    severity: plan.detection.severity,
    startedAt,
    finishedAt: clock(),
    status: succeeded ? "recovered" : "failed",
    steps,
    rollbackPerformed,
  };
  if (!succeeded) attempt.error = lastError;
  return attempt;
}

/** Validate that a required host capability exists, failing with a coded error. */
export function requireCapability(
  host: Partial<RecoveryHost>,
  action: RecoveryActionKind,
): void {
  const map: Record<RecoveryActionKind, keyof RecoveryHost> = {
    degrade: "degrade",
    restart: "restart",
    reinitialize: "reinitialize",
    isolate: "isolate",
  };
  if (typeof host[map[action]] !== "function") {
    throw new SharError("CAPABILITY_UNAVAILABLE", `host lacks capability for action "${action}"`);
  }
}
