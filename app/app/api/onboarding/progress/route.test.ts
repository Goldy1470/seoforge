import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireOnboardingOrg: vi.fn(),
  from: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/onboarding/auth", () => ({ requireOnboardingOrg: mocks.requireOnboardingOrg }));
vi.mock("@/lib/db/client", () => ({ createServiceClient: () => ({ from: mocks.from }) }));
import { POST } from "./route";

afterEach(() => vi.clearAllMocks());

describe("onboarding progress", () => {
  it("saves a step in the owner's site while preserving other settings", async () => {
    mocks.requireOnboardingOrg.mockResolvedValue({ orgId: "org_1", userId: "user_1" });
    const settings = { brandVoice: "plain language", onboarding: { autonomy: "approve_all", step: "connect" } };
    mocks.update.mockImplementation((patch: unknown) => ({ patch, eq: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })) }));
    mocks.from.mockReturnValue({
      select: vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { settings } }) })) })) })),
      update: vi.fn((patch: unknown) => { return mocks.update(patch); }),
    });
    const response = await POST(new Request("https://app.test/api/onboarding/progress", { method: "POST",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ siteId: "11111111-1111-4111-8111-111111111111", step: "guardrails" }) }));
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ settings: { brandVoice: "plain language", onboarding: { autonomy: "approve_all", step: "guardrails" } } });
  });
});