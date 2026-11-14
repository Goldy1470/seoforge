import { describe, it, expect } from "vitest";
import { runDailyMonitor } from "./monitor";
import { createFakeSiteConnector } from "../tools/site/fake";

describe("daily monitor", () => {
  it("returns no findings when healthy", async () => {
    const findings = await runDailyMonitor(createFakeSiteConnector());
    expect(findings).toEqual([]);
  });
});
