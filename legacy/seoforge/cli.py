from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import json
from pathlib import Path

from . import backlinks, crawler, db, facets, gsc, internal_links, keywords, merchant, paa, safe_fetch
from .config import settings

import sys


def _out(o, full=False):
    if isinstance(o, dict) and not full:
        o = {k: v for k, v in o.items()}
    print(json.dumps(o, indent=2, default=str, ensure_ascii=False))


def main():
    ap = argparse.ArgumentParser("seoforge", description="End-to-end SEO SaaS toolkit + MCP server")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sp = sub.add_parser("crawl")
    sp.add_argument("url", nargs="?", default=settings.site_url)

    sp = sub.add_parser("render-page")
    sp.add_argument("url")
    sp.add_argument("--wait-ms", type=int, default=1500)
    sp = sub.add_parser("render-crawl")
    sp.add_argument("url")
    sp.add_argument("--max-pages", type=int, default=3)
    sp.add_argument("--wait-ms", type=int, default=1500)
    sub.add_parser("render-readiness")
    sp = sub.add_parser("dom-compare")
    sp.add_argument("url")
    sp.add_argument("raw_html")
    sp.add_argument("rendered_html")
    sp.add_argument("--browser", default=None)
    sp.add_argument("--captured-at", default=None)
    sp = sub.add_parser("rank-report")
    sp.add_argument("--domain", default=None)
    sub.add_parser("crawl-inventory")
    sub.add_parser("site-audit-report")
    sub.add_parser("readiness")
    sub.add_parser("audit")
    sp = sub.add_parser("gsc-auth")
    sp = sub.add_parser("gsc-opportunities")
    sp.add_argument("kind", nargs="?", default="striking", choices=["striking", "cannibal", "lowctr", "pages"])

    sp = sub.add_parser("keyword-report")
    sp.add_argument("seed")
    sp.add_argument("--location", type=int, default=2840)
    sp.add_argument("--language", default="en")
    sp = sub.add_parser("treg-research")
    sp.add_argument("keyword")
    sp.add_argument("--ai-volume", action="store_true", help="Read AI keyword demand instead of Google results")
    sp = sub.add_parser("domain-gap")
    sp.add_argument("own_domain")
    sp.add_argument("competitor_domain")
    sp.add_argument("--location", type=int, default=2840)
    sp.add_argument("--language", default="en")
    sp.add_argument("--limit", type=int, default=100)
    sp = sub.add_parser("keyword-ideas")
    sp.add_argument("seed")
    sp = sub.add_parser("serp")
    sp.add_argument("keyword")
    sp = sub.add_parser("competitor-gap")
    sp.add_argument("keyword")
    sp.add_argument("competitor_domain", nargs="?")
    sp = sub.add_parser("rank-history")
    sp.add_argument("--keyword", default="")
    sp.add_argument("--domain", default="")
    sp = sub.add_parser("cwv")
    sp.add_argument("url", nargs="?")
    sp.add_argument("--desktop", action="store_true")
    sp = sub.add_parser("sitemap-check")
    sp.add_argument("url", nargs="?")
    sp = sub.add_parser("indexnow")
    sp.add_argument("urls", nargs="*")
    sp.add_argument("--key", default="")
    sp = sub.add_parser("ai-cite")
    sp.add_argument("questions", nargs="+")
    sp = sub.add_parser("scaffold")
    sp.add_argument("--min-q", type=int, default=3)
    sp.add_argument("--limit", type=int, default=15)

    sub.add_parser("backlink-gap")
    sub.add_parser("openseo")

    sp = sub.add_parser("paa")
    sp.add_argument("seeds", nargs="+")
    sp.add_argument("--depth", type=int, default=2)
    sp = sub.add_parser("build-list")
    sp.add_argument("--min-q", type=int, default=1)

    sub.add_parser("links")
    sub.add_parser("facets")
    sp = sub.add_parser("dirs")
    sp.add_argument("--status", default="")
    sp.add_argument("--min-dr", type=int, default=0)
    sp = sub.add_parser("dirs-update")
    sp.add_argument("name")
    sp.add_argument("status")
    sub.add_parser("pr")

    sp = sub.add_parser("add-product")
    sp.add_argument("json")
    sp = sub.add_parser("import-products")
    sp.add_argument("csv")
    sub.add_parser("feed")

    sp = sub.add_parser("schema")
    sp.add_argument("kind", choices=["faq", "product", "org", "review"])
    sp.add_argument("json", nargs="?")

    sub.add_parser("geo")
    sub.add_parser("llms")
    sp = sub.add_parser("screenshot")
    sp.add_argument("url")
    sp = sub.add_parser("openseo-setup")
    sp.add_argument("--no-skills", action="store_true")
    sub.add_parser("openseo-status")
    sub.add_parser("openseo-ping")
    sub.add_parser("openseo-selfhost")
    sp = sub.add_parser("aeo")
    sp.add_argument("category", nargs="?")
    sub.add_parser("aeo-matrix")
    sub.add_parser("llms-full")
    sp = sub.add_parser("value")
    sp.add_argument("--openseo-hosted", action="store_true")
    sp.add_argument("--markdown", action="store_true")
    sp = sub.add_parser("preferred")
    sp.add_argument("url", nargs="?")
    sp = sub.add_parser("preferred-btn")
    sp.add_argument("--theme", default="light", choices=["light", "dark"])
    sp.add_argument("--lang", default="")
    sp.add_argument("--mode", default="standard", choices=["standard", "manual", "esm"])
    sp = sub.add_parser("research")
    sp.add_argument("--products", nargs="*")
    sp = sub.add_parser("problems")
    sp.add_argument("--products", nargs="*")
    sp = sub.add_parser("seeds")
    sp.add_argument("--products", nargs="*")
    sp = sub.add_parser("intent")
    sp.add_argument("keyword")
    sp = sub.add_parser("worth")
    sp.add_argument("keywords", nargs="+")
    sp = sub.add_parser("groups")
    sp.add_argument("keywords", nargs="*")
    sp = sub.add_parser("onpage")
    sp.add_argument("url", nargs="?")
    sp = sub.add_parser("onpage-pack")
    sp.add_argument("query")
    sp.add_argument("--usp", default="")
    sp = sub.add_parser("structure")
    sp.add_argument("--max-clicks", type=int, default=3)
    sub.add_parser("crawlability")
    sub.add_parser("speed")
    sub.add_parser("mobile")
    sp = sub.add_parser("index-status")
    sp.add_argument("--limit", type=int, default=25)
    sub.add_parser("sitemap-policy")
    sub.add_parser("technical")
    sp = sub.add_parser("watch-add")
    sp.add_argument("keyword")
    sp.add_argument("--competitor", default="")
    sub.add_parser("watch-list")
    sub.add_parser("watch-run")
    sub.add_parser("delta")
    sp = sub.add_parser("opps")
    sp.add_argument("--kind", default="")
    sp.add_argument("--limit", type=int, default=25)
    sub.add_parser("opps-refresh")
    sp = sub.add_parser("schedule")
    sp.add_argument("--all", action="store_true")
    sp.add_argument("--daemon", nargs="?", const=300, type=int)
    sp.add_argument("--pilot", action="store_true", help="Run only the weekly agent and daily Search Console monitor")
    sub.add_parser("schedule-status")
    sub.add_parser("serve")
    sub.add_parser("mcp")
    sub.add_parser("ai-bots")
    sp = sub.add_parser("ai-bot-verify")
    sp.add_argument("user_agent")
    sp.add_argument("ip")
    sub.add_parser("ai-sources")
    sp = sub.add_parser("ai-classify")
    sp.add_argument("--referrer", default="")
    sp.add_argument("--utm-source", default="")
    sp.add_argument("--utm-medium", default="")
    sp.add_argument("--landing", default="")
    sp = sub.add_parser("autopilot")
    sp.add_argument("url", nargs="?", default="")
    sp.add_argument("--browser", action="store_true")
    sp.add_argument("--phases", nargs="*", default=None)
    sp = sub.add_parser("fix-bundle")
    sp.add_argument("--out", default="")
    sp = sub.add_parser("auto-submit")
    sp.add_argument("--max", type=int, default=5)
    sp.add_argument("--pause", type=int, default=10)
    sp.add_argument("--status", action="store_true")
    sp = sub.add_parser("write-article")
    sp.add_argument("keyword")
    sp.add_argument("--questions", nargs="*", default=None)
    sp = sub.add_parser("batch-articles")
    sp.add_argument("--limit", type=int, default=3)
    sp = sub.add_parser("publish-repo")
    sp.add_argument("repo_path", nargs="?", default="")
    sp = sub.add_parser("rubric-audit")
    sp.add_argument("url")
    sp.add_argument("--query", default="")
    sub.add_parser("bot-connections")
    sp = sub.add_parser("bot-connection-add")
    sp.add_argument("kind")
    sp.add_argument("--domain", action="append", default=[])
    sp = sub.add_parser("bot-connection-revoke")
    sp.add_argument("id", type=int)
    sp = sub.add_parser("bot-ingest-file")
    sp.add_argument("path")
    sp.add_argument("--secret", required=True, help="the connection's sfb_ secret")
    sp = sub.add_parser("bot-report")
    sp.add_argument("--days", type=int, default=90)
    sp.add_argument("--limit", type=int, default=20)
    sub.add_parser("bot-prune")
    sp = sub.add_parser("outcomes")
    sp.add_argument("--limit", type=int, default=25)
    sp = sub.add_parser("outcomes-validate")
    sp.add_argument("id", nargs="?", type=int, default=0)
    sp = sub.add_parser("prompts-add")
    sp.add_argument("text")
    sp.add_argument("--category", default="")
    sub.add_parser("prompts-list")
    sp = sub.add_parser("answer-record")
    sp.add_argument("prompt_id", type=int)
    sp.add_argument("platform")
    sp.add_argument("response")
    sp.add_argument(
        "--citations",
        nargs="*",
        default=[],
        help="source URLs the answer cited - space-separated; commas inside one value split",
    )
    sp.add_argument("--sentiment", default="neutral")
    sp.add_argument("--at", default=None, help="ISO stamp; defaults to now")
    sp = sub.add_parser("prompt-states")
    sp.add_argument("id", nargs="?", type=int, default=0)
    sub.add_parser("prompt-sweep")
    sp = sub.add_parser("tenant-add")
    sp.add_argument("name")
    sp.add_argument("--plan", default="customer")
    sp.add_argument("--status", default="active")
    sp.add_argument("--notes", default="")
    sub.add_parser("tenants")
    sp = sub.add_parser("tenant-status")
    sp.add_argument("id")
    sp.add_argument("status")
    sp = sub.add_parser("tenant-plan")
    sp.add_argument("id")
    sp.add_argument("plan")
    sp = sub.add_parser("key-issue")
    sp.add_argument("id")
    sp = sub.add_parser("keys")
    sp.add_argument("id")
    sp = sub.add_parser("key-revoke")
    sp.add_argument("key_id")
    sp = sub.add_parser("serp-domains")
    sp = sub.add_parser("serp-add")
    sp.add_argument("domain")
    sp.add_argument("keywords", nargs="+")
    sp.add_argument("--device", default="desktop")
    sp.add_argument("--country", default="US")
    sp.add_argument("--city", default="")
    sp.add_argument("--tags", default="")
    sp.add_argument("--volume", type=int, default=0)
    sp = sub.add_parser("serp-keywords")
    sp.add_argument("--domain", default="")
    sp.add_argument("--device", default="")
    sp.add_argument("--country", default="")
    sp.add_argument("--keyword", default="")
    sp = sub.add_parser("serp-refresh")
    sp.add_argument("--domain", default="")
    sp = sub.add_parser("serp-retries")
    sp.add_argument("--limit", type=int, default=100)
    sp = sub.add_parser("serp-insights")
    sp.add_argument("--domain", default="")
    sp = sub.add_parser("serp-digest")
    sp.add_argument("--domain", default="")
    sp = sub.add_parser("serp-csv")
    sp.add_argument("domain")
    sp = sub.add_parser("brave-submit")
    sp.add_argument("urls", nargs="*", default=[], help="defaults to the configured site origin")
    args = ap.parse_args()

    cmd = args.cmd
    if cmd == "crawl":
        try:
            _out(asyncio.run(crawler.crawl_site(args.url)))
        except safe_fetch.FetchError as e:
            print(f"refused: {e.code} - {e}", file=sys.stderr)
            raise SystemExit(2)
    elif cmd == "render-page":
        from . import renderer
        _out(asyncio.run(renderer.render_page(args.url, wait_ms=args.wait_ms)), full=True)
    elif cmd == "render-crawl":
        from . import renderer
        _out(asyncio.run(renderer.render_crawl(args.url, max_pages=args.max_pages, wait_ms=args.wait_ms)), full=True)
    elif cmd == "render-readiness":
        from . import render_compare
        _out(render_compare.readiness(), full=True)
    elif cmd == "dom-compare":
        from . import render_compare
        _out(render_compare.compare(args.url, args.raw_html, args.rendered_html, browser=args.browser, captured_at=args.captured_at), full=True)
    elif cmd == "rank-report":
        from . import rank_report
        _out(rank_report.build(args.domain), full=True)
    elif cmd == "crawl-inventory":
        from . import site_audit
        _out(site_audit.export_crawl_inventory(), full=True)
    elif cmd == "site-audit-report":
        from . import site_audit
        _out(site_audit.build(), full=True)
    elif cmd == "readiness":
        from . import readiness
        _out(readiness.report(), full=True)
    elif cmd == "audit":
        from . import orchestrator

        _out(orchestrator.seo_audit(), full=True)
    elif cmd == "gsc-auth":
        _out(gsc.run_oauth_flow())
    elif cmd == "gsc-opportunities":
        if args.kind == "striking":
            _out(gsc.striking_distance())
        elif args.kind == "cannibal":
            _out(gsc.cannibalization())
        elif args.kind == "pages":
            _out(gsc.pages())
        else:
            _out(gsc.low_ctr())
    elif cmd == "keyword-report":
        from . import research_reports
        _out(asyncio.run(research_reports.keyword_report(args.seed, args.location, args.language)), full=True)
    elif cmd == "treg-research":
        from . import treg
        _out(treg.research(args.keyword, ai_volume=args.ai_volume), full=True)
    elif cmd == "domain-gap":
        from . import research_reports
        _out(asyncio.run(research_reports.domain_gap(args.own_domain, args.competitor_domain, args.location, args.language, args.limit)), full=True)
    elif cmd == "keyword-ideas":
        _out(asyncio.run(keywords.keyword_suggestions(args.seed)))
    elif cmd == "serp":
        _out(asyncio.run(keywords.serp(args.keyword)))
    elif cmd == "competitor-gap":
        from . import orchestrator
        _out(keywords.competitor_gap(args.keyword, args.competitor_domain or ""))
    elif cmd == "rank-history":
        _out(keywords.rank_history(args.keyword or None, args.domain or None))
    elif cmd == "cwv":
        from . import perf
        _out(perf.cwv(args.url or settings.site_url, args.desktop))
    elif cmd == "sitemap-check":
        from . import indexing
        _out(indexing.crosscheck(args.url or None), full=True)
    elif cmd == "indexnow":
        from . import indexing
        _out(indexing.indexnow_submit(args.urls, args.key or None))
    elif cmd == "ai-cite":
        from . import geo
        _out(geo.ai_citation_check(args.questions))
    elif cmd == "scaffold":
        _out(paa.page_scaffold(args.min_q, args.limit))
    elif cmd == "backlink-gap":
        _out(backlinks.gap())
    elif cmd == "openseo":
        _out(asyncio.run(keywords.openseo_passthrough("ping")))
    elif cmd == "paa":
        _out(asyncio.run(paa.build_paa_tree(args.seeds, args.depth)))
    elif cmd == "build-list":
        plan = paa.generate_build_list(limit=300)
        pages = [p for p in plan["pages"] if p["questions"] >= args.min_q]
        _out({"pages": pages, "csv": paa.export_paa_csv()})
    elif cmd == "links":
        _out(internal_links.build_report(), full=True)
    elif cmd == "facets":
        _out(facets.analyze(), full=True)
    elif cmd == "dirs":
        _out(backlinks.list_directories(args.status or None, args.min_dr))
    elif cmd == "dirs-update":
        _out(backlinks.update_status(args.name, args.status))
    elif cmd == "pr":
        _out(backlinks.digital_pr_plan())
    elif cmd == "add-product":
        _out(merchant.upsert_product_json(args.json))
    elif cmd == "import-products":
        _out({"imported": merchant.load_products_csv(args.csv)})
    elif cmd == "feed":
        _out({"feed": merchant.build_feed()})
    elif cmd == "schema":
        from . import struct

        if args.kind == "faq":
            qa = json.loads(args.json or '[{"question":"Q?","answer":"A"}]')
            _out(json.loads(struct.render(struct.faq(qa))))
        elif args.kind == "product":
            d = json.loads(args.json)
            _out(json.loads(_render_product(d)))
        elif args.kind == "org":
            _out(struct.render(struct.organization()))
        elif args.kind == "review":
            d = json.loads(args.json)
            _out(json.loads(_render_product(d)))
    elif cmd == "watch-add":
        from . import scheduler
        _out(scheduler.watch_add(args.keyword, args.competitor))
    elif cmd == "watch-list":
        from . import scheduler
        _out(scheduler.watch_list())
    elif cmd == "watch-run":
        from . import scheduler
        _out(scheduler.serp_watch())
    elif cmd == "delta":
        from . import scheduler
        _out(scheduler.nightly_delta(), full=True)
    elif cmd == "opps":
        from . import integrations
        _out(integrations.queue("open", args.kind, args.limit))
    elif cmd == "opps-refresh":
        from . import integrations
        _out(integrations.recompute(), full=True)
    elif cmd == "schedule":
        from . import scheduler
        _out(scheduler.tick(not args.all, pilot=args.pilot))
        if args.daemon:
            scheduler.daemon(args.daemon, pilot=args.pilot)
    elif cmd == "schedule-status":
        from . import scheduler
        _out(scheduler.list_schedule())
    elif cmd == "openseo-status":
        from . import openseo
        _out(openseo.status())
    elif cmd == "openseo-setup":
        from . import openseo
        _out(openseo.setup_codex(not args.no_skills))
    elif cmd == "openseo-ping":
        from . import openseo
        _out(asyncio.run(openseo.ping()))
    elif cmd == "openseo-selfhost":
        from . import openseo
        _out(openseo.selfhost_guide())
    elif cmd == "aeo":
        from . import aeo
        _out(aeo.funnel_audit(args.category or None), full=True)
    elif cmd == "aeo-matrix":
        from . import aeo
        _out(aeo.funnel_matrix())
    elif cmd == "llms-full":
        from . import aeo
        print(aeo.llms_full_txt_from_crawl())
    elif cmd == "value":
        from . import value
        if args.markdown:
            print(value.render_markdown(value.value_report(args.openseo_hosted)))
        else:
            _out(value.value_report(args.openseo_hosted), full=True)
    elif cmd == "preferred":
        from . import preferred

        _out(preferred.audit(args.url or None), full=True)
    elif cmd == "preferred-btn":
        from . import preferred

        _out(preferred.embed_snippet(args.theme, args.lang or None, args.mode), full=True)
    elif cmd == "research":
        from . import research

        _out(research.workflow(args.products), full=True)
    elif cmd == "problems":
        from . import research

        _out(research.audience_problems(args.products), full=True)
    elif cmd == "seeds":
        from . import research

        _out(research.seed_ideas(args.products), full=True)
    elif cmd == "intent":
        from . import research

        _out(research.check_intent(args.keyword), full=True)
    elif cmd == "worth":
        from . import research

        _out(research.worth_a_page(args.keywords), full=True)
    elif cmd == "groups":
        from . import research

        _out(research.group_keywords(args.keywords or None), full=True)
    elif cmd == "onpage":
        from . import onpage

        _out(onpage.audit(args.url or None), full=True)
    elif cmd == "onpage-pack":
        from . import onpage

        _out(onpage.fix_pack(args.query, args.usp), full=True)
    elif cmd == "structure":
        from . import technical

        _out(technical.structure(args.max_clicks), full=True)
    elif cmd == "crawlability":
        from . import technical

        _out(technical.crawlability(), full=True)
    elif cmd == "speed":
        from . import technical

        _out(technical.speed_rules(), full=True)
    elif cmd == "mobile":
        from . import technical

        _out(technical.mobile_rules(), full=True)
    elif cmd == "index-status":
        from . import technical

        _out(technical.index_status(None, args.limit), full=True)
    elif cmd == "sitemap-policy":
        from . import technical

        _out(technical.sitemap_policy(), full=True)
    elif cmd == "technical":
        from . import technical

        _out(technical.report(), full=True)
    elif cmd == "geo":
        from . import geo

        _out(geo.run_sync(), full=True)
    elif cmd == "llms":
        from . import geo

        print(geo.llms_txt_from_crawl())
    elif cmd == "screenshot":
        from . import browser_agent

        _out(browser_agent.screenshot(args.url))
    elif cmd == "serve":
        from . import dashboard

        dashboard.serve()
    elif cmd == "mcp":
        from . import mcp_server

        mcp_server.main()
    elif cmd == "ai-bots":
        from . import ai_bots

        _out(ai_bots.registry_summary())
    elif cmd == "ai-bot-verify":
        from . import ai_bots

        _out(asyncio.run(ai_bots.verify_bot_request(args.user_agent, args.ip)))
    elif cmd == "ai-sources":
        from . import ai_sources

        _out(ai_sources.sources_summary())
    elif cmd == "ai-classify":
        from . import ai_sources

        hit = ai_sources.classify(
            args.referrer or None, args.utm_source or None, args.utm_medium or None, args.landing or None
        )
        if hit is None:
            _out({"source": None, "note": "not AI traffic (normal outcome for most visits)"})
        else:
            _out({"source": hit.source, "surface": hit.surface, "origin": hit.origin})
    elif cmd == "autopilot":
        from . import autopilot

        _out(autopilot.run(args.url or None, skip_browser=not args.browser, phases=args.phases), full=True)
    elif cmd == "fix-bundle":
        from . import fix_bundle

        path = fix_bundle.generate(args.out or None)
        _out({"bundle_zip": path, "status": "generated"})
    elif cmd == "auto-submit":
        from . import auto_submit

        if args.status:
            _out(auto_submit.submit_status())
        else:
            _out(auto_submit.batch_submit(max_per_session=args.max, pause_seconds=args.pause))
    elif cmd == "write-article":
        from . import content_gen

        _out(content_gen.generate_article(args.keyword, questions=args.questions), full=True)
    elif cmd == "batch-articles":
        from . import content_gen

        _out(content_gen.batch_generate(limit=args.limit), full=True)
    elif cmd == "publish-repo":
        from . import publisher

        _out(publisher.deploy_local_repo(args.repo_path or None), full=True)
    elif cmd == "rubric-audit":
        from . import rubric_signals

        try:
            _out(rubric_signals.audit_url(args.url, query=args.query or None), full=True)
        except (safe_fetch.FetchError, rubric_signals.AuditPageError) as e:
            print(f"failed: {getattr(e, 'code', getattr(e, 'status', '?'))} - {e}", file=sys.stderr)
            raise SystemExit(2)
    elif cmd == "bot-connections":
        from . import bot_ingest

        with db._conn() as conn:
            connections = bot_ingest.list_connections(conn)
            month = db.now()[:7] + "-01"
            usage_row = conn.execute(
                "SELECT stored_events, counted_events, capped_at, raw_records, raw_capped_at"
                " FROM bot_usage WHERE month=?",
                (month,),
            ).fetchone()
        caps = bot_ingest.current_caps()
        _out(
            {
                "connections": connections,
                "usage": {
                    "month": month,
                    "stored": usage_row["stored_events"] if usage_row else 0,
                    "counted": usage_row["counted_events"] if usage_row else 0,
                    "capped_at": usage_row["capped_at"] if usage_row else None,
                    "event_cap": caps["event_cap"],
                    "raw": usage_row["raw_records"] if usage_row else 0,
                    "raw_capped_at": usage_row["raw_capped_at"] if usage_row else None,
                    "raw_cap": caps["raw_cap"],
                },
            },
            full=True,
        )
    elif cmd == "bot-connection-add":
        from . import bot_ingest, bot_sender_setup, bot_worker_script

        if args.kind not in bot_ingest.CONNECTION_KINDS:
            _out(
                {"error": "invalid_kind",
                 "message": f"kind must be one of {'|'.join(bot_ingest.CONNECTION_KINDS)}"},
                full=True,
            )
            raise SystemExit(2)
        if bot_ingest.current_caps()["event_cap"] == 0:
            _out(
                {"error": "locked",
                 "message": "the bot report is off on this server (SEOFORGE_BOT_EVENT_CAP=0)"},
                full=True,
            )
            raise SystemExit(2)
        endpoint = bot_ingest.public_ingest_endpoint()
        if not endpoint:
            _out(
                {"error": "not_set_up",
                 "message": "SEOFORGE_PUBLIC_SERVER_URL is missing or not https"},
                full=True,
            )
            raise SystemExit(2)
        row = bot_ingest.create_connection(args.kind, args.domain or [])
        _out(
            {
                "connection": {"id": row["id"], "kind": row["kind"],
                               "domains": row["domains"], "created_at": row["created_at"]},
                "secret": row["secret"],  # shown once; only its SHA-256 is stored
                "endpoint": endpoint,
                "worker_script": bot_worker_script.build_worker_script(endpoint) if row["kind"] == "cloudflare_worker" else None,
                "worker_secret_name": bot_worker_script.WORKER_SECRET_NAME if row["kind"] == "cloudflare_worker" else None,
                "logpush_job": bot_sender_setup.logpush_job(endpoint, row["secret"]) if row["kind"] == "cloudflare_logpush" else None,
                "vercel_drain": bot_sender_setup.vercel_drain(endpoint, row["secret"]) if row["kind"] == "vercel_drain" else None,
            },
            full=True,
        )
    elif cmd == "bot-connection-revoke":
        from . import bot_ingest

        _out({"revoked": bot_ingest.revoke_connection(args.id)})
    elif cmd == "bot-ingest-file":
        from . import bot_ingest, bot_log_formats

        data = (sys.stdin.buffer if args.path == "-" else Path(args.path)).read_bytes()
        connection = bot_ingest.connection_for_secret(args.secret)
        if connection is None:
            _out({"error": "unknown_connection"}, full=True)
            raise SystemExit(2)
        try:
            parsed = bot_log_formats.read_sender_body(connection["kind"], data)
        except bot_log_formats.LogTooLargeError as e:
            _out({"error": "too_large", "message": str(e)}, full=True)
            raise SystemExit(2)
        if connection["kind"] == "cloudflare_worker":
            result = asyncio.run(bot_ingest.ingest_bot_requests(connection, parsed["requests"]))
        else:
            result = asyncio.run(
                bot_ingest.ingest_log_file(connection, bot_ingest.log_file_hash(data), parsed)
            )
        _out({**result, "records": parsed["records"]}, full=True)
    elif cmd == "bot-report":
        from . import bot_ingest

        since = (dt.date.today() - dt.timedelta(days=args.days)).isoformat()
        with db._conn() as conn:
            _out(bot_ingest.bot_report(conn, since=since, limit=args.limit), full=True)
    elif cmd == "bot-prune":
        from . import bot_ingest

        _out(bot_ingest.prune_bot_events(), full=True)

    elif cmd == "outcomes":
        from . import outcomes

        _out(outcomes.list_outcomes(limit=args.limit), full=True)

    elif cmd == "outcomes-validate":
        from . import outcomes

        if args.id:
            verdict = outcomes.validate_opportunity(args.id)
            _out(
                verdict
                if verdict is not None
                else {
                    "verdict": None,
                    "note": "not ready: the work is not closed yet, or its 7-day"
                    " after-window has not finished (nothing was written)",
                },
                full=True,
            )
        else:
            _out(outcomes.sweep(), full=True)

    elif cmd == "prompts-add":
        from . import prompts

        _out({"id": prompts.create_prompt(args.text, args.category)}, full=True)

    elif cmd == "prompts-list":
        from . import prompts

        _out(prompts.list_prompts(), full=True)

    elif cmd == "answer-record":
        from . import prompts

        cites = [
            {"url": url}
            for raw in args.citations
            for url in (part.strip() for part in str(raw).split(","))
            if url
        ]
        try:
            _out(
                prompts.record_answer(
                    args.prompt_id,
                    args.platform,
                    args.response,
                    citations=cites,
                    sentiment=args.sentiment,
                    at=args.at or None,
                ),
                full=True,
            )
        except ValueError as e:
            _out({"error": "invalid", "message": str(e)}, full=True)

    elif cmd == "prompt-states":
        from . import prompts

        if args.id:
            _out(prompts.platform_states(args.id), full=True)
        else:
            _out(
                [
                    {"id": p["id"], "text": p["text"], "platforms": prompts.platform_states(p["id"])}
                    for p in prompts.list_prompts()
                ],
                full=True,
            )

    elif cmd == "prompt-sweep":
        from . import prompts

        _out(prompts.outcome_sweep(), full=True)

    elif cmd in ("tenants", "tenant-add", "tenant-status", "tenant-plan", "key-issue", "keys", "key-revoke"):
        from . import tenants

        try:
            if cmd == "tenants":
                _out(tenants.list_tenants(), full=True)
            elif cmd == "tenant-add":
                tenants.ensure_owner()
                _out(
                    tenants.create_tenant(
                        args.name, plan=args.plan, status=args.status, notes=args.notes
                    ),
                    full=True,
                )
            elif cmd == "tenant-status":
                _out(tenants.set_status(args.id, args.status), full=True)
            elif cmd == "tenant-plan":
                _out(tenants.set_plan(args.id, args.plan), full=True)
            elif cmd == "key-issue":
                # the secret in this answer is shown exactly once
                _out(tenants.issue_key(args.id), full=True)
            elif cmd == "keys":
                _out(tenants.list_keys(args.id), full=True)
            elif cmd == "key-revoke":
                _out(
                    tenants.revoke_key(args.key_id)
                    or {"note": "nothing to revoke: unknown or already revoked key"},
                    full=True,
                )
        except ValueError as e:
            _out({"error": "invalid", "message": str(e)}, full=True)

    elif cmd == "brave-submit":
        from . import indexing

        _out(indexing.brave_submit(args.urls or None), full=True)

    elif cmd in ("serp-domains", "serp-add", "serp-keywords", "serp-refresh", "serp-retries", "serp-insights", "serp-digest", "serp-csv"):
        from . import serp_digest, serp_scraper, serp_tracking

        try:
            if cmd == "serp-domains":
                _out(serp_tracking.list_domains(), full=True)
            elif cmd == "serp-add":
                made = [
                    serp_tracking.add_keyword(
                        keyword,
                        args.domain,
                        device=args.device,
                        country=args.country,
                        city=args.city,
                        volume=args.volume,
                        tags=args.tags,
                    )
                    for keyword in args.keywords
                ]
                _out({"added": len(made), "keywords": made}, full=True)
            elif cmd == "serp-keywords":
                _out(
                    serp_tracking.list_keywords(
                        args.domain or None,
                        device=args.device or None,
                        country=args.country or None,
                        keyword=args.keyword or None,
                    ),
                    full=True,
                )
            elif cmd == "serp-refresh":
                if not (args.domain or "").strip():
                    raise ValueError("a --domain is required (the tracker refreshes one domain per pass)")
                _out(serp_scraper.refresh_domain(args.domain), full=True)
            elif cmd == "serp-retries":
                _out(serp_tracking.pending_retries(args.limit), full=True)
            elif cmd == "serp-insights":
                _out(serp_scraper.insights(args.domain or None), full=True)
            elif cmd == "serp-digest":
                _out(serp_digest.digest_all(domain=args.domain or ""), full=True)
            elif cmd == "serp-csv":
                _out(serp_scraper.keywords_csv(args.domain), full=True)
        except ValueError as e:
            _out({"error": "invalid", "message": str(e)}, full=True)


def _render_product(d: dict) -> str:
    from . import struct

    return struct.render(
        struct.product(
            d["id"], d["title"], d["description"], d["link"], d["image"],
            d["price"], d.get("currency", "INR"), d.get("availability", "InStock"),
            d.get("brand"), d.get("gtin"), d.get("reviews"), d.get("faqs"),
        )
    )


if __name__ == "__main__":
    main()
