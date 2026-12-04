import { describe, it, expect } from "vitest";
import { detectFramework } from "../src/framework";
import { handleInvoke } from "../src/handlers";
import { FakeGitHubRepo } from "../src/fake-github";
import { Journal } from "../src/journal";

const deps = () => ({
  repo: new FakeGitHubRepo(),
  journal: new Journal(),
  owner: "acme",
  name: "site",
});

describe("framework detect", () => {
  it("finds nextjs", () => {
    expect(detectFramework(["package.json", "next.config.ts", "app/page.tsx"])).toBe("nextjs");
  });
});

describe("github handlers", () => {
  it("refuses default branch writes", () => {
    expect(() => deps().repo.writeFile("main", "x.txt", "y", new Journal(), "c1")).toThrow(
      /cannot_write_default_branch/,
    );
  });

  it("opens PR from feature branch", () => {
    const d = deps();
    const seo = handleInvoke("set_seo", { fields: { title: "T" } }, d);
    expect(seo.status).toBe("draft");
    const pr = handleInvoke(
      "publish_approved",
      { branch: seo.branch, summary: "SEO" },
      d,
    );
    expect(pr.status).toBe("applied");
    expect(pr.prUrl).toContain("/pull/");
  });

  it("reverts pr", () => {
    const d = deps();
    const pr = handleInvoke("publish_approved", { branch: "rankra/test", summary: "x" }, d);
    const rev = handleInvoke("revert", { changeId: pr.changeId }, d);
    expect(rev.status).toBe("reverted");
  });
});
