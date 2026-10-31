#!/usr/bin/env bun
/**
 * CI gate: recompute the deterministic demo and diff it against the
 * checked-in constant. Exits non-zero on any drift.
 */
import { runDemo } from "../src/demo.js";
import { DEMO_OUTPUT } from "../src/demo-output.js";

const actual = await runDemo();
if (actual !== DEMO_OUTPUT) {
  console.error("demo drift: output differs from src/demo-output.ts");
  const a = actual.split("\n");
  const e = DEMO_OUTPUT.split("\n");
  for (let i = 0; i < Math.max(a.length, e.length); i++) {
    if (a[i] !== e[i]) {
      console.error(`line ${i + 1}:`);
      console.error(`  expected: ${e[i] ?? "<missing>"}`);
      console.error(`  actual:   ${a[i] ?? "<missing>"}`);
    }
  }
  process.exit(1);
}
console.log(`demo verified: ${DEMO_OUTPUT.split("\n").length} lines identical`);
