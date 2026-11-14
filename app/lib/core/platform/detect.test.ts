import { describe, expect, it } from "vitest";
import { detectPlatform } from "./detect";
it("platform", () => { expect(detectPlatform("<link href=\"/wp-content/\">")).toBe("wordpress"); expect(detectPlatform("cdn.shopify.com")).toBe("shopify"); });
