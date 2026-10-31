#!/usr/bin/env node
/**
 * shar - self-healing agent recovery CLI
 *
 * Commands:
 *   demo [dir]                       Run the deterministic demo (writes journal to dir)
 *   status --journal <path>          Print the latest status of every journaled agent
 *   report --journal <path>          Print the full multi-line report
 *   verify --journal <path>          Verify journal hash-chain integrity
 *   serve --journal <path> [--port N] [--token T]
 *                                    Start the HTTP API
 *
 * Exit codes: 0 ok | 2 journal corrupt | 4 validation | 5 io
 */
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { SharError } from "./errors.js";
import { SelfHealingController } from "./controller.js";
import { startServer } from "./server.js";
import { runDemo } from "./demo.js";
import { renderAssessment, renderStatus } from "./report.js";

function usage(): never {
  console.error(`shar - self-healing agent recovery

Commands:
  demo [dir]                 Run the deterministic demo (journal written to <dir>/shar-demo.jsonl)
  status --journal <path>    Latest status for every journaled agent
  report --journal <path>    Full report (vitals, detections, predictions, attempts)
  verify --journal <path>    Verify the journal hash chain
  serve --journal <path> [--port 7310] [--token <secret>]

Exit codes: 0 ok | 2 journal corrupt | 4 validation | 5 io`);
  process.exit(2);
}

function journalArg(): string {
  const { values } = parseArgs({
    strict: true,
    args: process.argv.slice(3),
    options: { journal: { type: "string" }, port: { type: "string", default: "7310" }, token: { type: "string" } },
  });
  if (!values.journal) usage();
  return resolve(values.journal);
}

export async function run(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  try {
    switch (command) {
      case "demo": {
        const out = await runDemo(rest[0]);
        console.log(out);
        return 0;
      }
      case "status":
      case "report": {
        const controller = new SelfHealingController({ journalPath: journalArg() });
        const agents = controller.summary().agents;
        if (agents.length === 0) {
          console.log("no agents in journal");
          return 0;
        }
        for (const agentId of agents) {
          const assessment = controller.assessOnly(agentId);
          const level = controller.degradeLevelOf(agentId);
          console.log(command === "status" ? renderStatus(assessment, level) : renderAssessment(assessment, level));
        }
        return 0;
      }
      case "verify": {
        const controller = new SelfHealingController({ journalPath: journalArg() });
        const integrity = controller.journal?.verify();
        console.log(JSON.stringify(integrity));
        return integrity?.ok ? 0 : 2;
      }
      case "serve": {
        const journalPath = journalArg();
        const { values } = parseArgs({
          strict: true,
          args: rest,
          options: { journal: { type: "string" }, port: { type: "string", default: "7310" }, token: { type: "string" } },
        });
        const port = Number.parseInt(values.port ?? "7310", 10);
        const controller = new SelfHealingController({ journalPath });
        const { close } = startServer({ port, token: values.token, controller });
        console.log(`shar serving on :${port} (journal ${journalPath})`);
        process.on("SIGINT", () => {
          close();
          process.exit(0);
        });
        await new Promise(() => {});
        return 0;
      }
      case "help":
      case "--help":
      case "-h":
      case undefined:
        usage();
        return 2;
      default:
        console.error(`unknown command: ${command}`);
        usage();
        return 2;
    }
  } catch (err) {
    if (err instanceof SharError) {
      console.error(`${err.code}: ${err.message}`);
      return err.exitCode;
    }
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

/* Re-export for library consumers and tests. */
export { SelfHealingController } from "./controller.js";
