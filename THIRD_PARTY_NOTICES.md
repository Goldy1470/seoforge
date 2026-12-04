# Third-party notices

SEOForge re-implements (not copies) logic, data vocabulary and file shapes from
the open-source project **Ansvisor** (https://github.com/ansvisor/ansvisor),
pinned at reference commit `17f1924f`.

Ansvisor is distributed under the MIT License, copyright (c) 2026 Empler AI Inc.:

```
MIT License

Copyright (c) 2026 Empler AI Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Derivations

| SEOForge file | Derives from Ansvisor | Notes |
|---|---|---|
| `seoforge/safe_fetch.py` | `server/src/lib/safe-fetch.js` | SSRF-safe fetch semantics (blocklist, DNS-rebinding-resistant pinning, manual redirect re-validation, byte/time caps, typed error codes) re-implemented for httpx/asyncio; accept-list extended beyond HTML for robots/sitemaps/JSON. |
| `tests/test_safe_fetch.py` | behaviour matrix of `safe-fetch.js` + `fetchPage` test hooks | offline httpx.MockTransport harness; resolver/ports knobs mirror the JS `lookup`/`ports` test hooks. |
| `data/ai_bots.json` | `server/src/lib/ai-bots.json` | registry structure (versioned file, key/name/operator/type/userAgent/ranges), the 8 verified bots and their operator-published range URLs re-entered; 9 extended agents added (ranges null, verified false); change-history text rewritten in SEOForge's own words. |
| `seoforge/ai_bots.py` | `server/src/lib/ai-bots.js` | verification semantics re-implemented in Python: token-boundary UA matching, published-range IP verification, 24 h cache with stale-keep-on-failure and a short negative-cache retry gate. Storage moved from in-memory JS maps to SQLite (`ai_bot_ranges`, migration 2); fetching goes through SEOForge's SSRF-safe fetcher; the range parser is intentionally tolerant of several published JSON shapes (verified live: OpenAI, Anthropic and Perplexity currently share one `prefixes:[{ipv4Prefix,ipv6Prefix}]` shape). |
| `tests/test_ai_bots.py` (+ `tests/fixtures/ai_bot_ranges/*.json`) | behaviour matrix of `ai-bots.js` | offline MockTransport harness; fixture payloads are synthetic (RFC 5737/2001:db8) shape samples, not operator data. |
| `data/ai_sources.json` | `server/src/lib/ai-sources.json` | 13 sources with their hosts, aliases, the ChatGPT Shopping surface and Bing's `/ck/a` referrer gate re-entered; the version-3 change history rewritten in SEOForge's own words. |
| `seoforge/ai_sources.py` | `server/src/lib/ai-sources.js` + `server/src/lib/tracking-script.js` | classifier semantics re-implemented in Python: normalize (lower/trim/one leading `www.`), origin-aware counting (`utm: false`, `analytics: false` opt-outs), exact alias or host/subdomain matching (substring matching deliberately absent), the referrer → utm_source order and the referrerPath gate from the tracking snippet, `landingMedium` (first `utm_medium`, name in any case), exact-medium surface lookup, and the RE2 `aiSourcePattern` for GA4 queries. |
| `tests/test_ai_sources.py` | behaviour matrix of `ai-sources.js` + `.test.js` + `tracking-script.js` tests | table-driven over every source in the file, including the Bing gate, the shopping surface and the substring-mismatch trap. |
| `data/rubric.json` | `server/src/lib/audit/rubric.json` | the 48-signal structure re-entered: 5 weighted categories (structure .25 · content .25 · trust/authority .15 .2 · E-E-A-T .15), signal keys and category mapping preserved, labels / what / why / howToFix / source strings debranded and rewritten in SEOForge's own words. |
| `seoforge/rubric.py` | `server/src/lib/audit/rubric.js` + `scorer.js` + `engine.js` | loader + scorer + engine re-implemented in Python: category score = mean over *evaluated* signals only; total re-normalized over the weights of categories with at least one evaluated signal (partial rollout stays honest); a raising evaluator records `na` with the error instead of aborting the audit. |
| `seoforge/rubric_signals.py` | `server/src/lib/audit/context.js` + `signals/{structure,authority,content,trust,eeat,helpers}.js` | the 34 deterministic signal evaluators + shared helpers re-implemented for BeautifulSoup/httpx: JSON-LD flattening, link classification, Flesch reading ease, robots.txt group parsing (consecutive user-agent lines share a group; an explicit `Allow: /` beats a `Disallow: /` tie), byline/date/statistic regexes and thresholds kept. The context fetches raw HTML through SEOForge's SSRF-safe fetcher — the reference's renderer (`render: true`) is a deliberate deviation; no page JS executes. The `ai-bot-access` signal matches against SEOForge's own 17-bot registry instead of the reference's 7-token list. The 13 LLM-judged signals and the Wikidata brand-entity signal are deliberately not implemented (they need an LLM round-trip / external lookup — deferred pending a licensing/cost decision, listed as `deferred`). |
| `seoforge/product_description.py` | `server/src/lib/audit/product-description.js` | the product-description opening checker re-implemented in Python: 40-word / 250-character opening cut, measure/material/fit/use term matching longest-first, the plural/possessive stemming rules, product-type extraction from a name (brand + model-number + filler words stripped), and the `names_type` tri-state — all rule constants kept; outputs verified equal on the reference fixture table. |
| `tests/test_product_description.py` + `tests/test_rubric_signals.py` | behaviour matrix of `product-description.test.js` + the reference signal implementations | fixture tables mirrored (8 description fixtures, openingCut, productTypeWords, attributesIn buckets); signal cases adapted where SEOForge deliberately differs (17-bot registry, richer evidence fields). |
| `seoforge/bot_ingest.py` | `server/src/lib/bot-ingest.js` | the request-log pipeline re-implemented for SQLite/asyncio: connections with a secret shown once (only its SHA-256 stored), page normalization (scheme/host/query/fragment/trailing slash stripped, percent-decoded), brand-domain gating, per-request fact limits, batch verification against the bot registry + operator IP ranges, the monthly `bot_usage` row with event/raw caps and the once-a-month crossed-80% alert, overflow that keeps counting on the bot's `(other)` daily row so counters stay honest past the cap, a file claim by body hash (a resend answers as a duplicate; a failed read leaves nothing behind in one rolled-back transaction), a batched retention prune, and the wait/stale/on report read from bot × page × day counters. Single-tenant deviations: caps come from settings, not plan rows; `bot_usage` keyed by month alone; no brand/organization keys. |
| `seoforge/bot_log_formats.py` | `server/src/lib/bot-log-formats.js` | the three sender body readers re-implemented: the Worker's JSON batch; Cloudflare Logpush (NDJSON of the http_requests dataset, gzip told by magic bytes and inflated to a hard 16 MB ceiling, reading ClientRequestUserAgent/IP/Host/URI/Status/Country and any EdgeStartTimestamp format — unix ns, unix s, unix ms or RFC 3339); Vercel drains reading only entries with a `proxy` object (clientIp, userAgent[], host, path, statusCode, ms timestamp). Line and inflated-size guardrails raise the typed too-large error; `{"content":"tests"}` (the job creation upload) reads as no requests; a line with an unreadable time is dropped, not the file. |
| `seoforge/bot_worker_script.py` | `server/src/lib/bot-worker-script.js` | the pass-through edge-Worker source generator re-implemented: registry tokens embedded so the edge filter and the server's check use one list, batches of 100 with a 10 s debounce after the response, `passThroughOnException`, page URL without its query string. Debranding: the connection secret is read from a Worker Secret named `SEOFORGE_BOT_SECRET` (reference: `ANSVISOR_BOT_SECRET`), never inlined in the generated code. |
| `seoforge/bot_sender_setup.py` | `server/src/lib/bot-sender-setup.js` | the copy-paste sender configs re-implemented: the Cloudflare Logpush `http_requests` job (destination with `encodeURIComponent`-encoded Bearer secret as `header_Authorization`, filter JSON keyed on `ClientRequestUserAgent`, `rfc3339` timestamp format, upload caps inside what the reader accepts) and the Vercel drain (JSON logs to the ingest endpoint, secret as a custom header, the five source kinds). |
| `seoforge/dashboard.py` (bot routes) + `seoforge/cli.py` (bot commands) + `seoforge/mcp_server.py` (bot tools) | `server/src/routes/bot-ingest.js` + `server/src/routes/bots.js` | surface semantics re-implemented for FastAPI/argparse/FastMCP: 401 before the body is read, the connection's kind choosing the reader, 413 too-large / 400 unreadable / 500 ingest-failure mapping, a duplicate answered 200, connections CRUD returning the secret-once payload (Worker source / Logpush job / Vercel drain with the endpoint checked before a connection exists), and lock (`SEOFORGE_BOT_EVENT_CAP=0`) / not-set-up (no public URL) gates on creation. |
| `tests/test_bot_ingest.py` + `tests/test_bot_log_formats.py` + `tests/test_bot_surfaces.py` | behaviour matrix of `bot-ingest.test.js` + `bot-log-formats.test.js` + `bot-worker-script.test.js` + `bot-sender-setup.test.js` | offline harnesses with fixed verifiers (no network, no operator range fetches); reference fixture shapes mirrored (Logpush ns/s/RFC-3339 stamps in one file, the upload-test file, Vercel build lines skipped, line/size limits at the boundary, the generated Worker script containing no secret and reading a Worker Secret). |
| `seoforge/outcomes.py` | `server/src/lib/action-center/validate.js` + `server/src/lib/action-center/improve-outcome.js` + `server/src/config/action-engine.js` | the outcome-measurement layer re-implemented for SQLite: the equal 7-day before/after windows (before ends the day before the work was raised, after starts the day after it closed, both `yyyy-mm-dd` day grain), the validation wait of window+1 days before an after window can be measured, the 5% noise-floor ratio with the zero-before rule (any real arrival at a previously-zero metric counts as movement), the direction-aware position rule (0.5 floor, lower-is-better) with its `not_enough_data` verdict, the mixed-movement rule (one moving metric reads as `improved`, never hidden under "no change"), and the discipline that a window with no data reports unmeasured, never zero, and never claims causality. Single-tenant deviations: the action is the scored `opportunities` row (the reference stores actions with explicit KPI scoping per brand); the measurable metrics are the site's own time series — a GSC `searchAnalytics` query per window (explicit `startDate`/`endDate` passed through the existing `gsc.query` `extra` override), the site's own best position in `rank_snapshots` (registrable-domain match), the AI-bot daily read counters (a page no bot read reads its window's real zero); a multi-KPI basket per brand scope collapses to per-opportunity reads, and the position verdicts fold into the one History outcome only where the count derivation stands silent (counts lead; a declined count stands even when a position improved). |
| `seoforge/integrations.py` (`mark_done`) + `seoforge/scheduler.py` (`outcome_validation` job) + `seoforge/mcp_server.py` (`outcomes_list` / `outcome_validate`) + `seoforge/cli.py` (`outcomes` / `outcomes-validate`) | `server/src/routes/*.js` completion stamping + `validate.js` `sweepActionValidation` + `server.js` daily sweep registration | the caller side re-implemented: closing the work stamps `completed_at` (COALESCE, so a re-close never moves the windows) and arms `pending_measurement`, the daily job sweeps every settled closed row (batched, best-effort per row), the direct tools report an answer without re-writing it (verdict recorded once) and phrase "not ready" while the item is open or its window has not finished. |
| `tests/test_outcomes.py` + `tests/test_outcome_surfaces.py` (+ `tests/test_migrations.py` outcome columns) | behaviour matrix of `validate.js`/`improve-outcome.js` logic | offline harnesses with fake GSC window reads keyed before/after, seeded rank-snapshot/bot-counter rows, a pinned UTC clock, and the judgment rules exercised at the floor boundaries (exactly 5%, exactly 0.5, zero-before arrivals, mixed pairs, position-only folds, wait-state, no-object and no-date rows). |
| `seoforge/prompts.py` | `server/src/lib/prompt-improve.js` + `server/src/lib/pulse/metrics.js` | the prompt-positions tracking layer re-implemented for SQLite: buying questions tracked verbatim and idempotent by text, AI answers recorded as manual paste-ins and parsed deterministically at write time (mention count over the matchable text with URLs stripped, first-mention position, own-domain citation count — exact host or subdomain match, the reference's substring check deliberately dropped —, a visibility score with a half-up integer rounding, sentiment, competitor mentions with per-competitor citation counts); the fixed 7-platform answer vocabulary (shopping surfaces stay out, as the reference's own Insights decision did), per-platform 7-day reads, positioning tones, the mention-rate rule (`not_mentioned` under 0.5), the promotion funnel and the 0.5 position-change floor kept. Single-tenant deviations: brand identity comes from settings (name + the site's registrable domain) instead of brand rows, and every answer is `source='manual'` — the reference's live answer fetching and cost-tracked AI calls are deliberately deferred (docs/port-notes.md Phase 6). |
| `seoforge/prompts.py` (`outcome_sweep`) | `server/src/lib/action-center/improve-outcome.js` + `server/src/lib/prompt-improve.js` | the prompt outcome sweep re-implemented on the same window discipline the opportunity outcome uses: a lazy immutable 7-day baseline read from the window ending the day before the work was raised (recorded answers are append-only, so the read is stable without storing a snapshot), an interim current-window refresh written into `validation` while the work is open or inside its 30 tracking days, the day-30 final read folded once into the row's outcome with a `position_outcome_recorded` event trailed; unrun platforms answer `no_runs`, never an invented zero; best-effort per row with unmatchable targets counted as skipped. |
| `seoforge/bot_ingest.py` (`_cited_not_crawled`) | `supabase/migrations/00185_ai_bot_report.sql` + `00190_ai_bot_report_coverage.sql` | the alert's cross-read re-implemented for the bot report: once the alert is on (00185's checks plus 00190's 30-day warm-up kept), the pages the pasted AI answers cited are matched against the pages the tracked bots actually read; a page cited but never read answers as a URL the assistants used without a single tracked bot hit — an empty list when every cited page was crawled, and no alert field before the warm-up finishes. |
| `tests/test_prompts.py` + `tests/test_prompt_wiring.py` + `tests/test_prompt_surfaces.py` | behaviour matrix of `prompt-improve.test.js` + `pulse/metrics.test.js` + the reference bot-report alert cases | offline harnesses: a pinned UTC clock on every read side, hand-seeded answer rows covering each state and window boundary, wiring assertions per integration point (sweep routing, gap queue, scheduler job, alert gating), and CLI/MCP round trips; the suite never fetches an AI answer live. |

## dir-derivation rules honoured

- No Ansvisor branding, product URLs or self-referential how-to text in rewritten strings.
- Logic re-implemented in Python; JS not copied line-by-line.
- Reference tree is never modified; only read.

## Serpbear derivations

SEOForge re-implements logic, API contracts, data vocabulary and file shapes from
the open-source project **Serpbear** (https://github.com/towfiqi/serpbear),
pinned at reference commit `a1328fb4142dde40e0011c646339c4d4dbabdaca` (the v3.1.0 tree).

Serpbear is distributed under the MIT License, copyright (c) 2022 Amruth Pillai
(as found in the pinned tree's LICENSE file):

```
MIT License

Copyright (c) 2022 Amruth Pillai

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

| SEOForge file | Derives from Serpbear | Notes |
|---|---|---|
| `seoforge/serp_tracking.py` | `utils/refresh.ts` + the keyword model in `database/models/` | the history kernel re-implemented for SQLite: unpadded `YYYY-M-D` day keys written through a monkeypatchable `_today()` seam; a successful refresh stamps `last_updated`, clears the error field and dequeues the retry queue; a failed refresh keeps the previous stamp, logs `{date, error, scraper}` JSON while carrying the previous position, and still writes the zero day row (checked, not found); `position_change` reads the previous point from the sorted history with the previous=0 "re-entry counts as a gain" case. Deviations: the retry queue is the SQL table `serp_retry_queue` (reference: a JSON file) and the keyword domain default is `''` (always explicit here). |
| `seoforge/serp_providers.py` | `scrapers/index.ts` + `scrapers/services/*.ts` (11 service files re-entered as one `Provider` record each) | URL/header contracts verbatim, including `spaceSerp`'s camelCase id, crazyserp's `page={num}&pageOffset=0` tail, serply's `realPosition` key and proxy-country header downgrade list (the country stays in the URL), serper's `organic` payload key, hasdata's `organicResults` key, and the scrapingant/scrapingrobot whole-raw-tail single `encodeURI` mirrored as UTF-8-aware `_encode_uri` / `_encode_component` builders; the Google-HTML and proxy-HTML readers re-implement the reference DOM walk over stdlib `html.parser`; the input JSON extractors keep the reference response keys. |
| `seoforge/serp_countries.py` | `utils/countries.ts` | the 251-entry alpha-2 country codebook re-entered. |
| `seoforge/serp_scraper.py` | `utils/scraper.ts` + `utils/refresh.ts` + `utils/insight.ts` | the scrape engine re-implemented: the scraper settings ledger (provider, key, retry, delay, strategy, pages, smart fallback), `get_serp` deep-path/subdomain/`*` domain matching on raw item URLs, `build_full_results`' 100-slot skipped array, `resolveStrategy`'s basic/custom/smart page plans, per-page position renumbering (`offset + index + 1`, provider positions replaced), the smart fallback to full-HTML reading and the half-failure "scraper too unreliable" answer, parallel per-domain refresh for scrapingant/serpapi/searchapi, the retry drain, rank insights rebuilt from keyword history (the reference's `insight.ts` is Search Console rollups), and the keywords CSV (reference header kept; the browser-side client became an engine artifact with csv-module escaping, tags joined raw and quoted in-field; HTML titles flattened to text). |
| `seoforge/serp_digest.py` | `utils/generateEmail.ts` + `pages/api/notify.ts` | the email digest re-implemented through stdlib smtplib (port 465 -> SMTP_SSL, else SMTP + optional STARTTLS + optional login): per-domain recipient override over the global address, the `[domain] Keyword Positions Update` subject, the "N Improved, M Declined" stat line (spacing normalized) doubling as the preheader, the time-since operator bands verbatim, regional-indicator flag code points and text device labels, the upfront "SMTP has not been set up yet" gate, and per-domain send failures that never block the others. The email template is inlined - the reference assembles `email/email.html` assets and CDN-hosted images, neither ported. |
| `seoforge/cli.py` / `seoforge/mcp_server.py` / `seoforge/scheduler.py` / `seoforge/config.py` (the serp surface) | `cron.js` + `pages/api/cron.ts` (+ the domain/keyword REST endpoints as surface precedents) | the scheduled lanes re-implemented as `serp_refresh` (daily), `serp_retries` (hourly, answering through the same not-set-up gate as the reference cron) and `serp_digest` (daily); eight `serp-*` CLI commands and nine `serp_*` MCP tools wrap the engine; the reference's encrypted `settings.json` (whose provider key carries the `scaping_api` typo) is replaced by `SEOFORGE_SERP_TRACKER_*` / `SEOFORGE_SMTP_*` environment knobs with the key normalized to `scraping_api`. |
| `tests/test_serp_tracking.py` + `tests/test_serp_providers.py` + `tests/test_serp_scraper.py` + `tests/test_serp_digest.py` + `tests/test_serp_surfaces.py` | behaviour matrix of the reference engine cases | offline harnesses: every provider round trip runs through injectable fakes (no HTTP, no operator accounts), fixed clocks on the history reads, boundary cases at the renumber/position-change edges, the codec pair re-tested byte-level, and CLI/MCP/scheduler round trips; the email body is asserted as plain HTML fragments. |

- No Serpbear branding or product URLs in rewritten strings.
- Logic re-implemented in Python; TypeScript not copied line-by-line.
- Reference tree is never modified; only read.
- Third-party SERP providers appear only as contracts; no provider is called from the suite.

## Design tokens: Astryx (meta/astryx)

The CSS custom properties, radius scale and shadow scale in
`seoforge/web/site.css` are adapted from the light-mode values of the
**Astryx** design system's `@astryxdesign/theme-neutral` theme (repository
`meta/astryx` on GitHub). Astryx is distributed under the MIT License,
copyright (c) Meta Platforms, Inc. and affiliates:

```
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The marketing pages load the **Figtree** typeface from Google Fonts, the
default body/heading family of that theme; it is distributed under the SIL
Open Font License 1.1 and is served unmodified by Google's own CDN (no font
files are hosted in this repository).
