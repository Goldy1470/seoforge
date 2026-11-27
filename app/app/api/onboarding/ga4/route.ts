import { NextResponse } from "next/server";
import { requireOnboardingOrg } from "@/lib/onboarding/auth";

export async function POST(req: Request) {
  const owner = await requireOnboardingOrg();
  if ("error" in owner) return NextResponse.json({ error: owner.error }, { status: owner.status });
  const authConfigId = process.env.COMPOSIO_GA4_AUTH_CONFIG_ID;
  const apiKey = process.env.COMPOSIO_API_KEY;
  if (!authConfigId || !apiKey) return NextResponse.json({ configured: false, message: "Google Analytics linking is not configured yet. You can continue without it." });
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin;
  const response = await fetch("https://backend.composio.dev/api/v3.1/connected_accounts/link", {
    method: "POST", headers: { "x-api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify({ auth_config_id: authConfigId, user_id: owner.orgId, alias: `rankra-ga4-${owner.orgId}`, callback_url: `${origin}/onboarding?ga4=connected` }),
  });
  if (!response.ok) return NextResponse.json({ error: "Could not start Google Analytics connection" }, { status: 502 });
  const payload = await response.json() as { redirect_url?: string; data?: { redirect_url?: string } };
  const url = payload.redirect_url ?? payload.data?.redirect_url;
  if (!url) return NextResponse.json({ error: "Google Analytics connection link was missing" }, { status: 502 });
  return NextResponse.json({ configured: true, url });
}
