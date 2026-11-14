import { isAllowed } from "./allowlist";
import { FakeGitHubRepo } from "./fake-github";
import { Journal } from "./journal";

export type HandlerDeps = {
  repo: FakeGitHubRepo;
  journal: Journal;
  owner: string;
  name: string;
};

function branchName(prefix: string) {
  return `rankra/${prefix}-${Date.now().toString(36)}`;
}

function cid(p: string, id: string) {
  return `gh_${p}_${id}`;
}

export function handleInvoke(operation: string, payload: Record<string, unknown>, deps: HandlerDeps) {
  if (!isAllowed(operation)) return { error: "operation_not_allowed" };

  switch (operation) {
    case "health":
      return { ok: true, repo: `${deps.owner}/${deps.name}` };
    case "detect":
      return {
        platform: "github",
        framework: deps.repo.framework(),
        defaultBranch: deps.repo.defaultBranch,
        policy: "pr_only",
      };
    case "list_content":
      return {
        items: deps.repo
          .listPaths()
          .filter((p) => p.endsWith(".html") || p.endsWith(".tsx") || p.endsWith(".md"))
          .map((p) => ({ id: p, kind: "page" })),
      };
    case "get_seo":
      return { fields: {} };
    case "set_seo": {
      const path = String(payload.path ?? payload.id ?? "app/page.tsx");
      const branch = String(payload.branch ?? branchName("seo"));
      const title = String((payload.fields as { title?: string })?.title ?? "Rankra SEO title");
      const content = `/* rankra seo title: ${title} */\n${deps.repo.branchFiles(branch).get(path) ?? ""}`;
      const changeId = cid("seo", path.replace(/\W/g, "_"));
      const diff = deps.repo.writeFile(branch, path, content, deps.journal, changeId);
      return { changeId, status: "draft", branch, diffSummary: diff };
    }
    case "set_schema":
    case "set_robots":
    case "set_llms": {
      const op = operation.replace("set_", "");
      const branch = branchName(op);
      const path =
        operation === "set_robots"
          ? "public/robots.txt"
          : operation === "set_llms"
            ? "public/llms.txt"
            : "public/schema.jsonld";
      const body = String(payload.jsonLd ?? payload.rules ?? payload.body ?? "");
      const changeId = cid(op, path);
      deps.repo.writeFile(branch, path, body, deps.journal, changeId);
      return { changeId, status: "draft", branch, path };
    }
    case "set_alt":
      return { changeId: cid("alt", "img"), status: "draft", note: "alt_in_markdown_or_component" };
    case "create_draft": {
      const branch = branchName("draft");
      return { changeId: cid("draft", branch), status: "draft", branch };
    }
    case "publish_approved": {
      const branch = String(payload.branch ?? branchName("pr"));
      const files = deps.repo.branchFiles(branch);
      const fileDiffs: Record<string, { before: string; after: string }> = {};
      for (const [path, after] of files) {
        const before = deps.repo.files.get(path) ?? "";
        if (before !== after) fileDiffs[path] = { before, after };
      }
      const body = deps.repo.buildPrBody(String(payload.summary ?? "Weekly SEO fixes"), fileDiffs);
      const prId = deps.repo.openPr(branch, "Rankra: SEO fixes", body, fileDiffs);
      return { changeId: prId, status: "applied", prUrl: `https://github.com/${deps.owner}/${deps.name}/pull/${prId}` };
    }
    case "set_redirect":
      return {
        changeId: "redirect_draft",
        status: "draft",
        note: "Use framework-specific redirects file in PR (vercel.json, _redirects, netlify.toml)",
      };
    case "revert": {
      const prId = String(payload.changeId ?? payload.prId ?? "");
      const pr = deps.repo.revertPr(prId);
      return { changeId: prId, status: "reverted", branch: pr.branch };
    }
    case "disconnect":
      return { ok: true };
    default:
      return { error: "unhandled" };
  }
}
