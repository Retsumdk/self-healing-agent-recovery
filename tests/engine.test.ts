import { describe, test, expect } from "bun:test";
import { SelfHealingEngine } from "../src/engine.js";
import { SharError } from "../src/errors.js";
import type { VitalsSample } from "../src/types.js";

const sample = (t: number, over: Partial<VitalsSample> = {}): VitalsSample => ({
  t,
  errorRate: 0.01,
  latencyMs: 100,
  cpuPct: 20,
  memPct: 30,
  ...over,
});

describe("SelfHealingEngine", () => {
  test("ingest returns a full assessment", () => {
    const e = new SelfHealingEngine({}, () => 10_000);
    const a = e.ingest("a", sample(0, { errorRate: 0 }));
    expect(a.status).toBe("healthy");
    expect(a.score.overall).toBe(100);
    expect(a.detections).toEqual([]);
    expect(a.predictions).toEqual([]);
  });

  test("sliding window evicts oldest samples", () => {
    const e = new SelfHealingEngine({ windowSize: 3 }, () => 0);
    for (let i = 0; i < 5; i++) e.ingest("a", sample(i * 1000));
    expect(e.window("a").map((s) => s.t)).toEqual([2000, 3000, 4000]);
  });

  test("rejects out-of-order samples", () => {
    const e = new SelfHealingEngine({}, () => 0);
    e.ingest("a", sample(1000));
    expect(() => e.ingest("a", sample(500))).toThrow(/older than the latest sample/);
  });

  test("validates sample fields", () => {
    const e = new SelfHealingEngine({}, () => 0);
    expect(() => e.ingest("a", sample(0, { errorRate: 1.5 }))).toThrow(SharError);
    expect(() => e.ingest("a", sample(0, { cpuPct: -1 }))).toThrow(/cpuPct/);
    expect(() => e.ingest("a", sample(0, { latencyMs: Number.NaN }))).toThrow(/finite/);
  });

  test("unknown agents raise UNKNOWN_AGENT", () => {
    const e = new SelfHealingEngine({}, () => 0);
    expect(() => e.assess("ghost")).toThrow(SharError);
    expect(() => e.window("ghost")).toThrow(SharError);
    expect(() => e.resetWindow("ghost")).toThrow(SharError);
  });

  test("resetWindow clears history (post-restart semantics)", () => {
    const e = new SelfHealingEngine({}, () => 0);
    e.ingest("a", sample(0));
    e.resetWindow("a");
    expect(e.window("a")).toEqual([]);
  });

  test("trendSummary formats per-minute slopes", () => {
    const e = new SelfHealingEngine({}, () => 0);
    e.ingest("a", sample(0, { cpuPct: 10 }));
    e.ingest("a", sample(60_000, { cpuPct: 20 }));
    const t = e.trendSummary("a");
    expect(t.cpuPct).toBe("+10/min (r2 1)");
  });

  test("listAgents sorts ids", () => {
    const e = new SelfHealingEngine({}, () => 0);
    e.ingest("b", sample(0));
    e.ingest("a", sample(0));
    expect(e.listAgents()).toEqual(["a", "b"]);
  });
});
