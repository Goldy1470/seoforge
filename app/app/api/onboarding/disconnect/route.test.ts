import { afterEach, describe, expect, it, vi } from "vitest";
import { signSiteRequest } from "@/lib/onboarding/pairing";

const mockDb = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ createServiceClient: () => mockDb }));
import { POST } from "./route";

const secret = "site-shared-secret";
const siteId = "11111111-1111-4111-8111-111111111111";
afterEach(() => vi.clearAllMocks());

describe("signed disconnect endpoint", () => {
  it("rejects a replayed nonce, then revokes and deletes the Vault secret", async () => {
    const used = new Set<string>(["a".repeat(32)]);
    const connection = { org_id: "org_1", site_id: siteId, vault_secret_id: "vault-id" };
    const updateResult = { eq: vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })) })) })) };
    mockDb.from.mockImplementation((table: string) => {
      if (table === "site_connections") return {
        select: vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data: connection }) })) })) })) })),
        update: vi.fn(() => updateResult),
      };
      if (table === "site_request_nonces") return {
        insert: vi.fn(({ nonce }: { nonce: string }) => {
          if (used.has(nonce)) return Promise.resolve({ error: { code: "23505" } });
          used.add(nonce);
          return Promise.resolve({ error: null });
        }), delete: vi.fn(() => ({ lt: vi.fn().mockResolvedValue({ error: null }) })),
      };
      return { update: vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })) })) };
    });
    mockDb.rpc.mockImplementation(async (fn: string) => fn === "read_site_connection_secret" ? { data: secret, error: null } : { data: true, error: null });

    async function send(nonce: string) {
      const body = JSON.stringify({ site_id: siteId });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = signSiteRequest(secret, Number(timestamp), nonce, "POST", "/api/onboarding/disconnect", body);
      return POST(new Request("https://app.test/api/onboarding/disconnect", { method: "POST", body,
        headers: { "x-rankra-timestamp": timestamp, "x-rankra-nonce": nonce, "x-rankra-signature": signature } }));
    }

    expect((await send("a".repeat(32))).status).toBe(409);
    const response = await send("b".repeat(32));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, disconnected: true });
    expect(mockDb.rpc).toHaveBeenCalledWith("delete_site_connection_secret", { p_secret_id: "vault-id" });
  });
});