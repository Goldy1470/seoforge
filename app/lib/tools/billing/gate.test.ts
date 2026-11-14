import { describe, it, expect } from "vitest";
import { gateAgentWork } from "./gate";
import { zeroUsage } from "./fake";

describe("billing gate", () => {
  it("allows trialing agent work within limits", () => {
    const r = gateAgentWork({
      subscription: { orgId: "o1", planId: "starter", status: "trialing" },
      usage: zeroUsage(),
    });
    expect(r.allowed).toBe(true);
  });

  it("blocks agent work without subscription", () => {
    const r = gateAgentWork({ subscription: null, usage: zeroUsage() });
    expect(r.allowed).toBe(false);
    expect(r.mode).toBe("report");
  });
});
