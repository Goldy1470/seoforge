import { describe, expect, it } from "vitest";
import { faq, product, validate } from "./json-ld";
it("schema", () => { const f = faq([["Q?","A".repeat(40)]]); expect(f["@type"]).toBe("FAQPage"); expect(validate(f)).toHaveLength(0); const p = product("G", [{rating:5,author:"S",text:"great"}]); expect(p.aggregateRating.reviewCount).toBe(1); });
