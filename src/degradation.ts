import type { DegradationLevel } from "./types.js";

export type { DegradationLevel };

export const LEVEL_ORDER: Readonly<Record<DegradationLevel, number>> = {
  full: 0,
  mild: 1,
  moderate: 2,
  severe: 3,
};

export function compareLevels(a: DegradationLevel, b: DegradationLevel): number {
  return LEVEL_ORDER[a] - LEVEL_ORDER[b];
}

export interface DegradationPolicy {
  /** Capabilities an agent offers; keys of the gate map. */
  capabilities: readonly string[];
  /** Which capabilities stay available at each level below `full`. */
  gates: Readonly<Record<Exclude<DegradationLevel, "full">, readonly string[]>>;
}

export const DEFAULT_POLICY: DegradationPolicy = {
  capabilities: ["ingest", "query", "delegate", "learn"],
  gates: {
    mild: ["ingest", "query", "delegate", "learn"],
    moderate: ["ingest", "query", "delegate"],
    severe: ["ingest", "query"],
  },
};

export function allowedCapabilities(
  policy: DegradationPolicy,
  level: DegradationLevel,
): string[] {
  if (level === "full") return [...policy.capabilities];
  const allowed = policy.gates[level] ?? [];
  return policy.capabilities.filter((c) => allowed.includes(c));
}

/** Tracks per-agent degradation levels and emits journalable change events. */
export class DegradationManager {
  private readonly levels = new Map<string, DegradationLevel>();

  level(agentId: string): DegradationLevel {
    return this.levels.get(agentId) ?? "full";
  }

  /** Move an agent to a level; returns null when nothing changed. */
  set(agentId: string, level: DegradationLevel, now: number, reason: string):
    { agentId: string; from: DegradationLevel; to: DegradationLevel; reason: string; at: number } | null {
    const from = this.level(agentId);
    if (from === level) return null;
    this.levels.set(agentId, level);
    return { agentId, from, to: level, reason, at: now };
  }
}
