/**
 * Type definitions for Self-Healing Agent Recovery System
 */

export interface AgentHealth {
  id: string;
  name: string;
  status: 'healthy' | 'degraded' | 'failing' | 'failed' | 'unknown';
  lastHeartbeat: number;
  uptime: number;
  memoryUsage: number;
  cpuUsage: number;
  taskSuccessRate: number;
  errorRate: number;
  responseTime: number;
  capabilityScore: number;
  coordinationScore: number;
  confidenceScore: number;
}

export interface AgentMetrics {
  timestamp: number;
  agentId: string;
  cpu: number;
  memory: number;
  disk: number;
  networkIn: number;
  networkOut: number;
  taskCount: number;
  errorCount: number;
  successCount: number;
  responseTimes: number[];
}

export interface FaultPattern {
  id: string;
  name: string;
  description: string;
  indicators: string[];
  severity: 'low' | 'medium' | 'high' | 'critical';
  detectionWindow: number;
  recoveryStrategy: RecoveryStrategy;
}

export interface RecoveryPlan {
  agentId: string;
  faultType: string;
  actions: RecoveryAction[];
  timeout: number;
  rollbackOnFailure: boolean;
}

export interface RecoveryAction {
  type: 'restart' | 'rollback' | 'scale' | 'reroute' | 'reinitialize' | 'degradation';
  target: string;
  parameters?: Record<string, unknown>;
  timeout?: number;
}

export interface DegradationStrategy {
  level: 'mild' | 'moderate' | 'severe';
  capabilitiesToDisable?: string[];
  fallbackEndpoints?: string[];
  reducedFunctionality?: string[];
  notificationRecipients?: string[];
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}

export interface PredictionWindow {
  startTime: number;
  endTime: number;
  confidence: number;
  expectedFailures: number;
  recommendedActions: string[];
}

export interface HealthEvent {
  id: string;
  timestamp: number;
  agentId: string;
  type: 'heartbeat' | 'error' | 'warning' | 'degradation' | 'recovery' | 'prediction';
  severity: 'info' | 'warning' | 'error' | 'critical';
  message: string;
  metadata?: Record<string, unknown>;
}

export interface MonitoringConfig {
  heartbeatInterval: number;
  healthCheckInterval: number;
  metricsCollectionInterval: number;
  anomalyDetectionWindow: number;
  predictionHorizon: number;
  alertThreshold: number;
  autoRecoveryEnabled: boolean;
  degradationOnFailure: boolean;
}

export interface HealthScore {
  overall: number;
  reliability: number;
  performance: number;
  resourceUsage: number;
  coordination: number;
}

export interface Coordinator {
  id: string;
  name: string;
  address: string;
  agents: string[];
  status: 'online' | 'offline' | 'reconfiguring';
}

export interface FaultDetectionResult {
  detected: boolean;
  faultType?: string;
  confidence: number;
  evidence: string[];
  suggestedRecovery: string;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'critical';

export interface LoggerConfig {
  level: LogLevel;
  output: 'console' | 'file' | 'both';
  filePath?: string;
  includeTimestamp: boolean;
  includeMetadata: boolean;
}

export interface RecoveryAttempt {
  id: string;
  timestamp: number;
  agentId: string;
  plan: RecoveryPlan;
  status: 'pending' | 'in-progress' | 'success' | 'failed' | 'cancelled';
  startTime?: number;
  endTime?: number;
  error?: string;
  rollbackPerformed: boolean;
}