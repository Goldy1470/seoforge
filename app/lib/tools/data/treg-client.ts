import type { TregEndpointId } from "./catalog";
import { mapTregHttpStatus, TregError } from "./errors";
import type { DataCallContext, DataCostRecord } from "./types";

export type TregCallResult<T = unknown> = {
  data: T;
  costMicro: number;
  endpointId: TregEndpointId;
};

export type TregDeps = {
  token: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  onCost?: (record: DataCostRecord) => void | Promise<void>;
};

export async function tregCall<T = unknown>(
  endpointId: TregEndpointId,
  body: unknown,
  ctx: DataCallContext,
  deps: TregDeps,
): Promise<TregCallResult<T>> {
  const base = (deps.baseUrl ?? process.env.TREG_BASE_URL ?? "https://treg.to").replace(/\/$/, "");
  const fetchFn = deps.fetch ?? fetch;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "X-Treg-Token": deps.token,
    "X-Treg-Meta": `customer=${ctx.orgId}${ctx.siteId ? `,site=${ctx.siteId}` : ""}`,
  };
  if (ctx.maxCostMicro !== undefined) headers["X-Treg-Route-Max-Cost"] = String(ctx.maxCostMicro);

  let res: Response;
  try {
    res = await fetchFn(`${base}/call/${endpointId}`, { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    throw new TregError("network", "Network error calling data provider");
  }

  const costHeader = res.headers.get("x-treg-cost-micro") ?? res.headers.get("X-Treg-Cost-Micro");
  const costMicro = costHeader ? Number(costHeader) : 0;

  if (!res.ok) {
    throw mapTregHttpStatus(res.status);
  }

  const data = (await res.json()) as T;
  if (deps.onCost && costMicro > 0) {
    await deps.onCost({ endpointId, costMicro, orgId: ctx.orgId, siteId: ctx.siteId });
  }
  return { data, costMicro, endpointId };
}
