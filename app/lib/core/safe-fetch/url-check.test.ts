import { describe, expect, it } from "vitest";
import { FetchError, checkUrl, isPublicAddress } from "./url-check";
it("public", () => { expect(isPublicAddress("127.0.0.1")).toBe(false); expect(isPublicAddress("8.8.8.8")).toBe(true); expect(() => checkUrl("http://user:pass@example.com/")).toThrow(FetchError); expect(checkUrl("https://example.com/a#frag").href).toBe("https://example.com/a"); });
