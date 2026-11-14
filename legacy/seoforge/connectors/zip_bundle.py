"""ZIP fallback connector: the safe default when no other connector is set.

Writes the approved fix into a structured, downloadable bundle in the
exports folder - CHANGES.md (what to do), fix.json (machine-readable),
and the before/after snippets the customer applies by hand. Always works
offline, which is why it is the Review-and-apply path for the Monitor plan.
"""
from __future__ import annotations

import datetime as dt
import json
import zipfile
from uuid import uuid4
from pathlib import Path

from ..config import settings
from .base import BaseConnector


def _now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


class ZipBundleConnector(BaseConnector):
    name = "zip"

    def push(self, fix: dict) -> dict:
        settings.ensure_dirs()
        out_dir = Path(settings.exports_dir) / "agent_fixes"
        out_dir.mkdir(parents=True, exist_ok=True)

        payload = self._payload(fix)
        stamp = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
        slug = str(fix.get("opp_type") or "fix").lower()
        zip_path = out_dir / f"fix_{slug}_{stamp}_{uuid4().hex[:12]}.zip"

        evidence = fix.get("evidence") or {}
        diff_before = fix.get("diff_before") or {}
        diff_after = fix.get("diff_after") or {}
        target_url = fix.get("target_url") or payload.get("url") or ""
        keys = sorted(set(list(diff_before.keys()) + list(diff_after.keys())))
        rows = "\n".join(
            f"| {k} | {str(diff_before.get(k))[:160]} | {str(diff_after.get(k))[:160]} |"
            for k in keys
        ) or "| - | - | - |"
        ev_lines = "\n".join(f"- **{k}**: {v}" for k, v in list(evidence.items())[:10])

        changes_md = f"""# Rankra Fix - apply this change

- **Type**: {fix.get("opp_type") or "?"}
- **Target**: {target_url}
- **Why (evidence)**:

{ev_lines or "- (none attached)"}

## Before / after

| Field | Before | After |
|---|---|---|
{rows}

## What to do

1. Open the page's source template or CMS entry for `{target_url}`.
2. Apply the AFTER values above (or the payload in `fix.json`).
3. Publish, then let the next Rankra run measure the movement.

_Never invent missing numbers: any `[DATA NEEDED]` marker in payload values
means a real source value must be filled in before publishing._
"""

        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("CHANGES.md", changes_md)
            zf.writestr(
                "fix.json",
                json.dumps(
                    {
                        "opp_type": fix.get("opp_type"),
                        "target_url": target_url,
                        "connector": self.name,
                        "payload": payload,
                        "diff_before": diff_before,
                        "diff_after": diff_after,
                        "evidence": evidence,
                        "impact": fix.get("impact"),
                        "effort": fix.get("effort"),
                        "shipped_at": _now(),
                    },
                    indent=2,
                    default=str,
                ),
            )

        return {
            "success": True,
            "zip_path": str(zip_path),
            "connector": self.name,
        }
