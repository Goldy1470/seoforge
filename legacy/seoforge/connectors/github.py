"""GitHub connector: apply the approved fix and open a pull request.

Every response is a real PR the customer reviews and merges - the agent
never pushes to the base branch. Requires GITHUB_TOKEN (a fine-grained or
classic PAT with repo contents + pull-request write) and GITHUB_REPO.
"""
from __future__ import annotations

import base64
import datetime as dt
from urllib.parse import quote

from .base import BaseConnector

API = "https://api.github.com"


class GitHubConnector(BaseConnector):
    name = "github"

    def push(self, fix: dict) -> dict:
        config = self._config()
        if config.get("error"):
            return config
        return self._push_flow(fix, config)

    def _config(self) -> dict:
        """Connection facts. The direct transport reads the env PAT; the
        Composio-backed variant swaps this method for the managed
        connection (GITHUB_REPO stays: it maps URLs to a repository)."""
        token = self._env("GITHUB_TOKEN")
        repo = self._env("GITHUB_REPO")
        base_branch = self._env("GITHUB_BASE_BRANCH", "main")
        missing = [k for k, v in (("GITHUB_TOKEN", token), ("GITHUB_REPO", repo)) if not v]
        if missing:
            return self._missing_config(missing)
        return {"token": token, "repo": repo, "base_branch": base_branch}

    def _push_flow(self, fix: dict, config: dict) -> dict:
        payload = self._payload(fix)
        target_url = fix.get("target_url") or payload.get("url") or ""
        token = config.get("token") or ""
        repo = config["repo"]
        base_branch = config.get("base_branch") or "main"

        file_path = self._resolve_file_path(token, repo, base_branch, target_url, payload)
        if not file_path:
            return {
                "error": "cannot_map_url_to_repo_file",
                "message": (
                    "No single file in the repo matches this URL. Set"
                    " payload.file_path on the fix (repo-relative path) and approve again."
                ),
                "target_url": target_url,
            }

        current = self._get_file(token, repo, file_path, base_branch)
        if current.get("error"):
            return dict(current, file_path=file_path)

        new_content, applied, patch_error = self._apply_patch(current["content"], payload, fix)
        if patch_error:
            return {"error": f"patch_failed: {patch_error}", "file_path": file_path}
        if new_content == current["content"]:
            return {"error": "patch_has_no_changes", "file_path": file_path}

        branch = f"rankra/fix-{self._slug(fix, file_path)}-{dt.datetime.now().strftime('%Y%m%d%H%M%S')}"
        ref = self._create_branch(token, repo, base_branch, branch)
        if ref.get("error"):
            return dict(ref)

        commit = self._commit_file(
            token, repo, file_path, new_content, current["sha"], branch,
            f"[Rankra] {fix.get('fix_description') or fix.get('opp_type') or 'SEO fix'}",
        )
        if commit.get("error"):
            return dict(commit)

        pr = self._open_pr(token, repo, base_branch, branch, fix, applied, target_url)
        if pr.get("error"):
            return dict(pr)
        return {
            "success": True,
            "pr_url": pr["pr_url"],
            "pr_number": pr["pr_number"],
            "branch": branch,
            "file_path": file_path,
            "changes_applied": applied,
            "connector": self.name,
        }

    # ---- GitHub HTTP seam --------------------------------------------------
    #
    # One normalized wire call ({'status_code','json','text'} or
    # {'error': ...}). The managed-auth variant overrides only this
    # method, so the whole PR flow runs unchanged through Composio
    # without this transport seeing any token.

    def _request(self, method: str, path: str, json_body: dict | None = None, params: dict | None = None) -> dict:
        import httpx

        try:
            r = httpx.request(
                method.upper(),
                f"{API}{path}",
                headers=self._headers(self._env("GITHUB_TOKEN")),
                params=params,
                json=json_body,
                timeout=30,
            )
        except Exception as exc:
            return {"error": f"http_error: {exc}"}
        try:
            parsed = r.json()
        except ValueError:
            parsed = {}
        return {"status_code": r.status_code, "json": parsed, "text": r.text}

    # ---- mapping ----------------------------------------------------------

    @staticmethod
    def _slug(fix: dict, file_path: str) -> str:
        raw = fix.get("opp_type") or file_path or "fix"
        out = "".join(c if c.isalnum() or c in "-_" else "-" for c in raw.lower())
        return out[:40].strip("-") or "fix"

    def _resolve_file_path(
        self, token: str, repo: str, branch: str, target_url: str, payload: dict
    ) -> str | None:
        explicit = (payload or {}).get("file_path")
        if explicit:
            return str(explicit).strip("/")

        if not target_url:
            return None
        from urllib.parse import urlsplit

        path = urlsplit(target_url).path.strip("/")
        if not path:
            return None
        slug = path.rsplit("/", 1)[-1].lower()
        if slug in ("", "index.html"):
            slug = "index"

        listing = self._list_tree(token, repo, branch)
        if listing.get("error") or not listing.get("paths"):
            return None
        paths = listing["paths"]
        # 1. exact suffix match: any repo file ending or equal to the URL path
        suffix_hits = [
            p for p in paths
            if p.lower() == path.lower()
            or p.lower().endswith("/" + path.lower())
            or p.lower().endswith(path.lower() + ".html")
            or p.lower() == f"{path.lower()}.html"
        ]
        if len(suffix_hits) == 1:
            return suffix_hits[0]
        # 2. many candidates: only accept a slug substring match if unique
        if len(suffix_hits) > 1:
            return None
        token_hits = [p for p in paths if slug in p.lower().rsplit("/", 1)[-1]]
        return token_hits[0] if len(token_hits) == 1 else None

    def _list_tree(self, token: str, repo: str, branch: str) -> dict:
        error, data = self._get_content(f"/repos/{repo}/git/trees/{quote(branch)}?recursive=1", token)
        if error:
            return {"error": error}
        blob_paths = [
            item["path"] for item in data.get("tree", []) if item.get("type") == "blob"
        ]
        content_exts = (
            ".html", ".htm", ".md", ".astro", ".svelte", ".vue",
            ".php", ".twig", ".liquid", ".cshtml", ".erb",
            "page.tsx", "page.ts", "page.jsx", "page.js",
        )
        paths = [p for p in blob_paths if p.lower().endswith(content_exts)]
        return {"paths": paths}

    # ---- GitHub API -------------------------------------------------------

    def _get_content(self, path: str, token: str) -> tuple[str | None, dict]:
        r = self._request("GET", path)
        if r.get("error"):
            return r["error"], {}
        if r["status_code"] != 200:
            return f"github_api_{r['status_code']}: {r['text'][:200]}", {}
        return None, r["json"]

    def _get_file(self, token: str, repo: str, file_path: str, branch: str) -> dict:
        error, data = self._get_content(
            f"/repos/{repo}/contents/{quote(file_path)}?ref={quote(branch)}", token
        )
        if error:
            return {"error": error}
        return {
            "sha": data.get("sha"),
            "content": base64.b64decode(data.get("content") or "").decode("utf-8", "replace"),
        }

    def _create_branch(self, token: str, repo: str, base_branch: str, branch: str) -> dict:
        error, ref_data = self._get_content(f"/repos/{repo}/git/ref/heads/{quote(base_branch)}", token)
        if error:
            return {"error": f"base_branch_missing: {error}"}
        base_sha = (ref_data.get("object") or {}).get("sha")
        if not base_sha:
            return {"error": "base_branch_sha_unknown"}
        r = self._request(
            "POST",
            f"/repos/{repo}/git/refs",
            json_body={"ref": f"refs/heads/{branch}", "sha": base_sha},
        )
        if r.get("error"):
            return {"error": r["error"]}
        if r["status_code"] not in (200, 201):
            return {"error": f"branch_create_{r['status_code']}: {r['text'][:200]}"}
        return {"ref": branch, "sha": base_sha}

    def _commit_file(self, token: str, repo: str, file_path: str, content: str, sha: str, branch: str, message: str) -> dict:
        import base64

        r = self._request(
            "PUT",
            f"/repos/{repo}/contents/{quote(file_path)}",
            json_body={
                "message": message,
                "branch": branch,
                "sha": sha,
                "content": base64.b64encode(content.encode("utf-8")).decode(),
            },
        )
        if r.get("error"):
            return {"error": r["error"]}
        if r["status_code"] not in (200, 201):
            return {"error": f"commit_{r['status_code']}: {r['text'][:200]}"}
        return {"commit_sha": (r["json"] or {}).get("commit", {}).get("sha")}

    def _open_pr(self, token: str, repo: str, base_branch: str, branch: str, fix: dict, applied: list[str], target_url: str) -> dict:
        body_text = self._pr_body(fix, applied, target_url)
        r = self._request(
            "POST",
            f"/repos/{repo}/pulls",
            json_body={
                "title": f"[Rankra] {fix.get('fix_description') or fix.get('opp_type') or 'SEO fix'}",
                "head": branch,
                "base": base_branch,
                "body": body_text,
            },
        )
        if r.get("error"):
            return {"error": r["error"]}
        if r["status_code"] not in (200, 201):
            return {"error": f"pr_{r['status_code']}: {r['text'][:200]}"}
        data = r["json"] or {}
        # labels are best effort: they must never fail the PR
        number = data.get("number")
        if number:
            try:
                self._request(
                    "POST",
                    f"/repos/{repo}/issues/{number}/labels",
                    json_body={"labels": ["rankra", "seo"]},
                )
            except Exception:
                pass
        return {"pr_url": data.get("html_url"), "pr_number": number}

    @staticmethod
    def _pr_body(fix: dict, applied: list[str], target_url: str) -> str:
        before = fix.get("diff_before") or {}
        after = fix.get("diff_after") or {}
        keys = sorted(set(list(before.keys()) + list(after.keys())))
        rows = "\n".join(
            f"| {k} | `{str(before.get(k))[:120]}` | `{str(after.get(k))[:120]}` |"
            for k in keys
        )
        evidence = fix.get("evidence") or {}
        e_lines = "\n".join(f"- {k}: {v}" for k, v in list(evidence.items())[:8])
        return f"""## Rankra staged fix

**Opportunity type:** {fix.get("opp_type") or "?"}
**Target URL:** {target_url or "?"}
**Changes applied:** {", ".join(applied) or "-"}

### Before / after

| Field | Before | After |
|---|---|---|
{rows or "| - | - | - |"}

### Evidence (from the scored work queue)

{e_lines or "- (none attached)"}

_Impact {fix.get("impact")}/effort {fix.get("effort")} from the Rankra queue. Review, then merge or close._
"""

    @staticmethod
    def _headers(token: str) -> dict:
        return {
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

    # ---- patching ---------------------------------------------------------

    def _apply_patch(self, content: str, payload: dict, fix: dict) -> tuple[str, list[str], str | None]:
        ptype = (payload or {}).get("type", "")
        applied: list[str] = []
        try:
            if ptype == "meta_patch" or ptype == "meta":
                title = payload.get("title")
                desc = payload.get("meta_description") or payload.get("description")
                if title:
                    content, n = self._replace_first(
                        content, r"<title\b[^>]*>(.*?)</title\s*>", lambda _m: f"<title>{self._esc(title)}</title>"
                    )
                    if n:
                        applied.append("title")
                if desc:
                    content, n = self._replace_first(
                        content,
                        r'<meta\s+name=["\']description["\']\s+content=["\'](.*?)["\']\s*/?>',
                        lambda _m: f'<meta name="description" content="{self._esc(desc)}">',
                    )
                    if n:
                        applied.append("meta_description")
                if not applied:
                    return "", [], "meta fields not found in file"
            elif ptype == "canonical_patch" or ptype == "canonical":
                canonical = payload.get("canonical")
                if not canonical:
                    return "", [], "canonical payload missing"
                content, n = self._replace_first(
                    content,
                    r'<link\s+rel=["\']canonical["\']\s+href=["\'](.*?)["\']\s*/?>',
                    lambda _m: f'<link rel="canonical" href="{self._esc(canonical)}">',
                )
                if not n:
                    content, n = self._inject_html_head(
                        content, f'<link rel="canonical" href="{self._esc(canonical)}">'
                    )
                if n:
                    applied.append("canonical")
            elif ptype == "schema_inject" or ptype == "schema":
                jsonld = payload.get("jsonld")
                if not jsonld:
                    return "", [], "jsonld payload missing"
                block = f'<script type="application/ld+json">\n{jsonld}\n</script>'
                content, n = self._inject_html_head(content, block)
                if n:
                    applied.append("jsonld")
            else:
                return "", [], f"unsupported payload type for git patch: {ptype or '?'}"
        except Exception as exc:
            return "", [], f"{type(exc).__name__}: {exc}"
        if not applied:
            return "", [], "no matching HTML field or head found"
        return content, applied, None

    @staticmethod
    def _esc(value: str) -> str:
        return str(value).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")

    @staticmethod
    def _replace_first(text: str, pattern: str, replace) -> tuple[str, int]:
        import re

        m = re.search(pattern, text, re.I | re.S)
        if not m:
            return text, 0
        return text[: m.start()] + replace(m) + text[m.end():], 1

    @staticmethod
    def _inject_html_head(content: str, snippet: str) -> tuple[str, int]:
        import re

        m = re.search(r"<head\b[^>]*>", content, re.I)
        if m:
            return content[: m.end()] + "\n" + snippet + content[m.end():], 1
        m = re.search(r"</head\s*>", content, re.I)
        if m:
            return content[: m.start()] + snippet + "\n" + content[m.start():], 1
        return content, 0
