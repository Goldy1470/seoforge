from __future__ import annotations

import asyncio
import datetime as _dt
import json
import re
import urllib.robotparser as robotparser
from collections import Counter
from urllib.parse import urljoin, urlsplit, urlunsplit

import httpx
import tldextract
from bs4 import BeautifulSoup

from . import db
from . import safe_fetch
from .config import settings
from .safe_fetch import FetchError, check_url

_R_STATUS_PASS = 200


class _Resp:
    """Field-compatible shim over safe_fetch.FetchResult for the crawl worker."""

    __slots__ = ("status", "content_type", "text", "url", "size", "redirect_chain", "response_headers", "error_code", "initial_status")

    def __init__(self, status: int, content_type: str, text: str, url: str, size: int = 0):
        self.status = status
        self.content_type = content_type
        self.text = text
        self.url = url
        self.size = size
        self.redirect_chain = []
        self.response_headers = {}
        self.error_code = None
        self.initial_status = status

# Offline configuration: never fetch the live Public Suffix List; always use
# the snapshot bundled inside the tldextract wheel.
_TLDX = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None)


def _norm(url: str) -> str:
    p = urlsplit(url)
    return urlunsplit((p.scheme, p.netloc, p.path or "/", p.query, ""))


def _host(url: str) -> str:
    return urlsplit(url).netloc.lower()


def _registrable(url: str) -> str:
    """Registrable domain via the Public Suffix List (example.co.uk, not co.uk)."""
    host = (urlsplit(url).hostname or "").lower()
    if not host:
        return host
    ext = _TLDX(host)
    if ext.domain and ext.suffix:
        return f"{ext.domain}.{ext.suffix}"
    return host


async def _load_sitemaps(client: httpx.AsyncClient, origin: str, resolver=None) -> list[str]:
    urls: list[str] = []

    async def parse(sm):
        try:
            r = await safe_fetch.fetch(sm, accept=None, client=client, truncate=True, resolver=resolver, timeout=settings.request_timeout)
        except Exception:
            return
        text = r.text
        if "<urlset" in text[:200]:
            for m in re.finditer(r"<loc>\s*([^<\s]+)\s*</loc>", text):
                urls.append(_norm(m.group(1)))
        elif "<sitemapindex" in text[:200]:
            for m in re.finditer(r"<loc>\s*([^<\s]+)\s*</loc>", text):
                locs.append(_norm(m.group(1)))

    locs: list[str] = []
    robots = await _fetch_robots(client, origin, resolver)
    sitemap_paths = re.findall(r"sitemap:\s*(\S+)", robots)
    if not sitemap_paths:
        sitemap_paths = [urljoin(origin, "/sitemap.xml")]
    for sm in sitemap_paths[:20]:
        if sm.endswith(".xml"):
            await parse(sm)
            for nested in locs[:15]:
                if nested not in sitemap_paths:
                    sitemap_paths.append(nested)
    return list(dict.fromkeys(urls))


async def _fetch_robots(client: httpx.AsyncClient, origin: str, resolver=None) -> str:
    try:
        r = await safe_fetch.fetch(
            urljoin(origin, "/robots.txt"),
            accept=None,
            client=client,
            truncate=True,
            resolver=resolver,
            timeout=settings.request_timeout,
        )
        return r.text if r.status == 200 else ""
    except Exception:
        return ""


async def _fetch_robots_object(client: httpx.AsyncClient, origin: str, resolver=None):
    """Fetch robots.txt safely (checked, pinned) and parse it in-process.

    urllib's RobotFileParser.read() does a blocking, unguarded fetch that
    stalls the event loop — replaced by parse(lines). Robots gating is
    disabled (all URLs allowed) when the fetch fails or when
    SEOFORGE_RESPECT_ROBOTS is false.
    """
    if not settings.respect_robots:
        return None
    text = await _fetch_robots(client, origin, resolver)
    if not text:
        return None
    rp = robotparser.RobotFileParser()
    try:
        rp.parse(text.splitlines())
    except Exception:
        return None
    return rp


