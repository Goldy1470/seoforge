import { detectFramework, type RepoFramework } from "./framework";
import type { Journal } from "./journal";

export type PullRequest = {
  id: string;
  branch: string;
  title: string;
  body: string;
  status: "open" | "merged" | "reverted";
  files: Record<string, { before: string; after: string }>;
};

export class FakeGitHubRepo {
  defaultBranch = "main";
  files = new Map<string, string>([
    ["package.json", '{"name":"site","dependencies":{"next":"14"}}'],
    ["app/page.tsx", 'export default function Page(){return <main>Hi</main>}'],
    ["public/robots.txt", "User-agent: *\nAllow: /"],
  ]);
  branches = new Map<string, Map<string, string>>();
  prs = new Map<string, PullRequest>();
  private prCounter = 0;

  listPaths(): string[] {
    return [...this.files.keys()];
  }

  framework(): RepoFramework {
    return detectFramework(this.listPaths());
  }

  private branchFiles(branch: string): Map<string, string> {
    if (branch === this.defaultBranch) return this.files;
    if (!this.branches.has(branch)) {
      this.branches.set(branch, new Map(this.files));
    }
    return this.branches.get(branch)!;
  }

  assertNotDefault(branch: string) {
    if (branch === this.defaultBranch) {
      throw new Error("cannot_write_default_branch");
    }
  }

  writeFile(branch: string, path: string, content: string, journal: Journal, changeId: string) {
    this.assertNotDefault(branch);
    const store = this.branchFiles(branch);
    const before = store.get(path) ?? "";
    store.set(path, content);
    journal.record(changeId, { path, content: before }, { path, content });
    return { before, after: content };
  }

  openPr(branch: string, title: string, body: string, files: Record<string, { before: string; after: string }>) {
    this.assertNotDefault(branch);
    const id = `pr_${++this.prCounter}`;
    this.prs.set(id, { id, branch, title, body, status: "open", files });
    return id;
  }

  revertPr(prId: string) {
    const pr = this.prs.get(prId);
    if (!pr) throw new Error("pr_not_found");
    pr.status = "reverted";
    return pr;
  }

  buildPrBody(
    summary: string,
    files: Record<string, { before: string; after: string }>,
  ): string {
    const lines = ["## Rankra SEO changes", "", summary, "", "### Files"];
    for (const [path, diff] of Object.entries(files)) {
      lines.push(`- \`${path}\``);
      lines.push("```diff");
      lines.push(`- ${diff.before.slice(0, 120).replace(/\n/g, " ")}`);
      lines.push(`+ ${diff.after.slice(0, 120).replace(/\n/g, " ")}`);
      lines.push("```");
    }
    lines.push("", "_Not causation — verify in GSC after merge._");
    return lines.join("\n");
  }
}
