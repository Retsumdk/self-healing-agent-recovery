/**
 * Self-Healing Agent Recovery - Monitor module
 * Continuously monitors agent health, detects anomalies, and triggers recovery actions.
 */

import { AgentHealth, HealthEvent, MonitoringConfig, HealthScore } from "./types.ts";

// Configuration for monitoring intervals and thresholds
const DEFAULT_MONITORING_CONFIG: MonitoringConfig = {
  heartbeatInterval: 30,
  healthCheckInterval: 15,
  metricsCollectionInterval: 10,
  anomalyDetectionWindow: 300,
  predictionHorizon: 600,
  alertThreshold: 0.85,
  autoRecoveryEnabled: true,
  degradationOnFailure: true,
};

class HealthMonitor {
  private config: MonitoringConfig;
  private agents: Map<string, AgentHealth>;
  private metricsBuffer: Array<HealthEvent>;
  private watchdogTimer: NodeJS.Timeout | null = null;

  constructor(config: MonitoringConfig = DEFAULT_MONITORING_CONFIG) {
    this.config = { ...DEFAULT_MONITORING_CONFIG, ...config };
    this.agents = new Map();
    this.metricsBuffer = [];
  }

  /**
   * Register an agent for monitoring
   */
  registerAgent(agentId: string, name: string): void {
    this.agents.set(agentId, {
      id: agentId,
      name,
      status: 'healthy',
      lastHeartbeat: Date.now(),
      uptime: 0,
      memoryUsage: 0,
      cpuUsage: 0,
      taskSuccessRate: 1.0,
      errorRate: 0.0,
      responseTime: 0,
      capabilityScore: 1.0,
      coordinationScore: 1.0,
    });
  }

  /**
   * Update health metrics for a specific agent
   */
  updateAgentMetrics(agentId: string, metrics: Partial<AgentHealth>) {
    const agent = this.agents.get(agentId);
    if (!agent) return;
    Object.assign(agent, metrics);
    this._persistHealthEvent(agentId, {
      type: 'health_update',
      timestamp: Date.now(),
      agentId,
      uptime: agent.uptime,
      memoryUsage: agent.memoryUsage,
      cpuUsage: agent.cpuUsage,
      taskSuccessRate: agent.taskSuccessRate,
      errorRate: agent.errorRate,
      responseTime: agent.responseTime,
      capabilityScore: agent.capabilityScore,
      coordinationScore: agent.coordinationScore,
    });
  }

  /**
   * Heartbeat check - updates lastHeartbeat and recalculates health score
   */
  checkHeartbeat(agentId: string): boolean {
    const agent = this.agents.get(agentId);
    if (!agent) return false;

    const now = Date.now();
    agent.lastHeartbeat = now;
    agent.uptime = now - agent.lastHeartbeat;

    // Calculate health score based on multiple factors
    const healthScore = this._calculateHealthScore(agent);
    agent.healthScore = healthScore;

    // Persist health event
    this._persistHealthEvent(agentId, {
      type: 'heartbeat',
      timestamp: now,
      agentId,
      uptime: agent.uptime,
      memoryUsage: agent.memoryUsage,
      cpuUsage: agent.cpuUsage,
      taskSuccessRate: agent.taskSuccessRate,
      errorRate: agent.errorRate,
      responseTime: agent.responseTime,
      capabilityScore: agent.capabilityScore,
      coordinationScore: agent.coordinationScore,
    });

    // Determine if agent is healthy
    const isHealthy = healthScore >= 0.7;
    if (isHealthy) {
      agent.status = 'healthy';
    } else if (healthScore >= 0.4) {
      agent.status = 'degraded';
    } else {
      agent.status = 'failing';
    }

    return isHealthy;
  }

