"""Webflow connector stub.

Routing exists so the approve flow never breaks; a real implementation
will need the CMS/pages API (page SEO overrides) and will read:

- WEBFLOW_API_TOKEN (site-level API token)
- WEBFLOW_SITE_ID (the site's collection/site id)
"""
from __future__ import annotations

from .base import BaseConnector


class WebflowConnector(BaseConnector):
    name = "webflow"

    def push(self, fix: dict) -> dict:
        return {
            "error": "webflow_connector_coming_soon",
            "message": (
                "Webflow page SEO overrides land after the WordPress/GitHub paths"
                " are proven. Use the zip connector meanwhile."
            ),
            "required_env": [
                "WEBFLOW_API_TOKEN",
                "WEBFLOW_SITE_ID",
            ],
            "fix_preserved": True,
        }
