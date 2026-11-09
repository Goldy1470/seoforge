# Initial product benchmarks — 2026-10-29

User-selected references: Semrush for research, Screaming Frog for technical crawling.
Scope: output capability and evidence accuracy. No accuracy-parity result is claimed yet.

## Screaming Frog comparison

Start with northwindcipher.com and the same URL list where possible. Record tool versions,
crawl timestamp, raw-HTML versus JavaScript rendering, user-agent, robots policy, exclusions,
subdomain rules, query handling and page/depth limits. Export Screaming Frog Internal HTML
and Response Codes plus relevant issue tabs. Export Rankra with:

```powershell
python -m seoforge.cli crawl-inventory
python -m seoforge.cli site-audit-report
```

Compare URL discovery, titles, descriptions, headings, canonical declarations, noindex,
HTTP errors, incoming links and schema observations. Classify every disagreement as a
configuration difference, changed source page, unsupported extraction or actual defect.

Rankra preserves query variants and separates robots blocks, network failures and HTTP
errors. Fresh crawls record original response status, redirect hops, final status and
destination. The inventory now exports H1-1/H1-2 and H2-1/H2-2 as separate captured fields,
plus hreflang, pagination links and relevant response headers. Legacy rows stay blank
where evidence was never captured; recrawling is required for comparison.

The audit checks observed hreflang return links and HTTP failures, pagination target
errors, multi-hop redirects and X-Robots-Tag noindex. Unobserved targets are not declared
broken. These checks do not replace full international SEO validation or rendered crawling.

## Semrush comparison

Use a fixed, manually reviewed keyword set from the customer's real business. Run the
same country, language, device, search engine and observation window. Record national
versus global volume scope. Reference exports should include keyword, volume, intent,
organic keyword difficulty, CPC, paid competition, trend and SERP results where available.

Rankra uses DataForSEO data. Its difficulty value is explicitly DataForSEO keyword
difficulty; it is not Semrush KD and must not be relabeled or forced to match it. Compare
metric presence, definitions, missing coverage, freshness, repeatability and downstream
recommendation quality. Compare volumes and CPC as separate provider estimates, report
differences and investigate large discrepancies. No numerical tolerance is declared an
industry standard. Commercial acceptance thresholds require an agreed benchmark dataset.

## Implemented gap closures

1. Original and final response status, observed redirect chains and terminal failures.
2. Separate H1/H2 fields, base-URL resolution, hreflang and pagination evidence.
3. Network failures separated from robots exclusions, and header noindex observations.
4. Keyword country/language context, timestamps, date-sorted six-month trend semantics.
5. Persisted research reports and CSV/JSON exports with explicit metric definitions.
6. Organic competitor-domain keyword gaps through DataForSEO domain-intersection API.

## Remaining validation and implementation

- Authorized Screaming Frog/Semrush exports and manual disagreement review.
- Rendered-JavaScript crawling with safe network isolation and raw-versus-rendered diffs.
- Full hreflang language/region validation, clusters, canonical consistency and large-site tests.
- Measured SERP-derived intent and provider freshness verification; current intent candidates
  are explicitly low-confidence keyword-token heuristics, or unknown.
- Live provider acceptance for the new domain-gap endpoint and its coverage limits.

## New research commands

```powershell
python -m seoforge.cli keyword-report "AI governance" --location 2840 --language en
python -m seoforge.cli domain-gap own-domain.com competitor-domain.com --location 2840 --language en --limit 100
```

Both research commands make paid DataForSEO requests when invoked with valid credentials.
The implementation tests use mocked provider responses; no live chargeable requests were
made during this development pass. Domain gaps expose provider task IDs, reported cost,
result limits and truncation. Dataset absence is not universal search-engine absence.

Official domain-gap contract:
https://docs.dataforseo.com/v3/dataforseo_labs-google-domain_intersection-live/

The benchmark cannot run without the reference products' same-scope exports or authorized
access. Existing offline tests and Northwind runs are engineering evidence, not a substitute.

## Official reference definitions

- https://www.semrush.com/kb/257-keyword-overview
- https://www.semrush.com/kb/1158-what-is-kd
- https://www.screamingfrog.co.uk/seo-spider/user-guide/tabs/
- https://www.screamingfrog.co.uk/seo-spider/user-guide/configuration/

## Verification — 2026-10-29

Full offline suite: 543 passed. Focused crawler/audit/core tests: 20 passed. Prepared a 28-row raw inventory from the existing Northwind acceptance crawl. No reference-tool exports have been compared yet.


## Gap-closure verification — 2026-10-29

Full offline suite: 552 passed. Fresh Northwind crawl: 29 URL observations, 13 audit findings (7 warnings and 6 information checks), two redirect traces (307 to 200 and 308 to 200), and two terminal-response header noindex observations. Original/final status and distinct heading columns were checked in the inventory export. Captured response headers describe the terminal response; original-hop headers are not yet separately exported. Research and domain-gap requests were verified with mocked provider contracts only. Rendered JavaScript, fuller international SEO validation and live reference-tool comparison remain open.

