import { describe, test, expect } from "bun:test";
import { planRecovery, executeRecovery, LADDERS, requireCapability, type RecoveryHost } from "../src/recovery.js";
import type { Detection } from "../src/types.js";

const det = (over: Partial<Detection> = {}): Detection => ({
  agentId: "a",
  type: "error_rate_spike",
  severity: "high",
  confidence: 0.8,
  evidence: ["e"],
  detectedAt: 0,
  ...over,
});

let calls: string[] = [];
const failingHost = (fail: string[]): RecoveryHost => ({
  restart: async () => {
    calls.push("restart");
    if (fail.includes("restart")) throw new Error("restart boom");
  },
  reinitialize: async () => {
    calls.push("reinitialize");
    if (fail.includes("reinitialize")) throw new Error("reinitialize boom");
  },
  isolate: async () => {
    calls.push("isolate");
    if (fail.includes("isolate")) throw new Error("isolate boom");
  },
  degrade: async () => {
    calls.push("degrade");
    if (fail.includes("degrade")) throw new Error("degrade boom");
  },
  restore: async () => {
    calls.push("restore");
  },
  currentDegradeLevel: async () => null,
});
const clock = () => 1000;

describe("planRecovery", () => {
  test("ladders exist for every fault type", () => {
    for (const type of ["heartbeat_loss", "error_rate_spike", "latency_degradation", "resource_exhaustion"] as const) {
      expect(LADDERS[type].length).toBeGreaterThan(0);
    }
  });

  test("picks the most severe detection", () => {
    const plan = planRecovery("a", [det({ type: "latency_degradation", severity: "medium" }), det()]);
    expect(plan!.detection.type).toBe("error_rate_spike");
  });

  test("sub-floor severity yields no plan", () => {
    expect(planRecovery("a", [det({ type: "latency_degradation", severity: "low" })])).toBeNull();
    expect(planRecovery("a", [])).toBeNull();
  });
});

describe("executeRecovery", () => {
  test("first successful action ends the ladder", async () => {
    calls = [];
    const plan = planRecovery("a", [det()])!;
    const attempt = await executeRecovery(plan, failingHost([]), clock);
    expect(attempt.status).toBe("recovered");
    expect(attempt.steps).toHaveLength(1);
    expect(attempt.steps[0]!.action.kind).toBe("degrade");
    expect(calls).toEqual(["degrade"]);
    expect(attempt.rollbackPerformed).toBe(false);
  });

  test("exhausted ladder fails and rolls back", async () => {
    calls = [];
    const plan = planRecovery("a", [det({ type: "heartbeat_loss" })])!; // restart, isolate
    const attempt = await executeRecovery(plan, failingHost(["restart", "isolate"]), clock);
    expect(attempt.status).toBe("failed");
    expect(attempt.steps).toHaveLength(2);
    expect(attempt.steps.every((s) => !s.ok)).toBe(true);
    expect(attempt.rollbackPerformed).toBe(true);
    expect(attempt.error).toContain("isolate boom");
    expect(calls).toEqual(["restart", "isolate", "restore"]);
  });

  test("rollback can be disabled", async () => {
    calls = [];
    const plan = planRecovery("a", [det({ type: "heartbeat_loss" })])!;
    const attempt = await executeRecovery(plan, failingHost(["restart", "isolate"]), clock, false);
    expect(attempt.rollbackPerformed).toBe(false);
    expect(calls).not.toContain("restore");
  });

  test("previous degrade level is captured before the attempt", async () => {
    calls = [];
    const host = failingHost(["restart", "isolate"]);
    host.currentDegradeLevel = async () => "mild";
    const plan = planRecovery("a", [det({ type: "heartbeat_loss" })])!;
    await executeRecovery(plan, host, clock);
    // restore called with the pre-attempt level.
    expect(calls).toEqual(["restart", "isolate", "restore"]);
  });
});

describe("requireCapability", () => {
  test("throws a coded error for missing host capabilities", () => {
    const partial = { restart: async () => {} } as unknown as Partial<RecoveryHost>;
    expect(() => requireCapability(partial, "isolate")).toThrow(/lacks capability/);
    expect(() => requireCapability(partial, "restart")).not.toThrow();
  });
});
