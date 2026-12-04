"""One-shot Northwind Cipher SEO run (Rankra / seoforge)."""
from __future__ import annotations

import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://northwindcipher.com"


def run(cmd: list[str]) -> dict:
    full = [sys.executable, "-m", "seoforge.cli", *cmd]
    print(f"\n>>> {' '.join(full[2:])}", flush=True)
    p = subprocess.run(full, cwd=ROOT, capture_output=True, text=True)
    out = (p.stdout or "") + (p.stderr or "")
    if p.returncode:
        print(out[-2000:], flush=True)
    else:
        print(out[:1500] + ("..." if len(out) > 1500 else ""), flush=True)
    return {"cmd": cmd, "code": p.returncode, "output": out}


def main() -> None:
    steps = [
        ["crawl", SITE],
        ["links"],
        ["geo"],
        ["llms"],
        ["aeo-matrix"],
        ["paa", "verifiable AI audit trail", "AI system of record"],
        ["build-list", "--min-q", "1"],
        ["backlink-gap"],
        ["keyword-ideas", "northwind cipher"],
        ["keyword-ideas", "AI change management audit"],
        ["cwv", SITE],
        ["sitemap-check", SITE],
        ["rubric-audit", SITE, "--query", "verifiable AI audit trail"],
        ["opps-refresh"],
        ["fix-bundle"],
        ["autopilot", SITE],
    ]
    results = [run(s) for s in steps]
    summary = {
        "site": SITE,
        "at": datetime.utcnow().isoformat() + "Z",
        "failed": [r["cmd"][0] for r in results if r["code"]],
        "ok": [r["cmd"][0] for r in results if not r["code"]],
    }
    out_dir = ROOT / "exports"
    out_dir.mkdir(exist_ok=True)
    path = out_dir / f"northwind_run_summary_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
    path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    print(f"Summary: {path}", flush=True)


if __name__ == "__main__":
    main()
