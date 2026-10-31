import { describe, test, expect, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RecoveryJournal, GENESIS_HASH } from "../src/journal.js";
import type { RecoveryAttempt } from "../src/types.js";

const dir = mkdtempSync("/tmp/shar-journal-");
afterEach(() => {
  for (const f of ["a.jsonl", "b.jsonl"]) rmSync(join(dir, f), { force: true });
});

const attempt = (id: string): RecoveryAttempt => ({
  id,
  agentId: "a",
  faultType: "error_rate_spike",
  severity: "high",
  startedAt: 100,
  finishedAt: 200,
  status: "recovered",
  steps: [{ action: { kind: "degrade" }, ok: true }],
  rollbackPerformed: false,
});

describe("RecoveryJournal", () => {
  test("chains hashes from genesis", () => {
    const j = new RecoveryJournal(join(dir, "a.jsonl"));
    const e0 = j.append("recovery_attempt", attempt("1"), 10);
    const e1 = j.append("degradation", { agentId: "a", from: "full", to: "mild", reason: "r", at: 20 }, 20);
    expect(e0.seq).toBe(0);
    expect(e0.prevHash).toBe(GENESIS_HASH);
    expect(e1.prevHash).toBe(e0.hash);
    expect(j.verify()).toEqual({ ok: true, entries: 2, badAt: null, reason: null });
  });

  test("persists to JSONL and rehydrates with identical hashes", () => {
    const path = join(dir, "b.jsonl");
    const j = new RecoveryJournal(path);
    j.append("recovery_attempt", attempt("1"), 10);
    j.append("recovery_attempt", attempt("2"), 20);
    const lines = readFileSync(path, "utf8").trim().split("\n");
    expect(lines).toHaveLength(2);
    const j2 = new RecoveryJournal(path);
    j2.load();
    expect(j2.all).toHaveLength(2);
    expect(j2.all[1]!.hash).toBe(j.all[1]!.hash);
    expect(j2.verify().ok).toBe(true);
  });

  test("detects a tampered payload", () => {
    const path = join(dir, "a.jsonl");
    const j = new RecoveryJournal(path);
    j.append("recovery_attempt", attempt("1"), 10);
    j.append("recovery_attempt", attempt("2"), 20);
    const lines = readFileSync(path, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    (lines[0]!.payload as Record<string, unknown>).severity = "low";
    writeFileSync(path, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    const j2 = new RecoveryJournal(path);
    expect(() => j2.load()).toThrow(/integrity check at seq 0/);
  });

  test("rejects malformed JSON with a coded error", () => {
    const path = join(dir, "b.jsonl");
    writeFileSync(path, "{not json}\n");
    expect(() => new RecoveryJournal(path).load()).toThrow(/not valid JSON/);
  });

  test("requires a path", () => {
    expect(() => new RecoveryJournal("")).toThrow(/path is required/);
  });
});
