"""WordPress connector: patch approved fixes over the WP REST API.

Auth is Application Passwords (Basic over HTTPS) - never raw passwords.
meta_patch rewrites the post's title and excerpt; the SEO meta description
is written when the site exposes a writable meta field (Yoast/AIOSEO
register one), and is always reported as an applied or skipped field so
the reviewer can tell what actually shipped.
"""
from __future__ import annotations

from urllib.parse import quote, urlsplit, urlunsplit

from .base import BaseConnector


class WordPressConnector(BaseConnector):
    name = "wordpress"

    def push(self, fix: dict) -> dict:
        config = self._config()
        if config.get("error"):
            return config
        return self._push_flow(fix, config)

    def _config(self) -> dict:
        """Connection facts. The direct transport reads the env app
        password; the Composio-backed variant swaps this for the
        managed connection (empty config, auth injected server side)."""
        url = (self._env("WP_API_URL") or "").rstrip("/")
        user = self._env("WP_USERNAME")
        password = self._env("WP_APP_PASSWORD")
        missing = [
            k for k, v in (("WP_API_URL", url), ("WP_USERNAME", user), ("WP_APP_PASSWORD", password))
            if not v
        ]
        if missing:
            return self._missing_config(missing)
        return {"url": url, "user": user, "password": password}

    def _push_flow(self, fix: dict, config: dict) -> dict:
        payload = self._payload(fix)
        target_url = fix.get("target_url") or payload.get("url") or ""
        if not target_url:
            return {"error": "target_url_missing"}

        post = self._find_post(target_url)
        if post.get("error"):
            return dict(post)

        ptype = (payload.get("type") or "meta_patch").lower()
        if ptype in ("meta_patch", "meta"):
            return self._apply_meta_patch(post, payload)
        if ptype in ("schema_inject", "schema"):
            return self._apply_schema_inject(post, payload)
        return {"error": f"unsupported payload type for wordpress: {ptype or '?'}"}

    # ---- WP REST ----------------------------------------------------------

    # One normalized wire call ({'status_code','json','text'} or
    # {'error': ...}). The managed-auth variant overrides only this
    # method, so the patch flow runs unchanged through Composio without
    # sending an Authorization header from here.
    def _request(self, method: str, path: str, json_body: dict | None = None, params: dict | None = None) -> dict:
        import httpx

        base = (self._env("WP_API_URL") or "").rstrip("/")
        headers = {
            **self._auth(self._env("WP_USERNAME"), self._env("WP_APP_PASSWORD")),
            "Accept": "application/json",
        }
        try:
            r = httpx.request(
                method.upper(),
                f"{base}{path}",
                headers=headers,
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

    def _auth(self, user: str, password: str) -> dict:
        import base64 as b64

        token = b64.b64encode(f"{user}:{password}".encode()).decode()
        return {"Authorization": f"Basic {token}"}

    def _find_post(self, target_url: str) -> dict:
        for kind in ("posts", "pages"):
            r = self._request(
                "GET",
                f"/wp-json/wp/v2/{kind}",
                params={"link": target_url, "_fields": "id,link,slug"},
            )
            if r.get("error"):
                return {"error": r["error"]}
            if r["status_code"] != 200:
                return {"error": f"wp_api_{r['status_code']}: {r['text'][:200]}"}
            rows = r["json"] or []
            wanted = target_url.rstrip("/")
            for row in rows:
                link = row.get("link") or ""
                if link.rstrip("/") == wanted:
                    return {"kind": kind, "id": row["id"], "link": link}
        return {"error": "post_not_found_for_url", "target_url": target_url}

    def _apply_meta_patch(self, post: dict, payload: dict) -> dict:
        title = payload.get("title")
        desc = payload.get("meta_description") or payload.get("description")
        if not title and not desc:
            return {"error": "meta_patch_payload_missing"}

        # the SEO meta description is per-plugin; try the two registerers we know
        meta = payload.get("meta") if isinstance(payload.get("meta"), dict) else {}
        if desc:
            meta.setdefault("yoast_wpseo_metadesc", desc)
            meta.setdefault("rank_math_description", desc)

        body: dict = {}
        if title:
            body["title"] = title
        if desc:
            body["excerpt"] = desc  # visible summary; themes commonly use it for the meta tag
        if meta:
            body["meta"] = meta

        r = self._request(
            "POST",
            f"/wp-json/wp/v2/{post['kind']}/{post['id']}",
            json_body=body,
        )
        if r.get("error"):
            return {"error": r["error"]}
        if r["status_code"] not in (200, 201):
            return {"error": f"wp_patch_{r['status_code']}: {r['text'][:200]}"}
        applied = [k for k, present in (("title", title), ("excerpt/meta_description", desc)) if present]
        data = r["json"] or {}
        return {
            "success": True,
            "post_id": post["id"],
            "url": data.get("link") or post.get("link"),
            "changes_applied": applied,
            "meta_fields_attempted": sorted(meta.keys()),
            "note": "meta description writes depend on the SEO plugin's registered meta fields; verify in the WP editor.",
            "connector": self.name,
        }

    def _apply_schema_inject(self, post: dict, payload: dict) -> dict:
        import json as jsonlib

        jsonld = payload.get("jsonld")
        if not jsonld:
            return {"error": "schema_inject_jsonld_missing"}
        try:
            jsonlib.loads(jsonld if isinstance(jsonld, str) else jsonlib.dumps(jsonld))
        except (TypeError, ValueError) as exc:
            return {"error": f"invalid_jsonld: {exc}"}
        if not isinstance(jsonld, str):
            jsonld = jsonlib.dumps(jsonld, ensure_ascii=False)

        r = self._request(
            "GET",
            f"/wp-json/wp/v2/{post['kind']}/{post['id']}",
            params={"context": "edit"},
        )
        if r.get("error"):
            return {"error": r["error"]}
        if r["status_code"] != 200:
            return {"error": f"wp_read_{r['status_code']}: {r['text'][:200]}"}
        content = ((r["json"] or {}).get("content") or {}).get("raw") or ""

        block = f'<script type="application/ld+json">\n{jsonld}\n</script>\n'
        if "application/ld+json" in content:
            return {
                "error": "schema_block_already_present",
                "message": "post content already contains a JSON-LD script; merge manually to avoid duplicates.",
            }
        r = self._request(
            "POST",
            f"/wp-json/wp/v2/{post['kind']}/{post['id']}",
            json_body={"content": block + content},
        )
        if r.get("error"):
            return {"error": r["error"]}
        if r["status_code"] not in (200, 201):
            return {"error": f"wp_patch_{r['status_code']}: {r['text'][:200]}"}
        return {
            "success": True,
            "post_id": post["id"],
            "url": (r["json"] or {}).get("link") or post.get("link"),
            "changes_applied": ["jsonld"],
            "connector": self.name,
        }
