import { afterEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync, privateDecrypt, constants } from "node:crypto";

const mockDb = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ createServiceClient: () => mockDb }));
import { POST } from "./route";

const siteId = "11111111-1111-4111-8111-111111111111";
afterEach(() => vi.clearAllMocks());

describe("WordPress pairing endpoint", () => {
  it("redeems a code once and encrypts the stored site secret to the plugin key", async () => {
    let consumed = false;
    mockDb.rpc.mockImplementation(async (fn: string) => {
      if (fn === "consume_site_pairing_code") {
        if (consumed) return { data: [], error: null };
        consumed = true;
        return { data: [{ org_id: "org_1", site_id: siteId, site_url: "https://example.test" }], error: null };
      }
      if (fn === "store_site_connection_secret") return { data: "vault-id", error: null };
      return { data: true, error: null };
    });
    mockDb.from.mockReturnValue({
      upsert: vi.fn().mockResolvedValue({ error: null }),
      update: vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })) })),
    });
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const body = JSON.stringify({ code: "P".repeat(30), site_url: "https://example.test/blog", public_key: publicKey.export({ type: "spki", format: "pem" }) });
    const first = await POST(new Request("https://app.test/api/onboarding/pair", { method: "POST", body }));
    expect(first.status).toBe(200);
    const payload = await first.json() as { encrypted_secret: string; site_id: string };
    const decrypted = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(payload.encrypted_secret, "base64")).toString();
    expect(payload.site_id).toBe(siteId);
    expect(decrypted).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(mockDb.rpc).toHaveBeenCalledWith("store_site_connection_secret", { p_secret: decrypted });
    expect((await POST(new Request("https://app.test/api/onboarding/pair", { method: "POST", body }))).status).toBe(410);
  });

  it("rejects expired or consumed pairing codes", async () => {
    mockDb.rpc.mockResolvedValue({ data: [], error: null });
    const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const body = JSON.stringify({ code: "P".repeat(30), site_url: "https://example.test", public_key: publicKey.export({ type: "spki", format: "pem" }) });
    expect((await POST(new Request("https://app.test/api/onboarding/pair", { method: "POST", body }))).status).toBe(410);
  });
});