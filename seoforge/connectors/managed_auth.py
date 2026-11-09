"""Managed-auth connector variants (Composio).

The base connectors own the flow logic (URL→file mapping, patching,
PR body building); these variants own only the wire: every request
goes through ``seoforge.composio.proxy_request``, which injects the
connected account's credentials server side. Nothing here reads a
token and no Authorization header is ever set; the verified
connected-account row is passed in from ``get_connector()`` and is
never built from browser or model input.
"""
from __future__ import annotations

from .github import GitHubConnector
from .wordpress import WordPressConnector


class ComposioTransport:
    """Swaps a connector's HTTP seam to managed auth; flow logic stays."""

    toolkit = ""

    def __init__(self, account: dict):
        # a verified composio_accounts row: id, tenant_id, toolkit,
        # composio_user_id, connected_account_id, status
        self.account = account

    def _request(self, method: str, path: str, json_body: dict | None = None, params: dict | None = None) -> dict:
        from .. import composio

        return composio.proxy_request(
            self.toolkit,
            self.account,
            path,
            method=method,
            body=json_body,
            params=params,
        )


class ComposioGitHubConnector(ComposioTransport, GitHubConnector):
    """The same PR flow, auth riding the managed GitHub connection."""

    toolkit = "github"

    def _config(self) -> dict:
        repo = self._env("GITHUB_REPO")
        if not repo:
            return self._missing_config(["GITHUB_REPO"])
        return {"repo": repo, "base_branch": self._env("GITHUB_BASE_BRANCH", "main")}


class ComposioWordPressConnector(ComposioTransport, WordPressConnector):
    """The same patch flow, auth riding the managed WordPress connection."""

    toolkit = "wordpress"

    def _config(self) -> dict:
        return {"url": "", "user": "", "password": ""}  # the connection is the credential
