from __future__ import annotations

from urllib.parse import quote, urlsplit
import datetime as _dt
import json
from pathlib import Path

import httpx

from .config import settings

API = "https://searchconsole.googleapis.com"
_TOKEN_PATH = Path(settings.db_path).with_name("gsc_token.json")


def _date_range(days: int) -> dict:
    end = _dt.date.today() - _dt.timedelta(days=3)
    start = end - _dt.timedelta(days=days)
    return {"startDate": start.isoformat(), "endDate": end.isoformat()}


def property_covers_site(property_url: str, site_url: str) -> bool:
    """Check Google property scope before using it as evidence for a site."""
    try:
        site = urlsplit(site_url)
        host = (site.hostname or "").lower().rstrip(".")
        if site.scheme not in ("http", "https") or not host:
            return False
        if property_url.startswith("sc-domain:"):
            domain = property_url.removeprefix("sc-domain:").lower().rstrip(".")
            return bool(domain and (host == domain or host.endswith("." + domain)))
        prop = urlsplit(property_url)
        if prop.scheme != site.scheme or prop.netloc.lower() != site.netloc.lower():
            return False
        scope = (prop.path or "/").rstrip("/") + "/"
        path = (site.path or "/").rstrip("/") + "/"
        return path.startswith(scope)
    except ValueError:
        return False


def run_oauth_flow() -> str:
    from google_auth_oauthlib.flow import InstalledAppFlow

    scopes = [
        "https://www.googleapis.com/auth/webmasters.readonly",
        "https://www.googleapis.com/auth/webmasters",
    ]
    flow = InstalledAppFlow.from_client_secrets_file(settings.gsc_credentials, scopes)
    creds = flow.run_local_server(port=0)
    _TOKEN_PATH.write_text(creds.to_json())
    return "token saved: " + str(_TOKEN_PATH)


def _access_token() -> str:
    if not _TOKEN_PATH.exists():
        raise SystemExit(
            "No GSC token. Put your OAuth client secret in "
            f"{settings.gsc_credentials} then run: python -m seoforge.cli gsc-auth"
        )
    info = json.loads(_TOKEN_PATH.read_text())
    expiry = info.get("expiry")
    try:
        exp = _dt.datetime.fromisoformat(str(expiry).replace("Z", "+00:00"))
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=_dt.timezone.utc)
        if _dt.datetime.now(_dt.timezone.utc) < exp - _dt.timedelta(minutes=1):
            return info["token"]
    except ValueError:
        pass
    import google.auth.transport.requests as _rq

    creds = Credentials_from_json(info)
    creds.refresh(_rq.Request())
    _TOKEN_PATH.write_text(creds.to_json())
    return creds.token


def Credentials_from_json(info: dict):
    from google.oauth2.credentials import Credentials

    return Credentials(
        token=info.get("token"),
        refresh_token=info.get("refresh_token"),
        token_uri="https://oauth2.googleapis.com/token",
        client_id=info.get("client_id"),
        client_secret=info.get("client_secret"),
        scopes=info.get("scopes"),
    )


def query(
    dims: list[str],
    days: int | None = None,
    row_limit: int = 25000,
    data_state: str = "all",
    extra: dict | None = None,
    property_url: str | None = None,
) -> list[dict]:
    prop = property_url or settings.gsc_property
    if not prop:
        raise SystemExit("Set GSC_PROPERTY (e.g. https://highprimeco.com/ or sc-domain:highprimeco.com)")
    body = {
        **_date_range(days or settings.gsc_days),
        "dimensions": dims,
        "rowLimit": row_limit,
        "dataState": data_state,
        **(extra or {}),
    }
    r = httpx.post(
        f"{API}/webmasters/v3/sites/{_quote(prop)}/searchAnalytics/query",
        headers={"Authorization": f"Bearer {_access_token()}"},
        json=body,
        timeout=60,
    )
    r.raise_for_status()
    return r.json().get("rows", [])


def _quote(prop: str) -> str:
    return quote(prop, safe="")


def refresh_cache(days: int | None = None) -> int:
    """Replace the cache atomically with observations for one property and site."""
    from . import db

    prop, site = settings.gsc_property, settings.site_url
    if not property_covers_site(prop, site):
        raise ValueError("Search Console property does not cover the configured site")
    rows = query(["query", "page"], days=days, property_url=prop)
    stamp = db.now()
    with db._conn() as conn:
        conn.execute("DELETE FROM gsc_cache")
        conn.executemany(
            "INSERT INTO gsc_cache(query,page,clicks,impressions,ctr,position,pulled_at) VALUES (?,?,?,?,?,?,?)",
            [(r["keys"][0], r["keys"][1], r["clicks"], r["impressions"],
              r["ctr"], r["position"], stamp) for r in rows],
        )
        conn.execute(
            "INSERT INTO gsc_cache_scope(id,property_url,site_url,pulled_at) VALUES (1,?,?,?)"
            " ON CONFLICT(id) DO UPDATE SET property_url=excluded.property_url,"
            " site_url=excluded.site_url,pulled_at=excluded.pulled_at",
            (prop, site, stamp),
        )
    return len(rows)


