import type { RecoveryAttempt } from "./types.js";
import type { Assessment } from "./engine.js";
import type { DegradationLevel } from "./types.js";

function fmtTime(ts: number): string {
  return new Date(ts).toISOString().replace("T", " ").replace("Z", " UTC");
}

/** One-line status for a single agent assessment. */
export function renderStatus(assessment: Assessment, degradeLevel: DegradationLevel): string {
  const parts = assessment.detections.map((d) => `${d.type}:${d.severity}`);
  return [
    `agent ${assessment.agentId}`,
    `status=${assessment.status}`,
    `score=${assessment.score.overall.toFixed(1)}`,
    `degrade=${degradeLevel}`,
    assessment.detections.length > 0 ? `detections=[${parts.join(", ")}]` : "detections=[]",
    `predictions=${assessment.predictions.length}`,
  ].join(" | ");
}

/** Multi-line full assessment (components, evidence, predictions). */
export function renderAssessment(assessment: Assessment, degradeLevel: DegradationLevel): string {
  const lines: string[] = [];
  lines.push(`Agent ${assessment.agentId} @ ${fmtTime(assessment.at)}`);
  lines.push(
    `vitals: errorRate=${assessment.errorRate.toFixed(2)} latency=${Math.round(assessment.latencyMs)}ms cpu=${assessment.cpuPct}% mem=${assessment.memPct}%`,
  );
  lines.push(
    `score: ${assessment.score.overall.toFixed(1)} (${assessment.status}) degrade=${degradeLevel}`,
  );
  for (const c of assessment.score.components) {
    lines.push(`  ${(c.label + ":").padEnd(13)} ${c.value.toFixed(1)}`);
  }
  if (assessment.detections.length === 0) {
    lines.push("detections: none");
  } else {
    lines.push(`detections: ${assessment.detections.length}`);
    for (const d of assessment.detections) {
      lines.push(`  [${d.severity}] ${d.type} (confidence ${d.confidence.toFixed(2)})`);
      for (const e of d.evidence) lines.push(`    - ${e}`);
    }
  }
  if (assessment.predictions.length === 0) {
    lines.push("predictions: none inside horizon");
  } else {
    lines.push(`predictions: ${assessment.predictions.length}`);
    for (const p of assessment.predictions) {
      lines.push(
        `  ${p.metric} breaches ${p.threshold} at ${fmtTime(p.breachAt)} (confidence ${p.confidence.toFixed(2)})`,
      );
      lines.push(`    - ${p.evidence}`);
    }
  }
  return lines.join("\n");
}

/** One-line summary of a recovery attempt. */
export function renderAttempt(attempt: RecoveryAttempt): string {
  const steps = attempt.steps
    .map((s) => `${s.action.kind}${s.ok ? "" : "(failed)"}`)
    .join(" -> ");
  return [
    attempt.id,
    attempt.faultType,
    attempt.status.toUpperCase(),
    `ladder: ${steps || "empty"}`,
    attempt.rollbackPerformed ? "rollback=yes" : "rollback=no",
  ].join(" | ");
}
