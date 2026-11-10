"""Site connectors: push approved fixes to the customer's platform.

Every connector returns ``{"success": True, ...}`` or ``{"error": "..."}``
and never raises out of ``push()`` - a failed ship must end up as a
recorded ``failed`` approval_queue row, not a crashed request.

Routing: when COMPOSIO_API_KEY is set AND a verified connected account
exists for the toolkit, the managed-auth variant ships the fix (no
provider token in this process); otherwise the direct env-credential
connector runs in operator mode. Tenant writes require a site binding.
Unconfigured toolkits return honest not_configured
errors, and unknown names always fall back to the ZIP bundle.
"""
from __future__ import annotations


def get_connector(name: str):
    from .. import tenancy, tenants

    name = (name or "").strip().lower()
    if tenancy.current() is not None:
        # The existing connector destinations and ZIP directory are global.
        # A tenant must never inherit those operator settings.
        raise ValueError("site_bound_delivery_required")
    toolkit = {"github": "github", "wordpress": "wordpress"}.get(name)
    if toolkit:
        from .. import composio

        if composio.enabled():
            account = composio.active_account(toolkit, tenant_id=tenants.DEFAULT_TENANT_ID)
            if account:
                from .managed_auth import ComposioGitHubConnector, ComposioWordPressConnector

                if toolkit == "github":
                    return ComposioGitHubConnector(account)
                return ComposioWordPressConnector(account)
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
