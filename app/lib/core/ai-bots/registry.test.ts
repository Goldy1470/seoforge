import { describe, expect, it } from "vitest";
import { allBots, tokenMatch } from "./registry";
it("bots", () => { expect(allBots().length).toBeGreaterThan(5); expect(tokenMatch("Mozilla GPTBot/1.0", "GPTBot")).toBe(true); expect(tokenMatch("MyGPTBot", "GPTBot")).toBe(false); });