  /**
   * Predict potential failures based on health trends
   */
  predictFailures(threshold: number = 0.85): Array<FaultPattern> {
    const predictions: FaultPattern[] = [];
    const now = Date.now();

    for (const [agentId, agent] of this.agents.entries()) {
      if (agent.status === 'healthy') continue;

      const health = agent.healthScore;
      if (health < threshold) {
        const patterns: FaultPattern[] = [
          {
            id: `fault-${Date.now()}-${agentId}`,
            name: 'resource_exhaustion',
            description: 'High memory or CPU usage indicating imminent failure',
            indicators: ['memory_usage', 'cpu_usage'],
            severity: 'high',
            detectionWindow: 300,
            recoveryStrategy: 'scale_up_or_restart',
          },
          {
            id: `latency_spike',
            name: 'latency_degradation',
            description: 'Response time increasing beyond normal thresholds',
            indicators: ['response_time'],
            severity: 'medium',
            detectionWindow: 120,
            recoveryStrategy: 'scale_down_or_reroute',
          },
          {
            id: `error_rate_spike',
            name: 'error_rate_increase',
            description: 'Error rate exceeding acceptable threshold',
            indicators: ['error_rate'],
            severity: 'high',
            detectionWindow: 60,
            recoveryStrategy: 'increase_capacity_or_isolate',
          },
        ];

        predictions.push({
          id: `${agentId}-${health}`,
          name: patterns[0]?.name ?? 'unknown',
          description: patterns[0]?.description ?? 'Potential failure detected',
          indicators: patterns.map(p => p.indicators),
          severity: patterns[0]?.severity ?? 'medium',
          detectionWindow: patterns[0]?.detectionWindow ?? 300,
          recoveryStrategy: patterns[0]?.recoveryStrategy ?? 'restart',
        });
      }
    }

    return predictions;
  }

  /**
   * Trigger recovery actions based on predicted faults
   */
  triggerRecovery(agentId: string, faultType: string): RecoveryPlan | null {
    const agent = this.agents.get(agentId);
    if (!agent) return null;

    const plan: RecoveryPlan = {
      agentId,
      faultType,
      actions: [
        {
          type: 'restart',
          target: agentId,
          parameters: { maxRetries: 3 },
          timeout: 300,
        },
        {
          type: 'scale',
          target: agentId,
          parameters: { multiplier: 2 },
          timeout: 600,
        },
      ],
      timeout: 600,
      rollbackOnFailure: true,
    };

    return plan;
  }

  /**
   * Get current health status of all agents
   */
  getHealthSummary(): Record<string, AgentHealth> {
    return this.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      status: agent.status,
      healthScore: agent.healthScore,
      uptime: agent.uptime,
      memoryUsage: agent.memoryUsage,
      cpuUsage: agent.cpuUsage,
      taskSuccessRate: agent.taskSuccessRate,
      errorRate: agent.errorRate,
      responseTime: agent.responseTime,
      capabilityScore: agent.capabilityScore,
      coordinationScore: agent.coordinationScore,
    }))
      .sort((a, b) => b.healthScore - a.healthScore);
  }

  /**
   * Persist health events to local storage (simulated)
   */
  _persistHealthEvent(agentId: string, event: HealthEvent): void {
    // In a real implementation, this would write to a database or file
    console.log(`[Monitor] Health event for ${agentId}: ${event.type} (${event.severity})`);
  }

  /**
   * Start continuous monitoring loop
   */
  startMonitoring(): void {
    this.watchdogTimer = setInterval(() => {
      for (const [id, agent] of this.agents.entries()) {
        const healthy = this.checkHeartbeat(id);
        if (!healthy) {
          console.warn(`Agent ${id} is unhealthy. Initiating recovery...`);
          const plan = this.triggerRecovery(id, 'failure');
          if (plan) {
            console.log(`Recovery plan for ${id}: ${plan.actions.map(a => a.type).join(', ')}`);
          }
        }
      }
    }, this.config.heartbeatInterval);
  }

  /**
   * Stop monitoring
   */
  stopMonitoring(): void {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }
}

export class HealthMonitor {
  // Implementation as written above
}

export default HealthMonitor;