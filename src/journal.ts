import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { SharError } from "./errors.js";
import type { JournalEntry } from "./types.js";

export const GENESIS_HASH = "0".repeat(64);

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) => {
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      const obj = v as Record<string, unknown>;
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(obj).sort()) sorted[k] = obj[k];
      return sorted;
    }
    return v;
  });
}

function computeHash(entry: Omit<JournalEntry, "hash" | "prevHash"> & { prevHash: string }): string {
  return createHash("sha256").update(canonical(entry)).digest("hex");
}

export interface JournalIntegrity {
  ok: boolean;
  entries: number;
  badAt: number | null;
  reason: string | null;
}

/** Append-only JSONL journal with a SHA-256 hash chain (tamper-evident recovery history). */
export class RecoveryJournal {
  private readonly entries: JournalEntry[] = [];
  private readonly path: string;

  constructor(path: string) {
    if (!path) throw new SharError("VALIDATION", "journal path is required");
    this.path = path;
  }

  static entryHash(seq: number, ts: number, kind: JournalEntry["kind"], payload: unknown, prevHash: string): string {
    return computeHash({ seq, ts, kind, payload: payload as JournalEntry["payload"], prevHash });
  }

  append(kind: JournalEntry["kind"], payload: unknown, ts: number): JournalEntry {
    const seq = this.entries.length;
    const prevHash = seq === 0 ? GENESIS_HASH : this.entries[seq - 1]!.hash;
    const entry: JournalEntry = {
      seq,
      ts,
      kind,
      payload: payload as JournalEntry["payload"],
      hash: computeHash({ seq, ts, kind, payload: payload as JournalEntry["payload"], prevHash }),
      prevHash,
    };
    this.entries.push(entry);
    this.flush();
    return entry;
  }

  get all(): readonly JournalEntry[] {
    return this.entries;
  }

  verify(): JournalIntegrity {
    let prevHash = GENESIS_HASH;
    for (const entry of this.entries) {
      if (entry.prevHash !== prevHash) {
        return { ok: false, entries: entry.seq, badAt: entry.seq, reason: "broken prevHash link" };
      }
      const expected = computeHash({ seq: entry.seq, ts: entry.ts, kind: entry.kind, payload: entry.payload, prevHash: entry.prevHash });
      if (expected !== entry.hash) {
        return { ok: false, entries: entry.seq, badAt: entry.seq, reason: "hash mismatch" };
      }
      prevHash = entry.hash;
    }
    return { ok: true, entries: this.entries.length, badAt: null, reason: null };
  }

  /** Load an existing journal file; throws JOURNAL_CORRUPT on any integrity failure. */
  load(): void {
    if (!existsSync(this.path)) return;
    let text: string;
    try {
      text = readFileSync(this.path, "utf8");
    } catch (err) {
      throw new SharError("IO", `cannot read journal: ${err instanceof Error ? err.message : String(err)}`);
    }
    const parsed: JournalEntry[] = [];
    for (const [i, line] of text.split("\n").entries()) {
      const trimmed = line.trim();
      if (trimmed === "") continue;
      try {
        parsed.push(JSON.parse(trimmed) as JournalEntry);
      } catch {
        throw new SharError("JOURNAL_CORRUPT", `journal line ${i + 1} is not valid JSON`);
      }
    }
    const probe = new RecoveryJournal(`${this.path}.probe`);
    probe.entries.push(...parsed);
    const integrity = probe.verify();
    if (!integrity.ok) {
      throw new SharError("JOURNAL_CORRUPT", `journal failed integrity check at seq ${integrity.badAt}: ${integrity.reason}`);
    }
    this.entries.push(...parsed);
  }

  private flush(): void {
    try {
      writeFileSync(this.path, this.entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
    } catch (err) {
      throw new SharError("IO", `cannot write journal: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
