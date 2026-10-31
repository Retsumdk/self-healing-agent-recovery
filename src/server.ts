/**
 * Zero-dependency HTTP API over a SelfHealingController.
 *
 * Reads (no auth):   GET /health | /agents | /agents/:id | /report | /verify
 * Writes (bearer):   POST /vitals | POST /heal/:agentId
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { SharError } from "./errors.js";
import type { SelfHealingController } from "./controller.js";
import type { VitalsSample } from "./types.js";
import { renderAssessment, renderAttempt, renderStatus } from "./report.js";

export interface ServerOptions {
  port: number;
  token?: string | undefined;
  controller: SelfHealingController;
}

function bearerOk(req: IncomingMessage, token: string | undefined): boolean {
  if (!token) return false;
  const header = req.headers.authorization ?? "";
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) return false;
  const a = Buffer.from(match[1]!);
  const b = Buffer.from(token);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, null, 2));
}

function parseVitals(raw: string): { agentId: string; sample: VitalsSample } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new SharError("VALIDATION", "request body is not valid JSON");
  }
  const body = parsed as { agentId?: unknown; sample?: Record<string, unknown> };
  if (typeof body.agentId !== "string" || body.agentId === "") {
    throw new SharError("VALIDATION", "agentId must be a non-empty string");
  }
  const s = body.sample ?? {};
  const num = (k: string): number => {
    const v = (s as Record<string, unknown>)[k];
    if (typeof v !== "number" || !Number.isFinite(v)) throw new SharError("VALIDATION", `sample.${k} must be a finite number`);
    return v;
  };
  return {
    agentId: body.agentId,
    sample: {
      t: num("t"),
      errorRate: num("errorRate"),
      latencyMs: num("latencyMs"),
      cpuPct: num("cpuPct"),
      memPct: num("memPct"),
    },
  };
}

export function startServer(options: ServerOptions): { server: Server; close: () => void } {
  const { port, token, controller } = options;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    const path = url.pathname;
    try {
      if (req.method === "GET" && path === "/health") {
        sendJson(res, 200, { ok: true });
        return;
      }
      if (req.method === "GET" && path === "/agents") {
        sendJson(res, 200, controller.summary());
        return;
      }
      if (req.method === "GET" && path === "/verify") {
        sendJson(res, 200, controller.journal?.verify() ?? { ok: true, entries: 0, badAt: null, reason: "no journal configured" });
        return;
      }
      const agentMatch = /^\/agents\/([^/]+)$/.exec(path);
      if (req.method === "GET" && agentMatch) {
        const agentId = decodeURIComponent(agentMatch[1]!);
        const assessment = controller.assessOnly(agentId);
        const format = url.searchParams.get("format");
        if (format === "text") {
          res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
          res.end(renderAssessment(assessment, controller.degradeLevelOf(agentId)) + "\n");
        } else {
          sendJson(res, 200, { ...assessment, degradeLevel: controller.degradeLevelOf(agentId) });
        }
        return;
      }
      if (req.method === "GET" && path === "/report") {
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
        const lines: string[] = [];
        for (const agentId of controller.summary().agents) {
          const assessment = controller.assessOnly(agentId);
          lines.push(renderStatus(assessment, controller.degradeLevelOf(agentId)));
          for (const attempt of controller.history(agentId)) lines.push("  " + renderAttempt(attempt));
        }
        res.end(lines.length > 0 ? lines.join("\n") + "\n" : "no agents\n");
        return;
      }
      if (req.method === "POST" && path === "/vitals") {
        if (!bearerOk(req, token)) {
          sendJson(res, 401, { error: "missing or invalid bearer token" });
          return;
        }
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const { agentId, sample } = parseVitals(Buffer.concat(chunks).toString("utf8"));
        const assessment = controller.ingest(agentId, sample);
        sendJson(res, 200, assessment);
        return;
      }
      const healMatch = /^\/heal\/([^/]+)$/.exec(path);
      if (req.method === "POST" && healMatch) {
        if (!bearerOk(req, token)) {
          sendJson(res, 401, { error: "missing or invalid bearer token" });
          return;
        }
        const agentId = decodeURIComponent(healMatch[1]!);
        const result = await controller.assessAndHeal(agentId);
        sendJson(res, 200, result);
        return;
      }
      sendJson(res, 404, { error: `no route for ${req.method} ${path}` });
    } catch (err) {
      if (err instanceof SharError) {
        const status = err.code === "UNKNOWN_AGENT" || err.code === "CAPABILITY_UNAVAILABLE" ? 404 : 400;
        sendJson(res, status, { error: err.code, message: err.message });
        return;
      }
      sendJson(res, 500, { error: "INTERNAL", message: err instanceof Error ? err.message : String(err) });
    }
  });

  server.listen(port);
  return {
    server,
    close: () => {
      server.close();
    },
  };
}
