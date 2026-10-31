/** Coded error type shared by the library, CLI, and HTTP service. */

export type SharErrorCode =
  | "VALIDATION"
  | "UNKNOWN_AGENT"
  | "CAPABILITY_UNAVAILABLE"
  | "JOURNAL_CORRUPT"
  | "IO";

export const EXIT_CODES: Readonly<Record<SharErrorCode, number>> = {
  VALIDATION: 4,
  UNKNOWN_AGENT: 3,
  CAPABILITY_UNAVAILABLE: 3,
  JOURNAL_CORRUPT: 2,
  IO: 5,
};

export class SharError extends Error {
  readonly code: SharErrorCode;

  constructor(code: SharErrorCode, message: string) {
    super(message);
    this.name = "SharError";
    this.code = code;
  }

  get exitCode(): number {
    return EXIT_CODES[this.code];
  }
}
