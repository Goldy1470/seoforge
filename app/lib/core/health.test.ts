import { describe, expect, it } from "vitest";
import { rankraPhase } from "./health";

describe("core scaffold", () => {
  it("reports phase 0", () => {
    expect(rankraPhase()).toBe("0");
  });
});
