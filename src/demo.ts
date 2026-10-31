import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SelfHealingController } from "./controller.js";
import { renderAttempt, renderStatus } from "./report.js";
import type { VitalsSample } from "./types.js";

/**
 * Deterministic end-to-end scenario: a worker degrades over 12 samples,
 * the detector fires, the escalation ladder degrades then restarts it,
 * and the tamper-evident journal records everything. The printed output
 * is diff-enforced against the constant in demo-output.ts so any
 * regression surfaces in CI.
 */
export async function runDemo(dir?: string): Promise<string> {
  const t0 = 1_700_000_000_000;
  let now = t0;
  const clock = (): number => now;

  const journalPath = dir
    ? join(dir, "shar-demo.jsonl")
    : join(mkdtempSync(join(tmpdir(), "shar-demo-")), "shar-demo.jsonl");

  const controller = new SelfHealingController({ now: clock, journalPath });

  const errorRates = [0.01, 0.01, 0.02, 0.02, 0.04, 0.08, 0.14, 0.22, 0.3, 0.38, 0.44, 0.5];
  const samples: VitalsSample[] = errorRates.map((errorRate, i) => ({
    t: t0 + i * 10_000,
    errorRate,
    latencyMs: 180 + i * 190,
    cpuPct: 22 + i * 6,
    memPct: 30 + i * 5,
  }));

  const lines: string[] = [];
  const log = (line: string): void => {
    lines.push(line);
  };

  log("== self-healing-agent-recovery demo ==");
  log("");
  log("ingesting 12 vitals samples for worker-1 (10s intervals):");
  for (const sample of samples) {
    now = sample.t;
    const a = controller.ingest("worker-1", sample);
    log(
      `  t+${String((sample.t - t0) / 1000).padStart(3, "0")}s errorRate=${sample.errorRate.toFixed(2)} ` +
        `latency=${sample.latencyMs}ms cpu=${sample.cpuPct}% -> score=${a.score.overall.toFixed(1)} (${a.status})`,
    );
  }

  log("");
  now = t0 + 120_000;
  log("assessAndHeal at t+120s:");
  const result = await controller.assessAndHeal("worker-1");
  log(`  ${renderStatus(result.assessment, controller.degradeLevelOf("worker-1"))}`);
  if (result.attempt) {
    log(`  ${renderAttempt(result.attempt)}`);
  }

  log("");
  log("post-recovery state:");
  const post = controller.summary();
  log(`  agents=${post.agents.join(",")} recovered=${post.recovered} failed=${post.failed}`);
  log(`  degradeLevels=${JSON.stringify(post.degradeLevels)}`);
  log(
    `  journal entries=${controller.journal?.all.length ?? 0} ` +
      `integrity ok=${controller.journal?.verify().ok ?? false}`,
  );

  if (!dir) rmSync(dirname(journalPath), { recursive: true, force: true });
  return lines.join("\n");
}
