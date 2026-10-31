export {
  SelfHealingEngine,
  DEFAULT_ENGINE_CONFIG,
  WINDOW_SIZE,
  type Assessment,
  type EngineConfig,
} from "./engine.js";
export { SelfHealingController, type ControllerOptions, type HealResult } from "./controller.js";
export { scoreVitals, statusForScore, meanScore, DEFAULT_WEIGHTS, type ScoreWeights, type HealthScore } from "./scorer.js";
export { detectFaults, compareSeverity, primaryDetection, DEFAULT_DETECTOR_CONFIG, type DetectorConfig } from "./detector.js";
export { predictBreaches, DEFAULT_TARGETS, DEFAULT_PREDICTION_CONFIG, type MetricTarget, type PredictionConfig } from "./predictor.js";
export {
  planRecovery,
  executeRecovery,
  requireCapability,
  LADDERS,
  SEVERITY_FLOOR,
  type RecoveryHost,
  type RecoveryPlan,
} from "./recovery.js";
export {
  RecoveryJournal,
  GENESIS_HASH,
  type JournalIntegrity,
} from "./journal.js";
export { compareLevels, LEVEL_ORDER, allowedCapabilities, DEFAULT_POLICY, type DegradationPolicy } from "./degradation.js";
export { renderStatus, renderAssessment, renderAttempt } from "./report.js";
export { runDemo } from "./demo.js";
export { startServer, type ServerOptions } from "./server.js";
export { run as runCli } from "./cli.js";
export { SharError, EXIT_CODES, type SharErrorCode } from "./errors.js";
export {
  fitTrend,
  type TrendPoint,
} from "./trend.js";
export { leastSquares, mean, clamp } from "./math.js";
export type {
  AgentId,
  VitalsSample,
  HealthStatus,
  DegradationLevel,
  RecoveryActionKind,
  FaultType,
  Severity,
  TrackedMetric,
  Detection,
  Prediction,
  RecoveryAction,
  RecoveryStep,
  RecoveryAttempt,
  JournalKind,
  DegradationEvent,
  JournalEntry,
} from "./types.js";
