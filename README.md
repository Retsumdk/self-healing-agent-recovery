# self-healing-agent-recovery

Predictive fault detection and automatic recovery for agent fleets: health
scoring, rule-based fault detection, trend-based failure prediction,
escalation-ladder recovery with rollback, graceful degradation, and a
tamper-evident recovery journal. TypeScript, zero runtime dependencies.

## The problem

Agent fleets fail quietly. A worker's error rate creeps from 2% to 30%, its
latency triples, its CPU saturates — and by the time a human (or an
orchestrator) notices, the failure has cascaded into everything downstream.

Existing options force bad trade-offs:

- **Full observability stacks** (Prometheus + alerting + runbooks) detect the
  problem but still route every response through a human or a hand-written
  playbook.
- **Hand-rolled retry loops** act fast but blindly: they retry failures they
  should escalate, keep no auditable history, and cannot degrade gracefully.
- **Kubernetes-style orchestrators** heal the *process*, not the *agent* —
  they know nothing about task success rates, error spikes, or capability
  degradation.

What is missing is a small, embeddable layer that *scores* agent health from
vitals, *detects* faults with explicit rules and evidence, *predicts*
failures from trends before thresholds breach, *recovers* through an ordered
escalation ladder with rollback, and *records* every step in a journal that
provably cannot be tampered with after the fact.

## The solution

`self-healing-agent-recovery` is that layer as a library, a CLI, and an HTTP
service. It is deliberately dependency-free and deterministic — the same
vitals window and clock always produce the same assessment, which makes the
whole pipeline testable and the demo byte-for-byte reproducible in CI.

- **Assess**: every vitals sample (`errorRate`, `latencyMs`, `cpuPct`,
  `memPct`) is scored 0–100 across reliability, performance, and resources,
  then classified healthy / degraded / failing.
- **Detect**: four rule-based detectors (heartbeat loss, error-rate spike,
  latency degradation, resource exhaustion) each emit a severity, a
  confidence, and human-readable evidence — no black boxes.
- **Predict**: least-squares trend fits project each metric forward and
  report threshold breaches (with a confidence from fit quality) inside a
  configurable horizon.
- **Recover**: each fault type maps to an ordered escalation ladder
  (`degrade → restart → isolate`, etc.). The first successful action wins;
  if the whole ladder fails, degradation is rolled back to its pre-attempt
  level. Recovery runs against a pluggable `RecoveryHost`, so the same
  engine drives a simulation, a process supervisor, or your own infra.
- **Degrade gracefully**: agents advertise capabilities and per-level gates
  (`full → mild → moderate → severe`); isolation is a floor, not a cliff.
- **Record**: every vital, degradation, and recovery attempt is appended to
  a JSONL journal whose SHA-256 hash chain makes any post-hoc edit detectable
  (`shar verify` exits 2 on tampering).

## How it works

```
vitals sample
     │
     ▼
SelfHealingEngine ──► scoreVitals (0..100, components)
     │            ──► detectFaults (rules + evidence)
     │            ──► predictBreaches (trend fits vs thresholds)
     ▼
SelfHealingController
     │  planRecovery: worst detection crosses its severity floor?
     ▼
executeRecovery ──► RecoveryHost (degrade / restart / reinitialize / isolate)
     │                first success ends the ladder; exhaustion rolls back
     ▼
RecoveryJournal ──► append-only JSONL + SHA-256 hash chain
```

Determinism is structural: time is injected (`now`), detection and prediction
are pure functions of `(samples, now)`, and the demo's output is
diff-enforced against a checked-in constant, so any behavioral regression
fails the build instead of shipping silently.

## Getting started

Requires Node >= 18 (or Bun >= 1.1).

```bash
git clone https://github.com/Retsumdk/self-healing-agent-recovery.git
cd self-healing-agent-recovery
npm install        # installs devDependencies; "prepare" builds dist/
npm run build      # tsc -> dist/
npm test           # 56 tests across 7 suites (bun test)
```

Install straight from GitHub (npm runs the `prepare` build automatically):

```bash
npm install github:Retsumdk/self-healing-agent-recovery
```

With Bun, git-dependency lifecycle scripts are blocked by default, so trust
the package once after adding it:

