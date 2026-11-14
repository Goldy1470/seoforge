"""Evidence-backed technical findings from a completed crawl, with comparable exports."""
from __future__ import annotations

import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
from . import db, international
from .config import settings


RULES = {
    "redirect_chain": ("warning", "redirects", "Request traversed multiple redirects", "Review whether links can point directly to the final destination."),
    "header_noindex": ("info", "indexability", "Response header declares noindex", "Confirm the X-Robots-Tag restriction is intentional."),
    "hreflang_return_missing": ("warning", "international", "Observed alternate page lacks a return hreflang link", "Review the reciprocal alternate declarations for both observed pages."),
    "hreflang_target_error": ("error", "international", "Hreflang target returned an HTTP error", "Update the alternate destination or repair the localized page."),
    "pagination_target_error": ("warning", "pagination", "Pagination destination returned an HTTP error", "Repair the observed pagination destination."),
    "destination_changed": ("info", "redirects", "Request ended at another URL", "Review links to the preferred destination; intermediate redirect hops were not captured."),
    "http_error": ("error", "indexability", "Page returned an HTTP error", "Repair the page or update links to the correct destination."),
    "fetch_failed": ("warning", "crawlability", "Page could not be fetched", "Check availability and fetch restrictions; this is not proof of a 404."),
    "robots_blocked": ("info", "crawlability", "Crawler was blocked by robots.txt", "Confirm that this restriction is intentional before changing it."),
    "missing_title": ("warning", "metadata", "HTML title is missing", "Write a unique descriptive title matching the page's purpose."),
    "missing_description": ("warning", "metadata", "Meta description is missing", "Write an accurate search snippet; Google may choose different text."),
    "missing_h1": ("warning", "content", "Primary heading is missing", "Provide a clear visible primary heading for the page."),
    "duplicate_title": ("warning", "metadata", "Multiple pages share this title", "Check whether these are distinct pages and differentiate titles where appropriate."),
    "duplicate_description": ("warning", "metadata", "Multiple pages share this description", "Write distinct summaries for pages serving different intents."),
    "canonical_other": ("info", "indexability", "Canonical points to another URL", "Confirm the preferred URL and align internal links and sitemap entries."),
    "noindex": ("info", "indexability", "Page declares noindex", "Confirm intent; do not remove noindex from deliberately excluded pages."),
    "broken_internal_link": ("error", "links", "Internal link points to an HTTP error", "Update or remove the link, or repair its destination."),
    "no_inlinks_observed": ("info", "links", "No incoming internal link observed in this crawl", "Check sitemap-only discovery and link relevant pages where appropriate; this is not a complete orphan proof."),
    "missing_alt_attribute": ("warning", "accessibility", "Images lack an alt attribute", "Describe meaningful images; use an explicit empty alt attribute for decorative images."),
    "invalid_jsonld": ("warning", "structured_data", "JSON-LD is not valid JSON", "Repair the syntax and validate the markup against its schema type."),
    "missing_viewport": ("warning", "mobile", "Device-width viewport was not detected", "Check responsive layout and the viewport declaration."),
    "js_shell": ("warning", "rendering", "Raw HTML resembles a JavaScript shell", "Compare rendered and raw content; server-render important content when needed."),
}

RULES.update(international.RULES)


def _json(value, default):
    try:
        return json.loads(value) if value else default
    except (ValueError, TypeError):
        return default


