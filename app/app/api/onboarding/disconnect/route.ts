import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { verifySiteRequest } from "@/lib/onboarding/pairing";

const PATH = "/api/onboarding/disconnect";
export async function POST(req: Request) {
  const rawBody = await req.text();
  let body: { site_id?: string };
  try { body = JSON.parse(rawBody) as { site_id?: string }; } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  if (!body.site_id || !/^[0-9a-f-]{36}$/i.test(body.site_id)) return NextResponse.json({ error: "Invalid site" }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Disconnect service unavailable" }, { status: 503 });
  const { data: connection } = await db.from("site_connections").select("org_id,site_id,vault_secret_id")
    .eq("site_id", body.site_id).eq("connector_type", "wordpress").eq("status", "active").maybeSingle();
  if (!connection?.vault_secret_id) return NextResponse.json({ ok: true, disconnected: true });
  const { data: secret } = await db.rpc("read_site_connection_secret", { p_secret_id: connection.vault_secret_id });
  const timestamp = req.headers.get("x-rankra-timestamp") ?? "";
  const nonce = req.headers.get("x-rankra-nonce") ?? "";
  const signature = req.headers.get("x-rankra-signature") ?? "";
  if (typeof secret !== "string" || !verifySiteRequest({ secret, timestamp, nonce, method: "POST", path: PATH, body: rawBody, signature })) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  const { error: replay } = await db.from("site_request_nonces").insert({ site_id: connection.site_id, nonce });
  if (replay?.code === "23505") return NextResponse.json({ error: "Replay detected" }, { status: 409 });
  if (replay) return NextResponse.json({ error: "Could not record request nonce" }, { status: 503 });
  await db.from("site_request_nonces").delete().lt("seen_at", new Date(Date.now() - 10 * 60 * 1000).toISOString());
  const { error } = await db.from("site_connections").update({ status: "revoked", vault_secret_id: null })
    .eq("site_id", connection.site_id).eq("org_id", connection.org_id).eq("connector_type", "wordpress").eq("status", "active");
  if (error) return NextResponse.json({ error: "Could not revoke connection" }, { status: 500 });
  await db.rpc("delete_site_connection_secret", { p_secret_id: connection.vault_secret_id });
  await db.from("sites").update({ status: "pending" }).eq("id", connection.site_id).eq("org_id", connection.org_id);
  return NextResponse.json({ ok: true, disconnected: true });
}