def _parse_page(url: str, text: str, base: str) -> dict:
    soup = BeautifulSoup(text, "lxml")
    base_tag = soup.find("base", href=True)
    if base_tag:
        base = urljoin(base, base_tag["href"])
    h1_values = [heading.get_text(" ", strip=True) for heading in soup.find_all("h1")]
    h2_values = [heading.get_text(" ", strip=True) for heading in soup.find_all("h2")]
    hreflang = [{"language": link.get("hreflang", ""), "url": urljoin(base, link.get("href", ""))} for link in soup.find_all("link", hreflang=True)]
    pagination = {relation: [urljoin(base, link.get("href", "")) for link in soup.find_all("link", rel=relation, href=True)] for relation in ("prev", "next")}
    title = (soup.title.string or "").strip() if soup.title else ""
    meta = soup.find("meta", attrs={"name": "description"})
    robots_tag = soup.find("meta", attrs={"name": "robots"})
    canonical = soup.find("link", rel="canonical")
    scripts_src = soup.find_all("script", src=True)
    render_blockers = sum(
        1 for s in scripts_src if not (s.has_attr("async") or s.has_attr("defer"))
    ) + len(soup.find_all("link", rel="stylesheet"))
    vp = soup.find("meta", attrs={"name": "viewport"})
    viewport = 1 if (vp and "width=device-width" in (vp.get("content") or "").lower()) else 0
    next_data = soup.find("script", id="__NEXT_DATA__") or any(
        "/_next/" in (s.get("src") or "") for s in scripts_src
    )
    h1 = " | ".join(h.get_text(" ", strip=True) for h in soup.find_all("h1")[:2])
    headings = [h.get_text(" ", strip=True) for h in soup.find_all(["h2", "h3"])][:10]
    jsonld_types = []
    def schema_types(node):
        if isinstance(node, list):
            for child in node:
                schema_types(child)
        elif isinstance(node, dict):
            types = node.get("@type", [])
            jsonld_types.extend([types] if isinstance(types, str) else [t for t in types if isinstance(t, str)] if isinstance(types, list) else [])
            if "@graph" in node:
                schema_types(node["@graph"])
    for script in soup.find_all("script", type="application/ld+json"):
        try:
            schema_types(json.loads(script.string or script.get_text() or "{}"))
        except (ValueError, TypeError):
            jsonld_types.append("INVALID")
    for tag in soup(["script", "style", "noscript", "svg"]):
        tag.decompose()
    text = soup.get_text(" ", strip=True)
    first_text = text[:400]
    words = len(text.split())
    spa_shell = (
        not next_data
        and words < 120
        and bool(soup.find(attrs={"id": "root"}) or soup.find(attrs={"id": "app"}))
    )
    js_flag = "next" if next_data else "spa" if spa_shell else ""
    links = []
    for a in soup.find_all("a", href=True):
        href = urljoin(base, a.get("href", "")).split("#")[0]
        if href.startswith(("http://", "https://")):
            links.append(
                {
                    "href": _norm(href),
                    "anchor": a.get_text(" ", strip=True)[:120],
                    "rel": " ".join(a.get("rel", [])) or "",
                }
            )
    imgs = soup.find_all("img")
    missing_alt = sum(1 for i in imgs if not i.has_attr("alt"))
    return {
        "title": title,
        "meta_desc": (meta.get("content") or "").strip() if meta else "",
        "meta_robots": robots_tag.get("content", "") if robots_tag else "",
        "canonical": (
            urljoin(base, canonical.get("href", "")).split("#")[0] if canonical else ""
        ),
        "h1_first": h1_values[0] if h1_values else "", "h1_second": h1_values[1] if len(h1_values) > 1 else "",
        "h2_first": h2_values[0] if h2_values else "", "h2_second": h2_values[1] if len(h2_values) > 1 else "",
        "hreflang": hreflang, "pagination": pagination,
        "h1": h1,
        "headings": headings,
        "first_text": first_text,
        "word_count": words,
        "viewport": viewport,
        "render_blockers": render_blockers,
        "js_flag": js_flag,
        "links": links,
        "images_missing_alt": missing_alt,
        "jsonld": jsonld_types,
    }


async def _fetch(client: httpx.AsyncClient, url: str, rp: robotparser.RobotFileParser, resolver=None):
    if rp and not rp.can_fetch(settings.user_agent, url):
        return None
    t0 = asyncio.get_event_loop().time()
    try:
        r = await safe_fetch.fetch(
            url,
            accept=None,  # content-type gating stays in the crawl logic; the
            # safe fetcher supplies the SSRF checks, caps and caps-timeout
            client=client,
            truncate=True,
            resolver=resolver,
            timeout=settings.request_timeout,
        )
    except FetchError as error:
        ms = int((asyncio.get_event_loop().time() - t0) * 1000)
        response = _Resp(error.status or 0, "", "", error.final_url or url)
        response.error_code = error.code
        response.redirect_chain = error.redirect_chain
        response.initial_status = error.initial_status
        return response, ms
    ms = int((asyncio.get_event_loop().time() - t0) * 1000)
    response = _Resp(r.status, r.content_type, r.text, r.url, len(r.body_bytes))
    response.redirect_chain = r.redirect_chain
    response.response_headers = r.response_headers
    response.initial_status = r.redirect_chain[0]["status"] if r.redirect_chain else r.status
    return response, ms


