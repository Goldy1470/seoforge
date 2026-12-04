"""Hosted deployment boundary for the local operator surface."""
from __future__ import annotations

import hmac
import os


PUBLIC_PATHS = {"/", "/compare", "/pricing", "/site.css", "/site.js", "/llms.txt",
                "/robots.txt", "/sitemap.xml", "/favicon.ico", "/favicon.svg",
                "/apple-touch-icon.png", "/site.webmanifest", "/icon-192.png",
                "/icon-512.png", "/maskable-512.png", "/scan"}


def decision(path: str, method: str, authorization: str) -> tuple[int, str] | None:
    """None allows routing; hosted operator access requires a distinct token.

    Tenant API and bot-ingestion routes retain their own authentication.
    Hosted public scans stay disabled until a per-site execution context exists.
    """
    mode = os.getenv("SEOFORGE_DEPLOYMENT_MODE", "local").strip().lower()
    if mode == "local":
        return None
    if mode != "hosted":
        return 503, "invalid_deployment_mode"
    expected = os.getenv("SEOFORGE_OPERATOR_TOKEN", "")
    if len(expected) < 32:
        return 503, "operator_access_not_configured"
    if path.startswith("/api/v1/") or path == "/bots/ingest":
        return None
    if path == "/scan" and method not in ("GET", "HEAD"):
        return 503, "isolated_scans_not_ready"
    if method in ("GET", "HEAD") and (path in PUBLIC_PATHS or path.startswith("/brand/")):
        return None
    parts = authorization.split(None, 1)
    supplied = parts[1] if len(parts) == 2 and parts[0].lower() == "bearer" else ""
    if not hmac.compare_digest(supplied.encode("utf-8"), expected.encode("utf-8")):
        return 401, "operator_authorization_required"
    return None
