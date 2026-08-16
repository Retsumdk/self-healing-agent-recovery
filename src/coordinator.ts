/**
 * Self-Healing Agent Recovery - Coordinator module
 * Orchestrates agent recovery actions, manages coordination between agents,
 * and implements fault detection and prevention strategies.
 */

import { AgentHealth, Coordinator, RecoveryPlan, PredictionWindow, FaultPattern } from "./types.ts";
import HealthMonitor from "./monitor.ts";
import FailurePredictor from "./predictor.ts";

class AgentCoordinator {
  private coordinators: Map<string, Coordinator>;
  private healthMonitor: HealthMonitor;
  private predictor: FailurePredictor;
  private recoveryAttempts: Map<string, Map<string, any>>;
  private activeRecoveries: Map<string, any>;

  constructor(
    config?: { coordinators?: Coordinator[] };
  ) {
    const defaultCoordinators: Coordinator[] = [
      {
        id: 'coordinator-1',
        name: 'Primary Coordinator',
        address: 'coordinator.primary:8080',
        agents: [],
        status: 'online',
      },
      {
        id: 'coordinator-2',
        name: 'Secondary Coordinator',
        address: 'coordinator.secondary:8080',
        agents: [],
        status: 'online',
      },
      {
        id: 'coordinator-3',
        name: 'Third Coordinator',
        address: 'coordinator.tertiary:8080',
        agents: [],
        status: 'online',
      },
    ];

    this.coordinators = new Map(
      (config?.coordinators || defaultCoordinators).map(c => [c.id, c])
    );
    this.healthMonitor = new HealthMonitor();
    this.predictor = new FailurePredictor(this.healthMonitor);
    this.recoveryAttempts = new Map();
    this.activeRecoveries = new Map();

    // Initialize coordinators with some sample agents
    this._initializeCoordinators();
  }

  private _initializeCoordinators(): void {
    for (const [id, coordinator] of this.coordinators.entries()) {
      const sampleAgents = [
        {
          id: `agent-${id}-1`,
          name: `${id}-Worker-1`,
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
        },
        {
          id: `agent-${id}-2`,
          name: `${id}-Worker-2`,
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
        },
      ];

      coordinator.agents = sampleAgents.map(a => a.id);
      sampleAgents.forEach(agent => {
        this.healthMonitor.registerAgent(agent.id, agent.name);
      });
    }
  }

  /**
   * Register a new agent with all coordinators
   */
  registerAgent(agentId: string, agentName: string, coordinatorId?: string): void {
    const coordinators = coordinatorId 
      ? [this.coordinators.get(coordinatorId)]
      : Array.from(this.coordinators.values());

    coordinators.forEach(coordinator => {
      if (coordinator && !coordinator.agents.includes(agentId)) {
        coordinator.agents.push(agentId);
        this.healthMonitor.registerAgent(agentId, agentName);
      }
    });
  }

  /**
   * Start all coordinators and monitoring systems
   */
  startAll(): void {
    this.coordinators.forEach(coordinator => {
      coordinator.status = 'online';
    });

    this.healthMonitor.startMonitoring();
    console.log('All coordinators and monitoring systems started');
  }

  /**
   * Stop all coordinators and monitoring systems
   */
  stopAll(): void {
    this.coordinators.forEach(coordinator => {
      coordinator.status = 'offline';
    });

    this.healthMonitor.stopMonitoring();
    console.log('All coordinators and monitoring systems stopped');
  }

  /**
   * Execute recovery plan for a specific agent
   */
  executeRecoveryPlan(plan: RecoveryPlan): Promise<{ success: boolean; error?: string }> {
    const recoveryId = `${plan.agentId}-${Date.now()}`;
    const startTime = Date.now();

    this.activeRecoveries.set(recoveryId, {
      ...plan,
      status: 'in-progress',
      startTime,
      recoveryId,
    });

    return new Promise((resolve) => {
      setTimeout(() => {
        const success = this._performRecoveryActions(plan);
        const endTime = Date.now();

        this.activeRecoveries.delete(recoveryId);

        const recoveryAttempt = {
          id: recoveryId,
          timestamp: startTime,
          agentId: plan.agentId,
          plan: plan,
          status: success ? 'success' : 'failed',
          startTime,
          endTime,
          error: success ? undefined : 'Recovery actions failed',
          rollbackPerformed: false,
        };

        if (!this.recoveryAttempts.has(plan.agentId)) {
          this.recoveryAttempts.set(plan.agentId, new Map());
        }
        this.recoveryAttempts.get(plan.agentId)!.set(recoveryId, recoveryAttempt);

        resolve({ success, error: !success ? 'Recovery actions failed' : undefined });
      }, plan.timeout * 1000);
    });
  }