```bash
bun add github:Retsumdk/self-healing-agent-recovery
bun pm trust self-healing-agent-recovery
```

## Library example

```ts
import { SelfHealingController } from "self-healing-agent-recovery";

const controller = new SelfHealingController({
  journalPath: "shar.jsonl", // tamper-evident history (optional)
  // host: mySupervisor,     // plug in your own restart/isolate machinery
});

// Feed vitals as they arrive.
const assessment = controller.ingest("worker-1", {
  t: Date.now(),
  errorRate: 0.31,   // 31% of tasks failing
  latencyMs: 1700,
  cpuPct: 70,
  memPct: 85,
});

console.log(assessment.status);  // "failing"
console.log(assessment.score);   // { overall: 43.1, components: [...] }
console.log(assessment.predictions); // trend breaches inside the horizon

// Assess and, if a detection crosses its severity floor, run the ladder.
const { attempt } = await controller.assessAndHeal("worker-1");
console.log(attempt);
// {
//   id: "ra-worker-1-1700000120000",
//   faultType: "error_rate_spike",
//   status: "recovered",
//   steps: [{ action: { kind: "degrade" }, ok: true }],
//   rollbackPerformed: false,
// }
```

Point the controller at your own infrastructure by implementing
`RecoveryHost` (`restart`, `reinitialize`, `isolate`, `degrade`, `restore`,
`currentDegradeLevel`) and passing it via `host`.

## CLI

```bash
shar demo [dir]                 # deterministic end-to-end scenario (writes a journal)
shar status --journal <path>    # one-line status per journaled agent
shar report --journal <path>    # full report: vitals, detections, predictions
shar verify --journal <path>    # journal hash-chain integrity (exit 2 on tampering)
shar serve --journal <path> [--port 7310] [--token <secret>]
```

Exit codes: `0` ok, `1` runtime error, `2` journal corrupt / usage,
`3` unknown agent or missing host capability, `4` validation, `5` io.

`shar demo` prints the whole pipeline in action:

```
ingesting 12 vitals samples for worker-1 (10s intervals):
  t+000s errorRate=0.01 latency=180ms cpu=22% -> score=98.4 (healthy)
  ...
  t+110s errorRate=0.50 latency=2270ms cpu=88% -> score=26.1 (failing)

assessAndHeal at t+120s:
  agent worker-1 | status=failing | score=26.1 | degrade=mild | detections=[error_rate_spike:high, latency_degradation:medium, resource_exhaustion:high] | predictions=4
  ra-worker-1-1700000120000 | error_rate_spike | RECOVERED | ladder: degrade | rollback=no

post-recovery state:
  agents=worker-1 recovered=1 failed=0
  degradeLevels={"worker-1":"mild"}
  journal entries=14 integrity ok=true
```

## HTTP API

Start with `shar serve --journal <path> --token <secret>`.

| Route | Auth | Description |
| --- | --- | --- |
| `GET /health` | none | liveness |
| `GET /agents` | none | agent ids, degrade levels, attempt counters |
| `GET /agents/:id` | none | latest assessment (JSON, or `?format=text`) |
| `GET /report` | none | plain-text report for every agent |
| `GET /verify` | none | journal integrity |
| `POST /vitals` | bearer | ingest `{ agentId, sample }` |
| `POST /heal/:id` | bearer | assess + run the recovery ladder |

Writes require `Authorization: Bearer <token>` (constant-time comparison);
reads are open by design.

```bash
curl -X POST localhost:7310/vitals \
  -H "Authorization: Bearer $SHAR_TOKEN" \
  -H "content-type: application/json" \
  -d '{"agentId":"worker-1","sample":{"t":1700000120000,"errorRate":0.02,"latencyMs":200,"cpuPct":25,"memPct":35}}'
```

## Scope

This package heals *logical* agents: it decides **what** to do (degrade,
restart, isolate) and **when**, and keeps tamper-evident records. The
`RecoveryHost` you supply decides **how** a restart or isolation physically
happens. It is not a process supervisor, a metrics pipeline, or a scheduler;
it is the decision-and-audit layer between them.

## License

MIT — see [LICENSE](LICENSE).
