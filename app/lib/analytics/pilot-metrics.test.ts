import { describe, expect, it } from "vitest";
import { experimentCompletionRate } from "./pilot-metrics";

describe("pilot experiment metrics", () => {
  it("shows zero safely when no visitors have entered a variant", () => {
    expect(experimentCompletionRate(0, 0)).toBe("0.0%");
  });

  it("formats completion rates from unique counts", () => {
    expect(experimentCompletionRate(2, 3)).toBe("66.7%");
  });
});