  private _performRecoveryActions(plan: RecoveryPlan): boolean {
    try {
      console.log(`Executing recovery plan for agent ${plan.agentId}: ${plan.faultType}`);
      console.log(`Recovery actions: ${plan.actions.map(a => a.type).join(', ')}`);

      for (const action of plan.actions) {
        console.log(`Executing action: ${action.type} on target ${action.target}`);
        // Simulate recovery action execution
      }

      if (plan.rollbackOnFailure) {
        console.log('Rollback strategy enabled');
      }

      return true;
    } catch (error) {
      console.error('Error executing recovery plan:', error);
      return false;
    }
  }

  /**
   * Get health status for all agents across all coordinators
   */
  getOverallHealthStatus(): {
    coordinators: Coordinator[];
    agentHealth: ReturnType<HealthMonitor['getHealthSummary']>;
    activeRecoveries: any[];
  } {
    const overallHealth = this.healthMonitor.getHealthSummary();
    const activeRecoveries = Array.from(this.activeRecoveries.values());

    return {
      coordinators: Array.from(this.coordinators.values()),
      agentHealth: overallHealth,
      activeRecoveries,
    };
  }

  /**
   * Get coordinator by ID
   */
  getCoordinator(id: string): Coordinator | undefined {
    return this.coordinators.get(id);
  }

  /**
   * Get all coordinators
   */
  getAllCoordinators(): Coordinator[] {
    return Array.from(this.coordinators.values());
  }

  /**
   * Get recovery history for an agent
   */
  getRecoveryHistory(agentId: string): any[] {
    return Array.from(this.recoveryAttempts.get(agentId)?.values() || []);
  }

  /**
   * Get active recovery processes
   */
  getActiveRecoveries(): any[] {
    return Array.from(this.activeRecoveries.values());
  }

  /**
   * Evaluate agent performance and health
   */
  evaluateAgent(agentId: string): {
    agentId: string;
    healthScore: number;
    status: string;
    recommendations: string[];
  } {
    const agent = this.healthMonitor.getAgent(agentId);
    if (!agent) {
      return {
        agentId,
        healthScore: 0,
        status: 'unknown',
        recommendations: ['Agent not registered'],
      };
    }

    const recommendations: string[] = [];
    if (agent.healthScore < 0.7) {
      recommendations.push('Immediate recovery required');
    }
    if (agent.cpuUsage > 80) {
      recommendations.push('Scale up or restart agent');
    }
    if (agent.errorRate > 0.1) {
      recommendations.push('Increase monitoring and isolate if necessary');
    }

    return {
      agentId,
      healthScore: agent.healthScore,
      status: agent.status,
      recommendations,
    };
  }

  /**
   * Add a new coordinator to the system
   */
  addCoordinator(coordinator: Coordinator): void {
    this.coordinators.set(coordinator.id, coordinator);
  }

  /**
   * Remove a coordinator from the system
   */
  removeCoordinator(coordinatorId: string): void {
    this.coordinators.delete(coordinatorId);
  }

  /**
   * Generate health report for all agents
   */
  generateHealthReport(): {
    summary: {
      totalAgents: number;
      healthyAgents: number;
      degradedAgents: number;
      failingAgents: number;
      activeRecoveries: number;
    };
    agentHealth: ReturnType<HealthMonitor['getHealthSummary']>;
    predictionWindows: ReturnType<FailurePredictor['getAllPredictions']>;
  } {
    const agentHealth = this.healthMonitor.getHealthSummary();
    const predictionWindows = this.predictor.getAllPredictions();

    const summary = {
      totalAgents: agentHealth.length,
      healthyAgents: agentHealth.filter(a => a.status === 'healthy').length,
      degradedAgents: agentHealth.filter(a => a.status === 'degraded').length,
      failingAgents: agentHealth.filter(a => a.status === 'failing').length,
      activeRecoveries: this.getActiveRecoveries().length,
    };

    return {
      summary,
      agentHealth,
      predictionWindows,
    };
  }

  /**
   * Schedule periodic health checks and predictions
   */
  schedulePeriodicTasks(): void {
    // Schedule recovery attempts check
    const checkInterval = setInterval(() => {
      this.getActiveRecoveries().forEach(recovery => {
        if (Date.now() - recovery.startTime > recovery.timeout * 1000) {
          console.warn(`Recovery ${recovery.recoveryId} exceeded timeout`);
        }
      });
    }, 60000);

    // Store reference for cleanup
    this._intervals = this._intervals || [];
    this._intervals.push(checkInterval);
  }

  private _intervals: NodeJS.Timeout[] = [];

  /**
   * Cleanup all scheduled tasks and intervals
   */
  cleanup(): void {
    this._intervals.forEach(interval => clearInterval(interval));
    this._intervals = [];
    this.stopAll();
  }
}

export default AgentCoordinator;