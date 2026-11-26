import { randomUUID } from "node:crypto";

export type LogContext = { requestId?: string; orgId?: string | null; runId?: string | null; route: string };

export function requestIdFrom(request: Request): string {
  void request;
  return randomUUID();
}

/** Logs only stable identifiers and the error class. Never serializes messages, stacks, request bodies, or secrets. */
export function logApplicationError(error: unknown, context: LogContext): void {
  console.error(JSON.stringify({
    level: "error", event: "application_error", timestamp: new Date().toISOString(),
    requestId: context.requestId ?? randomUUID(), route: context.route,
    ...(context.orgId ? { orgId: context.orgId } : {}), ...(context.runId ? { runId: context.runId } : {}),
    errorType: error instanceof Error && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(error.name) ? error.name : "UnknownError",
  }));
}

export function logApplicationEvent(context: LogContext & { event: string; attributes?: Record<string, string | number | boolean> }): void {
  console.info(JSON.stringify({
    level: "info", timestamp: new Date().toISOString(), event: context.event,
    requestId: context.requestId ?? randomUUID(), route: context.route,
    ...(context.orgId ? { orgId: context.orgId } : {}), ...(context.runId ? { runId: context.runId } : {}),
    ...(context.attributes ? { attributes: context.attributes } : {}),
  }));
}
