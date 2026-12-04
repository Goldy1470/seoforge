# Rankra implementation status — 2026-10-28

This is an engineering status, not a claim of nine-tool commercial parity.

## Implemented in this pass

- Consistent 0–100 AEO stage scales; no heuristic correction of 10,000-point scores.
- Diagnostics derive on-page warnings from full findings, use actual technical rule outputs,
  and return null/incomplete when required evidence is missing or checks fail.
- A requested domain cannot reuse another configured site's evidence for its diagnostic.
- Autopilot refreshes the shared queue without extra volume calls, propagates phase failures,
  blocks downstream artifacts after a failed crawl, and distinguishes configured monitoring
  from a verified running scheduler.
- GSC/PAA findings name only their observed sources. Collector errors are returned and
  one failed on-page collector no longer prevents technical opportunities from running.
- Citation failures and skipped calls are excluded from measured totals; brand mentions
  are separate from URL citations, matched by exact hostname or subdomain.
- IndexNow counts accepted submissions only, reads SEOFORGE_INDEXNOW_KEY in autopilot,
  and reports missing setup. Google sitemap ping is retired; supported manual steps returned.
- Local publishing requires an explicit destination instead of treating an empty path as cwd.
- CLI readiness and MCP platform_readiness inventory all nine workflows without exposing keys.
- Cost output explicitly marks its assumptions and excluded costs; it is not a spend ledger.
- Regression coverage added; fixed clocks make existing bot fixtures deterministic.

## Current installation (offline inventory)

Local crawler, schema generator, directory tracker and DataForSEO question research
have configuration present. GSC, API citation sampling, the dedicated position tracker,
IndexNow and bot-log sender verification require setup. No live credentials are printed.

## Remaining release gates

1. Customer acceptance: connect GSC, run crawl → queue → bundle → apply in customer repo
   → recrawl, then observe equal before/after windows. No ranking guarantee or causal claim.
2. Automated AI visibility: prompt answers are currently manual; scripted API sampling
   does not prove what the consumer ChatGPT/Claude/Perplexity applications display.
3. Paid providers: verify credentials and coverage with a capped workload; implement a
   provider spend ledger and atomic budget reservation before billing calls. Current tenant
   request metering does not cap provider dollars.
4. Hosted operations: persist and supervise background jobs, validate concurrency/retries,
   retention, backups, monitoring and tenant-isolated provider identity and site settings.
5. Scan flow: arbitrary-domain public scans need an isolated crawl and site context.
   Until that exists, diagnosis refuses to score a domain using the operator's data.
6. Publishing: production changes and directory submissions retain human confirmation.
   Review generated robots directives against existing customer restrictions before applying.
7. Commercial launch: checkout/webhooks, plan entitlements, quotas, account onboarding,
   hosted authentication and measured unit economics remain to be completed and tested.

## Reproduce configuration inventory

```powershell
python -m seoforge.cli readiness
```

Scores are heuristic diagnostics, not measured search-engine ranking factors.
Offline tests establish engine behavior, not provider availability or customer outcomes.

## Verification

The full engine suite passed 502 tests with real HTTP disabled. Reproduce with
`python scripts/run_offline_tests.py`. The runner retains its private temporary
folder because existing directory-store tests keep SQLite handles until process exit.

Northwind now uses its own domain-scoped AI-governance questions and page paths;
generic agency templates are excluded from its default funnel and generated corpus.
