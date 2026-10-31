/**
 * Byte-exact output of `runDemo()` (also printed by `shar demo`).
 * Diff-enforced in CI via scripts/verify-demo.ts - any behavioral
 * regression in the pipeline changes this constant and fails the build.
 */
export const DEMO_OUTPUT = `== self-healing-agent-recovery demo ==

ingesting 12 vitals samples for worker-1 (10s intervals):
  t+000s errorRate=0.01 latency=180ms cpu=22% -> score=98.4 (healthy)
  t+010s errorRate=0.01 latency=370ms cpu=28% -> score=97.3 (healthy)
  t+020s errorRate=0.02 latency=560ms cpu=34% -> score=94.6 (healthy)
  t+030s errorRate=0.02 latency=750ms cpu=40% -> score=93.4 (healthy)
  t+040s errorRate=0.04 latency=940ms cpu=46% -> score=89.0 (healthy)
  t+050s errorRate=0.08 latency=1130ms cpu=52% -> score=81.4 (healthy)
  t+060s errorRate=0.14 latency=1320ms cpu=58% -> score=70.6 (healthy)
  t+070s errorRate=0.22 latency=1510ms cpu=64% -> score=52.9 (degraded)
  t+080s errorRate=0.30 latency=1700ms cpu=70% -> score=43.1 (degraded)
  t+090s errorRate=0.38 latency=1890ms cpu=76% -> score=37.4 (failing)
  t+100s errorRate=0.44 latency=2080ms cpu=82% -> score=31.8 (failing)
  t+110s errorRate=0.50 latency=2270ms cpu=88% -> score=26.1 (failing)

assessAndHeal at t+120s:
  agent worker-1 | status=failing | score=26.1 | degrade=mild | detections=[error_rate_spike:high, latency_degradation:medium, resource_exhaustion:high] | predictions=4
  ra-worker-1-1700000120000 | error_rate_spike | RECOVERED | ladder: degrade | rollback=no

post-recovery state:
  agents=worker-1 recovered=1 failed=0
  degradeLevels={"worker-1":"mild"}
  journal entries=14 integrity ok=true`;
