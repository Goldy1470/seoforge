import { describe, expect, it } from "vitest";
import { parseRobots } from "./parse";
it("robots", () => { const s = parseRobots("User-agent: GPTBot\nDisallow: /private\n"); expect(s.gptbot.disallow).toContain("/private"); });
