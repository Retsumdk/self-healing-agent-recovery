import type {
  AgentId,
  DegradationLevel,
  RecoveryActionKind,
  RecoveryAttempt,
  VitalsSample,
} from "./types.js";
import { SharError } from "./errors.js";
import { LEVEL_ORDER, compareLevels } from "./degradation.js";
import { SelfHealingEngine, type Assessment, type EngineConfig } from "./engine.js";
import {
  executeRecovery,
  planRecovery,
  requireCapability,
  type RecoveryHost,
} from "./recovery.js";
import { RecoveryJournal } from "./journal.js";

export interface ControllerOptions {
  config?: Partial<EngineConfig>;
  journalPath?: string;
  host?: RecoveryHost;
  now?: () => number;
}

export interface HealResult {
  assessment: Assessment;
  attempt: RecoveryAttempt | null;
}

/**
 * Ties the analysis engine to a recovery host and the tamper-evident
 * journal: assess -> plan -> execute -> record.
 */
export class SelfHealingController {
  readonly engine: SelfHealingEngine;
  readonly host: RecoveryHost;
  readonly journal: RecoveryJournal | null;
  private readonly degradeLevels = new Map<AgentId, DegradationLevel>();
  private readonly attempts: RecoveryAttempt[] = [];
  private readonly nowFn: () => number;

  constructor(options: ControllerOptions = {}, now: () => number = options.now ?? Date.now) {
    this.nowFn = now;
    this.engine = new SelfHealingEngine(options.config, this.nowFn);
    this.host = options.host ?? this.builtinHost();
    this.journal = options.journalPath ? new RecoveryJournal(options.journalPath) : null;
    this.journal?.load();
    this.replay();
  }

  /** Rebuild in-memory state from the journal (vitals, attempts, degradation). */
  private replay(): void {
    if (!this.journal) return;
    for (const entry of this.journal.all) {
      if (entry.kind === "vitals") {
        const payload = entry.payload as { agentId: AgentId; sample: VitalsSample };
        try {
          this.engine.ingest(payload.agentId, payload.sample);
        } catch {
          // Skip samples the current engine config rejects (e.g. out-of-order
          // replays after a restart action); the journal remains the record.
        }
      } else if (entry.kind === "recovery_attempt") {
        this.attempts.push(entry.payload as RecoveryAttempt);
      } else if (entry.kind === "degradation") {
        const event = entry.payload as { agentId: AgentId; to: DegradationLevel };
        if (event.to === "full") this.degradeLevels.delete(event.agentId);
        else this.degradeLevels.set(event.agentId, event.to);
      }
    }
  }

  ingest(agentId: AgentId, sample: Parameters<SelfHealingEngine["ingest"]>[1]): Assessment {
    const assessment = this.engine.ingest(agentId, sample);
    this.journal?.append("vitals", { agentId, sample, score: assessment.score.overall }, sample.t);
    return assessment;
  }

  /** Assess without healing (read-only). */
  assessOnly(agentId: AgentId): Assessment {
    return this.engine.assess(agentId);
  }

  /** Full snapshot for one agent (assessment + degradation level). */
  snapshot(agentId: AgentId): Assessment & { degradeLevel: DegradationLevel } {
    return { ...this.engine.assess(agentId), degradeLevel: this.degradeLevelOf(agentId) };
  }

  /** Current degradation level for an agent; "full" when unmanaged. */
  degradeLevelOf(agentId: AgentId): DegradationLevel {
    if (!this.engine.hasAgent(agentId)) {
      throw new SharError("UNKNOWN_AGENT", `agent ${agentId} is not registered`);
    }
    return this.degradeLevels.get(agentId) ?? "full";
  }

  /**
   * Assess the agent and, if a detection crosses its severity floor,
   * run the escalation ladder against the host. The full attempt is
   * recorded in the journal and history.
   */
  async assessAndHeal(agentId: AgentId): Promise<HealResult> {
    const assessment = this.engine.assess(agentId);
    const plan = planRecovery(agentId, assessment.detections);
    if (!plan) return { assessment, attempt: null };

    for (const kind of plan.ladder) {
      requireCapability(this.host, kind);
    }
    const attempt = await executeRecovery(plan, this.host, this.nowFn);
    this.attempts.push(attempt);
    this.journal?.append("recovery_attempt", attempt, attempt.finishedAt ?? attempt.startedAt);
    return { assessment, attempt };
  }

  /** Recovery history, newest first. */
  history(agentId?: AgentId): readonly RecoveryAttempt[] {
    const list = agentId ? this.attempts.filter((a) => a.agentId === agentId) : this.attempts;
    return [...list].reverse();
  }

  summary(): {
    agents: AgentId[];
    degradeLevels: Record<string, DegradationLevel>;
    attempts: number;
    recovered: number;
    failed: number;
  } {
    const recovered = this.attempts.filter((a) => a.status === "recovered").length;
    return {
      agents: this.engine.listAgents(),
      degradeLevels: Object.fromEntries(this.degradeLevels),
      attempts: this.attempts.length,
      recovered,
      failed: this.attempts.length - recovered,
    };
  }

  private setDegrade(agentId: AgentId, level: DegradationLevel | null): void {
    const from = this.degradeLevels.get(agentId) ?? "full";
    if (level === null) {
      this.degradeLevels.delete(agentId);
    } else {
      // Degradation only deepens unless explicitly restored.
      const current = this.degradeLevels.get(agentId);
      if (current !== undefined && compareLevels(level, current) < 0) return;
      this.degradeLevels.set(agentId, level);
    }
    const to = this.degradeLevels.get(agentId) ?? "full";
    if (to !== from) {
      this.journal?.append("degradation", { agentId, from, to, reason: "host action", at: this.nowFn() }, this.nowFn());
    }
  }

  /**
   * Built-in host: models recovery against the engine's own state.
   * restart/reinitialize drop the agent's vitals window (a fresh start),
   * isolate deepens degradation to `severe`, degrade sets the requested
   * level. `degrade` is unavailable when the agent is already isolated,
   * which drives real rollback paths through the ladder.
   */
  private builtinHost(): RecoveryHost {
    const requireRegistered = (agentId: string): void => {
      if (!this.engine.hasAgent(agentId)) {
        throw new SharError("UNKNOWN_AGENT", `agent ${agentId} is not registered`);
      }
    };
    const requireNotIsolated = (agentId: string): void => {
      if (this.degradeLevels.get(agentId) === "severe") {
        throw new SharError("CAPABILITY_UNAVAILABLE", `agent ${agentId} is isolated; degrade is unavailable`);
      }
    };
    return {
      restart: async (agentId) => {
        requireRegistered(agentId);
        this.engine.resetWindow(agentId);
        this.setDegrade(agentId, null);
      },
      reinitialize: async (agentId) => {
        requireRegistered(agentId);
        this.engine.resetWindow(agentId);
        this.setDegrade(agentId, null);
      },
      isolate: async (agentId) => {
        requireRegistered(agentId);
        this.setDegrade(agentId, "severe");
      },
      degrade: async (agentId, level) => {
        requireRegistered(agentId);
        requireNotIsolated(agentId);
        this.setDegrade(agentId, level);
      },
      restore: async (agentId, level) => {
        this.setDegrade(agentId, level);
      },
      currentDegradeLevel: async (agentId) => this.degradeLevels.get(agentId) ?? null,
    };
  }
}

/** Ordering helper re-exported for tests and the CLI. */
export { LEVEL_ORDER, type RecoveryActionKind };
