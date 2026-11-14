import { describe, expect, it } from "vitest";
import { extractPage } from "./extract";
it("extract", () => { const p = extractPage("<html><head><title>T</title><meta name=description content=\"D\"><meta name=viewport></head><body><h1>H</h1><h2>Q?</h2><p>word "+ "word ".repeat(20)+"</p></body></html>"); expect(p.title).toBe("T"); expect(p.hasViewport).toBe(true); expect(p.headings[0]).toBe("Q?"); });
