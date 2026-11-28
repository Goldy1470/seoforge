import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), notFound: vi.fn(), createServiceClient: vi.fn() }));
vi.mock("@clerk/nextjs/server", () => ({ auth: mocks.auth }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/lib/db/client", () => ({ createServiceClient: mocks.createServiceClient }));

import PilotAdminPage from "./page";

function emptyQuery() {
  const query = {
    select: vi.fn(() => query), eq: vi.fn(() => query), order: vi.fn(() => query), limit: vi.fn(() => query),
    in: vi.fn(() => query), gte: vi.fn(() => query),
    then: (resolve: (value: { data: never[]; error: null }) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve),
  };
  return query;
}

describe("pilot admin page access and empty data", () => {
  const previousAllowlist = process.env.RANKRA_INTERNAL_ADMIN_USER_IDS;
  afterEach(() => {
    if (previousAllowlist === undefined) delete process.env.RANKRA_INTERNAL_ADMIN_USER_IDS;
    else process.env.RANKRA_INTERNAL_ADMIN_USER_IDS = previousAllowlist;
    vi.clearAllMocks();
  });

  it("denies a user outside the internal allowlist before querying pilot data", async () => {
    process.env.RANKRA_INTERNAL_ADMIN_USER_IDS = "internal-1,internal-2";
    mocks.auth.mockResolvedValue({ userId: "not-an-admin" });
    mocks.notFound.mockImplementation(() => { throw new Error("NOT_FOUND"); });
    await expect(PilotAdminPage()).rejects.toThrow("NOT_FOUND");
    expect(mocks.createServiceClient).not.toHaveBeenCalled();
  });

  it("renders zero-data org and experiment states with stable zero rates", async () => {
    process.env.RANKRA_INTERNAL_ADMIN_USER_IDS = "internal-1";
    mocks.auth.mockResolvedValue({ userId: "internal-1" });
    mocks.createServiceClient.mockReturnValue({ from: vi.fn(() => emptyQuery()) });
    const html = renderToStaticMarkup(await PilotAdminPage());
    expect(html).toContain("No connected pilot sites yet.");
    expect(html).toContain("No visitors have entered this experiment yet");
    expect(html).toContain("0.0%");
  });
});
