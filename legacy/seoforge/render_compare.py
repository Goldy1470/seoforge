"""Compare supplied raw/rendered DOM snapshots without executing untrusted scripts."""
from __future__ import annotations
import csv
import datetime as dt
import hashlib
import importlib.util
import json
import platform
import struct
import uuid
from pathlib import Path
from . import crawler, db, safe_fetch
from .config import settings

MAX_SNAPSHOT_BYTES = 10 * 1024 * 1024


def readiness() -> dict:
    from . import renderer
    return renderer.readiness()


def _snapshot(path: str) -> tuple[str, str]:
    with Path(path).open("rb") as handle:
        content = handle.read(MAX_SNAPSHOT_BYTES + 1)
    if len(content) > MAX_SNAPSHOT_BYTES:
        raise ValueError("DOM snapshot exceeds the 10 MiB limit")
    # Explicit UTF-8 avoids silently treating corrupt input as an accurate DOM.
    return content.decode("utf-8-sig"), hashlib.sha256(content).hexdigest()


def compare(url: str, raw_path: str, rendered_path: str, *, browser: str | None = None,
            captured_at: str | None = None) -> dict:
    safe_fetch.check_url(url)  # validates URL syntax/address literals; performs no fetch
    if captured_at:
        parsed = dt.datetime.fromisoformat(captured_at.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            raise ValueError("Snapshot capture time must include a timezone")
    raw, raw_hash = _snapshot(raw_path)
    rendered, rendered_hash = _snapshot(rendered_path)
    before = crawler._parse_page(url, raw, url)
    after = crawler._parse_page(url, rendered, url)
    fields = ("title", "meta_desc", "canonical", "meta_robots", "h1_first", "h1_second", "h2_first", "h2_second", "word_count", "viewport", "hreflang", "pagination")
    changes = [{"field": field, "raw": before[field], "rendered": after[field]} for field in fields if before[field] != after[field]]
    raw_links, rendered_links = {node["href"] for node in before["links"]}, {node["href"] for node in after["links"]}
    report = {"report_version": 1, "status": "compared", "url": url, "generated_at": db.now(),
              "provenance": {"source": "supplied_html_snapshots", "browser": browser,
                             "captured_at": captured_at, "browser_and_capture_time_verified": False,
                             "raw_sha256": raw_hash, "rendered_sha256": rendered_hash},
              "changes": changes, "links": {"raw_count": len(raw_links), "rendered_count": len(rendered_links),
                                            "added": sorted(rendered_links - raw_links), "removed": sorted(raw_links - rendered_links)},
              "schema_types": {"added": sorted(set(after["jsonld"]) - set(before["jsonld"])),
                               "removed": sorted(set(before["jsonld"]) - set(after["jsonld"]))},
              "content": {"raw_words": before["word_count"], "rendered_words": after["word_count"],
                          "difference": after["word_count"] - before["word_count"]},
              "limitations": ["This compares provided DOM snapshots; it does not execute JavaScript or certify browser capture.",
                              "Differences do not prove how a search engine renders or indexes the page.",
                              "Rendered DOM snapshots do not preserve HTTP headers or visual layout/performance metrics."]}
    directory = Path(settings.exports_dir)
    directory.mkdir(parents=True, exist_ok=True)
    stem = directory / ("dom_compare_" + uuid.uuid4().hex[:12])
    report["exports"] = {"json": str(stem.with_suffix(".json")), "csv": str(stem.with_suffix(".csv"))}
    report["report_id"] = db.save_report("rendered_dom_comparison", report)
    stem.with_suffix(".json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    with stem.with_suffix(".csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["Field", "Raw", "Rendered"])
        for change in changes:
            values = [change["field"], json.dumps(change["raw"], ensure_ascii=False), json.dumps(change["rendered"], ensure_ascii=False)]
            writer.writerow(["'" + value if value.startswith(("=", "+", "-", "@")) else value for value in values])
    return report
