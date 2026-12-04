export type TregErrorCode = "auth" | "budget" | "quota" | "upstream" | "network" | "invalid";

export class TregError extends Error {
  readonly code: TregErrorCode;
  readonly status?: number;
  constructor(code: TregErrorCode, message: string, status?: number) {
    super(message);
    this.name = "TregError";
    this.code = code;
    this.status = status;
  }
}

/** Shown to users — never includes raw treg/provider bodies. */
export class DataUserError extends Error {
  readonly code: TregErrorCode;
  constructor(code: TregErrorCode, message: string) {
    super(message);
    this.name = "DataUserError";
    this.code = code;
  }
}

export function mapTregHttpStatus(status: number): TregError {
  if (status === 401 || status === 403) return new TregError("auth", "Data provider authentication failed", status);
  if (status === 402) return new TregError("budget", "Data budget exceeded", status);
  if (status === 429) return new TregError("quota", "Data rate limit", status);
  if (status >= 500) return new TregError("upstream", "Data provider unavailable", status);
  return new TregError("upstream", "Data request failed", status);
}

export function toUserError(err: TregError): DataUserError {
  const msg =
    err.code === "budget"
      ? "This site hit its data spend cap for the run."
      : err.code === "quota"
        ? "Too many data requests. Try again later."
        : err.code === "auth"
          ? "SEO data is not configured for this workspace."
          : "We could not load SEO data right now.";
  return new DataUserError(err.code, msg);
}
