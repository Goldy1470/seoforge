import { describe, expect, it } from "vitest";
import { canViewPilotAdmin } from "./internal-admin";

describe("pilot console authorization", () => {
  it("allows only explicitly configured Clerk user ids", () => {
    expect(canViewPilotAdmin("user_allowed", "user_other, user_allowed")).toBe(true);
    expect(canViewPilotAdmin("user_other", "user_allowed")).toBe(false);
    expect(canViewPilotAdmin(null, "user_allowed")).toBe(false);
    expect(canViewPilotAdmin("user_allowed", undefined)).toBe(false);
  });
});
