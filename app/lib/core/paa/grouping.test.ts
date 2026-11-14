import { describe, expect, it } from "vitest";
import { classifyIntent, clusterKey, pagesFromQuestions, slugify } from "./grouping";
it("paa", () => { expect(slugify("What is llms.txt?")).toBe("what-is-llmstxt"); expect(classifyIntent("best crm vs hubspot")).toBe("comparison"); const rows = [{question:"What is X?",seed:"s",parent:"s",depth:1,cluster:clusterKey("what is x"),intent:classifyIntent("what is x")}]; expect(pagesFromQuestions(rows)[0].schema).toBe("FAQPage"); });