async def crawl_site(start_url: str, job_id: str | None = None, *, transport=None, resolver=None) -> dict:
    start = _norm(start_url or settings.site_url)
    # user-supplied entry point: refused (invalid_url / blocked) before any
    # fetch, unless the operator opted into private fetching locally
    check_url(start)
    origin = urljoin(start, "/")
    reg_domain = _registrable(start)
    job_id = job_id or db.start_job("crawl", {"start": start, "max_pages": settings.max_pages, "max_depth": settings.max_depth, "respect_robots": settings.respect_robots})

    queue: asyncio.Queue = asyncio.Queue()
    pages: dict[str, dict] = {}
    edges: list[tuple[str, str, str]] = []
    status_counter: Counter = Counter()
    seen: set = set()

    async with httpx.AsyncClient(
        timeout=settings.request_timeout,
        headers={"User-Agent": settings.user_agent},
        verify=True,
        http2=True,
        transport=transport,
    ) as client:
        rp = await _fetch_robots_object(client, origin, resolver)
        sitemap_urls = await _load_sitemaps(client, origin, resolver)

        for u in [start] + sitemap_urls[: settings.max_pages]:
            if u not in seen and _registrable(u) == reg_domain:
                seen.add(u)
                queue.put_nowait((u, 0))

        def _enqueue(url: str, depth: int) -> None:
            # len(pages)+qsize is approximate (some items are mid-fetch), so the
            # cap may overshoot by at most the number of in-flight workers.
            if (
                url not in seen
                and _registrable(url) == reg_domain
                and len(pages) + queue.qsize() < settings.max_pages
            ):
                seen.add(url)
                queue.put_nowait((url, depth))

        async def worker():
            while True:
                url, depth = await queue.get()
                try:
                    if url in pages or depth > settings.max_depth or len(pages) >= settings.max_pages:
                        continue
                    fetched = await _fetch(client, url, rp, resolver)
                    resp, ms = fetched if fetched else (None, 0)
                    if resp is None:
                        pages[url] = {"status": -1, "depth": depth}
                        status_counter["robot-blocked"] += 1
                        continue
                    status_counter[resp.status] += 1
                    rec = {
                        "status": resp.status,
                        "depth": depth,
                        "response_ms": ms,
                        "size_bytes": resp.size,
                        "final_url": _norm(str(resp.url)),
                        "initial_status": resp.initial_status, "redirect_chain": resp.redirect_chain,
                        "fetch_error": resp.error_code, "response_headers": resp.response_headers,
                    }
                    if resp.status == _R_STATUS_PASS and "text/html" in (resp.content_type or ""):
                        rec.update(_parse_page(url, resp.text, str(resp.url)))
                        rec["links_out"] = len(rec.get("links", []))
                        for l in rec.get("links", []):
                            edges.append((url, l["href"], l["anchor"]))
                            _enqueue(l["href"], depth + 1)
                    pages[url] = rec
                finally:
                    queue.task_done()

        tasks = [asyncio.create_task(worker()) for _ in range(max(1, settings.max_concurrency))]
        await queue.join()
        for t in tasks:
            t.cancel()
    summary = _summarize(pages, edges)
    summary["coverage"] = {"max_pages": settings.max_pages, "max_depth": settings.max_depth,
                           "page_limit_reached": len(pages) >= settings.max_pages,
                           "render_mode": "raw_html", "robots_respected": settings.respect_robots,
                           "redirect_chains_captured": True}
    _persist(job_id, pages, edges, summary)
    db.finish_job(job_id, summary)
    return {"job_id": job_id, "pages": len(pages), "summary": summary}


