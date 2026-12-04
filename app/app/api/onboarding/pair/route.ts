import { publicEncrypt, constants, randomBytes, createPublicKey } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/db/client";
import { normalizeSiteUrl, pairingCodeHash, sameSiteOrigin } from "@/lib/onboarding/pairing";
import { recordProductEvent } from "@/lib/analytics/product-events";

const Body = z.object({ code: z.string().min(20).max(80), site_url: z.string().url().max(2048), public_key: z.string().min(100).max(12000) });
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid pairing request" }, { status: 400 });
  let siteUrl: string;
  let encryptedSecret: Buffer;
  try {
    siteUrl = normalizeSiteUrl(parsed.data.site_url);
    const key = createPublicKey(parsed.data.public_key);
    if (key.asymmetricKeyType !== "rsa" || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error("RSA key must be at least 2048 bits");
  } catch {
    return NextResponse.json({ error: "Invalid site URL or public key" }, { status: 400 });
  }
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Pairing service unavailable" }, { status: 503 });
  const { data: candidates, error: consumeError } = await db.rpc("consume_site_pairing_code", { p_code_hash: pairingCodeHash(parsed.data.code) });
  const pairing = Array.isArray(candidates) ? candidates[0] as { org_id: string; site_id: string; site_url: string } | undefined : undefined;
  if (consumeError || !pairing) return NextResponse.json({ error: "Pairing code is expired or already used" }, { status: 410 });
  if (!sameSiteOrigin(siteUrl, pairing.site_url)) return NextResponse.json({ error: "Site URL does not match the paired site" }, { status: 403 });
  const secret = randomBytes(32).toString("base64url");
  try {
    const { createPublicKey } = await import("node:crypto");
    encryptedSecret = publicEncrypt({ key: createPublicKey(parsed.data.public_key), padding: constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(secret));
  } catch {
    return NextResponse.json({ error: "Could not encrypt connection secret" }, { status: 400 });
  }
  const { data: secretId, error: vaultError } = await db.rpc("store_site_connection_secret", { p_secret: secret });
  if (vaultError || typeof secretId !== "string") return NextResponse.json({ error: "Could not store connection secret" }, { status: 500 });
  const { error: connectionError } = await db.from("site_connections").upsert({ org_id: pairing.org_id, site_id: pairing.site_id,
    connector_type: "wordpress", vault_secret_id: secretId, status: "active" }, { onConflict: "site_id,connector_type" });
  if (connectionError) {
    await db.rpc("delete_site_connection_secret", { p_secret_id: secretId });
    return NextResponse.json({ error: "Could not activate connection" }, { status: 500 });
  }
  await db.from("sites").update({ status: "active" }).eq("id", pairing.site_id).eq("org_id", pairing.org_id);
  try { await recordProductEvent(db, { orgId: pairing.org_id, siteId: pairing.site_id, event: "site_connected", idempotencyKey: `site-connected:${pairing.site_id}` }); } catch { /* analytics must not change the pairing result */ }
  return NextResponse.json({ site_id: pairing.site_id, site_url: normalizeSiteUrl(pairing.site_url), encrypted_secret: encryptedSecret.toString("base64") });
}
