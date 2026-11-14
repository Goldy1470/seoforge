"""Shopify connector stub.

Routing exists so the approve flow never breaks; a real implementation
will need the Admin GraphQL API (products/pages metafields) and will read:

- SHOPIFY_STORE_DOMAIN (e.g. my-store.myshopify.com)
- SHOPIFY_ADMIN_ACCESS_TOKEN (Admin API access token of a custom app)
- SHOPIFY_API_VERSION (optional, defaults to 2024-10)
"""
from __future__ import annotations

from .base import BaseConnector


class ShopifyConnector(BaseConnector):
    name = "shopify"

    def push(self, fix: dict) -> dict:
        return {
            "error": "shopify_connector_coming_soon",
            "message": (
                "Shopify patches land after the WordPress/GitHub paths are proven."
                " Use the zip connector meanwhile."
            ),
            "required_env": [
                "SHOPIFY_STORE_DOMAIN",
                "SHOPIFY_ADMIN_ACCESS_TOKEN",
                "SHOPIFY_API_VERSION",
            ],
            "fix_preserved": True,
        }