def _summarize(pages: dict, edges) -> dict:
    n = max(len(pages), 1)
    html_pages = {u: r for u, r in pages.items() if r.get("status") == 200 and r.get("title") is not None}
    titles = Counter(r["title"].lower() for r in html_pages.values() if r.get("title"))
    descs = Counter(r["meta_desc"] for r in html_pages.values() if r.get("meta_desc"))
    m = {
        "total_urls": len(pages),
        "status": dict(Counter(str(r["status"]) for r in pages.values())),
        "missing_title": sum(1 for r in html_pages.values() if not r.get("title")),
        "missing_meta_desc": sum(1 for r in html_pages.values() if not r.get("meta_desc")),
        "long_title": sum(1 for r in html_pages.values() if len(r.get("title", "")) > 60),
        "long_meta_desc": sum(1 for r in html_pages.values() if len(r.get("meta_desc", "")) > 155),
        "duplicate_titles": {t: c for t, c in titles.most_common(20) if c > 1},
        "duplicate_meta_desc": {d: c for d, c in descs.most_common(20) if c > 1},
        "missing_h1": sum(1 for r in html_pages.values() if not r.get("h1")),
        "noindex": [u for u, r in pages.items() if "noindex" in (r.get("meta_robots") or "")],
        "noncanonical": [
            u for u, r in html_pages.items() if r.get("canonical") and r["canonical"] != u
        ],
        "thin_content": [u for u, r in html_pages.items() if (r.get("word_count") or 0) < 250],
        "images_missing_alt_total": sum((r.get("images_missing_alt") or 0) for r in html_pages.values()),
        "missing_viewport": sum(1 for r in html_pages.values() if r.get("viewport") == 0),
        "spa_shells": [u for u, r in html_pages.items() if r.get("js_flag") == "spa"][:20],
        "avg_render_blockers": round(sum((r.get("render_blockers") or 0) for r in html_pages.values()) / n),
        "avg_response_ms": round(sum((r.get("response_ms") or 0) for r in pages.values()) / n),
        "jsonld_pages": sum(1 for r in html_pages.values() if r.get("jsonld")),
        "h1_mismatch": sum(
            1 for r in html_pages.values() if r.get("h1") and r.get("title")
            and _norm_text(r["h1"])[:90] != _norm_text(r["title"])[:90]
        ),
        "anchors": len(edges),
    }
    return m


def _norm_text(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "")).strip().lower()


SQL_UPSERT_PAGE = """INSERT INTO pages(job_id,url,status,depth,title,meta_desc,h1,canonical,
   meta_robots,word_count,links_out,response_ms,size_bytes,jsonld,
   images_missing_alt,headings,first_text,viewport,render_blockers,js_flag,harvested_at,final_url,initial_status,redirect_chain,fetch_error,h1_first,h1_second,h2_first,h2_second,hreflang,pagination,response_headers)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
   ON CONFLICT(url) DO UPDATE SET
     job_id=excluded.job_id, status=excluded.status, depth=excluded.depth,
     title=excluded.title, meta_desc=excluded.meta_desc, h1=excluded.h1,
     canonical=excluded.canonical, meta_robots=excluded.meta_robots,
     word_count=excluded.word_count, links_out=excluded.links_out,
     response_ms=excluded.response_ms, size_bytes=excluded.size_bytes,
     jsonld=excluded.jsonld, images_missing_alt=excluded.images_missing_alt,
     headings=excluded.headings, first_text=excluded.first_text,
     viewport=excluded.viewport, render_blockers=excluded.render_blockers,
     js_flag=excluded.js_flag, harvested_at=excluded.harvested_at, final_url=excluded.final_url, initial_status=excluded.initial_status, redirect_chain=excluded.redirect_chain, fetch_error=excluded.fetch_error,
     h1_first=excluded.h1_first,h1_second=excluded.h1_second,h2_first=excluded.h2_first,h2_second=excluded.h2_second,
     hreflang=excluded.hreflang,pagination=excluded.pagination,response_headers=excluded.response_headers"""


def _persist(job_id: str, pages: dict, edges, summary: dict) -> None:
    stamp = _dt.datetime.now().isoformat(timespec="seconds")
    with db._conn() as conn:
        for url, r in pages.items():
            conn.execute(
                SQL_UPSERT_PAGE,
                (
                    job_id,
                    url,
                    r.get("status"),
                    r.get("depth"),
                    r.get("title"),
                    r.get("meta_desc"),
                    r.get("h1"),
                    r.get("canonical"),
                    r.get("meta_robots"),
                    r.get("word_count"),
                    r.get("links_out"),
                    r.get("response_ms"),
                    r.get("size_bytes"),
                    json.dumps(r.get("jsonld")),
                    r.get("images_missing_alt"),
                    json.dumps(r.get("headings")),
                    r.get("first_text"),
                    r.get("viewport"),
                    r.get("render_blockers"),
                    r.get("js_flag"),
                    stamp,
                    r.get("final_url"),
                    r.get("initial_status"), json.dumps(r.get("redirect_chain", [])), r.get("fetch_error"),
                    r.get("h1_first"), r.get("h1_second"), r.get("h2_first"), r.get("h2_second"),
                    json.dumps(r.get("hreflang", [])), json.dumps(r.get("pagination", {})), json.dumps(r.get("response_headers", {})),
                ),
            )
        conn.executemany(
            "INSERT INTO links(job_id,source,target,anchor,rel) VALUES (?,?,?,?,?)",
            [(job_id, s, t, a, "") for s, t, a in edges],
        )