def cache_rows(max_age_hours: int = 24 * 7) -> tuple[list[dict], bool]:
    from . import db

    prop, site = settings.gsc_property, settings.site_url
    with db._conn() as conn:
        scope = conn.execute("SELECT * FROM gsc_cache_scope WHERE id=1").fetchone()
        if scope is None or scope["property_url"] != prop or scope["site_url"] != site:
            conn.execute("DELETE FROM gsc_cache")
            conn.execute("DELETE FROM gsc_cache_scope")
            scope = None
    if not prop:
        return [], False
    if not property_covers_site(prop, site):
        raise ValueError("Search Console property does not cover the configured site")
    fresh = False
    if scope is not None and scope["pulled_at"]:
        try:
            stamp = _dt.datetime.fromisoformat(scope["pulled_at"])
            if stamp.tzinfo is None:
                stamp = stamp.replace(tzinfo=_dt.timezone.utc)
            age = _dt.datetime.now(_dt.timezone.utc) - stamp
            fresh = _dt.timedelta(0) <= age <= _dt.timedelta(hours=max_age_hours)
        except ValueError:
            pass
    if not fresh:
        try:
            refresh_cache()
        except SystemExit:
            return [], False
    with db._conn() as conn:
        scope = conn.execute("SELECT * FROM gsc_cache_scope WHERE id=1").fetchone()
        if scope is None or scope["property_url"] != prop or scope["site_url"] != site:
            return [], False
        rows = [dict(r) for r in conn.execute("SELECT * FROM gsc_cache").fetchall()]
    return rows, bool(rows)


def pages(days: int | None = None, row_limit: int = 5000) -> list[dict]:
    rows = query(["page"], days=days, row_limit=row_limit)
    return sorted(
        (
            {
                "page": r["keys"][0],
                "clicks": r["clicks"],
                "impressions": r["impressions"],
                "ctr": round(r["ctr"] * 100, 2),
                "position": round(r["position"], 1),
            }
            for r in rows
        ),
        key=lambda x: (-x["clicks"], -x["impressions"]),
    )


def striking_distance(lo: int = 5, hi: int = 20, min_impressions: int = 50) -> list[dict]:
    rows = query(["query", "page"])
    return sorted(
        [
            {
                "query": r["keys"][0],
                "page": r["keys"][1],
                "clicks": r["clicks"],
                "impressions": r["impressions"],
                "ctr": round(r["ctr"] * 100, 2),
                "position": round(r["position"], 1),
            }
            for r in rows
            if lo <= r["position"] <= hi and r["impressions"] >= min_impressions
        ],
        key=lambda x: (x["impressions"] * x["position"]),
        reverse=True,
    )


def cannibalization() -> list[dict]:
    rows = query(["query", "page"])
    by_query: dict[str, list] = {}
    for r in rows:
        by_query.setdefault(r["keys"][0], []).append(
            {"page": r["keys"][1], "clicks": r["clicks"], "position": round(r["position"], 1)}
        )
    out = []
    for q, pages in by_query.items():
        pages = [p for p in pages if p["clicks"] > 0]
        if len(pages) > 1:
            out.append({"query": q, "pages": sorted(pages, key=lambda p: -p["clicks"])})
    return sorted(out, key=lambda x: sum(p["clicks"] for p in x["pages"]), reverse=True)


def low_ctr(min_impressions: int = 500, max_ctr: float = 0.02) -> list[dict]:
    rows = query(["query", "page"])
    return [
        {
            "query": r["keys"][0],
            "page": r["keys"][1],
            "impressions": r["impressions"],
            "ctr_pct": round(r["ctr"] * 100, 2),
            "position": round(r["position"], 1),
        }
        for r in rows
        if r["impressions"] >= min_impressions and r["ctr"] < max_ctr
    ]


def inspect_url(url: str) -> dict:
    """URL Indexing API (urlInspection) - indexing state, coverage, sitemaps."""
    prop = settings.gsc_property or "sc-domain:" + url.split("/")[2]
    prop = prop if "sc-domain" in settings.gsc_property else urljoin_prop(prop)
    r = httpx.post(
        f"{API}/webmasters/v3/urlInspection/index:inspect",
        headers={"Authorization": f"Bearer {_access_token()}"},
        json={
            "inspectionUrl": url,
            "siteUrl": prop,
            "languageCode": settings.default_language,
        },
        timeout=60,
    )
    r.raise_for_status()
    return r.json()


def urljoin_prop(prop: str) -> str:
    from urllib.parse import urlsplit

    p = urlsplit(prop)
    return f"sc-domain:{p.netloc.lower().removeprefix('www.')}"
