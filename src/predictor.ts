/**
 * Self-Healing Agent Recovery - Predictor module
 * Uses historical data and machine learning techniques to predict agent failures
 * before they occur, enabling proactive recovery actions.
 */

import { AgentMetrics, FaultPattern, PredictionWindow, HealthEvent } from "./types.ts";
import { HealthMonitor } from "./monitor.ts";

class FailurePredictor {
  private agentMetrics: Map<string, AgentMetrics[]>;
  private healthMonitor: HealthMonitor;
  private anomalyThreshold: number = 2.5;
  private minimumSamples: number = 10;
  private predictionWindowHours: number = 2;

  constructor(healthMonitor: HealthMonitor) {
    this.healthMonitor = healthMonitor;
    this.agentMetrics = new Map();
  }

  /**
   * Collect agent metrics for prediction analysis
   */
  collectMetrics(agentId: string, metrics: AgentMetrics): void {
    if (!this.agentMetrics.has(agentId)) {
      this.agentMetrics.set(agentId, []);
    }
    const metricsList = this.agentMetrics.get(agentId)!;
    metricsList.push(metrics);
    
    // Keep only recent metrics (last 24 hours)
    const cutoff = Date.now() - (24 * 60 * 60 * 1000);
    const filtered = metricsList.filter(m => m.timestamp > cutoff);
    this.agentMetrics.set(agentId, filtered);
  }

  /**
   * Detect anomalies in agent metrics using statistical methods
   */
  detectAnomalies(agentId: string): FaultPattern[] {
    const metricsList = this.agentMetrics.get(agentId);
    if (!metricsList || metricsList.length < this.minimumSamples) {
      return [];
    }

    const patterns: FaultPattern[] = [];

    // Analyze CPU usage
    const cpuPattern = this._detectMetricAnomaly(
      agentId,
      metricsList,
      'cpu',
      'cpu_spike',
      'CPU usage exceeding normal thresholds'
    );
    if (cpuPattern) patterns.push(cpuPattern);

    // Analyze memory usage
    const memoryPattern = this._detectMetricAnomaly(
      agentId,
      metricsList,
      'memory',
      'memory_leak',
      'Continuous memory increase indicating potential leak'
    );
    if (memoryPattern) patterns.push(memoryPattern);

    // Analyze error rates
    const errorPattern = this._detectMetricAnomaly(
      agentId,
      metricsList,
      'errorCount',
      'error_rate_spike',
      'Error rate increasing beyond normal bounds'
    );
    if (errorPattern) patterns.push(errorPattern);

    // Analyze response times
    const responsePattern = this._detectMetricAnomaly(
      agentId,
      metricsList,
      'responseTimes',
      'latency_increase',
      'Response times degrading over time'
    );
    if (responsePattern) patterns.push(responsePattern);

    return patterns;
  }

  /**
   * Helper method to detect anomalies in a specific metric
   */
  private _detectMetricAnomaly(
    agentId: string,
    metricsList: AgentMetrics[],
    metricName: keyof AgentMetrics,
    faultId: string,
    description: string
  ): FaultPattern | null {
    const values = metricsList.map(m => m[metricName]);
    if (values.length === 0) return null;

    // Calculate mean and standard deviation
    const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
    const variance = values.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);

    // Check for outliers using Z-score
    const latestValue = values[values.length - 1];
    const zScore = Math.abs((latestValue - mean) / stdDev);

    if (zScore > this.anomalyThreshold) {
      return {
        id: `${faultId}-${Date.now()}-${agentId}`,
        name: faultId,
        description,
        indicators: [metricName as string],
        severity: zScore > 4 ? 'critical' : zScore > 3 ? 'high' : 'medium',
        detectionWindow: 300,
        recoveryStrategy: this._mapFaultToRecovery(faultId),
      };
    }
    return null;
  }

  /**
   * Map fault types to recovery strategies
   */
  private _mapFaultToRecovery(faultId: string): string {
    switch (faultId) {
      case 'cpu_spike': return 'scale_up_or_restart';
      case 'memory_leak': return 'restart_and_cleanup';
      case 'error_rate_spike': return 'increase_monitoring';
      case 'latency_increase': return 'load_balance_or_cache';
      default: return 'restart';
    }
  }

  /**
   * Generate prediction windows for potential failures
   */
  predictFailureWindows(agentId: string): PredictionWindow[] {
    const patterns = this.detectAnomalies(agentId);
    const windows: PredictionWindow[] = [];

    patterns.forEach(pattern => {
      const confidence = Math.min(0.95, 0.5 + (pattern.severity === 'critical' ? 0.4 : 
                   pattern.severity === 'high' ? 0.3 : 0.15));
      
      windows.push({
        startTime: Date.now(),
        endTime: Date.now() + (pattern.detectionWindow * 1000),
        confidence,
        expectedFailures: 1,
        recommendedActions: [
          `Monitor ${pattern.indicators.join(', ')} closely`,
          `Prepare ${pattern.recoveryStrategy} recovery actions`,
          `Notify operations team of potential issue`
        ]
      });
    });

    return windows;
  }

  /**
   * Get real-time health predictions based on current metrics
   */
  getHealthPrediction(agentId: string): {
    failureProbability: number;
    timeToFailure?: number;
    recommendedAction: string;
    confidence: number;
  } {
    const metricsList = this.agentMetrics.get(agentId);
    if (!metricsList || metricsList.length < 5) {
      return {
        failureProbability: 0.1,
        recommendedAction: 'Continue monitoring',
        confidence: 0.5
      };
    }

    // Simple linear regression for trend prediction
    const cpuValues = metricsList.slice(-10).map(m => m.cpu);
    const memoryValues = metricsList.slice(-10).map(m => m.memory);
    
    const cpuTrend = this._calculateTrend(cpuValues);
    const memoryTrend = this._calculateTrend(memoryValues);

    // Predict failure if trends are negative and concerning
    const failureRisk = Math.max(0, Math.min(1, 
      (cpuTrend > 0.05 ? cpuTrend : 0) + 
      (memoryTrend > 0.1 ? memoryTrend : 0) +
      (metricsList.slice(-1)[0].errorRate > 0.05 ? 0.3 : 0)
    ));

    const timeToFailure = failureRisk > 0.7 ? 
      Math.max(60, Math.floor((1 - failureRisk) * 3600)) : 
      undefined;

    return {
      failureProbability: failureRisk,
      timeToFailure,
      recommendedAction: failureRisk > 0.8 ? 
        'Initiate preventive recovery' : 
        failureRisk > 0.5 ? 
          'Increase monitoring frequency' : 
          'Continue normal operations',
      confidence: Math.min(0.9, 0.5 + metricsList.length / 20)
    };
  }

  /**
   * Calculate trend using simple linear regression
   */
  private _calculateTrend(values: number[]): number {
    if (values.length < 2) return 0;
    
    const n = values.length;
    const sumX = (n * (n - 1)) / 2;
    const sumY = values.reduce((sum, val) => sum + val, 0);
    const sumXY = values.reduce((sum, val, index) => sum + (val * index), 0);
    const sumX2 = values.reduce((sum, _, index) => sum + (index * index), 0);
    
    return (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
  }

  /**
   * Get all pending predictions for all monitored agents
   */
  getAllPredictions(): Record<string, PredictionWindow[]> {
    const result: Record<string, PredictionWindow[]> = {};
    for (const [agentId] of this.agentMetrics.entries()) {
      result[agentId] = this.predictFailureWindows(agentId);
    }
    return result;
  }
}

export default FailurePredictor;