import { describe, expect, it } from "vitest";
import { llmsTxtFromPages } from "./generate";
it("llms", () => { const t = llmsTxtFromPages([{url:"https://x.com",title:"Home",meta_desc:"About"}]); expect(t).toContain("https://x.com"); });
