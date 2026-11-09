"""Connector contract: push an approved fix, return a result dict, never raise."""
from __future__ import annotations

from abc import ABC, abstractmethod


class BaseConnector(ABC):
    name = "base"

    @abstractmethod
    def push(self, fix: dict) -> dict:
        """
        Push an approved fix to the platform.
        fix contains: opp_type, target_url, fix_payload, diff_before, diff_after
        Returns: {"success": True, "url": "..."} or {"error": "..."}
        Never raises - always return a dict.
        """
        ...

    def _safe_push(self, fix: dict) -> dict:
        try:
            return self.push(fix)
        except Exception as exc:
            return {"error": f"{type(exc).__name__}: {str(exc)[:200]}"}

    # ---- shared helpers ---------------------------------------------------

    @staticmethod
    def _env(key: str, default: str = "") -> str:
        import os

        return os.getenv(key, default)

    @staticmethod
    def _missing_config(missing: list[str]) -> dict:
        return {
            "error": "not_configured",
            "missing": missing,
            "message": "Set " + ", ".join(missing) + " to enable this connector.",
        }

    def _payload(self, fix: dict) -> dict:
        value = fix.get("fix_payload")
        if isinstance(value, dict):
            return value
        import json

        try:
            parsed = json.loads(value or "{}")
            return parsed if isinstance(parsed, dict) else {}
        except (TypeError, ValueError):
            return {}
