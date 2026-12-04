# Product output standard for the nine workflows

Enterprise-level output is a release target, not a current parity claim.
Each workflow must report source, observation time, scope, missing data and errors;
include evidence a customer can inspect; and support an actionable export.

| Workflow | Required customer output | Current release gate |
|---|---|---|
| SEO research suite | Volume, organic difficulty distinct from advertising competition, intent, trends, competitor opportunities, market/language context | Corrected metric mapping and task validation; live provider benchmark and market-size coverage pending |
| Technical crawler | Per-URL evidence, severity, affected URLs, indexability, link defects, changes and CSV/JSON | Detailed audit implemented; redirect traces, query variants and distinct headings captured; rendered JavaScript and larger-site benchmarks pending |
| AI visibility | Prompt/platform/time, answer provenance, real citation URLs, competitor share, repeated samples | Exact domain matching corrected; automated multi-platform collection and consumer-surface equivalence remain unproven |
| PAA research | Real questions, source query, country/language, question hierarchy, deduplication, briefs | Provider question extraction corrected; live depth/coverage benchmark pending |
| Schema | Valid type-specific markup, stable IDs, factual offers/reviews, errors and deployment preview | JSON-LD detection fixed; invented offer expiry removed; external rich-result validation still required |
| Rank tracking | Country/city/device-specific positions, history, failed/unmeasured states, checked depth, movement and export | New evidence report separates missing observations from ranking losses; live freshness/depth benchmark pending |
| IndexNow | URL-level validated submission, HTTP acceptance/rejection, timestamp, retry history | Aggregate acceptance reporting exists; URL validation, durable receipts and retries pending; acceptance never proves indexing |
| Directories | Relevant targets, evidence of actual listing, submission/verification history and follow-up | Tracker exists; seeded authority values are not live backlink intelligence; verified listing workflow pending |
| Bot monitoring | Verified bot identity, page/time/counts, source coverage, retention and missing-log status | Existing verified ingest engine; customer sender and live coverage validation pending |

## Implemented product commands

- `python -m seoforge.cli site-audit-report` generates a report from the latest completed crawl.
- `python -m seoforge.cli rank-report --domain example.com` separates measured rank observations from missing/failed ones.
- MCP: `technical_audit_report` and `position_evidence_report`.

The technical audit exports all finding rows with stable IDs, supporting evidence,
priorities and recommended actions. Changes compare saved audits from different crawls;
pages not revisited are explicitly not rechecked, rather than marked fixed.

## Benchmark acceptance

For each workflow collect a dated, same-scope reference export and Rankra output.
Keep country, device, query set, crawl scope and observation times aligned. Compare
missing/extra findings and metric definitions; do not compare unrelated vendor scores.
Maintain manually reviewed fixtures, investigate disagreements, and document remaining
coverage gaps. No paid-tool replacement claim is approved by offline tests alone.

DataForSEO contracts checked against official documentation:
- https://docs.dataforseo.com/v3/dataforseo_labs/google/keyword_ideas/live/
- https://docs.dataforseo.com/v3/serp/google/organic/live/advanced/

## Verification — 2026-10-28

Full offline suite: 541 passed. Fresh Northwind acceptance: 28 URLs, 26 direct HTML pages, 2 redirected requests, 6 detailed findings (3 warnings and 3 informational checks). JSON and CSV row counts agree. Paid provider behavior was validated using mocked official-contract shapes; no live paid-tool parity benchmark was performed.


## Gap-closure pass — 2026-10-29

Added original/final HTTP status and redirect-hop evidence, distinct headings,
hreflang/pagination capture, header directives and network-failure classification.
Research now provides market/language context, dated trends, persisted CSV/JSON
reports and provider-backed organic domain-gap requests. Intent candidates retain
their heuristic label. See SEMRUSH_SCREAMING_FROG_BENCHMARK.md for the remaining gates.
