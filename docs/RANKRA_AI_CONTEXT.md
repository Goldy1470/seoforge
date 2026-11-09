# Rankra — context for AI assistants (Cursor, ChatGPT / Astra, Codex)

Read this when working on **Rankra** so you know *why* it exists, *what* “done” means, and *what not to promise*.

---

## Names and location

| Name | Meaning |
|------|--------|
| **Rankra** | Public product brand (marketing, pricing, site). |
| **seoforge** | Python package and repo (`pip install -e .`, `python -m seoforge.cli`). |
| **SEOForge** | Legacy/engine name in code and README; same product as Rankra. |

**Local repo (canonical):**

`C:\Users\SHAIK MOHAMMAD REHAN\.gemini\antigravity\scratch\seoforge`

Key paths: `.env` (secrets), `data/*.db` (SQLite per site/tenant), `exports/` (fix bundles, CSVs), `seoforge/` (source), `data/aeo_categories.json` (per-vertical AEO config).

---

## Purpose — why we are building Rankra

Most SEO stacks **report** problems across many paid tools (~**$492/mo** if you buy one of each in the “nine-tool” set: suite + crawler + AI visibility + PAA + schema + rank tracker + IndexNow + directories + bot monitoring). Teams rarely open all nine **daily**, but they still pay for **coverage over a month**: crawl, keywords, ranks, GSC, indexing, AI citations, directories, logs.

Rankra exists to:

1. **Unify** that coverage in one engine with a **single scored work queue** (`integrations.recompute()` → opportunities → `mark_done` → `outcomes.py` measures whether work helped).
2. **Execute**, not only dashboard: autopilot, fix bundles, IndexNow, schema/llms generators, optional browser directory flows, publish hooks—not “export a PDF and stop.”
3. **Cover the full funnel** beyond classic SEO: **found → answered → cited → recommended → chosen** (AEO/GEO/AAO), because 2026 traffic includes AI answers and assistive agents—not only blue links.
4. **Stay agent-native**: MCP server (~100+ tools), CLI, and FastAPI dashboard so Cursor, Codex, and ChatGPT can run the loop without re-implementing Semrush in chat.

**OpenSEO** (YC, optional MCP) is a **data and skills layer** (keywords, competitors, AI visibility research)—not a replacement for Rankra’s queue, crawl, outcomes, or deploy story. Rankra can use DataForSEO directly or via OpenSEO hosted/self-host.

---

## Product goals (business)

| Tier | Price (target) | Promise |
|------|----------------|---------|
| **Scan** | $0 | Lead / smoke: crawl, sample queue, prove value. |
| **Monitor** | **€39/mo** | Recurring **detect → prioritize → fix bundle**; customer **applies** changes on their site. Worth it when GSC is connected and they ship fixes monthly—not as a one-off PDF. |
| **Agent** | **$99/mo** | **Nine-tool replacement + automation**: ranks, bot logs, content cap (Claude), publish paths, less manual apply. **Not fully productized yet** (billing, Maritime/hosted agents, autopilot-as-SKU still in progress). |

Long-term ambition discussed internally: sustainable SaaS scale (e.g. **~$100k MRR**) with honest positioning—**consolidation and execution**, not “clone Semrush overnight.”

Marketing site lives under `seoforge/web/` (home, compare, pricing); operator console at **`/console`**, not `/`.

---

## Technical north star

- **Center of gravity:** `integrations.recompute()` blends GSC, crawl, PAA, DataForSEO volume hints, CWV, backlinks tracker, on-page/technical opps → persisted queue.
- **Proof of impact:** `outcomes.py` — 7-day before/after windows; verdict once; never claim causality, only movement.
- **Quality bar:** Use **real sources** (GSC, DataForSEO/OpenSEO, configured SERP providers). If a source is missing, say so (`source_mix.gsc: false`, etc.)—**never score as if the full stack ran**.
- **Autonomy limits:** Autopilot **generates** artifacts (ZIP, llms.txt, IndexNow key); **production deploy** stays human or CI until publish/billing Agent tier is proven. Directory browser submit stays behind confirmation by default.

Reference customer for local testing: **[northwindcipher.com](https://northwindcipher.com/)** — CooL / AI governance (not the default `aeo_categories.json` agency templates; add a **site-specific category** for accurate AEO scores).

---

## What “good help” looks like from an AI assistant

When the user asks you to “do SEO” with Rankra:

1. Set `SEOFORGE_SITE_URL` and `SEOFORGE_DB` in `.env` (never commit secrets).
2. Run **crawl → opps-refresh → fix-bundle** (or `scripts/northwind_full_run.py` for a full pass).
3. Connect **GSC** when possible; wire **DataForSEO** or **OpenSEO MCP** for market/AI research.
4. Tailor **`data/aeo_categories.json`** to the customer’s vertical.
5. Prefer **applying the fix bundle** in their repo over generic advice lists.
6. Do **not** claim parity with Ahrefs index depth, daily nine-tool usage, or fully autonomous Agent tier until those paths are wired and tested.

---

## Stack influences (open source / integrations)

Built from and alongside: **OpenSEO**, Ansvisor-style bot/rubric patterns, **Serpbear**-style rank engine concepts, optional **browser-use** for submissions, **Claude/OpenAI** for content when keys are set. Tenant/billing shell exists (`tenants.py`); **checkout wired via Dodo Payments** (hosted checkout sessions, Standard Webhooks webhook `/webhook/dodo`, per-plan subscription products). **Site connectors route through Composio when `COMPOSIO_API_KEY` is set**: managed per-user auth + REST v3.1 `tools/execute/proxy` (Connect Link handshake verified server side in `composio_accounts`; no provider token stored here) with the direct GitHub-PAT / WP-app-password connectors as fallback and the ZIP bundle always available.

---

## One-line pitch

**Rankra is an agent-connectable SEO execution engine that replaces a fragmented $492/mo tool stack with one queue, real data sources, and shipped fixes—Monitor for teams that apply changes, Agent for autonomous ops when that tier is ready.**

---

*For install and module map, see root `README.md`. For OpenSEO setup in Cursor, see hosted docs and `.agents/skills/setup-openseo` where installed.*
