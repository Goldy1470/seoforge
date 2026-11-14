from __future__ import annotations

import base64
from urllib.parse import quote

import httpx

from .config import settings

DFS = "https://api.dataforseo.com/v3"


class ProviderResponseError(ValueError):
    """A failed or malformed provider task is never an empty successful result."""


def _task_results(data: dict) -> list[dict]:
    if not isinstance(data, dict) or data.get("status_code") != 20000:
        raise ProviderResponseError("DataForSEO response did not report success")
    tasks = data.get("tasks")
    if not isinstance(tasks, list) or not tasks:
        raise ProviderResponseError("DataForSEO response has no task results")
    results = []
    for task in tasks:
        if not isinstance(task, dict) or task.get("status_code") != 20000:
            raise ProviderResponseError("DataForSEO task failed or is not complete")
        values = task.get("result")
        if not isinstance(values, list) or any(not isinstance(value, dict) for value in values):
            raise ProviderResponseError("DataForSEO task result has an invalid shape")
        results.extend(values)
    return results


def _items(data: dict) -> list[dict]:
    items = []
    for result in _task_results(data):
        values = result.get("items")
        if values is None:
            values = []
        if not isinstance(values, list) or any(not isinstance(value, dict) for value in values):
            raise ProviderResponseError("DataForSEO item list has an invalid shape")
        items.extend(values)
    return items


def _dfs_client() -> httpx.AsyncClient:
    if not (settings.dataforseo_login and settings.dataforseo_password):
        raise SystemExit("Set DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD (sign up at dataforseo.com)")
    auth = base64.b64encode(
        f"{settings.dataforseo_login}:{settings.dataforseo_password}".encode()
    ).decode()
    return httpx.AsyncClient(
        base_url=DFS, headers={"Authorization": f"Basic {auth}"}, timeout=120
    )


def _trend(monthly: list | None) -> str | None:
    """Latest three months versus the preceding three; missing is not zero."""
    import math
    months = {}
    for item in monthly or []:
        if not isinstance(item, dict):
            continue
        year, month, volume = item.get("year"), item.get("month"), item.get("search_volume")
        if not isinstance(year, int) or not isinstance(month, int) or not 1 <= month <= 12:
            continue
        key = year * 12 + month
        if key in months:
            return None  # ambiguous duplicate observations
        months[key] = volume if isinstance(volume, (int, float)) and not isinstance(volume, bool) and math.isfinite(volume) and volume >= 0 else None
    latest = sorted(months, reverse=True)[:6]
    if len(latest) < 6 or latest[0] - latest[-1] != 5 or any(months[key] is None for key in latest):
        return None
    recent, older = sum(months[key] for key in latest[:3]) / 3, sum(months[key] for key in latest[3:]) / 3
    if older == 0:
        return "up" if recent > 0 else "flat"
    change = (recent - older) / older
    return "up" if change > .15 else "down" if change < -.15 else "flat"


async def keyword_suggestions(keyword: str, location: int | None = None, *, language: str = "en") -> list[dict]:
    from .db import now
    observed_at = now()
    if not keyword.strip() or not language.strip() or (location is not None and (isinstance(location, bool) or not isinstance(location, int) or location <= 0)):
        raise ValueError("A seed, language and positive location code are required")
    async with _dfs_client() as c:
        r = await c.post(
            "/dataforseo_labs/google/keyword_ideas/live",
            json=[
                {
                    "search_seed_keyword": keyword,
                    "search_seed_keyword_type": "seed",
                    "location_code": location or 2840,
                    "language_code": language,
                    "include_serp_info": True,
                }
            ],
        )
        r.raise_for_status()
        data = r.json()
    items = _items(data)
    out = []
    for it in items:
        kw = it.get("keyword", "")
        info = it.get("keyword_info") or {}
        out.append(
            {
                "keyword": kw,
                "volume": info.get("search_volume"),
                "competition": info.get("competition"),
                "cpc": info.get("cpc"),
                "difficulty": (it.get("keyword_properties") or {}).get("keyword_difficulty"),
                "difficulty_metric": "dataforseo_keyword_difficulty_0_100",
                "competition_metric": "paid_search_competition",
                "source": "dataforseo",
                "observed_at": observed_at, "location_code": location or 2840, "language_code": language,
                "source_updated_at": info.get("last_updated_time"),
                "monthly_searches": info.get("monthly_searches") or [],
                "monthly_trend": _trend(info.get("monthly_searches")),
            }
        )
    return out