def build(persist: bool = True, export: bool = True) -> dict:
    with db._conn() as conn:
        job = conn.execute("SELECT * FROM jobs WHERE kind='crawl' ORDER BY started_at DESC, rowid DESC LIMIT 1").fetchone()
        if not job or job["status"] != "done":
            return {"status": "not_measured", "reason": "A completed current crawl is required", "findings": []}
        pages = [dict(row) for row in conn.execute("SELECT * FROM pages WHERE job_id=?", (job["id"],))]
        links = [dict(row) for row in conn.execute("SELECT source,target,anchor FROM links WHERE job_id=?", (job["id"],))]
        history = conn.execute("SELECT payload FROM reports WHERE kind='site_audit' AND site=? ORDER BY id DESC LIMIT 20", (settings.site_url,)).fetchall()
    if not pages:
        return {"status": "not_measured", "reason": "Crawl contains no page observations", "findings": []}
    by_url = {page["url"]: page for page in pages}
    crawl_scope = _json(job["summary"], {}).get("coverage", {})
    findings = []
    def add(rule, page, evidence, discriminator=""):
        severity, category, title, action = RULES[rule]
        identity = hashlib.sha256((rule + "|" + page + "|" + discriminator).encode()).hexdigest()[:20]
        findings.append({"id": identity, "rule": rule, "severity": severity, "category": category,
                         "title": title, "url": page, "evidence": evidence, "recommended_action": action,
                         "source": "rendered_dom_crawl" if crawl_scope.get("render_mode") == "javascript" else "raw_html_crawl", "crawl_id": job["id"]})
    redirected = [p for p in pages if p.get("final_url") and p["final_url"].rstrip("/") != p["url"].rstrip("/")]
    redirected_urls = {p["url"] for p in redirected}
    for page in redirected:
        add("destination_changed", page["url"], {"initial_status": page.get("initial_status"), "final_url": page["final_url"], "final_http_status": page["status"], "redirect_chain": _json(page.get("redirect_chain"), [])})
    html = [p for p in pages if p["status"] == 200 and p["title"] is not None and p["url"] not in redirected_urls]
    indexable = [p for p in html if "noindex" not in (p["meta_robots"] or "").lower() and "noindex" not in _json(p.get("response_headers"), {}).get("x-robots-tag", "").lower()]
    for page in pages:
        url, status = page["url"], page["status"]
        if status is not None and status >= 400:
            add("http_error", url, {"http_status": status})
        elif status == -1:
            add("robots_blocked", url, {"crawler_status": status})
        elif status in (None, 0):
            add("fetch_failed", url, {"crawler_status": status})
    for page in pages:
        chain = _json(page.get("redirect_chain"), [])
        if len(chain) > 1:
            add("redirect_chain", page["url"], {"hops": chain, "final_url": page.get("final_url")})
        headers = _json(page.get("response_headers"), {})
        if "noindex" in headers.get("x-robots-tag", "").lower():
            add("header_noindex", page.get("final_url") or page["url"], {"x-robots-tag": headers["x-robots-tag"], "applies_to_url": page.get("final_url") or page["url"], "source_request": page["url"]})
        for relation, targets in _json(page.get("pagination"), {}).items():
            for target_url in targets:
                target = by_url.get(target_url)
                if target and (target.get("status") or 0) >= 400:
                    add("pagination_target_error", page["url"], {"relation": relation, "target": target_url, "http_status": target["status"]}, target_url)
    international_result = international.audit(pages)
    for finding in international_result["findings"]:
        add(finding["rule"], finding["url"], finding["evidence"], finding.get("discriminator", ""))
    for page in html:
        url = page["url"]
        if "noindex" in (page["meta_robots"] or "").lower():
            add("noindex", url, {"meta_robots": page["meta_robots"]})
        if page["canonical"] and page["canonical"].rstrip("/") != url.rstrip("/"):
            add("canonical_other", url, {"canonical": page["canonical"]})
        if page["images_missing_alt"]:
            add("missing_alt_attribute", url, {"image_count": page["images_missing_alt"]})
        if "INVALID" in (_json(page["jsonld"], []) or []):
            add("invalid_jsonld", url, {"captured_schema_types": _json(page["jsonld"], [])})
        if page["viewport"] == 0:
            add("missing_viewport", url, {"device_width_viewport": False})
        if page["js_flag"] == "spa":
            add("js_shell", url, {"word_count": page["word_count"], "js_flag": "spa"})
    for field, rule in (("title", "missing_title"), ("meta_desc", "missing_description"), ("h1", "missing_h1")):
        for page in indexable:
            if not (page[field] or "").strip():
                add(rule, page["url"], {field: page[field]})
    for field, rule in (("title", "duplicate_title"), ("meta_desc", "duplicate_description")):
        groups = defaultdict(list)
        for page in indexable:
            value = " ".join((page[field] or "").lower().split())
            if value:
                groups[value].append(page["url"])
        for value, urls in groups.items():
            if len(urls) > 1:
                for url in urls:
                    add(rule, url, {"value": value, "affected_urls": sorted(urls)})
    inlinks = Counter()
    for link in links:
        target = by_url.get(link["target"])
        if target:
            inlinks[link["target"]] += 1
            if target["status"] is not None and target["status"] >= 400:
                add("broken_internal_link", link["source"], {"target": link["target"], "http_status": target["status"], "anchor": link["anchor"]}, link["target"])
    for page in indexable:
        if urlsplit(page["url"]).path not in ("", "/") and inlinks[page["url"]] == 0:
            add("no_inlinks_observed", page["url"], {"incoming_links_observed": 0})
    findings = list({finding["id"]: finding for finding in findings}.values())
    order = {"error": 0, "warning": 1, "info": 2}
    findings.sort(key=lambda f: (order[f["severity"]], f["rule"], f["url"]))
    previous = next((_json(row["payload"], {}) for row in history if _json(row["payload"], {}).get("crawl_id") != job["id"] and _json(row["payload"], {}).get("coverage", {}).get("render_mode", "raw_html") == crawl_scope.get("render_mode", "raw_html")), None)
    delta = {"status": "no_comparable_baseline"}
    if previous:
        old = {f["id"]: f for f in previous.get("findings", [])}
        current = {f["id"]: f for f in findings}
        missing = old.keys() - current.keys()
        rechecked = {p["url"] for p in pages if p["status"] == 200 and p["title"] is not None}
        if crawl_scope.get("status") == "partial":
            rechecked.clear()
        delta = {"status": "compared", "baseline_crawl_id": previous.get("crawl_id"),
                 "added": sorted(current.keys() - old.keys()), "persistent": sorted(current.keys() & old.keys()),
                 "resolved": sorted(key for key in missing if old[key]["url"] in rechecked),
                 "not_rechecked": sorted(key for key in missing if old[key]["url"] not in rechecked)}
    summary = _json(job["summary"], {})
    report = {"report_version": 1, "site": settings.site_url, "crawl_id": job["id"],
              "observed_at": job["finished_at"], "generated_at": db.now(), "status": "partial" if crawl_scope.get("status") == "partial" else "measured",
              "coverage": {"urls_observed": len(pages), "html_pages": len(html),
                           "indexable_html_candidates": len(indexable), "redirected_requests": len(redirected), "international": international_result["coverage"], **summary.get("coverage", {})},
              "summary": {"findings": len(findings), "affected_urls": len({f["url"] for f in findings}),
                          "by_severity": dict(Counter(f["severity"] for f in findings)),
                          "by_rule": dict(Counter(f["rule"] for f in findings))},
              "findings": findings, "delta": delta,
              "limitations": ["Rendered DOM observations under the browser broker limits; blocked resources can leave content incomplete. Field Core Web Vitals are not measured." if crawl_scope.get("render_mode") == "javascript" else "Raw HTML only; rendered JavaScript and field Core Web Vitals are not measured here. Redirect traces require a fresh crawl with capture enabled.",
                              "Noindex and canonical declarations are intent checks, not automatic defects.",
                              "A resolved finding means it was absent on a re-observed URL; no search impact is implied."]}
    if persist:
        report["report_id"] = db.save_report("site_audit", report)
    if export:
        directory = Path(settings.exports_dir)
        directory.mkdir(parents=True, exist_ok=True)
        stem = directory / ("site_audit_" + job["id"])
        report["exports"] = {"json": str(stem.with_suffix(".json")), "csv": str(stem.with_suffix(".csv"))}
        stem.with_suffix(".json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        with stem.with_suffix(".csv").open("w", newline="", encoding="utf-8-sig") as handle:
            fields = ["id", "rule", "severity", "category", "title", "url", "evidence", "recommended_action", "crawl_id", "source"]
            writer = csv.DictWriter(handle, fieldnames=fields)
            writer.writeheader()
            for finding in findings:
                row = {**finding, "evidence": json.dumps(finding["evidence"], ensure_ascii=False)}
                writer.writerow({key: "'" + str(value) if str(value).startswith(("=", "+", "-", "@")) else value for key, value in row.items()})
    return report


def export_crawl_inventory() -> dict:
    """Export source observations for a same-scope Screaming Frog comparison."""
    with db._conn() as conn:
        job = conn.execute("SELECT * FROM jobs WHERE kind='crawl' ORDER BY started_at DESC, rowid DESC LIMIT 1").fetchone()
        if not job or job["status"] != "done":
            return {"status": "not_measured", "reason": "A completed crawl is required"}
        pages = [dict(row) for row in conn.execute("SELECT * FROM pages WHERE job_id=? ORDER BY url", (job["id"],))]
        inlinks = Counter(row["target"] for row in conn.execute("SELECT DISTINCT source,target FROM links WHERE job_id=?", (job["id"],)))
    directory = Path(settings.exports_dir)
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / ("crawl_inventory_" + job["id"] + ".csv")
    fields = ["Address", "Status Code", "Crawler Status", "Title 1", "Meta Description 1", "H1-1", "H1-2", "H2-1", "H2-2",
              "Canonical Link Element 1", "Meta Robots 1", "Crawl Depth", "Word Count",
              "Unique Inlinks Observed", "Final URL", "Final Status Code", "Redirect Count", "Redirect Chain", "Hreflang", "Pagination", "X-Robots-Tag", "Final X-Robots-Tag", "Schema Types", "Observed At", "Crawl ID"]
    def safe_cell(value):
        value = "" if value is None else str(value)
        return "'" + value if value.startswith(("=", "+", "-", "@")) else value
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(fields)
        for row in pages:
            status = row["status"]
            initial = row.get("initial_status")
            trace = _json(row.get("redirect_chain"), [])
            terminal_headers = _json(row.get("response_headers"), {})
            original_headers = trace[0].get("response_headers", {}) if trace else terminal_headers
            values = [row["url"], initial if isinstance(initial, int) and initial >= 100 else None,
                      "robots_blocked" if status == -1 else "fetch_failed" if status in (None, 0) else "observed",
                      row["title"], row["meta_desc"], row.get("h1_first"), row.get("h1_second"), row.get("h2_first"), row.get("h2_second"), row["canonical"], row["meta_robots"],
                      row["depth"], row["word_count"], inlinks[row["url"]], row.get("final_url"), status if isinstance(status, int) and status >= 100 else None,
                      len(_json(row.get("redirect_chain"), [])) if row.get("redirect_chain") is not None else None, row.get("redirect_chain"),
                      row.get("hreflang"), row.get("pagination"), original_headers.get("x-robots-tag"), terminal_headers.get("x-robots-tag"),
                      json.dumps(_json(row["jsonld"], [])), job["finished_at"], job["id"]]
            writer.writerow([safe_cell(value) for value in values])
    return {"status": "exported", "crawl_id": job["id"], "rows": len(pages), "path": str(path),
            "scope": _json(job["params"], {}), "observed_at": job["finished_at"],
            "limitations": ["Status Code is the first captured HTTP response; Final Status Code is the terminal response. Legacy traces and headings remain blank until recrawled.",
                            "Unique inlinks are limited to this crawl; word counts depend on extraction rules."]}
