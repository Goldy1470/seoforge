import { auth } from "@clerk/nextjs/server";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/db/client";
import { buildCostLedger } from "@/lib/billing/cost-ledger";
import { planById } from "@/lib/tools/billing/plans";

const dollars = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;

// Internal, auth-gated view: render per request rather than prerendering a static shell.
export const instant = false;

export default async function CostLedgerPage() {
  const { userId } = await auth();
  const allowed = (process.env.RANKRA_INTERNAL_ADMIN_USER_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  if (!userId || !allowed.includes(userId)) notFound();
  const db = createServiceClient();
  if (!db) return <p>Cost data is unavailable.</p>;
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 11, 1);
  since.setUTCHours(0, 0, 0, 0);
  const from = since.toISOString();
  const [llm, provider, subscriptions, sites] = await Promise.all([
    db.from("llm_usage").select("org_id,site_id,created_at,cost_micro,input_tokens,output_tokens").gte("created_at", from).limit(20_000),
    db.from("provider_costs").select("org_id,site_id,created_at,cost_micro").gte("created_at", from).limit(20_000),
    db.from("subscriptions").select("org_id,plan_id"),
    db.from("sites").select("id,org_id,url").neq("status", "archived"),
  ]);
  if (llm.error || provider.error || subscriptions.error || sites.error) return <p>Cost data is unavailable.</p>;
  const ledger = buildCostLedger(llm.data ?? [], provider.data ?? []);
  const subByOrg = new Map((subscriptions.data ?? []).map((row) => [row.org_id, row.plan_id]));
  const siteById = new Map((sites.data ?? []).map((row) => [row.id, row]));
  const siteCountByOrg = new Map<string, number>();
  for (const site of sites.data ?? []) siteCountByOrg.set(site.org_id, (siteCountByOrg.get(site.org_id) ?? 0) + 1);

  return <div className="space-y-6">
    <div>
      <h1 className="text-2xl font-semibold">Internal cost ledger</h1>
      <p className="mt-2 text-sm text-zinc-600">Estimated monthly cost by site. LLM costs use the configured token rates; provider costs use recorded charges.</p>
    </div>
    <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="border-b border-zinc-200 bg-zinc-50"><tr>
          <th className="p-3">Month</th><th className="p-3">Organization</th><th className="p-3">Site</th><th className="p-3">Plan</th>
          <th className="p-3">LLM</th><th className="p-3">Providers</th><th className="p-3">Total cost</th><th className="p-3">Estimated gross</th>
        </tr></thead>
        <tbody>{ledger.map((row) => {
          const plan = planById(subByOrg.get(row.orgId) ?? "");
          const activeSites = Math.max(1, siteCountByOrg.get(row.orgId) ?? 1);
          const revenueMicro = Math.round((plan?.priceUsd ?? 0) * 1_000_000 / activeSites);
          const total = row.llmCostMicro + row.providerCostMicro;
          const site = row.siteId ? siteById.get(row.siteId) : null;
          return <tr key={`${row.orgId}:${row.siteId}:${row.month}`} className="border-b border-zinc-100 last:border-0">
            <td className="p-3">{row.month}</td><td className="p-3">{row.orgId}</td><td className="p-3">{site?.url ?? "Unassigned"}</td>
            <td className="p-3">{plan?.name ?? "Unknown"}</td><td className="p-3">{dollars(row.llmCostMicro)}</td>
            <td className="p-3">{dollars(row.providerCostMicro)}</td><td className="p-3 font-medium">{dollars(total)}</td>
            <td className="p-3">{dollars(revenueMicro - total)}</td>
          </tr>;
        })}</tbody>
      </table>
      {!ledger.length ? <p className="p-4 text-sm text-zinc-600">No cost rows have been recorded in the last 12 months.</p> : null}
    </div>
  </div>;
}
