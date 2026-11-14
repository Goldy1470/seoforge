import { describe, expect, it } from "vitest";
import { dedupeScore } from "./score";
it("dedupe", () => { const out = dedupeScore([{type:"a",target:"x",impact:4,effort:1,sources:["crawler"]},{type:"a",target:"x",impact:2,effort:1}]); expect(out).toHaveLength(1); expect(out[0].sources).toContain("crawl"); });
