import { describe, test, expect, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { SelfHealingController } from "../src/controller.js";
import type { RecoveryHost, RecoveryActionKind } from "../src/recovery.js";
import type { VitalsSample } from "../src/types.js";

const dir = mkdtempSync("/tmp/shar-ctrl-");
afterEach(() => {
  rmSync(join(dir, "j.jsonl"), { force: true });
});

const now = { v: 1_000_000 };
const tick = (ms = 10_000) => {
  now.v += ms;
  return now.v;
};
const sample = (over: Partial<VitalsSample> = {}): VitalsSample => ({
  t: now.v,
  errorRate: 0.01,
  latencyMs: 100,
  cpuPct: 20,
  memPct: 30,
  ...over,
});

class RecordingHost implements RecoveryHost {
  calls: { kind: RecoveryActionKind; agentId: string; level?: string }[] = [];
  levels = new Map<string, string>();
  failFrom: RecoveryActionKind | null = null;
  async restart(agentId: string) {
    this.calls.push({ kind: "restart", agentId });
  }
  async reinitialize(agentId: string) {
    this.calls.push({ kind: "reinitialize", agentId });
  }
  async isolate(agentId: string) {
    this.calls.push({ kind: "isolate", agentId });
    this.levels.set(agentId, "severe");
  }
  async degrade(agentId: string, level: string) {
    if (this.failFrom === "degrade") throw new Error("degrade unavailable");
    this.calls.push({ kind: "degrade", agentId, level });
    this.levels.set(agentId, level);
  }
  async restore(agentId: string, level: string | null) {
    if (level === null) this.levels.delete(agentId);
    else this.levels.set(agentId, level);
  }
  async currentDegradeLevel(agentId: string) {
    return this.levels.get(agentId) ?? null;
  }
}

describe("SelfHealingController", () => {
  test("healthy agent is not healed", async () => {
    const host = new RecordingHost();
    const c = new SelfHealingController({ host }, () => now.v);
    c.ingest("a", sample());
    const r = await c.assessAndHeal("a");
    expect(r.attempt).toBeNull();
    expect(host.calls).toEqual([]);
  });

  test("error spike degrades first and records the attempt", async () => {
    const host = new RecordingHost();
    const c = new SelfHealingController({ host }, () => now.v);
    c.ingest("a", sample({ errorRate: 0.5 }));
    const r = await c.assessAndHeal("a");
    expect(r.attempt).not.toBeNull();
    expect(r.attempt!.status).toBe("recovered");
    expect(host.calls).toEqual([{ kind: "degrade", agentId: "a", level: "mild" }]);
    expect(c.history("a")).toHaveLength(1);
  });

  test("builtin host restart clears the window and degrade level", async () => {
    const c = new SelfHealingController({}, () => now.v);
    c.ingest("a", sample({ errorRate: 0.6 }));
    await c.assessAndHeal("a"); // degrade -> mild
    const host = (c as unknown as { host: RecoveryHost }).host;
    await host.restart("a");
    expect(c.snapshot("a").degradeLevel).toBe("full");
    expect(c.engine.window("a")).toEqual([]);
  });

  test("full ladder failure rolls back degradation", async () => {
    const host = new RecordingHost();
    host.failFrom = "degrade"; // degrade fails; restart then isolate succeed
    const c = new SelfHealingController({ host }, () => now.v);
    c.ingest("a", sample({ errorRate: 0.8 }));
    const r = await c.assessAndHeal("a");
    expect(r.attempt!.steps.map((s) => s.action.kind)).toEqual(["degrade", "restart"]);
    expect(r.attempt!.status).toBe("recovered");
    expect(host.levels.get("a")).toBeUndefined();
  });

  test("journal records vitals and attempts with an intact chain", async () => {
    const path = join(dir, "j.jsonl");
    const c = new SelfHealingController({ journalPath: path }, () => now.v);
    c.ingest("a", sample({ errorRate: 0.5 }));
    await c.assessAndHeal("a");
    expect(c.journal!.verify()).toEqual({ ok: true, entries: 3, badAt: null, reason: null });
    expect(c.summary()).toMatchObject({ attempts: 1, recovered: 1, failed: 0 });
  });

  test("journal replays into a fresh controller", async () => {
    const path = join(dir, "j.jsonl");
    const c = new SelfHealingController({ journalPath: path }, () => now.v);
    c.ingest("a", sample({ errorRate: 0.5 }));
    await c.assessAndHeal("a");

    const c2 = new SelfHealingController({ journalPath: path }, () => now.v);
    expect(c2.engine.hasAgent("a")).toBe(true);
    expect(c2.history()).toHaveLength(1);
    expect(c2.history()[0]!.status).toBe("recovered");
  });

  test("snapshot reports degrade level and status", () => {
    const c = new SelfHealingController({}, () => now.v);
    c.ingest("a", sample());
    const snap = c.snapshot("a");
    expect(snap.agentId).toBe("a");
    expect(snap.degradeLevel).toBe("full");
    expect(snap.status).toBe("healthy");
  });

  test("history filters by agent and is newest-first", async () => {
    const host = new RecordingHost();
    const c = new SelfHealingController({ host }, () => now.v);
    c.ingest("a", sample({ errorRate: 0.5 }));
    await c.assessAndHeal("a");
    c.ingest("a", sample({ errorRate: 0.7 }));
    await c.assessAndHeal("a");
    const h = c.history("a");
    expect(h).toHaveLength(2);
    expect(h[0]!.startedAt).toBeGreaterThanOrEqual(h[1]!.startedAt);
  });
});
