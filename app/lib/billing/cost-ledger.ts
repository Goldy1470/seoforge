export type CostEntry = {
  orgId: string;
  siteId: string | null;
  month: string;
  llmCostMicro: number;
  providerCostMicro: number;
  inputTokens: number;
  outputTokens: number;
};

export function buildCostLedger(
  llmRows: Array<{ org_id: string; site_id: string | null; created_at: string; cost_micro?: number; input_tokens: number; output_tokens: number }>,
  providerRows: Array<{ org_id: string; site_id: string | null; created_at: string; cost_micro: number }>,
): CostEntry[] {
  const rows = new Map<string, CostEntry>();
  const get = (orgId: string, siteId: string | null, createdAt: string) => {
    const month = createdAt.slice(0, 7);
    const key = `${orgId}:${siteId ?? "unassigned"}:${month}`;
    let row = rows.get(key);
    if (!row) {
      row = { orgId, siteId, month, llmCostMicro: 0, providerCostMicro: 0, inputTokens: 0, outputTokens: 0 };
      rows.set(key, row);
    }
    return row;
  };
  for (const entry of llmRows) {
    const row = get(entry.org_id, entry.site_id, entry.created_at);
    row.llmCostMicro += Number(entry.cost_micro ?? 0);
    row.inputTokens += entry.input_tokens;
    row.outputTokens += entry.output_tokens;
  }
  for (const entry of providerRows) get(entry.org_id, entry.site_id, entry.created_at).providerCostMicro += Number(entry.cost_micro ?? 0);
  return [...rows.values()].sort((a, b) => b.month.localeCompare(a.month) || a.orgId.localeCompare(b.orgId) || (a.siteId ?? "").localeCompare(b.siteId ?? ""));
}
