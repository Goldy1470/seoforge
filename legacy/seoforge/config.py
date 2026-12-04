from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load_env_file() -> None:
    env_file = ROOT / ".env"
    try:
        if not env_file.exists():
            return
        lines = env_file.read_text(encoding="utf-8").splitlines()
    except Exception:
        return
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


_load_env_file()


def _bool(v: str | None, default: bool = False) -> bool:
    if v is None:
        return default
    return v.strip().lower() in {"1", "true", "yes", "on"}


@dataclass
class Settings:
    site_url: str = os.getenv("SEOFORGE_SITE_URL", "https://example.com")
    brand_name: str = os.getenv("SEOFORGE_BRAND_NAME", "Brand")
    brand_tagline: str = os.getenv("SEOFORGE_BRAND_TAGLINE", "")
    db_path: str = os.getenv("SEOFORGE_DB", str(ROOT / "data" / "seoforge.db"))
    directory_db: str = os.getenv(
        "SEOFORGE_DIRECTORY_DB", str(ROOT / "data" / "directory.db")
    )
    exports_dir: str = os.getenv("SEOFORGE_EXPORTS", str(ROOT / "exports"))
    directories_csv: str = os.getenv(
        "SEOFORGE_DIRECTORIES_CSV", str(ROOT / "data" / "directories_73.csv")
    )

    user_agent: str = os.getenv(
        "SEOFORGE_UA",
        "Mozilla/5.0 (compatible; SEOForgeBot/1.0; +https://github.com/seoforge)",
    )
    max_pages: int = int(os.getenv("SEOFORGE_MAX_PAGES", "500"))
    max_depth: int = int(os.getenv("SEOFORGE_MAX_DEPTH", "8"))
    max_concurrency: int = int(os.getenv("SEOFORGE_MAX_CONCURRENCY", "8"))
    request_timeout: int = int(os.getenv("SEOFORGE_TIMEOUT", "25"))
    respect_robots: bool = _bool(os.getenv("SEOFORGE_RESPECT_ROBOTS"), True)

    gsc_credentials: str = os.getenv(
        "GSC_CREDENTIALS_PATH", str(ROOT / "data" / "gsc_client_secret.json")
    )
    gsc_property: str = os.getenv("GSC_PROPERTY", "")
    gsc_days: int = int(os.getenv("GSC_DAYS", "90"))

    dataforseo_login: str = os.getenv("DATAFORSEO_LOGIN", "")
    dataforseo_password: str = os.getenv("DATAFORSEO_PASSWORD", "")

    serp_method: str = os.getenv("SEOFORGE_SERP_METHOD", "auto")
    serpdev_api_key: str = os.getenv("SERPDEV_API_KEY", "")

    # Position tracking (the rank engine's provider lane)
    serp_tracker_provider: str = os.getenv("SEOFORGE_SERP_TRACKER_PROVIDER", "never")
    serp_tracker_api_key: str = os.getenv("SEOFORGE_SERP_TRACKER_API_KEY", "")
    serp_tracker_retry: bool = _bool(os.getenv("SEOFORGE_SERP_TRACKER_RETRY"), True)
    serp_tracker_delay: int = int(os.getenv("SEOFORGE_SERP_TRACKER_DELAY", "0") or 0)
    serp_tracker_strategy: str = os.getenv("SEOFORGE_SERP_TRACKER_STRATEGY", "basic")
    serp_tracker_pages: int = int(os.getenv("SEOFORGE_SERP_TRACKER_PAGES", "5") or 5)
    serp_tracker_smart_fallback: bool = _bool(
        os.getenv("SEOFORGE_SERP_TRACKER_SMART_FALLBACK"), False
    )

    # Position-tracker email digests (daily/other_day/hourly lanes per domain)
    smtp_host: str = os.getenv("SEOFORGE_SMTP_HOST", "")
    smtp_port: str = os.getenv("SEOFORGE_SMTP_PORT", "")
    smtp_user: str = os.getenv("SEOFORGE_SMTP_USER", "")
    smtp_password: str = os.getenv("SEOFORGE_SMTP_PASSWORD", "")
    smtp_notify_email: str = os.getenv("SEOFORGE_SMTP_NOTIFY_EMAIL", "")
    smtp_from_email: str = os.getenv("SEOFORGE_SMTP_FROM_EMAIL", "")
    smtp_from_name: str = os.getenv("SEOFORGE_SMTP_FROM_NAME", "SEOForge")

    openseo_url: str = os.getenv("OPENSEO_URL", "")
    openseo_api_key: str = os.getenv("OPENSEO_API_KEY", "")
    openseo_mcp_url: str = os.getenv("OPENSEO_MCP_URL", "https://app.openseo.so/mcp")

    browser_agent: str = os.getenv("SEOFORGE_BROWSER_AGENT", "browseruse")
    confirm_submissions: bool = _bool(os.getenv("SEOFORGE_CONFIRM_SUBMISSIONS"), True)
    headless_browser: bool = _bool(os.getenv("SEOFORGE_HEADLESS"), True)

    default_geo: str = os.getenv("SEOFORGE_GEO", "United States")
    default_language: str = os.getenv("SEOFORGE_LANGUAGE", "en")

    # ---- Rankra agent ----
    rankra_agent_max_fixes: int = int(os.getenv("RANKRA_AGENT_MAX_FIXES", "3") or 3)
    rankra_llm_provider: str = os.getenv("RANKRA_LLM_PROVIDER", "gemini")  # gemini | openai | anthropic
    rankra_webhook_secret: str = os.getenv("RANKRA_WEBHOOK_SECRET", "")

    # ---- Rankra site connectors ----
    github_token: str = os.getenv("GITHUB_TOKEN", "")
    github_repo: str = os.getenv("GITHUB_REPO", "")  # owner/repo
    github_base_branch: str = os.getenv("GITHUB_BASE_BRANCH", "main")

    wp_api_url: str = os.getenv("WP_API_URL", "")
    wp_username: str = os.getenv("WP_USERNAME", "")
    wp_app_password: str = os.getenv("WP_APP_PASSWORD", "")

    # ---- Rankra integrations (Composio) ----
    # Managed per-user auth + proxy execute; when set, connectors route
    # provider calls through Composio (no tokens stored here). Direct
    # env credentials above remain the fallback.
    composio_api_key: str = os.getenv("COMPOSIO_API_KEY", "")

    # ---- Rankra billing (Dodo Payments) ----
    dodo_api_key: str = os.getenv("DODO_PAYMENTS_API_KEY", "")
    dodo_webhook_key: str = os.getenv("DODO_PAYMENTS_WEBHOOK_KEY", "")
    dodo_monitor_product_id: str = os.getenv("DODO_MONITOR_PRODUCT_ID", "")  # Monitor plan product
    dodo_agent_product_id: str = os.getenv("DODO_AGENT_PRODUCT_ID", "")  # Agent plan product

    def ensure_dirs(self) -> None:
        Path(self.exports_dir).mkdir(parents=True, exist_ok=True)
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)


settings = Settings()