async def serp(keyword: str, location: int | None = None, **opts) -> dict:
    async with _dfs_client() as c:
        r = await c.post(
            "/serp/google/organic/live/advanced",
            json=[
                {
                    "keyword": keyword,
                    "location_code": location or 2840,
                    "language_code": "en",
                    **opts,
                }
            ],
        )
        r.raise_for_status()
        data = r.json()
    result = _items(data)
    organic = []
    paa = []
    for item in result:
        t = item.get("type")
        if t == "organic" and item.get("rank_group", 99) <= 20:
            organic.append(
                {
                    "rank": item.get("rank_group"),
                    "title": item.get("title"),
                    "url": item.get("url"),
                    "domain": item.get("domain"),
                }
            )
        elif t == "people_also_ask":
            for it in item.get("items", []) or item.get("people_also_ask", []):
                q = it.get("title")
                if isinstance(q, str) and q.strip():
                    paa.append(q.strip())
    _snapshot(keyword, organic)
    return {"organic": organic, "people_also_ask": list(dict.fromkeys(paa)),
            "source": "dataforseo", "location_code": location or 2840,
            "language_code": opts.get("language_code", "en"), "device": opts.get("device", "desktop")}


def _snapshot(keyword: str, organic: list[dict]) -> None:
    import asyncio as _a

    from . import db

    with db._conn() as conn:
        conn.executemany(
            "INSERT INTO rank_snapshots(keyword,domain,position,url,searched_at) VALUES (?,?,?,?,?)",
            [
                (
                    keyword,
                    o.get("domain"),
                    o.get("rank"),
                    o.get("url"),
                    db.now(),
                )
                for o in organic
            ],
        )


def rank_history(keyword: str | None = None, domain: str | None = None, limit: int = 500) -> list[dict]:
    from . import db

    from .config import settings as _s

    with db._conn() as conn:
        if keyword and domain:
            rows = conn.execute(
                "SELECT * FROM rank_snapshots WHERE keyword=? AND domain=? ORDER BY searched_at DESC LIMIT ?",
                (keyword, domain.removeprefix("www."), limit),
            ).fetchall()
        elif keyword:
            rows = conn.execute(
                "SELECT * FROM rank_snapshots WHERE keyword=? ORDER BY searched_at DESC LIMIT ?",
                (keyword, limit),
            ).fetchall()
        elif domain:
            rows = conn.execute(
                "SELECT * FROM rank_snapshots WHERE domain=? ORDER BY searched_at DESC LIMIT ?",
                (domain.removeprefix("www."), limit),
            ).fetchall()
        else:
            mine = _s.site_url.split("/")[2].removeprefix("www.")
            rows = conn.execute(
                "SELECT * FROM rank_snapshots WHERE domain=? ORDER BY searched_at DESC LIMIT ?",
                (mine, limit),
            ).fetchall()
    return [dict(r) for r in rows]


async def backlinks_for(domain: str, limit: int = 100) -> list[dict]:
    async with _dfs_client() as c:
        r = await c.post(
            "/backlinks/backlinks/live",
            json=[{"target": domain, "limit": limit, "exclude_internal_backlinks": True}],
        )
        r.raise_for_status()
        data = r.json()
    items = _items(data)
    return [
        {
            "from_domain": it.get("domain_from"),
            "from_url": it.get("url_from"),
            "to_url": it.get("url_to"),
            "anchor": (it.get("anchor") or "")[:120],
            "do_follow": it.get("dofollow"),
            "dr": it.get("domain_info", {}).get("rank"),
            "rank": it.get("rank"),
        }
        for it in items
    ]


async def domain_metrics(domain: str) -> dict:
    async with _dfs_client() as c:
        r = await c.post(
            "/backlinks/summary/live",
            json=[{"target": domain, "include_subdomains": True}],
        )
        raise_for(r)
        data = r.json()
    results = _task_results(data)
    if not results:
        raise ProviderResponseError("DataForSEO summary contains no result")
    result = results[0]
    pages_info = result.get("page_summary", {})
    bl_info = result.get("backlinks", {})
    if not isinstance(bl_info, dict):
        bl_info = {"total": bl_info}
    return {
        "domain_rank": bl_info.get("rank") if isinstance(bl_info, dict) else None,
        "backlinks": bl_info.get("total") if isinstance(bl_info, dict) else bl_info,
        "referring_domains": bl_info.get("referring_links_and_domains")
        or bl_info.get("referring_domains"),
        "dofollow_domains": bl_info.get("referring_links_and_domains_dofollow"),
        "keywords": result.get("organic_keywords"),
    }


def raise_for(resp: httpx.Response):
    resp.raise_for_status()


async def openseo_passthrough(endpoint: str = "status", params: dict | None = None) -> dict:
    """Live OpenSEO integration status (hosted MCP / API key / self-host on Cloudflare or Docker)."""
    from . import openseo

    return openseo.status()


def competitor_gap(keyword: str, competitor_domain: str) -> dict:
    import asyncio

    async def run():
        s = await serp(keyword)
        kw = await keyword_suggestions(keyword)
        return {"serp": s, "keyword_ideas": kw[:25], "competitor_domain": competitor_domain}

    return asyncio.run(run())
