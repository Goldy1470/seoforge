"""Site connectors: push approved fixes to the customer's platform.

Every connector returns ``{"success": True, ...}`` or ``{"error": "..."}``
and never raises out of ``push()`` - a failed ship must end up as a
recorded ``failed`` approval_queue row, not a crashed request.
"""
from __future__ import annotations


def get_connector(name: str):
    name = (name or "").strip().lower()
    if name == "github":
        from .github import GitHubConnector

        return GitHubConnector()
    elif name == "wordpress":
        from .wordpress import WordPressConnector

        return WordPressConnector()
    elif name == "shopify":
        from .shopify import ShopifyConnector

        return ShopifyConnector()
    elif name == "webflow":
        from .webflow import WebflowConnector

        return WebflowConnector()
    else:
        from .zip_bundle import ZipBundleConnector

        return ZipBundleConnector()
