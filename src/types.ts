export type AgentId = string;

export interface VitalsSample {
  /** Epoch milliseconds for the observation. */
  t: number;
  /** Fraction of failed tasks in the reporting window, 0..1. */
  errorRate: number;
  /** Average response latency in milliseconds. */
  latencyMs: number;
  /** CPU utilization percent, 0..100. */
  cpuPct: number;
  /** Memory utilization percent, 0..100. */
  memPct: number;
}

export type HealthStatus = "healthy" | "degraded" | "failing";

export type DegradationLevel = "full" | "mild" | "moderate" | "severe";

export type RecoveryActionKind = "degrade" | "restart" | "reinitialize" | "isolate";

export type FaultType =
  | "heartbeat_loss"
  | "error_rate_spike"
  | "latency_degradation"
  | "resource_exhaustion";

export type Severity = "low" | "medium" | "high" | "critical";

export type TrackedMetric = "latencyMs" | "cpuPct" | "memPct" | "errorRate";

export interface Detection {
  agentId: AgentId;
  type: FaultType;
  severity: Severity;
  /** 0..1 */
  confidence: number;
  evidence: string[];
  detectedAt: number;
}

export interface Prediction {
  agentId: AgentId;
  metric: TrackedMetric;
  /** Value that constitutes failure. */
  threshold: number;
  /** Epoch ms when the trend crosses the threshold. */
  breachAt: number;
  /** 0..1, from trend fit quality and window adequacy. */
  confidence: number;
  evidence: string;
}

export interface RecoveryAction {
  kind: RecoveryActionKind;
}

export interface RecoveryStep {
  action: RecoveryAction;
  ok: boolean;
  error?: string | undefined;
}

export interface RecoveryAttempt {
  id: string;
  agentId: AgentId;
  faultType: FaultType;
  severity: Severity;
  startedAt: number;
  finishedAt: number;
  status: "recovered" | "failed";
  steps: RecoveryStep[];
  rollbackPerformed: boolean;
  error?: string | undefined;
}

export interface VitalsRecord {
  agentId: AgentId;
  sample: VitalsSample;
  /** Overall health score at ingest time. */
  score: number;
}

export type JournalKind = "recovery_attempt" | "degradation" | "vitals";

export interface DegradationEvent {
  agentId: AgentId;
  from: DegradationLevel;
  to: DegradationLevel;
  reason: string;
  at: number;
}

export interface JournalEntry {
  seq: number;
  ts: number;
  kind: JournalKind;
  payload: RecoveryAttempt | DegradationEvent | VitalsRecord;
  prevHash: string;
  hash: string;
}

